// One shared wraith rig. Sight-dependent encounters use the player's own
// viewpoint, with the same exclusion and cleanup rules as scripted cues.
window.createHorrorDirector = function createHorrorDirector(api) {
  'use strict';
  const { THREE, scene, camera, local, match, worldState, audio, getRoomAt, emitAction, isSegmentBlocked } = api;

  const KINDS = [
    'foyerLeftPeek',
    'redWindow',
    'sconceBlackout',
    'paleFaceTurn',
    'redRoomLock',
    'corridorSprint',
    'phoneRingTurn'
  ];
  const AUTO_POOL = KINDS.filter(k => k !== 'foyerLeftPeek');
  let foyerPeekDone = false;
  let foyerDoorClosed = false;
  let foyerArmDelay = 0;

  // Lightweight full-screen flash/blackout/red overlay (auto-clears, pointer-events: none)
  let overlay = null;
  function ensureOverlay() {
    if (overlay || !document.body) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'horror-dir-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9940;pointer-events:none;opacity:0;background:#000;transition:opacity 0.08s linear;';
    document.body.appendChild(overlay);
    return overlay;
  }
  function setOverlay(bg, opacity, transitionMs = 60) {
    const el = ensureOverlay();
    if (!el) return;
    el.style.transition = transitionMs ? `opacity ${transitionMs}ms linear` : 'none';
    el.style.background = bg;
    el.style.opacity = String(opacity*(api.scareMotion?.()??1));
  }

  let scareFace = null, scareInertia = null, retryAt = 0;
  let scareGhostScene = null, scareGhostMix = null, scareGhostMats = [], scareHeadBone = null;
  const scareClips = {};
  const scareActions = {};
  let activeAction = null;
  let loadingGhost = false;
  let warming = false, warmed = false;

  function ensureGhostProto() {
    if (scareGhostScene || loadingGhost || !THREE.GLTFLoader || (retryAt && performance.now() < retryAt)) return;
    loadingGhost = true;
    Wraith.load(g => {
      const m = g.scene;
      scareFace = g.face;
      const skin=m.getObjectByProperty('isSkinnedMesh',true);
      scareInertia=skin ? Wraith.inertia(skin.skeleton) : null;
      scareGhostMats = g.materials.map(mat=>({mat, baseCol:mat.color.clone()}));
      // The weave and clouded iris are authored on the model.
      // Keep Wraith's skinning/material hooks when adding light to this actor.
      for(const {mat} of scareGhostMats){
        const strands=mat.name==='Sodden hair';
        const prepare=mat.onBeforeCompile;
        mat.customProgramCacheKey=()=>'ashen-rim-'+mat.name;
        mat.onBeforeCompile=(shader,renderer)=>{
          prepare.call(mat,shader,renderer);
          shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
            // A soft upper bounce plus a colder, narrower strip from the
            // window behind the left shoulder. Both stay fixed in the room.
            vec3 ashN = normal * mat3(viewMatrix);
            float ashFill = max(0.0, dot(ashN, vec3(0.43,0.69,0.58)) * 0.74 + 0.26);
            float ashEdge = 1.0 - saturate(dot(normal,normalize(vViewPosition)));
            float ashSide = max(0.0, dot(ashN,vec3(-0.42,0.54,0.73)));
            outgoingLight += diffuseColor.rgb * vec3(0.102,0.144,0.154) * ashFill;
            ${strands?`
              float ashSheen = ashSide * (0.18 + 0.82 * ashEdge * ashEdge);
              outgoingLight += vec3(0.017,0.033,0.040) * ashSheen;
            `:`
              outgoingLight += vec3(0.004,0.009,0.011) * ashSide * ashEdge * ashEdge;
            `}
            #include <output_fragment>
          `);
        };
      }
      scareHeadBone = null;
      m.traverse(c => {
        if (c.isBone && (c.name === 'mixamorig:Head' || c.name === 'mixamorigHead' || c.name === 'Head')) {
          scareHeadBone = c;
        }
        if (c.isMesh && c.material) {
          c.castShadow = false;
          c.frustumCulled = false;
        }
      });
      if (g.animations && g.animations.length) {
        scareGhostMix = new THREE.AnimationMixer(m);
        for (const a of g.animations) {
          scareClips[a.name] = a;
          const act = scareGhostMix.clipAction(a);
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
          scareActions[a.name] = act;
        }
      }
      scareGhostScene = m;
      loadingGhost = false;
    }, err => {
      loadingGhost = false;
      retryAt = performance.now() + 15000;
      console.warn('Scare actor unavailable',err);
    });
  }

  // Draw the rig once during the normal opening frame, using the real scene's
  // light counts and render target. No extra pass or colour/depth contribution.
  function warmGhost() {
    if (warmed || warming || !scareGhostScene || active) return;
    warming = true;
    for (const { mat } of scareGhostMats) {
      mat.colorWrite = false;
      mat.depthWrite = false;
    }
    scene.add(scareGhostScene);
  }
  function finishWarmup() {
    if (!warming) return;
    warming = false;
    warmed = true;
    scene.remove(scareGhostScene);
    for (const { mat } of scareGhostMats) {
      mat.colorWrite = true;
      mat.depthWrite = true;
    }
  }

  function playClip(name, startTime = 0, speed = 1.0, loop = false) {
    if (!scareGhostMix) return null;
    const chosen = scareActions[name] || scareActions['ScreamAttack'] || Object.values(scareActions)[0];
    if (!chosen) return null;
    if (activeAction && activeAction !== chosen) activeAction.stop();
    chosen.reset();
    chosen.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    chosen.clampWhenFinished = !loop;
    chosen.timeScale = speed;
    chosen.time = startTime;
    chosen.play();
    scareGhostMix.update(0);
    activeAction = chosen;
    scareFace.set(0);
    return chosen;
  }

  function alignHeadToY(grp, desiredWorldY) {
    if (!grp) return;
    grp.updateMatrixWorld(true);
    if (scareHeadBone) {
      const wp = new THREE.Vector3();
      scareHeadBone.getWorldPosition(wp);
      grp.position.y += (desiredWorldY - wp.y);
      grp.updateMatrixWorld(true);
    } else {
      grp.position.y = desiredWorldY - 1.61;
    }
  }

  function suppressOtherGhosts(suppress) {
    if (api.suppressHauntActor) api.suppressHauntActor(suppress);
    if (worldState.ghostEntity && worldState.ghostEntity.root) {
      if (suppress) {
        if (worldState.ghostEntity.root.visible) worldState.ghostEntity._dirHid = true;
        worldState.ghostEntity.root.visible = false;
      } else if (worldState.ghostEntity._dirHid) {
        worldState.ghostEntity._dirHid = false;
        worldState.ghostEntity.root.visible = !!match.ghostVisible;
      }
    }
  }

  function spawnGhostActor(pale = false) {
    ensureGhostProto();
    const grp = new THREE.Group();
    grp.name = 'HorrorDirGhost';
    if (scareGhostScene) {
      // Keep 100% original dark wet photorealistic ghost textures (ZERO blue/white emissive bleach!)
      for (const { mat, baseCol } of scareGhostMats) {
        mat.color.copy(baseCol);
        mat.emissive.setRGB(0.015, 0.015, 0.018);
        mat.emissiveIntensity = pale ? 0.06 : 0.04;
      }
      scareGhostScene.visible = true;
      scareGhostScene.position.set(0, 0, 0);
      scareGhostScene.rotation.set(0, 0, 0);
      scareGhostScene.scale.setScalar(1.0);
      grp.add(scareGhostScene);
    }
    scene.add(grp);
    return { grp, mix: scareGhostMix };
  }

  function playSfx(name, opts = {}) {
    if (!audio || !audio.playSample) return null;
    try {
      const volume=api.scareVolume?.()??1;
      if(volume<=0)return null;
      const pOpts = { ...opts, vol:(opts.vol??.65)*volume };
      if (pOpts.pos && audio.createSpatialEmitter && !pOpts.dest) {
        pOpts.dest = audio.createSpatialEmitter(pOpts.pos, { refDist: 1.0, rolloff: 2.25, maxDist: 19, reverb: 0.52 });
      }
      delete pOpts.pos;
      return audio.playSample(name, pOpts);
    } catch (_) { return null; }
  }

  let active = null;
  let autoCd = 32.0; // Calm movie pacing: first event after 32s inside house, then 62-95s!
  let lastKind = '';
  let phoneRingStop = null;

  // Three r143 bakes NUM_POINT_LIGHTS into every lit shader. Exchange the
  // dormant ritual lamp for the one cue lamp, leaving the ritual's own state
  // untouched. If a remote player completes a ritual, both lights may coexist.
  function cueLight(s, light) {
    const spare = worldState.banishLight;
    if (spare?.parent === scene && spare.visible && spare.intensity === 0) {
      s.spare = spare;
      scene.remove(spare);
    }
    s.light = light;
    scene.add(light);
  }
  function restoreSpare(s) {
    if (s.spare && s.spare === worldState.banishLight) scene.add(s.spare);
    s.spare = null;
  }

  function clearActive() {
    finishWarmup();
    if (!active) return;
    scareFace?.set(0);
    scareInertia?.reset();
    if (active.cleanup) {
      try { active.cleanup(); } catch (_) {}
    }
    if (active.actor && active.actor.grp) {
      if (scareGhostScene && scareGhostScene.parent === active.actor.grp) active.actor.grp.remove(scareGhostScene);
      scene.remove(active.actor.grp);
    }
    if (active.light) scene.remove(active.light);
    restoreSpare(active);
    for (const m of active.meshes) {
      scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    if (phoneRingStop) { try { phoneRingStop.stop && phoneRingStop.stop(); } catch (_) {} phoneRingStop = null; }
    const ip = document.getElementById('interact-prompt');
    if (ip && ip.dataset.hdHid) { ip.style.visibility = ''; delete ip.dataset.hdHid; }
    setOverlay('#000', 0, 120);
    active = null;
    if (window.__GHOST_ARBITER === 'horrorDir' || window.__GHOST_ARBITER === 'foyerPeek') window.__GHOST_ARBITER = null;
    suppressOtherGhosts(false);
  }

  function findNearestDoor(maxDist = 8.5, preferClosed = false) {
    let best = null, bestD = maxDist;
    for (const d of (worldState.doors || [])) {
      if (!d || !d.pos || d.isCloset) continue;
      if (Math.abs((d.pos.y || 0) - (local.floorY || 0)) > 1.8) continue;
      if (preferClosed && d.open) continue;
      const dd = Math.hypot(d.pos.x - local.x, d.pos.z - local.z);
      if (dd > 0.6 && dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  }

  // Two one-shot local encounters. A glance back into an empty passage,
  // or a voluntary opening of a door that has just knocked.
  let watched=null,quietFor=16,nextCheck=0,returned=false,knocked=false;
  const threatFloor=d=>d.pos.y-1.2;
  function interiorDoor(d){
    return d?.pos && !d.isCloset && !d.isFront && !d.locked &&
      Math.abs(threatFloor(d)-local.floorY)<.29;
  }
  function openThreshold(d){
    return interiorDoor(d) && d.open && Math.abs(d.angle)>1.03 && !d.collider?.active;
  }
  function facing(d){
    const dx=d.pos.x-local.x,dz=d.pos.z-local.z;
    return -(Math.sin(local.yaw)*dx+Math.cos(local.yaw)*dz)/Math.max(.01,Math.hypot(dx,dz));
  }
  function doorSide(d){
    return Math.sign(d.axis==='x'?d.pos.x-local.x:d.pos.z-local.z);
  }
  function thresholdVisible(d,shut=false){
    const dx=d.pos.x-local.x,dz=d.pos.z-local.z;
    const across=d.axis==='x'?dx:dz,dist=Math.hypot(dx,dz);
    if(dist<1.05||dist>(shut?3.25:4.75)||Math.abs(across)<dist*.75)return false;
    // Stop in front of a closed leaf; its own collider must not count as a wall.
    const k=shut?1-.23/Math.abs(across):1;
    return !isSegmentBlocked(local.x,local.z,local.x+dx*k,local.z+dz*k,'sight',local.floorY);
  }
  function observeDoors(dt){
    if(!watched&&returned&&knocked)return false;
    if(quietFor>0){quietFor-=dt;return false;}
    const hfov=Math.atan(Math.tan((camera.fov||72)*Math.PI/360)*(camera.aspect||1));
    const centered=Math.cos(Math.min(.41,hfov*.6));
    if(!watched){
      nextCheck-=dt;
      if(nextCheck>0||Math.abs(local.pitch)>.46)return false;
      nextCheck=.1;
      for(const d of worldState.doors){
        if(!interiorDoor(d)||facing(d)<centered)continue;
        const shut=!d.open && Math.abs(d.angle)<.08 && !d.targetAngle;
        if(shut ? knocked : returned || !openThreshold(d))continue;
        if(!thresholdVisible(d,shut))continue;
        watched={door:d,side:doorSide(d),focus:0,away:0,heard:false,shut};
        break;
      }
      return false;
    }
    const w=watched,d=w.door,dot=facing(d),side=doorSide(d);
    if(!interiorDoor(d)||w.side!==side||w.away>4.6||Math.hypot(d.pos.x-local.x,d.pos.z-local.z)>5.25){
      if(w.heard)quietFor=9;
      watched=null;return false;
    }
    if(w.shut){
      // Two quiet knocks only when the player hesitates at a closed door.
      // Let them open it, walk away or leave it shut indefinitely.
      if(!w.heard){
        if(dot<centered||Math.abs(local.pitch)>.46||d.open||d.targetAngle){watched=null;return false;}
        w.focus+=dt;
        if(w.focus<.82)return false;
        if(!thresholdVisible(d,true)){watched=null;return false;}
        knocked=w.heard=true;
        playSfx('doorKnock',{vol:.47,pitch:.82,sliceDur:.29,pos:d.pos});
        return false;
      }
      w.away+=dt;
      if(!w.twice&&!d.open&&w.away>.43){
        w.twice=true;
        playSfx('doorKnock',{vol:.6,pitch:.97,sliceDur:.36,pos:d.pos});
      }
      if(!openThreshold(d)||Math.abs(d.angle)<1.17)return false;
      watched=null;quietFor=10;
      return revealDoor(d,side,'doorKnockSlam');
    }
    if(!openThreshold(d)){watched=null;return false;}
    if(w.focus<.32){
      if(dot>=centered&&Math.abs(local.pitch)<.46)w.focus+=dt;
      else watched=null;
      return false;
    }
    if(!w.heard){
      if(dot>Math.cos(hfov+.27)){w.away=0;return false;}
      w.away+=dt;
      if(w.away>=.52){
        if(!thresholdVisible(d)){watched=null;return false;}
        w.heard=true;
        playSfx('ghostSteps',{vol:.47,sliceDur:.28,pitch:.85,pos:d.pos});
      }
      return false;
    }
    w.away+=dt;
    if(dot<Math.cos(Math.min(.57,hfov*.78))||Math.abs(local.pitch)>.48)return false;
    watched=null;quietFor=10;
    return revealDoor(d,side,'thresholdReturn');
  }

  function revealDoor(d,side,kind){
    if(facing(d)<.82||Math.abs(local.pitch)>.48||!thresholdVisible(d))return false;
    // Stand just inside the far room. Check both ends of the step so a
    // closed door or solid prop can never be used as the apparition point.
    const nx=d.axis==='x'?side:0,nz=d.axis==='z'?side:0,y=threatFloor(d);
    for(const t of [.54,.06,-.38]){
      const x=d.pos.x+t*nx,z=d.pos.z+t*nz;
      if(!api.canStandAt(x,z,y)||isSegmentBlocked(local.x,local.z,x,z,'sight',y))return false;
    }
    if(kind==='thresholdReturn')returned=true;
    // Local only. Never move a door or inflict damage on other players.
    startScare(kind,{door:d,nx,nz,y});
    return true;
  }

  function startScare(kind,threshold) {
    const doorway=kind==='thresholdReturn'||kind==='doorKnockSlam';
    if(doorway ? !threshold : !KINDS.includes(kind))return;
    watched=null;
    ensureGhostProto();
    clearActive();
    // Single-ghost mutex: hide any other visible instance of the girl while this scare owns her!
    window.__GHOST_ARBITER = 'horrorDir';
    suppressOtherGhosts(true);

    const fwdX = -Math.sin(local.yaw), fwdZ = -Math.cos(local.yaw);
    const s = { kind, doorway, t: 0, dur: 4.0, step: 0, light: null, spare: null, meshes: [], actor: null, cleanup: null };

    if(doorway){
      const burst=kind==='doorKnockSlam';
      const {door,nx,nz,y}=threshold,p=door.pos;
      const actor=s.actor=spawnGhostActor();
      actor.grp.position.set(p.x+.4*nx,y,p.z+.4*nz);
      actor.grp.rotation.y=Math.atan2(-nx,-nz);
      const reach=playClip('KnockBurstIn',.47,0,false);
      // Leave the opening empty for a beat after the leaf clears the frame.
      actor.grp.visible=!burst;
      const rim=new THREE.PointLight(0xa3bcca,burst?0:.78,2.24,2);
      rim.position.set(p.x-.47*nx-.41*nz,y+1.94,p.z-.47*nz+.41*nx);
      cueLight(s,rim);
      s.dur=1.21;
      s.tick=dt=>{
        if(!openThreshold(door)||Math.hypot(p.x-local.x,p.z-local.z)<.82||
           (p.x-local.x)*nx+(p.z-local.z)*nz<=0){
          s.dur=0;return;
        }
        actor.mix?.update(dt);
        if(!s.step&&s.t>=.26){
          s.step=1;
          if(facing(door)<.68||Math.abs(local.pitch)>.6||!thresholdVisible(door)){s.dur=0;return;}
          actor.grp.visible=true;
          if(reach)reach.timeScale=burst?2.12:1.72;
          playSfx('scareHit',{pos:p,sliceDur:.57,vol:.79,pitch:.88,useStart:true});
          playSfx(burst?'ghostScream':'deathBreath',{pos:p,vol:burst?.69:.47,sliceDur:.62,useStart:true});
          local.camShake=Math.max(local.camShake||0,.41);
        }
        const t=THREE.MathUtils.smoothstep(s.t,.26,.52);
        // The skinned hands already travel about 65 cm. Keep feet planted.
        rim.intensity=actor.grp.visible?1.14+1.65*t:0;
        if(s.t>.67&&s.step===1){
          s.step=2;actor.grp.visible=false;rim.intensity=0;
          playSfx('ghostSteps',{vol:.28,sliceDur:.29,pitch:.78,pos:p});
        }
      };
    }
    else if (kind === 'foyerLeftPeek') {
      // 0. Signature first-entry cutscene at open LEFT foyer door (living_door: x=-2.6, z=-3.13..-1.87)!
      foyerPeekDone = true;
      window.__GHOST_ARBITER = 'foyerPeek';
      const door = (worldState.doors || []).find(d => d && d.pos && Math.abs(d.pos.x + 2.6) < 0.35 && Math.abs(d.pos.z + 2.5) < 0.35 && (d.pos.y || 0) < 1.5);
      if (door && !door.open) { door.open = true; door.swing = -1; door.targetAngle = 1.32; door.collider.active = false; }
      const actor = spawnGhostActor(false);
      // The animation origin is the foreground edge of the left jamb.
      // The fingers and wrist are already posed around it in Blender.
      const jambX=-2.50, jambZ=-1.90;
      actor.grp.position.set(jambX,0,jambZ);
      actor.grp.rotation.y=Math.PI/2;
      const peek=playClip('FoyerLeftPeek',0,0,false);
      s.actor=actor;
      // Keep the key high and off axis. Its spill lights the jamb before
      // the fingers emerge and falls away as she crosses the doorway.
      const rimL=new THREE.PointLight(0xc6dfdb,0,2.23,2);
      rimL.position.set(-2.08,1.94,-2.48);
      cueLight(s,rimL);
      // Contact frames in the source action, counted from Blender frame 1.
      const catches=[10,12,14,17,76,78,81,84];
      const pitches=[1.04,.94,1.11,.88], levels=[.21,.18,.23,.16];
      const wood=audio?.createSpatialEmitter?.({x:jambX,y:1.31,z:jambZ},
        {refDist:1,rolloff:1.65,maxDist:12,reverb:.24,cleanupMs:5800});
      let nextNail=0;
      s.dur=5.45;
      s.tick=()=>{
        if(door&&!door.open){s.dur=0;return;}
        const t=s.t, ease=THREE.MathUtils.smoothstep;
        // Keep the authored contact and head turn at real speed. Brake
        // the last three frames as the body overtakes the released hands.
        // The exported strip starts at 1/24 and ends at frame 100.
        const brake=Math.min(.25,Math.max(0,t-4));
        const frame=Math.min(4,t)+brake*(1-2*brake);
        if(peek){peek.time=Math.min(frame+1/24,peek.getClip().duration);actor.mix.update(0);}
        // Step across only as the claws clear the wood. Let the vertical
        // weight transfer and torso turn trail the step by different beats.
        const cross=ease(t,3.86,4.09);
        const hit=ease(t,3.91,4.15);
        const recoil=ease(t,4.13,4.71);
        const retreat=ease(t,4.32,5.17);
        const turn=ease(t,4.25,4.96);
        const reach=Math.min(.65,Math.max(0,local.x-jambX-.5));
        actor.grp.position.x=jambX+reach*hit*(1-recoil)-.82*retreat;
        actor.grp.position.y=.047*ease(t,4.01,4.22)-.07*recoil-.16*retreat;
        actor.grp.position.z=jambZ-.272*cross+.051*recoil+.68*ease(t,4.53,5.2);
        actor.grp.rotation.y=Math.PI/2+.12*cross-.16*recoil-.87*turn;
        actor.grp.visible=t<5.18;
        if(!s.c1&&t>=.36){s.c1=true;playSfx('nailScrape',{vol:.14,sliceDur:.34,pitch:.89,dest:wood});}
        while(nextNail<catches.length && t*24+1.00001>=catches[nextNail]){
          const i=nextNail%4;
          playSfx('talonTick',{vol:levels[i]*(nextNail<4?1:.54),dest:wood,
            pitch:pitches[i],pitchJitter:.012,useStart:true,fadeIn:.001,fadeOut:.021});
          nextNail++;
        }
        if(!s.c2&&t>=1.22){s.c2=true;playSfx('deathBreath',{vol:.43,sliceDur:1.18,pos:{x:-2.75,y:1.56,z:-2.08}});}
        if(!s.rasp&&t>=2.31){s.rasp=true;playSfx('ghostGrowl',{vol:.32,sliceDur:1.24,pitch:.83,pos:{x:-2.66,y:1.54,z:-2.1}});}
        if(!s.c3&&t>=3.92){
          s.c3=true;
          local.camShake=Math.max(local.camShake||0,.72);
          local.sanity=Math.max(0,(local.sanity??100)-8);
          playSfx('ghostScream',{vol:.90,pitch:.94,pos:{x:-2.26,y:1.58,z:-2.37}});
          playSfx('scareHit',{sliceDur:1.35,vol:.85,pitch:.9});
          setOverlay('rgba(16,24,26,0.42)',.45,30);
        }
        if(t>=4.17&&!s.released){s.released=true;setOverlay('#000',0,170);}
        if(!s.c4&&t>=4.56){
          s.c4=true;
          playSfx('doorCreak',{vol:.45,pitch:.78,sliceDur:.8,pos:{x:-2.6,y:1.2,z:-2.5}});
        }
        const spill=ease(t,3.87,4.16)*(1-ease(t,4.18,4.86));
        const opening=ease(t,1.42,2.81),dip=ease(t,2.85,3.01)*(1-ease(t,3.015,3.21));
        const pulse=(.14*dip+.014*Math.sin(t*9.31)+.007*Math.sin(t*16.3))*(api.scareMotion?.()??1);
        rimL.position.x=-2.34+.29*opening+.81*reach*spill;
        rimL.position.z=-2.64+.15*opening-.27*spill;
        rimL.position.y=1.79+.22*opening-.23*spill;
        rimL.intensity=(1.08+2.63*opening-.48*spill)*(1-pulse)
          *ease(t,0,.33)*(1-ease(t,4.32,5.1));
      };
    }

    else if (kind === 'redWindow') {
      // 1. Red window slam — plays Blender WindowSlam clip (impact frame 9 = 0.375s -> audio slam!)
      const wy = local.floorY >= 2.0 ? 4.65 : 1.72;
      const wz = -13.48;
      const wx = 0.0;
      const paneMat = new THREE.MeshBasicMaterial({ color: 0xff1616, transparent: true, opacity: 0.90, side: THREE.DoubleSide, depthWrite: false });
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.48), paneMat);
      pane.position.set(wx, wy, wz);
      scene.add(pane); s.meshes.push(pane);
      const rLight = new THREE.PointLight(0xff1818, 4.4, 14, 1.6);
      rLight.position.set(wx, wy, wz + 0.90);
      cueLight(s, rLight);
      const actor = spawnGhostActor(false);
      actor.grp.position.set(wx, wy - 1.15, wz + 0.22);
      actor.grp.rotation.y = 0;
      playClip('WindowSlam', 0.0, 1.0, false);
      alignHeadToY(actor.grp, wy + 0.36);
      s.actor = actor;
      s.dur = 2.05;
      s.slammed = false;
      setOverlay('radial-gradient(circle, rgba(255,0,0,0.06) 0%, rgba(110,0,0,0.40) 100%)', 0.72, 60);
      playSfx('tensionDrone', { vol: 0.34, sliceDur: 1.9 });
      // The glass impact is the cue.
      s.tick = dt => {
        if (s.actor && s.actor.mix) s.actor.mix.update(dt);
        if (!s.slammed && s.t >= 0.36) {
          s.slammed = true;
          playSfx('impactCrash', { vol: 0.95, pitch: 0.74, pos: pane.position });
          playSfx('glassShatter', { vol: 0.62, pitch: 0.92, pos: pane.position });
          playSfx('scareHit', { sliceDur: 1.4, vol: 0.86, pitch: 0.85 });
          local.camShake = Math.max(local.camShake || 0, 0.82);
          local.sanity = Math.max(0, (local.sanity || 100) - 8);
        }
        const flicker = Math.sin(s.t * 38) > -0.22 ? 1.0 : 0.18;
        paneMat.opacity = (s.t < 1.15 ? 0.90 : Math.max(0, (2.05 - s.t) / 0.90)) * flicker;
        rLight.intensity = 4.6 * paneMat.opacity;
        if (s.t > 1.2) setOverlay('radial-gradient(circle, rgba(255,0,0,0) 0%, rgba(80,0,0,0.32) 100%)', Math.max(0, (2.05 - s.t) / 0.85) * 0.45, 80);
      };
    }

    else if (kind === 'sconceBlackout') {
      // 2. Single dim sconce in dark hall -> snaps out on turn-away/return with DoorPeekGrab peek flash!
      const savedLights = [];
      for (const [, rl] of (worldState.roomLights || new Map()).entries()) {
        if (rl && rl.on) { savedLights.push([rl, rl.on]); rl.on = false; if (rl.light) rl.light.intensity = 0; }
      }
      const wallX = local.x >= 0 ? -2.32 : 2.32;
      const sx = wallX, sy = local.floorY + 1.95, sz = local.z - 2.6;
      const sLight = new THREE.PointLight(0xffb464, 2.0, 6.8, 2.1);
      sLight.position.set(sx + (sx < 0 ? 0.25 : -0.25), sy, sz);
      cueLight(s, sLight);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd599 }));
      bulb.position.copy(sLight.position); scene.add(bulb); s.meshes.push(bulb);
      const actor = spawnGhostActor(false);
      actor.grp.visible = false;
      s.actor = actor;
      s.dur = 6.2;
      s.lookedAway = false;
      s.baseYaw = local.yaw;
      playSfx('lightSwitch', { vol: 0.72, pitch: 0.88, pos: sLight.position });
      playSfx('deathBreath', { vol: 0.40, sliceDur: 2.6 });
      s.cleanup = () => { savedLights.forEach(([rl, was]) => { rl.on = was; }); };
      s.tick = dt => {
        if (s.step === 0) {
          sLight.intensity = 1.7 + Math.sin(s.t * 17) * 0.30;
          const dyaw = Math.abs(Math.atan2(Math.sin(local.yaw - s.baseYaw), Math.cos(local.yaw - s.baseYaw)));
          if (dyaw > 0.42) s.lookedAway = true;
          if ((s.lookedAway && dyaw < 0.25) || s.t > 3.6) {
            s.step = 1; s.snapT = s.t;
            sLight.intensity = 0; bulb.visible = false;
            playSfx('lightSwitch', { vol: 0.88, pitch: 0.65 });
            playSfx('scareHit', { sliceDur: 1.0, vol: 0.80, pitch: 1.02 });
            if (s.actor) {
              const fx = -Math.sin(local.yaw), fz = -Math.cos(local.yaw);
              s.actor.grp.position.set(camera.position.x + fx * 1.15, local.floorY, camera.position.z + fz * 1.15);
              s.actor.grp.rotation.y = Math.atan2(camera.position.x - s.actor.grp.position.x, camera.position.z - s.actor.grp.position.z);
              playClip('DoorPeekGrab', 2.42, 1.0, false);
              alignHeadToY(s.actor.grp, camera.position.y - 0.04);
              s.actor.grp.visible = true;
            }
            local.camShake = Math.max(local.camShake || 0, 0.56);
            setOverlay('#000', 0.96, 30);
          }
        } else {
          if (s.actor && s.actor.mix) s.actor.mix.update(dt);
          if (s.t - s.snapT > 0.38 && s.step === 1) {
            s.step = 2;
            if (s.actor) s.actor.grp.visible = false;
            setOverlay('#000', 0, 260);
            s.dur = Math.min(s.dur, s.t + 0.5);
          }
        }
      };
    }

    else if (kind === 'paleFaceTurn') {
      // 3. Monochrome dark-wet close-up face 0.55m ahead — DEAD-CENTER via headBone!
      // Plays HeadSlowTurnLunge (2 micro-steps slow turn -> freeze -> explosive jaw drop on turn-away!).
      const actor = spawnGhostActor(true);
      const px = camera.position.x + fwdX * 0.58;
      const pz = camera.position.z + fwdZ * 0.58;
      actor.grp.position.set(px, camera.position.y - 1.255, pz);
      actor.grp.rotation.y = Math.atan2(camera.position.x - px, camera.position.z - pz);
      playClip('HeadSlowTurnLunge', 0.0, 1.0, false);
      alignHeadToY(actor.grp, camera.position.y - 0.03);
      s.actor = actor;
      // Hide door/prompt badge while face fills the screen
      const ip = document.getElementById('interact-prompt');
      if (ip) { ip.style.visibility = 'hidden'; ip.dataset.hdHid = '1'; }
      // Tight neutral directional side-key light (NO blue/white emissive bleach on the mesh!)
      const keyL = new THREE.PointLight(0xeae6e0, 2.2, 2.4, 2.0);
      keyL.position.set(camera.position.x + fwdX * 0.12 - fwdZ * 0.28, camera.position.y + 0.18, camera.position.z + fwdZ * 0.12 + fwdX * 0.28);
      cueLight(s, keyL);
      s.baseYaw = local.yaw;
      s.dur = 3.2;
      setOverlay('rgba(0,0,0,0.45)', 0.50, 180);
      playSfx('deathBreath', { vol: 0.72, sliceDur: 2.2 });
      s.tick = dt => {
        if (s.actor && s.actor.mix) s.actor.mix.update(dt);
        if (s.step === 0) {
          alignHeadToY(actor.grp, camera.position.y - 0.03);
          const dyaw = Math.abs(Math.atan2(Math.sin(local.yaw - s.baseYaw), Math.cos(local.yaw - s.baseYaw)));
          if (dyaw > 0.30 || s.t >= 2.08) {
            s.step = 1; s.lungT = s.t;
            playClip('HeadSlowTurnLunge', 2.08, 1.15, false);
            local.camShake = Math.max(local.camShake || 0, 0.90);
            local.sanity = Math.max(0, (local.sanity || 100) - 12);
            playSfx('ghostScream', { vol: 0.92, pitch: 0.96 });
            playSfx('scareHit', { sliceDur: 1.2, vol: 0.88, pitch: 1.12 });
            setOverlay('rgba(20,18,18,0.55)', 0.65, 25);
          }
        } else {
          const lp = Math.min(1, (s.t - s.lungT) / 0.22);
          const fx = -Math.sin(local.yaw), fz = -Math.cos(local.yaw);
          actor.grp.position.x = camera.position.x + fx * (0.56 - lp * 0.22);
          actor.grp.position.z = camera.position.z + fz * (0.56 - lp * 0.22);
          actor.grp.rotation.y = Math.atan2(camera.position.x - actor.grp.position.x, camera.position.z - actor.grp.position.z);
          alignHeadToY(actor.grp, camera.position.y - 0.02);
          if (s.t - s.lungT > 0.26) setOverlay('#000', Math.max(0, 1 - (s.t - s.lungT - 0.26) / 0.55) * 0.72, 80);
          if (s.t - s.lungT > 0.76) s.dur = s.t;
        }
      };
    }

    else if (kind === 'redRoomLock') {
      // 4. Crimson room flood + nearest door slams shut and locks briefly (3.0s)!
      const door = findNearestDoor(9.0, false);
      if (door) {
        s.door = door;
        s.wasLocked = !!door.locked;
        door.open = false; door.targetAngle = 0; door.locked = true;
        playSfx('doorSlam', { vol: 0.95, pitch: 0.85, pos: door.pos });
      } else {
        playSfx('doorSlam', { vol: 0.90, pitch: 0.76 });
      }
      playSfx('breakerBoom', { vol: 0.75, pitch: 0.72 });
      playSfx('tensionDrone', { vol: 0.42, sliceDur: 3.1 });
      const rl = new THREE.PointLight(0xff1018, 4.0, 13, 1.55);
      rl.position.set(local.x, local.floorY + 2.35, local.z);
      cueLight(s, rl);
      s.dur = 3.0;
      local.camShake = Math.max(local.camShake || 0, 0.58);
      local.sanity = Math.max(0, (local.sanity || 100) - 9);
      setOverlay('radial-gradient(circle, rgba(160,0,10,0.08) 0%, rgba(150,0,0,0.52) 100%)', 0.82, 140);
      s.cleanup = () => { if (s.door) s.door.locked = s.wasLocked; };
      s.tick = () => {
        rl.position.set(local.x, local.floorY + 2.35, local.z);
        const pulse = 0.65 + 0.35 * Math.sin(s.t * 11.5);
        rl.intensity = 4.0 * pulse * Math.min(1, (s.dur - s.t) / 0.6);
        setOverlay('radial-gradient(circle, rgba(160,0,10,0.08) 0%, rgba(150,0,0,0.52) 100%)', 0.72 * pulse * Math.min(1, (s.dur - s.t) / 0.6), 40);
      };
    }

    else if (kind === 'corridorSprint') {
      // 5. Real hunched sprint clip down corridor — raycast stops before any closed door or wall!
      let distStart = 6.2;
      if (isSegmentBlocked) {
        for (let d = 2.0; d <= 6.2; d += 0.35) {
          if (isSegmentBlocked(camera.position.x, camera.position.z, camera.position.x + fwdX * d, camera.position.z + fwdZ * d, 'sight', local.floorY)) {
            distStart = Math.max(1.8, d - 0.55);
            break;
          }
        }
      }
      const actor = spawnGhostActor(false);
      const sx = camera.position.x + fwdX * distStart;
      const sz = camera.position.z + fwdZ * distStart;
      actor.grp.position.set(sx, local.floorY, sz);
      actor.grp.rotation.y = Math.atan2(camera.position.x - sx, camera.position.z - sz);
      playClip('CorridorSprintGrab', 0.0, 1.35, false);
      // Subtle cold corridor backlight following her silhouette so she reads clearly in dark hallways
      const rim = new THREE.PointLight(0xd8d8dc, 1.9, 6.5, 1.8);
      rim.position.set(sx, local.floorY + 1.55, sz - fwdZ * 0.45);
      cueLight(s, rim);
      s.actor = actor;
      s.startX = sx; s.startZ = sz;
      s.dur = 1.25;
      playSfx('ghostGrowl', { vol: 0.78, pitch: 0.85, pos: actor.grp.position });
      s.tick = dt => {
        if (s.actor && s.actor.mix) s.actor.mix.update(dt);
        if (s.t < 0.72) {
          const u = s.t / 0.72;
          const ease = u * u;
          const tx = camera.position.x + fwdX * 0.42, tz = camera.position.z + fwdZ * 0.42;
          actor.grp.position.x = s.startX + (tx - s.startX) * ease;
          actor.grp.position.z = s.startZ + (tz - s.startZ) * ease;
          actor.grp.rotation.y = Math.atan2(camera.position.x - actor.grp.position.x, camera.position.z - actor.grp.position.z);
          rim.position.set(actor.grp.position.x, local.floorY + 1.55, actor.grp.position.z);
        } else if (s.step === 0) {
          s.step = 1;
          actor.grp.visible = false;
          setOverlay('#000', 1.0, 0);
          local.camShake = Math.max(local.camShake || 0, 0.90);
          local.sanity = Math.max(0, (local.sanity || 100) - 10);
          playSfx('scareHit', { sliceDur: 1.2, vol: 0.95, pitch: 0.82 });
          playSfx('impactCrash', { vol: 0.85, pitch: 0.65 });
        } else if (s.t > 1.02) {
          setOverlay('#000', 0, 180);
        }
      };
    }

    else if (kind === 'phoneRingTurn') {
      // 6. Sharp rotary telephone ring strictly 3D behind player -> turn around -> HeadSlowTurnLunge attack dead-center!
      const rx = camera.position.x - fwdX * 2.6;
      const rz = camera.position.z - fwdZ * 2.6;
      s.ringPos = new THREE.Vector3(rx, camera.position.y - 0.1, rz);
      s.dur = 9.0;
      phoneRingStop = playSfx('phoneRing', { vol: 0.90, sliceDur: 5.5, pitch: 0.94, pos: s.ringPos });
      s.tick = dt => {
        if (s.step === 0) {
          const cx = -Math.sin(local.yaw), cz = -Math.cos(local.yaw);
          const dx = s.ringPos.x - camera.position.x, dz = s.ringPos.z - camera.position.z;
          const len = Math.max(0.01, Math.hypot(dx, dz));
          const dot = (dx / len) * cx + (dz / len) * cz;
          if(s.t>6.5){s.dur=s.t;return;}
          if (dot > 0.7) {
            s.step = 1; s.scareT = s.t;
            if (phoneRingStop) { try { phoneRingStop.stop && phoneRingStop.stop(); } catch (_) {} phoneRingStop = null; }
            const actor = spawnGhostActor(true);
            actor.grp.position.set(camera.position.x + cx * 0.56, camera.position.y - 1.255, camera.position.z + cz * 0.56);
            actor.grp.rotation.y = Math.atan2(camera.position.x - actor.grp.position.x, camera.position.z - actor.grp.position.z);
            playClip('HeadSlowTurnLunge', 2.15, 1.2, false);
            alignHeadToY(actor.grp, camera.position.y - 0.03);
            s.actor = actor;
            const fl = new THREE.PointLight(0xeae2dc, 2.5, 2.6, 2.0);
            fl.position.set(camera.position.x + cx * 0.18, camera.position.y + 0.12, camera.position.z + cz * 0.18);
            cueLight(s, fl);
            local.camShake = Math.max(local.camShake || 0, 0.90);
            local.sanity = Math.max(0, (local.sanity || 100) - 11);
            playSfx('ghostScream', { vol: 0.95, pitch: 1.02 });
            playSfx('scareHit', { sliceDur: 1.3, vol: 0.90, pitch: 0.95 });
            setOverlay('rgba(20,16,16,0.45)', 0.55, 25);
          }
        } else {
          if (s.actor && s.actor.mix) s.actor.mix.update(dt);
          if (s.actor) alignHeadToY(s.actor.grp, camera.position.y - 0.02);
          if (s.t - s.scareT > 0.16) setOverlay('#000', 0, 140);
          if (s.t - s.scareT > 0.68) s.dur = s.t;
        }
      };
    }

    active = s;
    lastKind = kind;
    quietFor=kind==='foyerLeftPeek'?15:31;
    autoCd=Math.max(autoCd,kind==='foyerLeftPeek'?40:47);
  }

  function trigger(kind, syncNet = true) {
    // Doorway events require a verified spatial context on this client.
    if (!KINDS.includes(kind)) return false;
    if (syncNet && emitAction) {
      emitAction({ t: 'horrorDirectorScare', kind });
    } else {
      startScare(kind);
    }
    return true;
  }

  function animateMouth() {
    if (!active.actor || !activeAction || !scareFace) return;
    const t = activeAction.time, ramp = THREE.MathUtils.smoothstep;
    let jaw = 0;
    switch (activeAction.getClip().name) {
      case 'FoyerLeftPeek': {
        const u=active.t;
        // Match the staged breath, catch and attack to the Blender take.
        jaw=(.016*ramp(u,.96,1.36)+.109*ramp(u,1.36,1.94)+.86*ramp(u,1.94,2.575)
          -.055*ramp(u,2.575,3.07)-.2*ramp(u,3.07,3.45)
          +.27*ramp(u,3.45,3.90))*(1-ramp(u,4.28,5.03));
        break;
      }
      case 'KnockBurstIn': jaw = active.kind==='doorKnockSlam' ? ramp(active.t,.26,.42) : .12; break;
      case 'WindowSlam': jaw = ramp(t,.23,.38); break;
      case 'DoorPeekGrab': jaw = ramp(t,2.42,2.57); break;
      case 'HeadSlowTurnLunge': jaw = ramp(t,2.06,2.23); break;
      case 'CorridorSprintGrab': jaw = ramp(active.t,.29,.58); break;
      case 'ScreamAttack': jaw = ramp(t,0,.12); break;
    }
    scareFace.set(jaw);
  }

  function tick(dt) {
    ensureGhostProto();
    if (warming) finishWarmup();
    else if (!warmed && !match.ended && !api.impala?.seated) warmGhost();
    if (active) {
      if(match.ended||match.banished||match.huntActive||!local.alive||
         (active.doorway && api.suspended?.())){clearActive();return;}
      if (active.spare?.intensity > 0) restoreSpare(active);
      active.t += dt;
      scareInertia?.restore();
      if (active.tick) active.tick(dt);
      const group=active.actor?.grp;
      if(group?.visible)scareInertia?.apply(group,dt,active.t*1000);
      else scareInertia?.reset();
      animateMouth();
      if (active.t >= active.dur) clearActive();
      return;
    }
    if (!match.started||match.ended||match.banished||match.huntActive||match.ghostVisible||
        api.impala?.seated||!local.alive||api.suspended?.()){
      watched=null;return;
    }
    // Respect single-ghost mutex: NEVER fire while haunt.js or portrait owns the girl!
    if ((api.hauntBusy && api.hauntBusy()) || (worldState._scaryPortrait && worldState._scaryPortrait.active) || window.__GHOST_ARBITER) {watched=null;return;}
    const rm = getRoomAt ? getRoomAt(local.x, local.z, local.floorY) : null;
    if (!rm || !rm.inside||!scareGhostScene){watched=null;return;}
    // Step 1: Close front door behind player once they step inside foyer; ONLY AFTER it shuts do we arm foyerLeftPeek!
    if (!foyerPeekDone && Math.abs(local.floorY)<.32 && local.x > -2.35 && local.x < 2.35 && local.z < -0.25 && local.z > -5.35) {
      if (!foyerDoorClosed) {
        if (local.z < -1.05) {
          const fd = (worldState.doors || []).find(d => d && d.isFront);
          if (fd && fd.open) {
            fd.open = false;
            fd.targetAngle = 0;
            playSfx('doorSlam', { vol: 0.88, pitch: 0.84, pos: fd.pos });
            local.camShake = Math.max(local.camShake || 0, 0.32);
          }
          foyerDoorClosed = true;
          foyerArmDelay = 0.48;
        }
        return;
      }
      if (foyerArmDelay > 0) { foyerArmDelay -= dt; return; }
      const fdCheck = (worldState.doors || []).find(d => d && d.isFront);
      if (fdCheck && Math.abs(fdCheck.angle) > 0.12) return;
      const cx = -Math.sin(local.yaw), cz = -Math.cos(local.yaw);
      const dx = -2.60 - local.x, dz = -2.50 - local.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const dot = (dx / len) * cx + (dz / len) * cz;
      // Don't waste this encounter behind the staircase railing.
      const acrossStair=local.x>-1.25 && local.z<=-2.35;
      if (!acrossStair && dot > Math.cos(.8*Math.atan(camera.aspect*Math.tan(camera.fov*Math.PI/360))) &&
          Math.abs(local.pitch)<.61 && len > .85 && len < 4.8) {
        trigger('foyerLeftPeek', true);
        return;
      }
    }
    if(observeDoors(dt))return;
    if(watched?.heard)return;
    autoCd -= dt;
    if (autoCd <= 0) {
      autoCd = 62 + Math.random() * 33;
      const pool = AUTO_POOL.filter(k => k !== lastKind);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      trigger(pick, true);
    }
  }

  // Sample the posed rig after the depth pass. Project this and the prior
  // position through the *same* camera, so camera motion isn't counted twice.
  const lastFace=new THREE.Vector3(),faceNow=new THREE.Vector3(),prior=new THREE.Vector3();
  const doorLens={x:0,y:0,vx:0,vy:0,depth:1,amount:0};
  let lastPeek=null,lastSample=0;
  function focusAtDoor(){
    const s=active;
    if(s?.kind!=='foyerLeftPeek'||!s.actor?.grp.visible||!scareHeadBone){
      lastPeek=null;
      return null;
    }
    const ease=THREE.MathUtils.smoothstep, t=s.t;
    faceNow.setFromMatrixPosition(scareHeadBone.matrixWorld);
    faceNow.y+=.085;
    const dt=t-lastSample;
    prior.copy(lastPeek===s&&dt>0&&dt<.12?lastFace:faceNow).project(camera);
    lastSample=t;
    lastFace.copy(faceNow);
    lastPeek=s;
    const depth=-faceNow.applyMatrix4(camera.matrixWorldInverse).z;
    if(depth<.3)return null;
    faceNow.applyMatrix4(camera.projectionMatrix);
    const visible=1-ease(Math.max(Math.abs(faceNow.x),Math.abs(faceNow.y)),.76,1.03);
    const amount=visible*ease(t,0,.42)*(1-ease(t,4.26,5.02))*(api.scareMotion?.()??1);
    if(amount<.001)return null;
    const view=camera.matrixWorldInverse.elements;
    const jamb=2.50*view[2]-1.38*view[6]+1.90*view[10]-view[14];
    doorLens.depth=Math.max(.58,jamb+(depth-jamb)*ease(t,1.35,2.49));
    doorLens.x=.5+.5*faceNow.x;
    doorLens.y=.5+.5*faceNow.y;
    const shutter=.003/Math.max(dt,.01);
    doorLens.vx=THREE.MathUtils.clamp((faceNow.x-prior.x)*shutter,-.003,.003);
    doorLens.vy=THREE.MathUtils.clamp((faceNow.y-prior.y)*shutter,-.005,.005);
    doorLens.amount=amount;
    return doorLens;
  }

  const inst = {
    focusAtDoor,
    KINDS,
    CLIPS: Object.keys(scareActions),
    trigger,
    startLocal: startScare,
    prepare: ensureGhostProto,
    tick,
    clear: clearActive,
    resetPeek() {
      foyerPeekDone=false;foyerDoorClosed=false;foyerArmDelay=0;
      watched=null;returned=false;knocked=false;quietFor=16;nextCheck=0;autoCd=32;lastKind='';
    },
    get activeKind() { return active ? active.kind : null; },
    get ghostReady() { return !!scareGhostScene; },
    get clipNames() { return Object.keys(scareActions); }
  };
  window.__HORROR_DIR = inst;
  return inst;
};
