'use strict';
// Only physical changes use the match channel. Visions never enter the AI, collision or evidence lists.
function createHaunting(api){
  const {$,local:l,match:m,net,worldState:w,scene,camera:cam,audio,mirrors,scares,canStandAt,isPlayerHidden,
    isSegmentBlocked,getRoomAt,randPick:pick,randRange:range,clamp,emitAction,broadcastWorldEvent:broadcast,models,tex}=api;
  const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
  const toward=(d,side=0)=>vec(l.x-Math.sin(l.yaw)*d+Math.cos(l.yaw)*side,l.floorY,l.z-Math.cos(l.yaw)*d-Math.sin(l.yaw)*side);
  const dist=o=>Math.hypot(o.x-l.x,o.z-l.z);
  const unit=x=>clamp(x,0,1);
  const noise=(key,pos,volume=.42,pitch=.88,duration=1,delay=0)=>{
    if(!audio.ctx)return;
    const dest=audio.createSpatialEmitter(pos,{refDist:1.4,maxDist:20,reverb:.62,cleanupMs:(duration+delay+.8)*1000});
    if(!audio.playSample(key,{dest,vol:volume,pitch,sliceDur:duration,delay,fadeOut:.14})){
      // Keep footsteps, knocks, breathing and scratches spatial even when remote audio is offline.
      if(['childCry','childLaugh','womanLaugh','breakerBoom'].includes(key))return;
      const breath=key==='breathHuman',scratch=key==='nailScrape',creak=key==='doorCreak';
      const ctx=audio.ctx,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
      const at=ctx.currentTime+delay,span=breath||scratch||creak?duration:Math.min(.32,duration);
      source.buffer=audio.noiseBuf;source.loop=true;source.playbackRate.value=pitch;
      filter.type='bandpass';filter.Q.value=breath?1.1:creak?11:scratch?5:1.9;
      filter.frequency.setValueAtTime((breath?1780:scratch?3060:creak?455:key==='doorKnob'?510:220)*pitch,at);
      filter.frequency.exponentialRampToValueAtTime(breath?530:scratch?990:creak?165:62,at+span);
      env.gain.setValueAtTime(.0001,at);
      env.gain.exponentialRampToValueAtTime(volume*(breath?.34:scratch?.39:1.65),at+(breath?.32:scratch?.08:.024)*span);
      env.gain.exponentialRampToValueAtTime(.0001,at+span);
      source.connect(filter);filter.connect(env);env.connect(dest);source.start(at);source.stop(at+span);
    }
  };
  const behind=()=>{const p=toward(-.16,.19);p.y=l.y;noise('breathHuman',p,.46,.7,1.9);};
  const step=(p,i)=>noise('ghostSteps',p,.4+i*.06,.67+i*.04,.45);
  const asset=k=>w.glbProps.filter(o=>o.userData.asset===k||k==='fadedFrontierPainting'&&o.userData.asset==='ex_portrait');
  const stage={};
  let active=false,time=0,pause=0,quietEnd=0,echo='',echoAt=0,sceneId=0,grabbing=null,leaning=0;
  let event=null,actor=null,windowSeen=false,eye=null,bed=null,glass=null,house={},mirrorTime=0,lastGlass=null;
  let alone=0,crowd=0,dark=0,turns=0,lastYaw=0,trail=0,arrival=0,roomId='',prior='',houseTime=0,watch=0,hidden=0;
  const effects=[],spots=[],curtains=[],prints=[],bedspots=[
    {room:'kids_room',x:7.18,z:-2.55,dx:-1,dz:0},
    {room:'master_bed',x:-7.68,z:-3.36,dx:0,dz:-1},
    {room:'guest_bed',x:-4.9,z:-10.87,dx:1,dz:0}
  ];
  function end(){
    active=false;api.kit.stopVoice();sceneId++;echo='';grabbing=null;
    interrupt();stage.props?.root.removeFromParent();stage.props=null;document.body.classList.remove('field-injury','night-sleep');
    if(stage.rainSound){try{stage.rainSound.stop();}catch{}stage.rainSound=null;}
    if(stage.dust)cam.remove(stage.dust);
    if(actor)actor.root.removeFromParent();
    for(const e of effects){e.obj.removeFromParent();if(e.dispose)e.dispose();}
    effects.length=0;
    if(eye)eye.visible=false;
    if(audio.master&&audio.ctx){audio.master.gain.cancelScheduledValues(audio.ctx.currentTime);audio.master.gain.value=api.volume();}
    document.body.classList.remove('haunt-blink');
    if(window.speechSynthesis)speechSynthesis.cancel();
    event=actor=glass=null;
  }
  function begin(){
    end();active=api.mansion();if(!active)return;
    api.kit.loadVoices();
    const token=sceneId;
    time=quietEnd=alone=crowd=dark=turns=lastYaw=trail=watch=hidden=mirrorTime=arrival=0;
    pause=6;houseTime=14;windowSeen=false;house={};prior=roomId='';bed=lastGlass=null;
    spots.length=prints.length=curtains.length=0;
    stage.steps=null;stage.cryNode=null;stage.startle=false;stage.nextPhrase=0;stage.warned=false;stage.visits=new Set();stage.previousRooms=new Map();stage.spread=45;stage.mirrorNext=0;stage.storm=range(15,29);stage.flash=0;stage.feed=0;stage.sawHouse=false;
    initWeather();initProps();
    Object.assign(stage,{inside:0,rooms:new Set(),encounter:false,oddity:false,lastPeak:'',bedDone:false,story:'bed',usedBedroom:null,peakAt:range(120,180),
      stagger:0,breath:0,wounded:false,hit:false,nextGasp:0,teamTime:0,teamRooms:new Set(),nextDoor:0,props:null,doorPass:new Map(),nextSoft:range(10,19),softCount:0});
    PresenceMotion.bedside().then(g=>{if(token===sceneId){stage.props=g;scene.add(g.root);}}).catch(err=>console.warn('Bedside',err));
    const url=api.ghostRig.getDesiredVariantUrl();
    api.ghostRig.preloadMeshyGLB(url).then(async buf=>{
      if(!buf||token!==sceneId)return;
      const gltf=await new THREE.GLTFLoader().parseAsync(buf.slice(0),'./');await PresenceMotion.bind(gltf);
      if(token!==sceneId)return;
      const root=new THREE.Group(),body=gltf.scene,skin=body.getObjectByProperty('isSkinnedMesh',true);
      if(!skin)return;
      const bones={};for(const b of skin.skeleton.bones)bones[b.name.replace(/^mixamorig/,'')]=b;
      body.traverse(o=>{if(!o.isMesh)return;o.visible=o.isSkinnedMesh;o.frustumCulled=false;
        o.material.transparent=true;o.material.roughness=.82;o.material.emissive.setHex(0x09090b);o.material.emissiveIntensity=.08;});
      root.visible=false;root.add(body);scene.add(root);
      skin.material.emissiveMap=skin.material.map;
      // Keep original photorealistic dark wet textures — only subtle neutral silhouette rim in pitch darkness.
      skin.material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
          float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
          outgoingLight += vec3(0.012, 0.013, 0.016) * rim * (0.18 + sqrt(diffuseColor.rgb));
          #include <output_fragment>
        `);
      };
      skin.material.needsUpdate=true;
      actor={root,body,bones,skin,hood:url.includes('void'),pose:PresenceMotion.sampler(gltf)};
    }).catch(e=>console.warn('Watcher unavailable',e));
  }
  function rest(){
    if(!active)return;
    quietEnd=time+range(45,90);pause=Math.max(pause,quietEnd);
    if(net.isHost)m.screamerEventCooldown=Math.max(m.screamerEventCooldown,quietEnd-time);
  }
  function remember(text){
    if(active&&net.micEnabled&&$('voice-repeat').checked){echo=text.split(/\s+/).slice(-6).join(' ').slice(0,75);echoAt=time;}
  }
  function whisper(radio=false){
    if(radio)audio.radioSquawk();
    const repeat=echo&&net.micEnabled&&$('voice-repeat').checked&&time-echoAt<65;
    const line=repeat?echo:radio?pick(['Иди сюда. Я нашёл его.','Я на втором этаже.','Обернись.']):net.myName+'…';
    if(repeat)echo='';
    noise(radio?'nailScrape':'breathHuman',toward(-.3,.18).setY(l.y),.29,.7,1.7);
    if(repeat || !api.kit.voice(radio?'radio':'whisper',toward(-.25,.19).setY(l.y)))api.speak(line,radio?.86:.63,radio?.58:.36);
  }
  // Sight-line placement is computed against the player's actual floor, including door state.
  function sight(p,eye=1.3){
    const target=p.clone();target.y+=eye;
    return cam.getWorldDirection(vec()).dot(target.sub(cam.position).normalize());
  }
  function clear(p){
    return Math.abs(api.floor(p.x,p.z,p.y)-p.y)<.11&&canStandAt(p.x,p.z,p.y)&&!isSegmentBlocked(l.x,l.z,p.x,p.z,'sight',p.y)&&getRoomAt(p.x,p.z,p.y).inside;
  }
  function ahead(close=false){
    for(const side of [0,.7,-.7,1.32,-1.32])for(const d of (close?[1.32,1.05,.85]:[7,5.6,4.4,3.2,2.35])){
      const p=toward(d,side);if(clear(p)&&pathClear(p))return p;
    }
    return null;
  }
  const ease=v=>{v=unit(v);return v*v*(3-2*v);};
  const direction=()=>cam.getWorldDirection(vec());
  function place(p,yaw,mode,opacity=1,e=event){
    if(!actor)return;
    const root=actor.root;
    if(window.__GHOST_ARBITER&&window.__GHOST_ARBITER!=='haunt'){root.visible=false;return;}
    const {body,skin,pose}=actor,t=e?.t||0;
    root.visible=opacity>.001;root.position.copy(p);root.rotation.set(0,yaw,0,'YXZ');
    body.position.set(0,0,0);
    const attack=['face','rush','burst'].includes(mode);
    skin.material.opacity=unit(opacity);
    skin.material.color.setHex(0xffffff);
    skin.material.emissive.setHex(attack?0x1a1616:0x0a0a0c);
    skin.material.emissiveIntensity=mode==='window'?.10:attack?.14:.08;
    if(mode==='seated'){
      pose('SeatTurn',e.react==null?.08*Math.sin(t*2)**2:t-e.react);
      body.position.set(0,e.seatHeight-.58,.09);
    }else if(['crawl','ceiling','table'].includes(mode)){
      pose('CeilingCrawl',t*.92,true);body.position.z=-.53;
      if(mode==='ceiling'){root.rotation.z=Math.PI;root.position.y+=p.y>2?2.75:3.04;}
    }else if(mode==='peek')pose(e.clip,t);
    else if(mode==='rush'){
      if(e.stride)pose('RushStart',e.stride.t);
      else pose('HuntRun',(t-e.react)*1.68,true);
    }
    else if(mode==='burst')pose('UnderBed',t-e.strike);
    else if(mode==='face')pose('ScreamAttack',.18+Math.max(0,t-e.strike));
    else if(mode==='sleep')pose('Overhead',t);
    else pose('Idle',time*.75,true);
    if(e?.mode===mode&&['stand','peek','seated','ceiling'].includes(mode)&&e.react!=null){
      const u=ease((t-e.react-(mode==='seated'?.55:0))/(mode==='seated'?.68:.31));
      const head=actor.bones.Head;
      const desired=new THREE.Quaternion().setFromEuler(new THREE.Euler(
        mode==='ceiling'?.31:mode==='seated'?-.19:0,lookAt(p),mode==='ceiling'?Math.PI:-.21,'YXZ'));
      const localAim=head.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desired);
      head.quaternion.slerp(localAim,(mode==='peek'?.56:mode==='ceiling'?.38:.84)*u);
    }
    if(mode==='window'){
      const retreat=ease((t-(e.react??Infinity))/.4);
      body.position.set(-.24*retreat,-.02-.25*retreat,-.68*retreat);
    }
    root.updateMatrixWorld(true);
  }
  function lookAt(p){return Math.atan2(l.x-p.x,l.z-p.z);}
  function spawn(mode,p,duration,extra={}){
    if(event||!p||['clone','extra'].includes(mode))return false;
    event={mode,p:p.clone(),t:0,duration,yaw:lookAt(p),phase:0,...extra};
    prior=mode;pause=time+duration+range(10,21);return true;
  }
  function interrupt(){
    if(event)stop();
    if(stage.stagger>0){stage.stagger=0;document.body.classList.remove('haunt-blink');}
    cancelCry();
    if(glass?.overlay)glass.overlay.visible=false;
    glass=null;mirrorTime=0;
  }
  function cancelCry(){
    if(stage.cryNode){stage.cryNode.gain.value=0;stage.cryNode=null;}
  }
  function stop(){
    if(event?.mode==='signal') blankSignal();
    if(event&&api.hands())api.hands().visible=!l.cctvOpen;
    if(stage.backlight){
      stage.backlight.visible=false;
      stage.backlight.material.opacity=0;
    }
    stage.upperWindow=null;
    if((event?.mode==='closet'||event?.mode==='wardrobe')&&event.door)event.door.pivot.rotation.y=event.door.angle*event.door.swing;
    if(event?.mode==='sleep'){
      if(!event.awake)api.kit.cancelLine();
      cam.position.set(l.x,l.y,l.z);cam.rotation.set(l.pitch,l.yaw,0,'YXZ');
    }
    if(event?.mode==='bed'&&stage.props){
      stage.props.withdraw();
      stage.props.root.visible=!!event.rolled;
      if(!api.rehearsal){
        // Interrupted before the ball comes out? Leave a later bedroom eligible.
        stage.bedDone=false;
        if(event.rolled){
          stage.usedBedroom=event.room;stage.story='sleep';
          if(!event.strike)rest();
        }
      }
    }
    event=null;if(actor)actor.root.visible=false;
    if(eye)eye.visible=false;
    document.body.classList.remove('haunt-blink','night-sleep');
  }
  function exposed(p){
    return !isSegmentBlocked(l.x,l.z,p.x,p.z,'sight',l.floorY);
  }
  function pathClear(p){
    if(!exposed(p)||dist(p)>7.8||Math.abs(l.floorY-p.y)>.16)return false;
    const n=Math.ceil(dist(p)/.18);
    for(let i=1;i<n;i++){
      const pt=p.clone().lerp(toward(0),i/n);
      if(!canStandAt(pt.x,pt.z,l.floorY)||Math.abs(api.floor(pt.x,pt.z,p.y)-p.y)>.1)return false;
    }
    return true;
  }
  function hurt(injury=false){
    if(!active||!l.alive||stage.stagger>0||m.banished)return;
    stage.stagger=.72;stage.breath=4.2;
    api.kit.voice('breath',toward(-.08,.1).setY(l.y));
    if(injury&&!stage.wounded){
      stage.wounded=stage.hit=true;
      document.body.classList.add('field-injury');
      api.showToast('Ранение. Вернитесь к аптечке в палатке',true);
    }
  }
  function contact(p){
    if(!active||!major()||!l.alive||m.huntActive||event||!exposed(p)||dist(p)>.44||p.y<l.floorY+.46||p.y>l.y+.23)return false;
    hurt();rest();return true;
  }
  function treatment(){
    if(!active||!stage.wounded)return false;
    stage.wounded=false;document.body.classList.remove('field-injury');
    stage.breath=0;stage.stagger=0;api.showToast('Рана обработана. Дыхание восстановилось');return true;
  }
  function react(dt){
    stage.breath=Math.max(0,stage.breath-dt);
    if(stage.wounded&&time>=stage.nextGasp){
      stage.nextGasp=time+range(6,11);
      if(!event&&!m.huntActive)api.kit.voice('breath',toward(.05).setY(l.y));
    }
    if(stage.stagger>0){
      stage.stagger=Math.max(0,stage.stagger-dt);
      const u=1-stage.stagger/.72;
      cam.rotation.z+=Math.sin(6.28*u)*(1-u)*.17*intensity();
      if(u<.31&&[0,3.25].includes(l.floorY)){
        const p=toward(-dt*1.72);
        if(canStandAt(p.x,p.z,l.floorY)&&api.floor(p.x,p.z,l.floorY)===l.floorY){l.x=p.x;l.z=p.z;}
      }
      document.body.classList.toggle('haunt-blink',u<.12&&intensity()>.5);
    }
    if(stage.breath||stage.wounded)cam.rotation.x+=.028*Math.sin(time*7.9)*intensity()*(stage.wounded?.52:stage.breath/4.2);
  }
  function face(e,u,mode){
    // Register the moving head with the optical axis, including when crouched.
    const q=toward(.6);
    place(q,l.yaw,mode,1,e);
    const head=actor.bones.Head,forward=direction();
    // Follow the eye line rather than the root: a crouching camera is nearly a metre lower.
    const twist=new THREE.Quaternion().setFromEuler(new THREE.Euler(cam.rotation.x-.05,l.yaw,.14*(1-u),'YXZ'));
    head.quaternion.copy(head.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(twist);
    const focus=head.getWorldPosition(vec()).add(vec(0,.057,0).applyQuaternion(twist));
    const left=mode==='burst'?-.285*(1-ease(u)):0;
    const goal=cam.position.clone().addScaledVector(forward,(actor.hood?.51:.406)+.265*Math.max(0,1-cam.aspect)+.39*(1-ease(u)));
    goal.addScaledVector(vec(Math.cos(l.yaw),0,-Math.sin(l.yaw)),left);
    actor.root.position.add(goal.sub(focus));
    if(api.hands())api.hands().visible=false;
    if(u>(e.mode==='face'?.035:.57)&&!e.cried){
      api.kit.sting(null,e.mode==='bed'?'bed':e.outcome==='rush'?'rush':'shock');e.cried=true;
      l.camShake=Math.max(l.camShake,.42*intensity());rest();stage.lastPeak=e.mode;
    }
    if(u>=1.25){
      actor.root.visible=false;document.body.classList.toggle('haunt-blink',intensity()>.5);
    }
    if(u>=1.67){stop();stage.breath=3;behind();}
  }
  function watcher(e,dt){
    const {mode,p,t}=e;
    if(!actor||mode==='window'&&stage.upperWindow?.broken||e.door&&!e.door.open){stop();return;}
    if(e.outcome==='rush'){
      const elapsed=t-e.react;
      if(!pathClear(p)){stop();return;}
      const u=unit(elapsed/e.travel);
      if(u<.83){
        e.stride=e.run?.(u/.83);
        const q=p.clone().lerp(toward(.78),e.stride?.fraction??Math.pow(u/.83,1.57));
        if(!pathClear(q)){stop();return;}
        place(q,lookAt(q),'rush');return;
      }
      e.strike=e.react+.83*e.travel;
      face(e,(elapsed-.83*e.travel)/.185,'face');return;
    }
    const q=p.clone();
    if(mode==='peek'){
      // Move out from the jamb. A watcher caught in the beam can pull back.
      const retreat=e.react==null?0:ease((t-e.react)/.36);
      q.lerp(e.goal,ease(t/1.2)*(1-retreat));
    }
    if(e.stepTo)q.lerp(e.stepTo,ease((t-e.react)/.47));
    if(mode==='ceiling'&&e.react!=null)q.addScaledVector(e.escape,ease((t-e.react)/.72)*.77);
    const alpha=unit(t*4)*unit((e.duration-t)/(e.fade||.21));
    place(q,e.yaw,mode,alpha,e);
    if(mode==='window'){
      stage.backlight.visible=actor.root.visible && alpha>0;
      stage.backlight.material.opacity=.85*alpha;
    }
    if(e.fade&&!e.traces&&t>e.duration-e.fade&&mode!=='window'){
      e.traces=true;
      const center=actor.bones.Spine2.getWorldPosition(vec());
      for(let i=0;i<4;i++)api.smoke(center,{color:0x495968,opacity:.16,startScale:.19,endScale:.63,life:.46+i*.07,vy:.25});
    }
    const head=actor.bones.Head.getWorldPosition(vec()),chest=actor.bones.Spine2.getWorldPosition(vec());
    const dot=Math.max(sight(head,0),sight(chest,0));
    const visible=mode==='window'||exposed(head)||exposed(chest);
    if(visible&&dot>.89){
      e.noticed=true;
      if(mode!=='window')stage.encounter=true;
    }
    if(e.noticed&&dot<.16||dist(p)<.66&&mode!=='ceiling'){stop();return;}
    if(e.react!=null||mode==='peek'&&t<.76||t<.22)return;
    const camera=api.getActiveSlot()?.toolId==='camera';
    const aiming=visible&&dot>(camera?.963:l.flashOn?.977:.987);
    e.gaze=aiming?(e.gaze||0)+dt:0;
    if(e.gaze<(camera?.25:l.flashOn?.32:.43))return;
    e.react=t;
    const roll=Math.random();
    const charge=e.forceRush||(roll<.15&&major()&&stage.lastPeak!==mode);
    if((mode==='stand'||mode==='peek')&&charge&&dist(q)>1.55&&pathClear(mode==='peek'?e.entry:q)){
      e.outcome='rush';p.copy(mode==='peek'?e.entry:q);e.duration=t+1.3;
      e.travel=clamp(.34+dist(p)*.084,.48,.89);
      e.run=actor.pose.rush?.(Math.max(.48,dist(p)-.78));
      api.kit.duck(.15);return;
    }
    let hold=mode==='seated'?1.64:mode==='ceiling'?.68:mode==='window'?.37:mode==='peek'?.32:roll<.45&&roll>=.15?.63:0;
    if(mode==='stand'&&hold&&l.flashOn&&dist(p)>2.35){
      const goal=p.clone().lerp(toward(0),.42/dist(p));
      if(clear(goal)&&pathClear(goal)){e.stepTo=goal;hold=.96;}
    }
    e.fade=range(.12,.22);e.duration=t+hold+e.fade;
  }
  function underBed(e,room,dt){
    const {p,t,dir}=e,props=stage.props;
    if(!props||!actor||room.id!==e.room){stop();return;}
    props.root.visible=true;
    props.root.position.copy(p);props.root.position.y+=.041;props.root.rotation.y=e.yaw;
    const elapsed=Math.max(0,t-.24);
    props.seek(elapsed);
    if(elapsed>1&&!e.rolled){e.rolled=true;stage.oddity=true;noise('woodStep',p,.34,1.54,.22);}
    if(elapsed>2.8&&!e.scrape){e.scrape=true;noise('nailScrape',p,.29,.8,.77);}
    if(!e.strike){
      const looking=l.crouch&&l.pitch<-.17&&sight(p,.12)>.78&&dist(p)<2.85&&exposed(p);
      e.inspect=elapsed>3.94&&looking?(e.inspect||0)+dt:0;
      if(e.inspect>1.48&&!e.duck){api.kit.duck(.32);e.duck=true;}
      if(e.inspect>=1.8){e.strike=t;e.duration=t+1.95;stage.encounter=true;rest();}
      return;
    }
    // Travel follows the two arm pulls baked in UnderBed. Hold before the lunge.
    const age=t-e.strike;
    if(age<1.04){
      const progress=.32*ease((age-.04)/.37)+.31*ease((age-.49)/.42);
      const q=p.clone().addScaledVector(dir,-.86+progress);
      place(q,e.yaw,'burst',ease(age/.12),e);
      actor.skin.material.emissiveIntensity=.21+.24*progress;
      if(age>.47&&!e.drag){noise('woodStep',q,.22,.64,.29);e.drag=true;}
    }else face(e,(age-1.04)/.292,'burst');
  }
  function sleep(e,room){
    if(!actor||room.id!==e.room){stop();return;}
    const t=e.t,move=ease((t-.18)/.65)*(1-ease((t-4.55)/.69)),h=api.hands();
    if(h)h.visible=move<.08;
    const base=e.p.clone().addScaledVector(e.dir,-.68);base.y+=e.seatHeight+.24;
    cam.position.copy(e.eye).lerp(base,move);cam.position.y+=.163*Math.sin(move*Math.PI);
    const yaw=e.yaw+Math.PI;
    cam.rotation.set(e.pitch+(1.28-e.pitch)*move,e.from+Math.atan2(Math.sin(yaw-e.from),Math.cos(yaw-e.from))*move,
      .24*Math.sin(move*Math.PI)*intensity(),'YXZ');
    const q=e.p.clone().addScaledVector(e.dir,.22);q.y+=.61;
    // Keep the veil out of the camera until the fall has cleared the bed rail.
    if(t>.69)place(q,e.yaw+Math.PI,'sleep',ease((t-.69)/.16),e);
    if(t>.06&&!e.said)e.said=api.kit.voice('sleep',base);
    document.body.classList.toggle('night-sleep',t>=1.38&&t<4.38);
    if(t>1.85)actor.root.visible=false;
    if(t>=4.38&&!e.awake){
      e.awake=true;stage.breath=4;
      if(!api.kit.voice('breath',base,true))behind();
    }
    if(t>5.26){stop();rest();}
  }
  function play(dt,moving){
    const e=event;if(!e)return;
    const t=e.t+=dt,p=e.p;
    if(t>e.duration||l.cctvOpen||!l.alive||m.banished||m.ended||e.mode!=='window'&&!getRoomAt(l.x,l.z).inside||Math.abs(l.floorY-p.y)>1.52&&e.mode!=='window'||(m.huntActive&&e.mode!=='closet')){stop();return;}
    if(e.mode==='signal'){playSignal(e);return;}
    if(e.mode==='cross'){
      const q=p.clone().lerp(e.goal,unit((t-.18)/.61));
      if(!actor || !clear(q) || dist(q)<.88){stop();return;}
      if(t<.18)return;
      if(!e.phase){step(q,1);e.phase=1;}
      place(q,e.yaw,'rush',unit((t-.18)*12)*unit((.81-t)*10),e);
      if(t>.66&&e.phase===1){step(q,0);e.phase++;}
      return;
    }
    let fade=unit(t*3)*unit((e.duration-t)*3);
    if(e.mode==='wardrobe'){
      const d=e.door;
      if(d.open||d.locked||dist(d.pos)<.91){stop();return;}
      d.pivot.rotation.y=d.swing*(d.angle+.16*unit(t*.91)*unit(e.duration-t));
      place(p,e.yaw,'stand',fade*.83);
      if(l.flashOn&&sight(p,1.5)>.981&&t>1.45)stop();
      return;
    }
    if(e.mode==='closet'){
      if(!isPlayerHidden()||e.door.open){stop();return;}
      if(e.phase<4&&t>.69*e.phase){
        const q=p.clone();q.x+=e.dx*(1+e.phase);q.z+=e.dz*(1+e.phase);step(q,3-e.phase++);return;
      }
      const a=unit((t-4.4)*1.6)*unit((e.duration-t)*2);
      e.door.pivot.rotation.y=e.door.swing*a*.08;
      const pos=e.door.pos,edge=e.door.reverseHinge?-1:1;
      eye.visible=a>0;eye.position.set(pos.x+edge*e.dz*.55-e.dx*.075,l.y+.045,pos.z+edge*Math.abs(e.dx)*.55-e.dz*.075);
      eye.lookAt(cam.position);eye.position.y+=(a-1)*.084;eye.scale.y=a*(1-.95*Math.exp(-(((t-6.2)*12)**2)));
      return;
    }
    if(e.mode==='bed'){underBed(e,getRoomAt(l.x,l.z,l.floorY),dt);return;}
    if(e.mode==='sleep'){sleep(e,getRoomAt(l.x,l.z,l.floorY));return;}
    if(e.mode==='face'){if(t>e.strike)face(e,(t-e.strike)/.235,'face');return;}
    if(e.mode==='corridor'){
      const blink=(t>1.8&&t<2.04)||(t>3.19&&t<3.46);
      document.body.classList.toggle('haunt-blink',blink&&intensity()>.5);
      if(t>=3.3){if(actor)actor.root.visible=false;if(t>4&&!e.phase){behind();e.phase=1;rest();}return;}
      const q=t<1.96?p:e.goal;
      place(q,e.yaw,'stand',fade);return;
    }
    if(e.mode==='footsteps'){
      e.phase-=dt;if((moving||e.approach)&&e.phase<0){
        step(toward(-Math.max(.48,e.approach?4-t*.55:1.7)),1);e.phase=e.approach?.77:.44;
      }
      return;
    }
    watcher(e,dt);
  }
  function doorPeek(){
    // The hinge, not the wall centre, gives us the true free jamb on either axis.
    for(const d of w.doors){
      if(!d.open||d.isFront||d.isCloset||d.angle<1||Math.abs(d.pos.y-l.floorY-1.2)>.53||dist(d.pos)>6||dist(d.pos)<1.65)continue;
      const center=d.pos.clone().setY(l.floorY);
      if(sight(center)<.45||!exposed(center))continue;
      const edge=center.clone().sub(d.pivot.position);edge.y=0;
      const normal=d.axis==='x'?'x':'z';
      const goal=center.clone().addScaledVector(edge,1.16);
      goal[normal]+=.27*Math.sign(center[normal]-l[normal]);
      const p=goal.clone().addScaledVector(edge,.28);
      const yaw=lookAt(center),right=vec(Math.cos(yaw),0,-Math.sin(yaw));
      const clip=right.dot(edge)>0?'JambRight':'JambLeft';
      return spawn('peek',p,6.4,{goal,clip,yaw,door:d,entry:center});
    }
    return false;
  }
  // A silhouette crosses an open stretch, never a solid wall or a stairwell.
  function crossing(){
    const sign=Math.random()<.5?1:-1;
    for(const d of [2.9,2.1,3.7]){
      const start=toward(d,-1.46*sign),goal=toward(d,1.46*sign);
      if(!clear(start)||!clear(goal))continue;
      let ok=true;
      for(let i=1;i<16;i++)if(!clear(start.clone().lerp(goal,i/16))){ok=false;break;}
      if(!ok)continue;
      if(spawn('cross',start,.83,{goal,react:.18,yaw:Math.atan2(goal.x-start.x,goal.z-start.z)})){
        noise('doorKnob',start,.20,.79,.18);
        stage.lastPeak='cross';rest();return true;
      }
    }
    return false;
  }

  function blankSignal(){
    stage.signal=0;stage.screenFigure.value=0;
    stage.tv.visible=false;stage.glow.intensity=0;
  }
  function watchingSet(){
    const v=stage.tv.position;
    return dist(v)<3.1 && dist(v)>.6 && sight(v,0)>.974 && exposed(v) &&
      (l.z-v.z)*.96-(l.x-v.x)*.28>.48;
  }
  function signalCue(dt){
    const kind=m.ghostType.id;
    if(!GhostAttention.noticeTV(stage,dt,watchingSet(),kind))return false;
    const sign=Math.random()<.5?1:-1;
    // Anchor the sound and figure once. Turning away never moves them with the player.
    const p=[sign,-sign].map(k=>toward(.38,k*1.55)).find(p=>clear(p)&&pathClear(p));
    const close=major() && kind!=='shade' && stage.lastPeak!=='signal' &&
      intensity()>.5 && Math.random()<(kind==='phantom'?.70:.35);
    return spawn('signal',p||toward(0),3.2,{side:!!p,close});
  }
  function playSignal(e){
    const {t,p}=e;
    if(!actor || getRoomAt(l.x,l.z,l.floorY).id!=='living'){stop();return;}
    if(t<1.05){
      if(!watchingSet()){stop();return;}
      stage.screenFigure.value=unit(t/.96);
      return;
    }
    if(e.phase===0){
      blankSignal();e.phase=1;
      noise('doorKnob',stage.tv.position,.27,.66,.2);
    }
    if(t<1.29)return;
    if(e.phase===1){
      e.phase=2;
      if(e.close && watchingSet() && pathClear(toward(.86))){
        e.mode='face';e.strike=t;e.duration=t+.69;
        stage.lastPeak='signal';api.kit.duck(.16);return;
      }
      if(!e.side || !clear(p)){stop();return;}
      step(p,1);
    }
    if(!clear(p)||dist(p)<.87){stop();return;}
    if(sight(p)>.88 && !e.noticed){
      stage.encounter=true;e.noticed=true;e.duration=Math.min(e.duration,t+.31);
    }
    place(p,e.yaw,'stand',unit((t-1.29)*7)*unit((e.duration-t)*5),e);
  }
  const intensity=()=>Number($('scare-motion')?.value||1);
  function observers(){return stage.inside>=60&&stage.rooms.size>=2&&stage.oddity;}
  function major(){return observers()&&stage.inside>=stage.peakAt&&stage.encounter&&time>=quietEnd&&!m.huntActive&&!m.banished;}
  function quiet(){return active&&(!major()||!!event||!!glass||!!stage.feed);}
  function bedData(b){
    return {room:b.room,dir:vec(b.dx,0,b.dz),yaw:Math.atan2(b.dx,b.dz),seatHeight:b.room==='kids_room'?.468:.58};
  }
  function choose(room,group){
    const id=m.ghostType.id,team=group.length>0;
    const p=ahead(),b=bedspots.find(b=>b.room===room.id);
    pause=time+range(12,21);
    if(id==='shade'&&group.some(([,q])=>Math.abs(q.y-l.floorY)<1.4&&dist(q)<4.4))return;
    if(b&&prior!=='seated'&&actor&&dist(b)>1){
      const data=bedData(b);data.yaw+=Math.PI;
      // Sit facing across the mattress. Turn back over the shoulder toward the doorway.
      data.yaw+=.56;
      spawn('seated',vec(b.x,3.25,b.z),7.4,data);return;
    }
    if(prior!=='peek'&&Math.random()<(id==='shade'?.82:.47)&&doorPeek())return;
    if(!stage.encounter&&p){spawn('stand',p,6.8);return;}
    if(major() && stage.lastPeak!=='cross' && prior!=='cross' &&
       Math.random()<(id==='shade'?.54:.24) && crossing())return;
    if(major()&&['hall','upper_hall','foyer','passage'].includes(room.id)&&p&&dist(p)>3.4&&prior!=='corridor'&&stage.lastPeak!=='corridor'&&Math.random()<.35){
      const goal=p.clone().lerp(toward(0),.5);
      if(clear(goal)){stage.lastPeak='corridor';spawn('corridor',p,5.3,{goal});return;}
    }
    if(major()&&prior!=='push'&&stage.lastPeak!=='push'&&Math.random()<(id==='poltergeist'?.32:.105)){
      hurt();rest();stage.lastPeak=prior='push';return;
    }
    if(dark>6&&prior!=='footsteps'&&Math.random()<.5){spawn('footsteps',toward(0),6,{approach:true});dark=0;return;}
    if(room.id==='dining'&&prior!=='table'&&Math.random()<.33){spawn('table',vec(-6.65,0,-7.1),5.6);return;}
    if(p&&prior!=='ceiling'&&Math.random()<.29){
      const escape=p.clone().sub(toward(0)).normalize();
      if(room.id!=='foyer'&&Math.abs(p.x)>1.55&&getRoomAt(p.x,p.z,p.y).id===room.id&&
        p.x>room.minX+.5&&p.x<room.maxX-.5&&p.z>room.minZ+.64&&p.z<room.maxZ-.64&&
        clear(p.clone().addScaledVector(escape,.88))&&
        !w.glbProps.some(o=>/chandelier/i.test(o.userData.asset)&&Math.hypot(o.position.x-p.x,o.position.z-p.z)<1.54)){
        spawn('ceiling',p,6.25,{escape});return;
      }
    }
    if(major()&&prior!=='wardrobe'&&Math.random()<.18){
      for(const {door:d,bounds:b} of w.closets){
        if(!d.open&&!d.locked&&dist(d.pos)<4.7&&dist(d.pos)>1&&Math.abs(b.yBase-l.floorY)<1&&sight(d.pos,0)>.58){
          spawn('wardrobe',d.pos.clone().setY(b.yBase),5,{door:d});return;
        }
      }
    }
    if(!p||turns<3&&prior==='stand'&&Math.random()<.5){
      if(id==='mourner'||id==='banshee'&&m.bansheeTargetId===net.myId)noise('childCry',toward(-2).setY(l.y),.34,.86,2.1);
      else if(major()&&(team||alone>10||echo))whisper(team);
      else noise('doorCreak',toward(-1).setY(l.y),.25,.68,1.55);
      prior='noise';return;
    }
    turns=0;spawn('stand',p,6.6);
  }
  function bedroom(room){
    if(stage.bedDone||!actor||!stage.props)return false;
    const b=bedspots.find(b=>b.room===room.id);
    if(!bed&&stage.story==='bed'&&(room.id==='upper_hall'||b)){
      bed=b||bedspots.slice().sort((a,b)=>dist(a)-dist(b))[0];stage.cry=0;stage.listenUntil=time+14;
    }
    if(bed){
      // Follow the first bedroom the player actually explores. Never roll the
      // ball while the bed is behind a wall or the player is facing away.
      if(b){
        cancelCry();
        const edge=vec(b.x,3.25,b.z);
        if(sight(edge,.38)<.54||!exposed(edge)||dist(edge)>4.8)return true;
        bed=null;stage.bedDone=true;api.kit.cancelLine();
        return spawn('bed',vec(b.x,3.25,b.z),24,bedData(b));
      }
      if(time>stage.cry&&room.id==='upper_hall'&&time<stage.listenUntil&&audio.ctx){
        const dest=audio.createSpatialEmitter(vec(bed.x,3.54,bed.z),{refDist:3,cleanupMs:4800,reverb:.7});
        stage.cryNode=audio.ctx.createGain();stage.cryNode.connect(dest);
        audio.playSample('childCry',{dest:stage.cryNode,vol:.44,sliceDur:3.8,pitch:.87});
        stage.cry=time+8;
      }
      return room.id==='upper_hall'&&time<stage.listenUntil;
    }
    if(stage.story==='sleep'&&b&&stage.usedBedroom!==b.room&&dist(b)<1.65&&dist(b)>.31&&
       (l.x-b.x)*b.dx+(l.z-b.z)*b.dz>.24&&sight(vec(b.x,3.25,b.z),.6)>.38&&api.kit.ready('sleep')){
      stage.bedDone=true;dent(['master_bed','guest_bed','kids_room'].indexOf(room.id));
      rest();
      return spawn('sleep',vec(b.x,3.25,b.z),5.48,{...bedData(b),pitch:l.pitch,from:l.yaw,eye:cam.position.clone()});
    }
    return false;
  }
  function windowWatch(){
    const front=w.glassPanes.filter(g=>g.pos.y>3&&g.pos.z>-2).sort((a,b)=>a.pos.x-b.pos.x);
    const pane=front[1];if(!pane||pane.broken)return false;
    stage.upperWindow=pane;windowSeen=true;
    const p=pane.pos.clone().add(vec(-.16,-1.14,-.29));
    stage.backlight.position.copy(pane.pos).add(vec(-.12,.2,-.78));
    return spawn('window',p,7,{yaw:lookAt(p)});
  }
  function director(dt,moving,room){
    const group=[...m.players].filter(([id,p])=>id!==net.myId&&p.alive&&net.peersMeta.has(id));
    const nearest=group.some(([,p])=>Math.abs(p.y-l.floorY)<1.4&&dist(p)<4.4);
    alone=nearest?0:alone+dt;crowd=nearest?crowd+dt:0;
    dark=!w.roomLights.get(room.id)?.on&&!l.flashOn?dark+dt:0;
    turns=Math.max(0,turns-dt*.66)+Math.abs(Math.atan2(Math.sin(l.yaw-lastYaw),Math.cos(l.yaw-lastYaw)));lastYaw=l.yaw;
    if(event){play(dt,moving);return;}
    if(room.id!=='living'||stage.signal<=1.2||!l.alive||l.cctvOpen||m.huntActive||
       m.ghostVisible||glass||scares.active||!actor||time<quietEnd)stage.tvFocus=0;
    if(!l.alive||l.cctvOpen||m.banished||m.ended||scares.active||document.hidden)return;
    if(m.huntActive){
      hidden=isPlayerHidden()?hidden+dt:0;
      if(hidden>2.4&&time>=quietEnd){
        const closet=w.closets.find(c=>!c.door.open&&Math.abs(c.bounds.yBase-l.floorY)<1&&dist(c.door.pos)<1.5);
        if(closet){
          const d=closet.door;
          spawn('closet',d.pos.clone().setY(l.floorY),7.8,{door:d,dx:d.axis==='x'?Math.sign(d.pos.x-l.x):0,dz:d.axis==='z'?1:0});
          rest();hidden=0;
        }
      }
      return;
    }
    hidden=0;
    if(!windowSeen&&!stage.sawHouse&&!room.inside&&l.z>5.4&&l.z<8.72&&actor&&Math.cos(l.yaw)>.38){
      windowWatch();return;
    }
    if(!room.inside||time<quietEnd||glass||m.ghostVisible||!actor)return;
    // A voluntary investigation under the bed is its own escalation. Do not
    // require a random earlier sighting or a specific ghost type to unlock it.
    if(stage.inside>=35&&stage.story==='bed'&&bedroom(room))return;
    if(!observers())return;
    if(room.id==='living' && stage.signal>1.2 && !stage.tvUsed){
      if(signalCue(dt)||stage.tvFocus>0)return;
    }
    // A torch lights the foreground, but does not make dark rooms safe.
    if(stage.startle&&time-arrival>.34){
      stage.startle=false;
      if(time-arrival<1.8&&!w.roomLights.get(room.id)?.on&&stage.lastPeak!=='face'&&pathClear(toward(.67))){
        api.kit.duck(.14);spawn('face',toward(.6),.95,{strike:.14});return;
      }
    }
    if(major()){
      if(room.id==='kitchen'&&!stage.hit&&time-arrival>1.25&&time-arrival<2&&!stage.visits.has('incident')){
        stage.visits.add('incident');
        if(Math.random()<.23){
          noise('breakerBoom',toward(.32).setY(l.y),.37,1.34,.26);
          hurt(true);rest();stage.lastPeak='injury';return;
        }
      }
      if(stage.story==='sleep'&&bedroom(room))return;
    }
    if(time>=pause){
      choose(room,group);
      if(!event&&l.sanity<50)pause=Math.max(time+7,pause-4);
    }
  }

  function mirror(kind,frame){return active&&glass?.frame===frame&&glass.kind===kind;}
  function headTurn(frame){return mirror('turn',frame)?Math.sin(Math.PI*glass.t/4.3)*1.29:0;}
  function glassVisitor(frame,on){
    if(!actor||!mirror('visitor',frame))return;
    if(!on){actor.root.visible=false;return;}
    const a=frame.parent.rotation.y;
    place(vec(l.x+.64*Math.sin(a)+.35*Math.cos(a),l.y-1.54,l.z+.64*Math.cos(a)-.35*Math.sin(a)),
      a+Math.PI,'stand',unit(glass.t)*.95);
  }
  function reflection(dt){
    const f=mirrors.last;
    const looking=f&&dist(f.parent.position)<2.9&&sight(f.parent.position,0)>.925&&!l.cctvOpen;
    mirrorTime=looking&&lastGlass===f?mirrorTime+dt:0;lastGlass=f;
    if(!m.ghostVisible&&!glass&&!event&&mirrorTime>2.65&&l.alive&&!m.huntActive&&!quiet()&&time>stage.mirrorNext&&!scares.active){
      const choices=l.sanity>60&&m.ghostType.id!=='phantom'?['knock','fog']:['knock','fog','visitor','turn','empty'];
      const kind=pick(choices.filter(k=>k!==stage.lastMirror));
      stage.lastMirror=kind;glass={kind,frame:f,t:0};stage.mirrorNext=time+range(22,40);
      if(kind==='knock')for(const delay of [0,.34,1.25])noise('doorKnob',f.parent.position,.6,.6,.28,delay);
      if(kind==='fog'){
        if(!f.userData.mist){
          const map=api.makeCanvasTex(320,512,c=>{
            const grad=c.createRadialGradient(150,262,5,160,265,252);
            grad.addColorStop(0,'#d6e0e3e8');grad.addColorStop(.84,'#afc4c98a');grad.addColorStop(1,'#afc4c900');
            c.fillStyle=grad;c.fillRect(0,0,320,512);
            c.globalCompositeOperation='destination-out';c.drawImage(tex().handprint.image,65,125,186,222);
          });
          const mist=new THREE.Mesh(f.geometry,new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
          mist.position.z=.004;mist.renderOrder=5;f.add(mist);f.userData.mist=mist;
        }
        glass.overlay=f.userData.mist;glass.overlay.visible=true;
      }
    }
    if(!glass)return;
    glass.t+=dt;
    if(glass.overlay)glass.overlay.material.opacity=.88*unit(glass.t*.8)*unit(4.3-glass.t);
    if(glass.t>=4.3||!looking||f!==glass.frame||m.huntActive||!l.alive||scares.active){
      if(glass.overlay)glass.overlay.visible=false;
      glass=null;mirrorTime=0;
    }
  }
  // A private apparition can follow a real teammate on their existing feed.
  function cameraFeed(c,dt){
    if(!active||c.broken||!l.alive||m.banished||scares.active||m.huntActive||m.ghostVisible)return;
    watch+=dt;
    const lens=w.cctvCam;
    if(!stage.feed&&watch>(m.ghostType.id==='phantom'?3.5:5.3)&&stage.sawHouse&&!quiet()&&time>stage.nextFeed){
      const prey=[...m.players].find(([id,p])=>id!==net.myId&&p.alive&&Math.abs(p.y-(c.y||0))<1&&
        getRoomAt(p.x,p.z,p.y).inside&&lens.getWorldDirection(vec()).dot(vec(p.x-c.x,0,p.z-c.z).normalize())>.78&&
        !isSegmentBlocked(c.x,c.z,p.x,p.z,'sight',p.y));
      if(!prey){stage.nextFeed=time+4;return;}
      stage.feed=3.8;stage.follow=prey?.[0];stage.nextFeed=time+(m.ghostType.id==='phantom'?28:65);l.cctvStaticLevel=.74;
    }
    if(stage.feed<=0)return;
    stage.feed=Math.max(0,stage.feed-dt);
    const p=m.players.get(stage.follow);
    if(p?.alive&&actor){
      const pos=vec(p.x+Math.sin(p.yaw)*.78,p.y,p.z+Math.cos(p.yaw)*.78);
      place(pos,Math.atan2(c.x-p.x,c.z-p.z),'stand',.76);stage.temp=actor.root;
    }else{stage.feed=0;}
  }
  function finishFeed(){
    if(stage.temp){stage.temp.visible=false;stage.temp=null;}
    if(active&&stage.feed===0&&stage.label){api.renderCctvHud();stage.label=false;}
    if(stage.feed>0)stage.label=true;
  }
  const mesh=(geometry,material,parent=scene)=>{
    const obj=new THREE.Mesh(geometry,material);parent.add(obj);return obj;
  };
  const basic=(color,opacity=1)=>new THREE.MeshBasicMaterial({color,transparent:opacity<1,opacity,side:THREE.DoubleSide,depthWrite:opacity===1});
  const plane=(x,y,material,parent)=>mesh(new THREE.PlaneGeometry(x,y),material,parent);
  function initProps(){
    stage.nextFeed=0;stage.follow=null;stage.label=false;stage.lastMirror='';
    eye=new THREE.Group();eye.visible=false;scene.add(eye);
    const lids=api.makeCanvasTex(256,256,c=>{
      const skin=c.createRadialGradient(128,134,18,128,132,123);
      skin.addColorStop(0,'#593933');skin.addColorStop(.38,'#271a18');skin.addColorStop(.89,'#080608ef');skin.addColorStop(1,'#01010400');
      c.fillStyle=skin;c.fillRect(0,0,256,256);
      c.beginPath();c.moveTo(43,143);c.bezierCurveTo(75,70,168,68,215,122);c.bezierCurveTo(142,67,75,96,43,143);
      c.fillStyle='#070607';c.fill();
      c.beginPath();c.moveTo(54,143);c.bezierCurveTo(96,92,169,99,204,136);c.bezierCurveTo(166,163,97,166,54,143);
      const sclera=c.createRadialGradient(131,148,10,137,145,77);
      sclera.addColorStop(0,'#c7b9a2');sclera.addColorStop(.62,'#91806c');sclera.addColorStop(1,'#472724');
      c.fillStyle=sclera;c.fill();c.clip();
      const iris=c.createRadialGradient(128,129,8,128,129,31);
      iris.addColorStop(0,'#030303');iris.addColorStop(.65,'#030407');iris.addColorStop(.74,'#736455');iris.addColorStop(1,'#121218');
      c.fillStyle=iris;c.beginPath();c.arc(128,129,31,0,Math.PI*2);c.fill();
      const shadow=c.createLinearGradient(128,106,128,162);shadow.addColorStop(0,'#0b0808e7');shadow.addColorStop(.6,'#130c0b00');shadow.addColorStop(1,'#2c172250');
      c.fillStyle=shadow;c.fillRect(0,0,256,256);
      c.fillStyle='#f4f9ff';c.beginPath();c.ellipse(139,126,5,3,.3,0,Math.PI*2);c.fill();
    });
    plane(.116,.116,new THREE.MeshBasicMaterial({map:lids,transparent:true,depthWrite:false}),eye);
    stage.doll=new THREE.Group();stage.doll.visible=false;scene.add(stage.doll);stage.doll.position.set(4.2,3.77,-1.85);
    const dress=new THREE.MeshStandardMaterial({color:0x423538}),porcelain=new THREE.MeshStandardMaterial({color:0xb1967a,roughness:.38});
    mesh(new THREE.CylinderGeometry(.034,.077,.154,16),dress,stage.doll).position.y=.091;
    const dollHead=mesh(new THREE.SphereGeometry(.059,20,12),porcelain,stage.doll);dollHead.position.y=.21;
    mesh(new THREE.SphereGeometry(.064,14,12,0,Math.PI*2,0,1.33),dress,dollHead);
    for(const side of [-1,1]){
      mesh(new THREE.SphereGeometry(.009),basic(0x0a0607),dollHead).position.set(side*.024,0,.053);
      const arm=mesh(new THREE.CylinderGeometry(.014,.011,.105,8),porcelain,stage.doll);
      arm.position.set(.061*side,.104,0);arm.rotation.z=side*.34;
    }
    stage.doll.rotation.y=Math.PI;stage.dollHead=dollHead;
    const screen=api.makeCanvasTex(128,96,c=>{
      for(let j=0;j<96;j++)for(let i=0;i<128;i++){const n=Math.floor(180*Math.random());c.fillStyle='rgb('+n+','+n+','+n+')';c.fillRect(i,j,1,1);}
    });
    screen.wrapT=THREE.RepeatWrapping;
    stage.tvFocus=0;stage.tvUsed=false;stage.screenFigure={value:0};
    const television=new THREE.MeshBasicMaterial({map:screen,color:0xadc6d6});
    const figure=stage.screenFigure;
    television.onBeforeCompile=s=>{
      s.uniforms.signalShape=figure;
      // Use the fixed glass UVs. Only the underlying noise texture should scroll.
      s.vertexShader='varying vec2 screenPoint;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n screenPoint=uv;');
      s.fragmentShader='uniform float signalShape; varying vec2 screenPoint;\n'+s.fragmentShader.replace(
        '#include <output_fragment>',`
          if(signalShape>0.){
            vec2 p=(screenPoint-.5)*vec2(1.36,1.);
            p.x+=.034*sin(p.y*78.+signalShape*11.)*signalShape;
            p/=mix(.48,1.55,signalShape*signalShape);
            float head=length((p-vec2(.03,.13))*vec2(1.38,1.))-.165;
            float shoulders=length((p+vec2(.0,.44))*vec2(1.58,.88))-.406;
            float shade=1.-smoothstep(-.009,.019,min(head,shoulders));
            outgoingLight*=1.-.93*shade*smoothstep(.0,.3,signalShape);
          }
          #include <output_fragment>
        `);
    };
    stage.tv=plane(.404,.297,television);
    stage.tv.position.set(-3.89,.855,-4.352);stage.tv.rotation.y=-.28;stage.tv.visible=false;
    stage.glow=new THREE.PointLight(0xd9c2a3,0,2.8,2.1);stage.glow.position.set(-3.91,.88,-4.16);scene.add(stage.glow);
    stage.taps={
      bathroom:basin(6.65,.757,-8.56,0,1),
      master_bath:basin(-8.43,3.978,-8.88,Math.PI/2,.98)
    };
    stage.swing=stage.signal=stage.puppet=0;
  }
  function basin(x,y,z,yaw,scale){
    // Local origin on the ceramic floor. The scanned spout is behind the drain.
    const group=new THREE.Group();scene.add(group);
    group.position.set(x,y,z);group.rotation.y=yaw;group.scale.setScalar(scale);group.visible=false;
    const wet=new THREE.MeshStandardMaterial({color:0x240e11,roughness:.16,metalness:.11,emissive:0x0b0406});
    const flow=mesh(new THREE.CylinderGeometry(.008,.005,1,12),wet,group);
    const pool=mesh(new THREE.CircleGeometry(1,48),wet,group);
    pool.rotation.x=-Math.PI/2;
    const rings=[0,1,2].map(()=>{
      const ring=mesh(new THREE.RingGeometry(.92,1,36),basic(0xc5b7a2,.31),group);
      ring.rotation.x=-Math.PI/2;return ring;
    });
    const drop=mesh(new THREE.SphereGeometry(.006,10,10),wet,group);
    const source=group.localToWorld(vec(0,.23,-.146));
    return {group,flow,pool,rings,drop,source,t:Infinity,drip:-1};
  }
  function runTap(tap,dt){
    if(!tap.group.visible)return;
    const t=tap.t+=dt,level=ease((t-1.65)/5.25)*(1-ease((t-15)/3.1));
    const stream=ease((t-1.54)/.52)*(1-ease((t-14)/1.3));
    const surface=.006+level*.074;
    if(t>24){tap.group.visible=false;return;}
    const pulse=1+.09*Math.sin(33*t)+.06*Math.sin(17*t);
    const head=.237,base=surface-.007,dz=stream*.054;
    const {flow,drop,pool}=tap;
    flow.visible=stream>.003;
    flow.position.set(0,(base+head)*.5,-.146+dz*.5);
    flow.scale.set(stream*pulse,Math.hypot(head-base,dz),stream/pulse);
    flow.rotation.x=-Math.atan2(dz,head-base);
    pool.visible=t>.51;
    pool.position.set(0,surface,-.061);
    pool.scale.set(.06+.179*Math.sqrt(level),.045+.132*Math.sqrt(level),1);
    const cycle=(t%.645)/.645,d=unit((cycle-.26)/.37);
    drop.visible=(t<1.64||t>15.16&&t<17.81)&&cycle<.63;
    drop.scale.set(1,1.1+d*.93,1);
    drop.position.set(0,head-(head-surface)*d*d,-.146+.035*d*d);
    if(stage.taps&&t<17.81&&stream<.03&&cycle>.61&&tap.drip!==Math.floor(t/.645)){
      tap.drip=Math.floor(t/.645);noise('frostIce',tap.source,.11,1.59,.105);
    }
    tap.rings.forEach((ring,i)=>{
      const f=(t*1.18+i/3)%1;
      ring.visible=pool.visible&&t<18;
      ring.position.set(0,surface+.0015,-.096);
      ring.material.opacity=.39*(1-f)*unit(level*6);
      ring.scale.setScalar(.009+f*.104);
    });
  }
  function addSheet(x,y,z,rot,side){
    const w=.25,h=1.83;
    const obj=mesh(new THREE.PlaneGeometry(w,h,24,9),new THREE.MeshStandardMaterial({map:stage.weave,color:0x9a9287,side:THREE.DoubleSide,transparent:true,opacity:.87,roughness:1}));
    obj.position.set(x,y,z);obj.rotation.y=rot;
    const v=obj.geometry.attributes.position;
    obj.userData.side=side;obj.userData.phase=Math.abs(x*z)%6;obj.frustumCulled=false;
    obj.geometry.computeVertexNormals();curtains.push(obj);
  }
  function initWeather(){
    const moon=scene.children.find(o=>o.isDirectionalLight);
    stage.moon=moon;stage.base=moon?.intensity||0;stage.sky=1;
    stage.hemi=new THREE.HemisphereLight(0x95b9df,0x454e60,.08);scene.add(stage.hemi);
    const rain=[],n=l.touchMode?650:1400;
    for(let i=0;i<n;i++){
      const x=range(-13,13),y=range(.15,10),z=range(-17,10);
      if(Math.abs(x)<9.28&&z> -13.8&&z<.3||Math.abs(x)<3.4&&z>7.25)continue;
      rain.push(x,y,z,x+.013,y-.22,z);
    }
    stage.rain=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(rain,3)),
      new THREE.LineBasicMaterial({color:0x95b8cb,transparent:true,opacity:.22,depthWrite:false}));
    scene.add(stage.rain);
    if(audio.ctx&&audio.noiseBuf){
      const src=audio.ctx.createBufferSource(),hp=audio.ctx.createBiquadFilter(),g=audio.ctx.createGain();
      hp.type='bandpass';hp.frequency.value=1350;hp.Q.value=.48;
      src.buffer=audio.noiseBuf;src.loop=true;src.connect(hp);hp.connect(g);g.connect(audio.dryBus);
      g.gain.value=.013;src.start();stage.rainSound=src;stage.rainGain=g;
    }
    const dust=[];
    for(let i=0;i<125;i++){
      const d=range(.38,4.7);dust.push(range(-.24,.24)*d,range(-.2,.2)*d,-d);
    }
    stage.dust=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(dust,3)),
      new THREE.PointsMaterial({color:0xc6d1ce,transparent:true,opacity:.28,size:.005,depthWrite:false}));
    cam.add(stage.dust);
    const branches=api.makeCanvasTex(256,256,c=>{
      c.strokeStyle='#050b11';c.lineCap='round';
      function branch(x,y,a,n){
        if(n<1)return;
        const u=x+Math.cos(a)*n*7,v=y+Math.sin(a)*n*7;c.lineWidth=n*1.6;
        c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();branch(u,v,a-.45,n-1);branch(u,v,a+.36,n-1);
      }
      branch(8,272,-1.17,8);
    });
    const glowMap=api.makeCanvasTex(128,128,c=>{
      const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#b8d6ee');g.addColorStop(1,'#8fb3df00');c.fillStyle=g;c.fillRect(0,0,128,128);
    });
    stage.backlight=plane(2,1.65,new THREE.MeshBasicMaterial({map:glowMap,transparent:true,opacity:0,depthWrite:false,color:0x8fa7bf}));
    stage.backlight.position.set(6.63,4.96,-1.98);
    stage.backlight.renderOrder=-1;stage.backlight.visible=false;
    stage.weave=api.makeCanvasTex(128,256,c=>{
      c.fillStyle='#ccc6bd';c.fillRect(0,0,128,256);
      for(let i=0;i<128;i++){c.fillStyle='rgba(57,39,28,'+range(.03,.27)+')';c.fillRect(i,0,1,256);}
      for(let i=0;i<256;i+=2){c.fillStyle='rgba(62,37,22,.08)';c.fillRect(0,i,128,1);}
      c.fillStyle='#736960';for(const y of [2,5,245,251])c.fillRect(0,y,128,1);
    });
    stage.ice=api.makeCanvasTex(384,384,c=>{
      const g=c.createRadialGradient(192,195,22,192,195,216);
      g.addColorStop(0,'rgba(221,240,248,.18)');g.addColorStop(1,'rgba(167,196,216,0)');
      c.fillStyle=g;c.fillRect(0,0,384,384);
      for(let i=0;i<128;i++){
        const a=i*2.399,r=range(38,158);c.save();c.translate(192+Math.sin(a)*r,192+Math.cos(a)*r);c.rotate(-a);
        c.strokeStyle='rgba(201,222,233,'+range(.05,.34)+')';c.beginPath();c.moveTo(0,0);c.lineTo(0,38);
        for(let j=0;j<8;j++){c.moveTo(0,j*4);c.lineTo((j%2?-1:1)*range(3,9),j*4+9);}
        c.stroke();c.restore();
      }
    });
    stage.fog=[];
    for(const [x,y,z,yaw] of [[-6.4,1.55,-.18,Math.PI],[6.4,1.55,-.18,Math.PI],[6.4,4.75,-1.48,Math.PI],[-6.4,4.75,-1.48,Math.PI],[-6.2,1.6,-13.32,0],[8.81,4.75,-8.1,-Math.PI/2],[-8.81,1.55,-7.1,Math.PI/2]]){
      const inward=vec(Math.sin(yaw),0,Math.cos(yaw)),lateral=vec(Math.cos(yaw),0,-Math.sin(yaw));
      const p=vec(x,y,z);
      const base=p.clone().addScaledVector(inward,1.18);base.y=y>3?3.29:.045;
      const pool=plane(2.26,4.3,new THREE.MeshBasicMaterial({map:glowMap,transparent:true,opacity:.12,blending:THREE.AdditiveBlending,depthWrite:false}));
      pool.position.copy(base);pool.rotation.set(-Math.PI/2,yaw,0,'YXZ');
      const shade=plane(1.38,1.31,new THREE.MeshBasicMaterial({map:branches,side:THREE.DoubleSide,transparent:true,opacity:.26,depthWrite:false}));
      shade.position.copy(p);shade.rotation.y=yaw;spots.push({p,pool,shade});
      if(!(x===-6.2||y>3&&x<0))for(const side of [-1,1]){
        const q=p.clone().addScaledVector(lateral,.685*side);addSheet(q.x,q.y,q.z,yaw,side);
      }
    }
    // The mansion has no basement. Keep low mist in the utility room instead.
    for(let i=0;i<5;i++){
      const f=plane(2.65,.44,new THREE.MeshBasicMaterial({map:glowMap,transparent:true,opacity:.085,depthWrite:false,side:THREE.DoubleSide}));
      f.position.set(range(-.7,1.8),.11,-9.8-i*.63);stage.fog.push(f);
    }
  }
  function weather(dt,room){
    const a=stage.rain.geometry.attributes.position;
    for(let i=0;i<a.count;i+=2){
      const y=(a.getY(i)-dt*8.5+10)%10;a.setY(i,y);a.setY(i+1,y-.22);
    }
    a.needsUpdate=true;
    if(stage.rainSound)stage.rainGain.gain.value=room.id==='yard'?.036:.004;
    stage.dust.visible=l.flashOn&&l.alive&&!l.cctvOpen;stage.dust.rotation.z=time*.08;
    stage.dust.position.y=Math.sin(time*.37)*.063;
    if(time>stage.storm){
      stage.storm=time+range(37,85);stage.flash=.38;
      noise('breakerBoom',vec(l.x+2,6,l.z-5),stage.sawHouse?.36:.12,.46,2.5,1.65);
    }
    stage.flash=Math.max(0,stage.flash-dt);
    const light=stage.flash*1.9*intensity();
    const outdoors=room.id==='yard';
    stage.sky+=((room.inside?.09:outdoors?2.5:1)-stage.sky)*unit(dt*2.8);
    if(stage.moon)stage.moon.intensity=stage.base*stage.sky+light;
    stage.hemi.intensity=.032*stage.sky+(room.id==='van'?.23:0);
    for(const s of spots){s.shade.position.x=s.p.x+.055*Math.sin(time*.86+s.p.z);s.pool.material.opacity=.045+light*.36;}
    for(const [i,o] of curtains.entries()){
      if(dist(o.position)>9)continue;
      const v=o.geometry.attributes.position,side=o.userData.side;
      const closing=Math.pow(Math.max(0,Math.sin(time*.095+Math.floor(i/2)*1.6)),5);
      const drift=Math.sin(time*.93+i);
      for(let j=0;j<v.count;j++){
        const u=(j%25)/24-.5,h=Math.floor(j/25)/9;
        v.setX(j,u*.25+(u-side*.5)*closing*.55+h*h*drift*.048);
        v.setZ(j,.065+.038*Math.sin(u*34+drift*h)+h*h*(.09+.075*Math.sin(time*1.38+u*3+i)));
      }
      v.needsUpdate=true;o.geometry.computeVertexNormals();
    }
    for(const s of spots){
      if(!s.pane&&w.glassPanes.length)s.pane=w.glassPanes.find(g=>g.pos.distanceTo(s.p)<.5);
      if(s.pane?.broken){s.shade.visible=false;if(s.ice)s.ice.visible=s.mark.visible=false;continue;}
      if(!s.ice)continue;
      const t=time-s.start;
      s.ice.material.opacity=unit(t*.6)*unit((13-t)*.27);
      s.ice.visible=t<13;s.mark.material.opacity=.81*unit((t-1.4)*2.8);
    }
    for(const [i,o] of stage.fog.entries()){o.rotation.y=l.yaw;o.position.y=.12+.045*Math.sin(time+i);}
    if(l.sanity<20&&room.inside&&!l.cctvOpen)cam.rotation.z+=Math.sin(time*.83)*.019;
  }

  function apply(e){
    if(!active)return;
    if(['tilt','print','swing','scratch','tv','stair','drag'].includes(e.kind)&&getRoomAt(l.x,l.z).inside)stage.oddity=true;
    const p=vec(e.x,e.y,e.z);
    if(e.kind==='tv'){stage.signal=11;noise('nailScrape',stage.tv.position,.5,.69,1.4);}
    if(e.kind==='water'&&stage.taps[e.room]){
      const tap=stage.taps[e.room];
      if(tap.group.visible)return;
      tap.t=0;tap.drip=-1;tap.group.visible=true;runTap(tap,0);
      api.kit.stream(tap.source,14);
    }
    if(e.kind==='radio')api.kit.radio();
    if(e.kind==='swing')stage.swing=9;
    if(e.kind==='puppet'){stage.puppet=9;noise('childLaugh',stage.doll.position,.35,.76,1.8);}
    if(e.kind==='cry')api.kit.line('mourning',vec(5,4,-3));
    if(e.kind==='scratch'){
      noise('nailScrape',p,.41,.58,1.85);
      if(!quiet()&&w.doors.some(d=>!d.isCloset&&d.open&&dist(d.pos)<4))api.kit.line('door',p);
    }
    if(e.kind==='drag')noise('doorCreak',p,.65,.48,2.2);
    if(e.kind==='stair')stage.steps={index:0,next:time};
    if(e.kind==='chair')for(const c of asset('diningChair'))c.rotation.y=Math.atan2(p.x-c.position.x,p.z-c.position.z);
    if(e.kind==='burn'){
      const rl=w.roomLights.get(e.room);if(rl&&!rl.burnt){rl.flickerTimer=2.7;rl.failing=2.6;}
    }
    if(e.kind==='bed')dent(e.index);
    if(e.kind==='print'&&!prints[e.index]){
      const s=spots[e.index];if(!s||s.pane?.broken)return;
      const mark=plane(.17,.215,new THREE.MeshBasicMaterial({map:tex().handprint,transparent:true,opacity:.72,depthWrite:false,side:THREE.DoubleSide,color:0x9ba3ae}));
      mark.position.copy(s.p);mark.rotation.copy(s.shade.rotation);mark.translateX(.05);mark.translateY(.21);mark.translateZ(.014);mark.rotation.z=-.23;prints[e.index]=mark;s.start=time;s.mark=mark;
      s.ice=plane(.76,.78,new THREE.MeshBasicMaterial({map:stage.ice,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
      s.ice.position.copy(s.p);s.ice.rotation.copy(s.shade.rotation);s.ice.translateY(.18);s.ice.translateZ(.009);
      if(getRoomAt(l.x,l.z).inside)noise('nailScrape',s.p,.38,.64,1.6);
    }
    if(e.kind==='tilt'||e.kind==='fall'){
      const painting=asset('fadedFrontierPainting')[e.index];
      if(!painting)return;
      // The case portrait sits directly above the TV. A fall buries the clue behind it.
      if(e.kind==='tilt'||painting.userData.asset==='ex_portrait')painting.rotation.z=.15;
      else if(!painting.userData.loose){
        painting.userData.loose=true;
        effects.push({obj:painting,type:'fall',start:painting.position.y,t:0,base:painting.position.y>3?3.25:0});
      }
    }
    if(e.kind==='claim'){
      const rl=w.roomLights.get(e.room);
      if(rl)rl.flickerTimer=1.3;
      if(!house['claim:'+e.room]&&getRoomAt(l.x,l.z).id===e.room)noise('breakerBoom',p,.34,.46,1.45);
    }
    if(['tilt','fall','chair','print','burn','claim'].includes(e.kind)){
      const key=['tilt','fall','print'].includes(e.kind)?e.index:e.kind==='chair'?'dining':e.room;
      house[e.kind+':'+key]=e;
    }
  }
  function pack(){return active?house:null;}
  function sync(s){
    if(active&&s)for(const [k,e] of Object.entries(s))if(!house[k])apply(e);
  }
  function dent(index){
    const g=asset('antiqueBed')[index];if(!g||!g.children.length||g.userData.dent)return;
    g.updateWorldMatrix(true,true);
    const center=bedspots[[1,2,0][index]];
    const o=g.getObjectByProperty('isMesh',true);if(!o)return;
    const geom=o.geometry=o.geometry.clone(),v=geom.attributes.position;
    const selected=[],axis=vec(0,1,0).transformDirection(o.matrixWorld.clone().invert());
    const scale=o.getWorldScale(vec()).y;
    const p=vec();
    for(let i=0;i<v.count;i++){
      p.fromBufferAttribute(v,i).applyMatrix4(o.matrixWorld);
      const r=Math.hypot(p.x-center.x+center.dx*.22,p.z-center.z+center.dz*.22);
      if(r<.51&&p.y>3.57&&p.y<4.11)selected.push([i,vec().fromBufferAttribute(v,i),.108*(1-r/.51)**2/scale]);
    }
    g.userData.dent=true;effects.push({obj:g,type:'dent',t:0,v,selected,axis});
  }
  function footsteps(){
    if(trail>0)return;
    trail=16;
    for(let i=0;i<6;i++){
      const p=toward(.72+i*.39,i%2?.09:-.09);if(!clear(p))break;
      const mat=new THREE.MeshStandardMaterial({map:tex().footprint,transparent:true,opacity:0,depthWrite:false,roughness:.035,side:THREE.DoubleSide,color:0x587080,emissive:0x131c22});
      const o=plane(.14,.278,mat);
      o.rotation.set(-Math.PI/2,l.yaw+Math.PI,0,'YXZ');o.position.copy(p);o.position.y+=.055;
      if(i%2)o.scale.x=-1;
      effects.push({obj:o,type:'foot',t:-i*.54,dispose:()=>{mat.dispose();o.geometry.dispose();}});
    }
  }
  function animateChanges(dt){
    const count=effects.length;
    for(let i=count-1;i>=0;i--){
      const e=effects[i],t=e.t+=dt,o=e.obj;
      if(e.type==='fall'){
        o.rotation.x=-Math.PI*.5*unit(t*1.75);o.position.y=Math.max(e.base+.08,e.start-4.9*t*t);
        o.position.z+=dt*.94;
        if(o.position.y<=e.base+.08){audio.propClatter(o.position);effects.splice(i,1);}
      }else if(e.type==='dent'){
        const point=vec();
        for(const [j,original,size] of e.selected){
          point.copy(original).addScaledVector(e.axis,-size*Math.sin(Math.PI*unit(t/6)));
          e.v.setXYZ(j,point.x,point.y,point.z);
        }
        e.v.needsUpdate=true;
        if(t>=6){o.userData.dent=false;effects.splice(i,1);}
      }else if(e.type==='foot'){
        if(t>=0&&!e.heard){e.heard=true;noise('woodStep',o.position,.18,.63,.34);}
        o.material.opacity=unit(t*6)*unit((15-t)*.25)*.91;
        if(t>15){o.removeFromParent();e.dispose();effects.splice(i,1);}
      }
    }
    if(stage.steps){
      if(m.huntActive||m.banished||scares.active||event||!l.alive)stage.steps=null;
      else if(time>=stage.steps.next){
        const i=stage.steps.index++,u=i/5;
        noise('woodStep',vec(.11*(i%2?1:-1),3.24-u*3,-5.52+u*3),.44+.05*i,.68+.045*(i%2),.44);
        stage.steps.next=time+range(.49,.78);if(i===5)stage.steps=null;
      }
    }
    trail-=dt;
    for(const [rid,rl] of w.roomLights){
      if(rl.failing>0){
        rl.failing-=dt;
        if(rl.failing<=0){
          rl.burnt=true;audio.glassShatter(rl.light.position);
          for(let i=0;i<7;i++){
            const shard=mesh(new THREE.TetrahedronGeometry(range(.009,.026)),basic(0xb9cbd1,.48));
            shard.position.copy(rl.light.position);
            w.glassShards.push({mesh:shard,vel:vec(range(-1,1),-1,range(-1,1)),rotVel:vec(3,5,6),life:.66});
          }
        }
      }
      if(rl.burnt){rl.light.intensity=0;rl.on=false;rl.bulbMat.color.setHex(0x131316);}
    }
    for(const k of ['signal','swing','puppet'])stage[k]=Math.max(0,stage[k]-dt);
    stage.tv.visible=stage.signal>0;stage.tv.material.map.offset.y=time*6.9;
    stage.glow.intensity=stage.signal>0?.52+.47*Math.random():0;
    for(const tap of Object.values(stage.taps))runTap(tap,dt);
    if(stage.swing)for(const c of w.chandeliers)c.group.rotation.z+=.19*Math.sin(time*3.2)*unit(stage.swing*.37);
    if(stage.puppet)stage.dollHead.rotation.y=Math.sin(time*1.5)*1.3;
    window.__NURSERY_PUPPET = stage.puppet > 0;
  }
  // The demon spreads from its own room to the nearest unclaimed part of the house.
  const claimed=rid=>active&&m.ghostType?.id==='demon'&&(rid===m.ghostRoom.id||!!house['claim:'+rid]);
  function spread(){
    if(m.ghostType.id!=='demon'||time<stage.spread)return;
    const rooms=api.rooms().filter(r=>r.inside);
    const center=r=>vec((r.minX+r.maxX)*.5,r.floor*3.25+1.45,(r.minZ+r.maxZ)*.5);
    const occupied=rooms.filter(r=>claimed(r.id)).map(center);
    let next,best=Infinity;
    for(const room of rooms){
      if(claimed(room.id))continue;
      const v=center(room);
      for(const o of occupied){
        const score=v.distanceTo(o)+(o.y===v.y?0:2.3);
        if(score<best){best=score;next=room;}
      }
    }
    stage.spread=time+range(26,42);
    if(!next)return;
    const {x,y,z}=center(next);
    broadcast({t:'houseChange',kind:'claim',room:next.id,x,y,z});
  }
  function teamProgress(dt){
    const team=[...m.players.values()].filter(p=>p.alive&&getRoomAt(p.x,p.z,p.y).inside);
    if(!team.length||m.ended||m.banished)return;
    stage.teamTime+=dt;
    for(const p of team)stage.teamRooms.add(getRoomAt(p.x,p.z,p.y).id);
    if(m.huntActive||m.ghostVisible||event||scares.active||time<quietEnd)return;
    if(stage.teamTime>=stage.nextSoft&&stage.softCount<2){
      const p=pick(team),room=getRoomAt(p.x,p.z,p.y);
      const nearest=spots.map((s,i)=>({s,i})).filter(({s,i})=>!prints[i]&&!s.pane?.broken)
        .sort((a,b)=>a.s.p.distanceToSquared(vec(p.x,p.y+1.5,p.z))-b.s.p.distanceToSquared(vec(p.x,p.y+1.5,p.z)))[0];
      const index=asset('fadedFrontierPainting').findIndex(o=>getRoomAt(o.position.x,o.position.z,o.position.y>3?3.25:0).id===room.id);
      const kind=room.id==='living'&&!stage.visits.has('tv')?'tv':index>=0&&!stage.softCount?'tilt':nearest?'print':'stair';
      if(kind==='tv')stage.visits.add('tv');
      broadcast({t:'houseChange',kind,room:room.id,index:kind==='print'?nearest.i:index});
      stage.softCount++;stage.nextSoft+=range(25,33);houseTime=time+18;
    }
    if(stage.teamTime<72||time<stage.nextDoor)return;
    for(const d of w.doors){
      if(d.locked||d.isFront||d.isCloset||d===grabbing?.d||Math.abs(d.angle-d.targetAngle)>.09)continue;
      const n=d.axis==='x'?'x':'z',k=n==='x'?'z':'x';
      const close=team.filter(p=>Math.abs(p.y+1.2-d.pos.y)<.58&&Math.hypot(p.x-d.pos.x,p.z-d.pos.z)<2.25);
      if(!close.length){stage.doorPass.delete(d);continue;}
      if(close.some(p=>Math.hypot(p.x-d.pos.x,p.z-d.pos.z)<1.05))continue;
      const p=close[0],side=Math.sign(p[n]-d.pos[n]);
      const last=stage.doorPass.get(d);stage.doorPass.set(d,side);
      if(last===side||Math.abs(p[k]-d.pos[k])>.86)continue;
      const inFront=(d.pos.x-p.x)*Math.sin(p.yaw)+(d.pos.z-p.z)*Math.cos(p.yaw)<-1;
      if(d.open?(!last||inFront):!inFront)continue;
      if(Math.random()>.16)continue;
      broadcast({t:'doorUpdate',doorId:d.id,open:!d.open,locked:false,slam:d.open,snap:true});
      stage.nextDoor=time+range(40,75);break;
    }
  }
  function houseEvent(){
    if(!(net.isHost||net.isSolo)||stage.teamTime<60||time<houseTime||m.huntActive||m.banished||event||m.ghostVisible||scares.active||time<quietEnd)return;
    houseTime=time+range(14,24);
    const here=[...m.players.values()].filter(p=>p.alive&&getRoomAt(p.x,p.z,p.y).inside);
    if(!here.length)return;
    spread();
    const p=pick(here),id=m.ghostType.id,room=getRoomAt(p.x,p.z,p.y);
    const options=['stair','swing','print','scratch','tilt','drag'];
    if(p.sanity<80)options.push('door','door');
    if(id==='puppeteer')options.push('puppet','tv','puppet','drawer','drawer');
    if(id==='demon'&&time>55&&claimed(room.id))options.push('burn','burn','burn','burn');
    if(id==='poltergeist')options.push('fall','fall','chair','drawer');
    if(id==='oni'&&here.length>1)options.push('swing','door','fall');
    if(id==='mourner')options.push('cry','cry','cry');
    if(room.id==='living')options.push('tv','tv','tilt');
    if(stage.taps[room.id])options.push('water','water','water');
    if(room.id==='dining')options.push('chair','chair','radio','radio');
    if(bedspots.some(b=>b.room===room.id))options.push('bed','bed','bed');
    if(p.sanity<58)options.push('burn','fall');
    let kind=pick(options);
    const door=w.doors.find(d=>!d.open&&!d.isCloset&&!d.isFront&&!d.locked&&
      Math.abs(d.pos.y-p.y-1.2)<.9&&Math.hypot(d.pos.x-p.x,d.pos.z-p.z)<5&&
      (d.pos.x-p.x)*Math.sin(p.yaw)+(d.pos.z-p.z)*Math.cos(p.yaw)>.6);
    if(kind==='door'&&door){
      broadcast({t:'doorUpdate',doorId:door.id,open:false,targetAngle:.34,locked:false,ajar:true});return;
    }
    if(kind==='drawer'){
      const i=Math.floor(Math.random()*w.drawers.length);
      const d=w.drawers[i];if(d)api.toggleDrawer(d);kind=id==='puppeteer'?'puppet':'drag';
    }
    if(kind==='burn'&&(!w.roomLights.get(room.id)?.on||Object.keys(house).filter(k=>k.startsWith('burn')).length>=4))kind='swing';
    if(kind==='door')kind='scratch';
    const pos=door?.pos||pick(w.closets).door.pos;
    const paintings=asset('fadedFrontierPainting');
    const nearest=spots.map((s,i)=>({i,dist:s.p.distanceTo(vec(p.x,p.y+1.55,p.z))})).filter(({i})=>!prints[i]&&!spots[i].pane?.broken).sort((a,b)=>a.dist-b.dist)[0];
    const index=kind==='print'?(nearest?.i??0):kind==='bed'?['master_bed','guest_bed','kids_room'].indexOf(room.id):
      Math.max(0,paintings.findIndex(o=>getRoomAt(o.position.x,o.position.z,o.position.y>3?3.25:0).id===room.id));
    broadcast({t:'houseChange',kind,index,room:room.id,x:kind==='scratch'?pos.x:p.x,y:pos.y,z:kind==='scratch'?pos.z:p.z});
  }
  function tick(dt,now,len){
    if(!active||m.ended)return;
    time+=dt;const room=getRoomAt(l.x,l.z);
    if(api.rehearsal&&net.isSolo){
      api.rehearsal.run({actor,stage,bedspots,bedData,spawn,interrupt,doorPeek,windowWatch,pathClear});
      if(!api.paused()&&!document.hidden&&event)play(dt,len>.04);
      return;
    }
    if(!net.micEnabled||!$('voice-repeat').checked)echo='';
    if(l.alive&&!l.cctvOpen&&!api.paused()){
      if(room.inside){stage.sawHouse=true;stage.inside+=dt;stage.rooms.add(room.id);}
      if(!m.huntActive&&!scares.active)react(dt);
    }
    if(net.isHost||net.isSolo)teamProgress(dt);
    if(!l.cctvOpen){stage.feed=watch=0;stage.label=false;}
    weather(dt,room);animateChanges(dt);houseEvent();
    // Host tracks both bathrooms for every investigator. One tap event per room and contract.
    if((net.isHost||net.isSolo)&&!m.banished){
      for(const [id,player] of m.players){
        if(!player.alive){stage.previousRooms.delete(id);continue;}
        const before=stage.previousRooms.get(id),nowRoom=getRoomAt(player.x,player.z,player.y).id;
        if(before!==nowRoom&&['bathroom','master_bath'].includes(before)&&!stage.visits.has('tap'+before)){
          stage.visits.add('tap'+before);broadcast({t:'houseChange',kind:'water',room:before});
        }
        stage.previousRooms.set(id,nowRoom);
      }
    }
    if(roomId!==room.id){
      if(roomId)stage.visits.add(roomId);
      if(!m.banished&&l.alive&&stage.teamTime>60&&room.id==='dining'&&stage.visits.has('dining')&&net.isHost){
        broadcast({t:'houseChange',kind:'chair',x:l.x,y:l.y,z:l.z});noise('doorCreak',vec(-6.6,.52,-7.2),.39,.67);
      }
      if(!m.banished&&l.alive&&room.id==='living'&&net.isHost&&stage.teamTime>60&&!stage.visits.has('tv')){stage.visits.add('tv');broadcast({t:'houseChange',kind:'tv'});}
      roomId=room.id;arrival=time;
      stage.startle=room.inside&&major()&&room.id!=='living'&&
        !event&&!glass&&!m.huntActive&&!m.ghostVisible&&!bedspots.some(b=>b.room===room.id)&&
        Math.random()<(l.sanity<50?.32:.22);
      if(bed&&room.id===bed.room)cancelCry();
    }
    if(m.banished||!l.alive){cancelCry();stage.stagger=0;stage.wounded=false;document.body.classList.remove('field-injury','haunt-blink');if(event)stop();if(glass?.overlay)glass.overlay.visible=false;glass=null;return;}
    if(scares.active||m.ghostVisible||m.huntActive||(window.__GHOST_ARBITER&&window.__GHOST_ARBITER!=='haunt')){
      if(scares.active||event?.mode!=='closet')interrupt();
      if(scares.active||!m.huntActive||(window.__GHOST_ARBITER&&window.__GHOST_ARBITER!=='haunt'))return;
    }
    if(api.paused()||document.hidden){if(event)stop();return;}

    if(room.inside&&!quiet()&&!event&&!bed&&!m.huntActive&&!l.cctvOpen&&time-arrival>4){
      const source=toward(-1.75,.45).setY(l.y);
      if(room.id==='kids_room'&&!stage.visits.has('song')){
        if(api.kit.line('nursery',vec(7.45,4.3,-2.58)))stage.visits.add('song');
      }else if(l.currentTemp<3&&!stage.visits.has('shiver')){
        if(api.kit.line('cold',source))stage.visits.add('shiver');
      }else if(time>(stage.nextPhrase||0)){
        stage.nextPhrase=time+range(32,57);
        const group=!stage.warned?'warning':l.sanity<44&&turns>1?'turn':m.ghostType.id==='mourner'?'mourning':
          l.currentTemp<4?'cold':pick(['whisper','mourning','whisper']);
        if(api.kit.line(group,source))stage.warned=true;
      }
    }
    if(!m.huntActive&&observers())reflection(dt);
    director(dt,len>.04,room);
    if(room.inside&&!quiet()&&!m.huntActive&&time-arrival>2&&l.sanity<72&&trail<=0&&Math.random()<dt*.025)footsteps();
  }
  function grip(clientY){
    const u=api.target();if(!active||!l.alive||l.cctvOpen||u?.interactType!=='door')return false;
    const d=w.doors.find(d=>d.id===u.doorId);if(!d||d.locked)return false;
    grabbing={d,angle:d.angle,y:clientY,dirty:false,at:0};api.reach();return true;
  }
  function moveDoor(id,p){
    const d=w.doors.find(o=>o.id===p.doorId),s=m.players.get(id);
    if(!active||!s?.alive||!d||d.locked||Math.hypot(s.x-d.pos.x,s.y+1-d.pos.y,s.z-d.pos.z)>3.4||!Number.isFinite(p.angle))return;
    const angle=clamp(p.angle,0,1.48);
    broadcast({t:'doorUpdate',doorId:d.id,open:angle>.67,targetAngle:angle,silent:true,locked:false});
  }
  function pull(dx){
    if(!grabbing)return false;
    const g=grabbing;
    if(Math.abs(dx)<1)return true;
    g.angle=clamp(g.angle+dx*.011,0,1.48);g.dirty=true;
    if(time>g.at){g.at=time+.07;emitAction({t:'moveDoor',doorId:g.d.id,angle:g.angle});}return true;
  }
  function touchPull(y){if(grabbing&&grabbing.y!=null){pull(grabbing.y-y);grabbing.y=y;}}
  function release(cancel=false){
    if(!grabbing)return;
    const {d,angle,dirty}=grabbing;grabbing=null;
    if(cancel||d.locked||dist(d.pos)>3.4)return;
    if(dirty)emitAction({t:'moveDoor',doorId:d.id,angle});
    else emitAction({t:'toggleDoor',doorId:d.id});
  }
  let touchLean=0;
  for(const [id,value] of [['lean-l',-1],['lean-r',1]]){
    const btn=$(id);
    btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);touchLean=value;};
    btn.onlostpointercapture=()=>touchLean=0;
  }
  function lean(dt,keys){
    if(!active||!l.alive||l.cctvOpen)return;
    const side=touchLean||(keys.KeyQ?-1:keys.KeyZ?1:0);
    const off=toward(0,.32*side);
    leaning+=((isSegmentBlocked(l.x,l.z,off.x,off.z,false,l.floorY)?0:side)-leaning)*Math.min(1,dt*12);
    const p=toward(0,.32*leaning);
    cam.position.x=p.x;cam.position.z=p.z;cam.rotation.z-=leaning*.135;
  }
  return {begin,end,tick,interrupt,contact,treatment,wounded:()=>!!stage.wounded,locked:()=>active&&event?.mode==='sleep',busy:()=>!!event,suppressActor:flag=>{if(actor?.root&&flag)actor.root.visible=false;},teamReady:()=>stage.teamTime>=120&&stage.teamRooms.size>=2&&time>=quietEnd&&(!net.isSolo||stage.encounter&&stage.inside>=stage.peakAt),teamQuiet:()=>stage.teamTime<60,claimed,realFeed:()=>!stage.temp,headTurn,glassVisitor,mirror,quiet,rest,pack,sync,apply,cameraFeed,finishFeed,
    remember,lean,grip,moveDoor,pull,touchPull,release};
}
