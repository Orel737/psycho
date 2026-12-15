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
  const asset=k=>w.glbProps.filter(o=>o.userData.asset===k);
  const stage={};
  let active=false,time=0,pause=0,quietEnd=0,echo='',echoAt=0,sceneId=0,grabbing=null,leaning=0;
  let event=null,actor=null,twin=null,windowSeen=false,hand=null,eye=null,bed=null,glass=null,house={},mirrorTime=0,lastGlass=null;
  let alone=0,crowd=0,dark=0,turns=0,lastYaw=0,trail=0,arrival=0,roomId='',prior='',houseTime=0,watch=0,hidden=0;
  const effects=[],spots=[],curtains=[],prints=[],bedspots=[
    {room:'kids_room',x:7.18,z:-2.55,dx:-1,dz:0},
    {room:'master_bed',x:-7.68,z:-3.36,dx:0,dz:-1},
    {room:'guest_bed',x:-4.9,z:-10.87,dx:1,dz:0}
  ];
  function end(){
    active=false;api.kit.stopVoice();sceneId++;echo='';grabbing=null;
    if(twin)twin.dispose();
    if(stage.rainSound){try{stage.rainSound.stop();}catch{}stage.rainSound=null;}
    if(stage.dust)cam.remove(stage.dust);
    if(actor)actor.root.removeFromParent();
    for(const e of effects){e.obj.removeFromParent();if(e.dispose)e.dispose();}
    effects.length=0;
    if(eye)eye.visible=false;
    if(hand)hand.visible=false;
    if(glass?.overlay)glass.overlay.visible=false;
    if(audio.master&&audio.ctx){audio.master.gain.cancelScheduledValues(audio.ctx.currentTime);audio.master.gain.value=api.volume();}
    document.body.classList.remove('haunt-blink');
    if(window.speechSynthesis)speechSynthesis.cancel();
    event=actor=twin=glass=null;
  }
  function begin(){
    end();active=api.mansion();if(!active)return;
    api.kit.loadVoices();
    const token=sceneId;
    time=quietEnd=alone=crowd=dark=turns=lastYaw=trail=watch=hidden=mirrorTime=arrival=0;
    pause=6;houseTime=14;windowSeen=false;house={};prior=roomId='';bed=lastGlass=null;
    spots.length=prints.length=curtains.length=0;
    stage.nextPhrase=0;stage.warned=false;stage.visits=new Set();stage.previousRooms=new Map();stage.spread=45;stage.mirrorNext=0;stage.storm=range(15,29);stage.flash=0;stage.feed=0;stage.sawHouse=false;
    initWeather();initProps();
    models.loadAsset('weatheredHands').then(g=>{
      if(!g||token!==sceneId)return;hand=g.clone();hand.scale.setScalar(.29);scene.add(hand);hand.visible=false;
    });
    const url=api.ghostRig.getDesiredVariantUrl();
    api.ghostRig.preloadMeshyGLB(url).then(async buf=>{
      if(!buf||token!==sceneId)return;
      const gltf=await new THREE.GLTFLoader().parseAsync(buf.slice(0),'./');
      if(token!==sceneId)return;
      const root=new THREE.Group(),body=gltf.scene,skin=body.getObjectByProperty('isSkinnedMesh',true);
      if(!skin)return;
      const mixer=new THREE.AnimationMixer(body),clip=gltf.animations.find(c=>/idle/i.test(c.name))||gltf.animations[0];
      if(clip)mixer.clipAction(clip).play();
      const bones={};for(const b of skin.skeleton.bones)bones[b.name.replace(/^mixamorig/,'')]=b;
      body.traverse(o=>{if(!o.isMesh)return;o.visible=o.isSkinnedMesh;o.frustumCulled=false;
        o.material.transparent=true;o.material.roughness=.96;o.material.emissive.setHex(0x151e22);o.material.emissiveIntensity=.59;});
      root.visible=false;root.add(body);scene.add(root);const base=Object.entries(bones).filter(([k])=>/Arm|UpLeg|Leg|Head|Spine$/.test(k)).map(([k,b])=>[k,b.quaternion.clone()]);
      actor={root,body,mixer,bones,skin,base};
    }).catch(e=>console.warn('Watcher unavailable',e));
  }
  function quiet(){return active&&(time<quietEnd||!!event||!!glass);}
  function rest(){
    if(!active)return;
    quietEnd=time+range(45,90);pause=Math.max(pause,quietEnd);
    if(net.isHost)m.screamerEventCooldown=Math.max(m.screamerEventCooldown,quietEnd-time);
  }
  function hush(){
    if(!audio.master)return;
    const t=audio.ctx.currentTime,g=audio.master.gain;
    g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);
    g.linearRampToValueAtTime(0,t+.16);g.setValueAtTime(0,t+.89);g.linearRampToValueAtTime(api.volume(),t+1.15);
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
      const p=toward(d,side);if(clear(p))return p;
    }
    return null;
  }
  function place(p,yaw,mode,opacity=1){
    if(!actor)return;
    const {root,body,bones:b,skin}=actor;
    root.visible=true;root.position.copy(p);root.rotation.set(0,yaw,0);body.rotation.set(0,0,0);body.position.set(0,0,0);
    skin.material.opacity=opacity;
    skin.material.color.setHex(0xb89886);
    skin.material.emissive.setHex(mode==='window'?0x7993a3:0x100d0c);
    body.scale.setScalar(1);
    if(mode==='seated'){
      body.position.y=-.32;
      for(const side of ['Left','Right']){
        if(b[side+'UpLeg'])b[side+'UpLeg'].rotation.x-=1.41;
        if(b[side+'Leg'])b[side+'Leg'].rotation.x+=1.52;
      }
    }else if(['crawl','ceiling','table'].includes(mode)){
      body.rotation.x=1.27;body.position.set(0,.12,-.9);
      if(mode==='ceiling'){root.rotation.z=Math.PI;root.position.y+=p.y>2?2.72:2.96;}
      if(b.Head)b.Head.rotation.x-=1.04;
      for(const [i,side] of ['Left','Right'].entries()){
        const f=Math.sin(time*9+i*Math.PI);
        if(b[side+'Arm'])b[side+'Arm'].rotation.x+=1.15+.38*f;
        if(b[side+'UpLeg'])b[side+'UpLeg'].rotation.x-=.64+.22*f;
        if(b[side+'Leg'])b[side+'Leg'].rotation.x+=1.1;
      }
    }else if(mode==='peek'&&b.Spine)b.Spine.rotation.z+=.27;
  }
  function lookAt(p){return Math.atan2(l.x-p.x,l.z-p.z);}
  function spawn(mode,p,duration,extra={}){
    if(event||!p)return false;
    event={mode,p:p.clone(),t:0,duration,yaw:lookAt(p),phase:0,...extra};
    prior=mode;pause=time+duration+range(10,21);return true;
  }
  function interrupt(){
    if(event)stop();
    if(glass?.overlay)glass.overlay.visible=false;
    glass=null;mirrorTime=0;
  }
  function stop(){
    if(stage.backlight)stage.backlight.visible=false;
    if((event?.mode==='closet'||event?.mode==='wardrobe')&&event.door)event.door.pivot.rotation.y=event.door.angle*event.door.swing;
    event=null;if(actor)actor.root.visible=false;if(twin)twin.root.visible=false;
    if(hand)hand.visible=false;if(eye)eye.visible=false;
    document.body.classList.remove('haunt-blink');
  }
  function cloneHunter(){
    if(!twin){twin=new api.TeammateAvatar('visitor','');twin.label.visible=false;twin.root.visible=false;}
    return twin;
  }
  function play(dt,moving){
    const e=event;if(!e)return;
    const t=e.t+=dt,p=e.p;
    if(t>e.duration||l.cctvOpen||!l.alive||m.banished||m.ended||Math.abs(l.floorY-p.y)>1.52&&e.mode!=='window'||(m.huntActive&&e.mode!=='closet')){stop();return;}
    let fade=unit(t*3)*unit((e.duration-t)*3);
    if(e.mode==='wardrobe'){
      const d=e.door;
      if(d.open||d.locked||dist(d.pos)<.91){stop();return;}
      d.pivot.rotation.y=d.swing*(d.angle+.16*unit(t*.91)*unit(e.duration-t));
      place(p,e.yaw,'stand',fade*.83);
      if(l.flashOn&&sight(p,1.5)>.981&&t>1.45)stop();
      return;
    }
    if(e.mode==='clone'||e.mode==='extra'){
      const a=cloneHunter(),pos=p.clone().lerp(e.goal,unit(t*.35));
      if(sight(pos)<.03&&t>1.2||dist(pos)<.78){stop();return;}
      if(t===dt)a.root.position.copy(p);
      const spin=unit((t-2)*.48);
      a.root.visible=true;
      a.updateFromState({x:pos.x,y:p.y,z:pos.z,yaw:e.yaw+Math.PI*spin,pitch:0,alive:true,toolId:e.tool,flashOn:false},dt,0);
      a.headPivot.rotation.y=.74*Math.sin(spin*Math.PI);return;
    }
    if(e.mode==='closet'){
      if(!isPlayerHidden()||e.door.open){stop();return;}
      if(e.phase<4&&t>.69*e.phase){
        const q=p.clone();q.x+=e.dx*(1+e.phase);q.z+=e.dz*(1+e.phase);step(q,3-e.phase++);return;
      }
      const a=unit((t-4.4)*1.6)*unit((e.duration-t)*2);
      e.door.pivot.rotation.y=e.door.swing*a*.08;
      const pos=e.door.pos;
      eye.visible=a>0;eye.position.set(pos.x+e.dz*.55-e.dx*.075,l.y+.045,pos.z+Math.abs(e.dx)*.55-e.dz*.075);
      eye.lookAt(cam.position);eye.position.y+=(a-1)*.084;eye.scale.y=a*(1-.95*Math.exp(-(((t-6.2)*12)**2)));
      return;
    }
    if(e.mode==='bed'){
      if(!e.phase){
        if(hand){hand.visible=t<2.15;hand.rotation.set(-1.4,e.yaw,0,'YXZ');hand.position.copy(p).addScaledVector(e.dir,unit(t*.56)*.43-unit((t-1.9)*4)*.6);hand.position.y+=.12;}
        if(t>2.2&&l.crouch&&l.pitch<-.22&&sight(p,.12)>.76&&dist(p)<3.1){
          e.phase=t;e.duration=t+3.45;hush();
        }
        return;
      }
      const u=t-e.phase;if(u<1.75)return;
      const q=p.clone().lerp(toward(.42),unit((u-1.75)*.87));
      place(q,lookAt(q),'crawl',unit((u-1.75)*4));
      if(u>2.62){stop();scares.start('lunge',q);}return;
    }
    if(e.mode==='corridor'){
      const blink=(t>1.8&&t<2.04)||(t>3.19&&t<3.46);
      document.body.classList.toggle('haunt-blink',blink);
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
    if(e.mode==='window'){
      stage.backlight.visible=true;stage.backlight.material.opacity=.78*fade;
    }
    if(e.mode==='ceiling')p.lerp(toward(1.14),dt*.31);
    if(e.mode==='peek')p.lerp(e.goal,dt*1.6);
    if(e.mode==='seated')e.yaw=Math.atan2(-e.dir.x,-e.dir.z);
    place(p,e.mode==='window'?0:e.yaw,e.mode,fade);
    const seen=sight(p,e.mode==='ceiling'?2.42:e.mode==='table'?.48:1.5);
    if(seen>.78)e.noticed=true;
    if(e.noticed&&(seen<.22||l.flashOn&&seen>.97&&t>1.05&&['stand','peek','table'].includes(e.mode)||dist(p)<.96))stop();
  }
  function doorPeek(){
    for(const {door:d,bounds:b} of w.closets){
      if(d.open||d.locked||dist(d.pos)>5||dist(d.pos)<1||Math.abs(b.yBase-l.floorY)>1)continue;
      const p=d.pos.clone().setY(b.yBase);
      if(sight(p)<.48||isSegmentBlocked(l.x,l.z,p.x,p.z,true,l.floorY))continue;
      if(d.axis==='x'){p.z+=.49;p.x+=Math.sign((b.maxX+b.minX)/2-p.x)*.24;}
      else{p.x+=.49;p.z-=.24;}
      return spawn('wardrobe',p,5,{door:d});
    }
    for(const d of w.doors){
      if(!d.open||d.isFront||Math.abs(d.pos.y-l.floorY-1.2)>.7||dist(d.pos)>6||dist(d.pos)<1)continue;
      const p=d.pos.clone().setY(l.floorY);
      if(sight(p)<.34||isSegmentBlocked(l.x,l.z,p.x,p.z,true,l.floorY))continue;
      const side=d.axis==='x'?'z':'x';p[side]+=.68;
      const goal=p.clone();goal[side]-=.3;
      return spawn('peek',p,4,{goal});
    }return false;
  }
  function choose(room,group){
    const id=m.ghostType.id, sanity=l.sanity,team=group.length>0;
    const p=ahead(sanity<=20&&Math.random()<.48),type=pick(['ceiling','stand','stand']);
    if(id==='shade'&&group.some(([,q])=>Math.abs(q.y-l.floorY)<1.4&&dist(q)<4.4)){pause=time+8;return;}
    if(sanity>=80&&id!=='mimic'){
      if(id==='shade'||Math.random()<.32){if(doorPeek())return;}
      if(id==='puppeteer')noise('doorKnob',toward(1.8).setY(.6+l.floorY),.33,.78,.35);
      else if(id==='mourner')noise('childCry',toward(3).setY(l.y),.28,.86,2.2);
      else if(p&&Math.random()<.24)spawn('stand',p,2.8);
      else noise('doorCreak',toward(-2).setY(l.y),.22,.72,1.35);
      pause=time+range(17,29);return;
    }
    const hall=['hall','upper_hall','foyer','passage'].includes(room.id);
    if((id==='mimic'||team&&(crowd>9||sanity<40))&&prior!=='clone'&&prior!=='extra'){
      const partner=team?pick(group)[1]:{toolId:api.getActiveSlot()?.toolId};
      const start=ahead(true);
      if(p&&start&&dist(p)>2&&!isSegmentBlocked(start.x,start.z,p.x,p.z,true,l.floorY)){
        const extra=Math.random()<.44;
        spawn(extra?'extra':'clone',extra?p:start,5.6,{goal:p,tool:partner.toolId||'emf',yaw:l.yaw});
        return;
      }
      whisper(true);pause=time+17;return;
    }
    if(turns>3.6&&p){turns=0;spawn('stand',p,4.3);return;}
    if(hall&&sanity<72&&p&&dist(p)>3.4&&prior!=='corridor'){
      const goal=p.clone().lerp(toward(0),.5);
      if(clear(goal)){hush();spawn('corridor',p,5.3,{goal});return;}
    }
    if(sanity<80&&(dark>6||Math.random()<.2)&&prior!=='footsteps'){
      spawn('footsteps',toward(0),7.4,{approach:dark>6});dark=0;return;
    }
    if(room.id==='dining'&&prior!=='table'){spawn('table',vec(-6.65,0,-7.1),5.6);return;}
    const b=bedspots.find(b=>b.room===room.id);
    if(b&&prior!=='seated'){spawn('seated',vec(b.x,3.25,b.z),6.5,{dir:vec(b.dx,0,b.dz)});return;}
    if((id==='shade'||Math.random()<.49)&&doorPeek())return;
    if(id==='mourner'||id==='banshee'&&m.bansheeTargetId===net.myId){
      noise(id==='mourner'?'childCry':'womanLaugh',toward(-2).setY(l.y),.5,.82,2.2);
    }else if(id==='mimic'||team&&Math.random()<.38)whisper(true);
    else if((alone>10||echo)&&sanity<80&&Math.random()<.45){if(Math.random()<.4)behind();else whisper();}
    else if(p&&!(team&&id==='shade')){spawn(sanity<60?type:'stand',p,sanity>80?2.7:5);return;}
    else noise('doorCreak',toward(-1).setY(l.y),.25,.68,1.55);
    pause=time+range(11,23);
  }
  function director(dt,moving,room){
    const group=[...m.players].filter(([id,p])=>id!==net.myId&&p.alive&&net.peersMeta.has(id));
    const nearest=group.some(([,p])=>Math.abs(p.y-l.floorY)<1.4&&dist(p)<4.4);
    alone=nearest?0:alone+dt;crowd=nearest?crowd+dt:0;
    dark=!w.roomLights.get(room.id)?.on&&!l.flashOn?dark+dt:0;
    turns=Math.max(0,turns-dt*.66)+Math.abs(Math.atan2(Math.sin(l.yaw-lastYaw),Math.cos(l.yaw-lastYaw)));lastYaw=l.yaw;
    if(event){play(dt,moving);return;}
    if(!l.alive||l.cctvOpen||m.banished||m.ended||scares.active||document.hidden)return;
    if(room.inside)stage.sawHouse=true;
    if(m.huntActive){
      hidden=isPlayerHidden()?hidden+dt:0;
      if(hidden>2.4&&!quiet()){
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
    if(!windowSeen&&!room.inside&&l.z>6.4&&l.z<7.67&&actor&&Math.cos(l.yaw)>.4){
      // Only the top of the pane clears the sloped porch roof when leaving the van.
      windowSeen=true;spawn('window',vec(6.38,3.55,-1.57),7);return;
    }
    if(!room.inside||quiet()||m.ghostVisible)return;
    if(room.id==='upper_hall'&&!stage.visits.has('lure')&&!bed){
      bed=pick(bedspots);stage.visits.add('lure');stage.cry=0;
    }
    if(bed){
      if(room.id===bed.room){
        if(stage.cryNode)stage.cryNode.gain.value=0;
        const dir=vec(bed.dx,0,bed.dz);
        spawn('bed',vec(bed.x,3.25,bed.z),15,{dir,yaw:Math.atan2(bed.dx,bed.dz)});
        bed=null;return;
      }
      if(time>stage.cry&&room.id==='upper_hall'&&audio.ctx){
        const dest=audio.createSpatialEmitter(vec(bed.x,3.54,bed.z),{refDist:3,cleanupMs:4800,reverb:.7});
        stage.cryNode=audio.ctx.createGain();stage.cryNode.connect(dest);
        audio.playSample('childCry',{dest:stage.cryNode,vol:.65,sliceDur:3.8,pitch:.87});
        stage.cry=time+7;
      }
    }
    if(time>=pause)choose(room,group);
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
  // Only the viewer sees the phantom feed and the follower. Neither is a real camera.
  function cameraFeed(c,dt){
    if(!active||c.broken||!l.alive||m.banished||scares.active||m.huntActive||m.ghostVisible)return;
    watch+=dt;
    const lens=w.cctvCam;
    if(!stage.feed&&watch>(m.ghostType.id==='phantom'?3.5:5.3)&&stage.sawHouse&&!quiet()&&time>stage.nextFeed){
      const prey=[...m.players].find(([id,p])=>id!==net.myId&&p.alive&&Math.abs(p.y-(c.y||0))<1&&
        getRoomAt(p.x,p.z,p.y).inside&&lens.getWorldDirection(vec()).dot(vec(p.x-c.x,0,p.z-c.z).normalize())>.78&&
        !isSegmentBlocked(c.x,c.z,p.x,p.z,'sight',p.y));
      stage.feed=3.8;stage.follow=prey?.[0];stage.nextFeed=time+(m.ghostType.id==='phantom'?28:65);l.cctvStaticLevel=.74;
    }
    if(stage.feed<=0)return;
    stage.feed=Math.max(0,stage.feed-dt);
    const p=m.players.get(stage.follow);
    if(p?.alive&&actor){
      const pos=vec(p.x+Math.sin(p.yaw)*.78,p.y,p.z+Math.cos(p.yaw)*.78);
      place(pos,Math.atan2(c.x-p.x,c.z-p.z),'stand',.76);stage.temp=actor.root;
    }else if(mirrors.hunter){
      const hunter=mirrors.hunter;
      hunter.avatar.position.set(l.x,0,l.z);hunter.avatar.rotation.y=l.yaw+Math.PI;
      hunter.bones[2].rotation.z=1.39;hunter.bones[4].rotation.z=-1.39;hunter.avatar.visible=true;
      stage.temp=hunter.avatar;
      const pos=toward(-1.45,.22);pos.y=2.05;lens.position.copy(pos);
      lens.lookAt(l.x,1.32,l.z);w.cctvIRLight.position.copy(pos);
      $('cctv-cam-label').textContent='CAM — / НЕИЗВЕСТНЫЙ КАНАЛ';
    }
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
    stage.doll=new THREE.Group();scene.add(stage.doll);stage.doll.position.set(4.2,3.77,-1.85);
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
    stage.tv=plane(.404,.297,new THREE.MeshBasicMaterial({map:screen,color:0xadc6d6}));
    stage.tv.position.set(-3.89,.855,-4.352);stage.tv.rotation.y=-.28;stage.tv.visible=false;
    stage.glow=new THREE.PointLight(0xadccff,0,3.3,1.5);stage.glow.position.set(-3.91,.88,-4.16);scene.add(stage.glow);
    stage.flow=mesh(new THREE.CylinderGeometry(.009,.014,.21,9),basic(0x291112,.85));stage.flow.position.set(6.65,.843,-8.53);
    stage.pool=mesh(new THREE.CircleGeometry(.19,28),basic(0x2b1012,.9));stage.pool.rotation.x=-Math.PI/2;stage.pool.position.set(6.65,.773,-8.47);
    stage.flow.visible=stage.pool.visible=false;
    stage.swing=stage.signal=stage.tap=stage.puppet=0;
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
    if(stage.rainSound)stage.rainGain.gain.value=room.id==='yard'?.043:.012;
    stage.dust.visible=l.flashOn&&l.alive&&!l.cctvOpen;stage.dust.rotation.z=time*.08;
    stage.dust.position.y=Math.sin(time*.37)*.063;
    if(time>stage.storm){
      stage.storm=time+range(37,85);stage.flash=.38;
      noise('breakerBoom',vec(l.x+2,6,l.z-5),stage.sawHouse?.36:.12,.46,2.5,1.65);
    }
    stage.flash=Math.max(0,stage.flash-dt);
    const light=stage.flash*1.9;
    const outdoors=room.id==='yard';
    stage.sky+=((room.inside?.09:outdoors?2.5:1)-stage.sky)*unit(dt*2.8);
    if(stage.moon)stage.moon.intensity=stage.base*stage.sky+light;
    stage.hemi.intensity=.078*stage.sky+(room.id==='van'?.23:0);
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
    const p=vec(e.x,e.y,e.z);
    if(e.kind==='tv'){stage.signal=11;noise('nailScrape',stage.tv.position,.5,.69,1.4);}
    if(e.kind==='water'){
      stage.tap=16;stage.flow.visible=stage.pool.visible=true;
      const up=e.room==='master_bath';
      stage.flow.position.set(up?-8.46:6.65,up?4.108:.843,up?-8.88:-8.53);
      stage.pool.position.set(up?-8.37:6.65,up?4.038:.773,up?-8.88:-8.47);
      api.kit.stream(stage.flow.position,16);
    }
    if(e.kind==='radio')api.kit.radio();
    if(e.kind==='swing')stage.swing=9;
    if(e.kind==='puppet'){stage.puppet=9;noise('childLaugh',stage.doll.position,.35,.76,1.8);}
    if(e.kind==='cry')api.kit.line('mourning',vec(5,4,-3));
    if(e.kind==='scratch'){
      noise('nailScrape',p,.41,.58,1.85);
      if(w.doors.some(d=>!d.isCloset&&d.open&&dist(d.pos)<4))api.kit.line('door',p);
    }
    if(e.kind==='drag')noise('doorCreak',p,.65,.48,2.2);
    if(e.kind==='stair')for(let i=0;i<5;i++)noise('woodStep',vec(0,3.32-i*.53,-6.8+i*.7),.7,.64,.42,i*.72);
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
      if(e.kind==='tilt')painting.rotation.z=.15;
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
    for(const k of ['signal','swing','tap','puppet'])stage[k]=Math.max(0,stage[k]-dt);
    stage.tv.visible=stage.signal>0;stage.tv.material.map.offset.y=time*6.9;
    stage.glow.intensity=stage.signal>0?.52+.47*Math.random():0;
    stage.flow.visible=stage.pool.visible=stage.tap>0;
    if(stage.tap){
      stage.pool.scale.setScalar(unit((16-stage.tap)*.45)*(.96+.04*Math.sin(time*12)));
      stage.flow.scale.x=1+.25*Math.sin(time*24);stage.flow.scale.z=1+.17*Math.cos(time*38);
    }
    if(stage.swing)for(const c of w.chandeliers)c.group.rotation.z+=.19*Math.sin(time*3.2)*unit(stage.swing*.37);
    if(stage.puppet)stage.dollHead.rotation.y=Math.sin(time*1.5)*1.3;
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
  function houseEvent(){
    if(!(net.isHost||net.isSolo)||time<houseTime||m.huntActive||m.banished)return;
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
    if(room.id==='bathroom')options.push('water','water','water');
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
    if(!net.micEnabled||!$('voice-repeat').checked)echo='';
    if(actor){
      for(const [key,base] of actor.base)actor.bones[key].quaternion.copy(base);
      actor.mixer.update(dt*.81);
    }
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
      if(!m.banished&&l.alive&&room.id==='dining'&&stage.visits.has('dining')&&net.isHost){
        broadcast({t:'houseChange',kind:'chair',x:l.x,y:l.y,z:l.z});noise('doorCreak',vec(-6.6,.52,-7.2),.39,.67);
      }
      if(!m.banished&&l.alive&&room.id==='living'&&net.isHost&&time>12&&!stage.visits.has('tv')){stage.visits.add('tv');broadcast({t:'houseChange',kind:'tv'});}
      roomId=room.id;arrival=time;
    }
    if(m.banished||!l.alive){if(event)stop();if(glass?.overlay)glass.overlay.visible=false;glass=null;return;}
    if(scares.active||m.ghostVisible||m.huntActive){
      if(scares.active||event?.mode!=='closet')interrupt();
      if(scares.active||!m.huntActive)return;
    }
    if(api.paused())return;
    if(room.inside&&!quiet()&&!event&&!m.huntActive&&!l.cctvOpen&&time-arrival>4){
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
    if(!m.huntActive)reflection(dt);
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
  return {begin,end,tick,interrupt,claimed,realFeed:()=>!stage.temp,headTurn,glassVisitor,mirror,quiet,rest,pack,sync,apply,cameraFeed,finishFeed,
    remember,lean,grip,moveDoor,pull,touchPull,release};
}
