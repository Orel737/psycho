import {vehicle,limit,blend,FORK,STOP} from './handling.js?v=ride1';
import {buildRoute} from './road.js?v=ride1';
import {shots} from './arrival.js?v=ride1';

function tires(audio){
  const ctx=audio.ctx;
  if(!ctx)return null;
  const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), level=ctx.createGain();
  src.buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  const noise=src.buffer.getChannelData(0);
  for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1;
  src.loop=true;filter.type='lowpass';level.gain.value=0;
  src.connect(filter).connect(level).connect(audio.master||ctx.destination);src.start();
  return {
    update(s){
      const v=Math.abs(s.speed), gravel=s.d<FORK||s.shoulder;
      filter.frequency.setTargetAtTime((gravel?630:380)+v*24,ctx.currentTime,.08);
      level.gain.setTargetAtTime(.024+Math.min(v,24)*(gravel?.006:.003)+s.shock*.09,ctx.currentTime,.035);
    },
    dispose(){src.stop();src.disconnect();filter.disconnect();level.disconnect();}
  };
}

// The rear rims are batched around a common axle in the game GLB.
function axles(T,model,rig){
  const root=model.getObjectByName('Impala1967'),rear=new T.Group();
  rear.position.set(0,.341,-1.21);
  for(const o of [...root.children])if(o.isMesh&&o.material?.name.startsWith('Wheel |')){
    o.position.sub(rear.position);rear.add(o);
  }
  root.add(rear);
  const {Knuckle_L:left,Knuckle_R:right,Suspension:body}=rig.parts;
  return {
    animate(s){
      const [fl,fr,rl,rr]=s.contacts;
      // rig.update restores the body and both knuckle orientations each frame.
      left.rotateX(s.spin);right.rotateX(s.spin);rear.rotation.x=s.spin;
      left.position.y=.341+fl;right.position.y=.341+fr;rear.position.y=.341+(rl+rr)/2;
      body.position.y+=s.lift;body.rotateX(-s.pitch);body.rotateZ(-s.roll);
    },
    dispose(){
      left.position.y=right.position.y=.341;
      for(const o of [...rear.children]){o.position.add(rear.position);root.add(o);}
      rear.removeFromParent();
    }
  };
}

export function drive(T,api,car,model,rig,hud){
  const {scene,camera,local:l}=api, road=buildRoute(T,scene),wheels=axles(T,model,rig);
  const s=vehicle(), noise=tires(api.audio);
  const park=car.position.clone(),parkRot=car.rotation.y;
  const old={fov:camera.fov,far:camera.far,near:camera.near};
  const p=new T.Vector3(), aim=new T.Vector3(),up=new T.Vector3(0,1,0);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedOut=hud.querySelector('.speed'),cue=hud.querySelector('.route-cue'),distance=hud.querySelector('.distance');
  const assist=hud.querySelector('[data-drive="assist"]');
  let cut=-1,elapsed=0,previousYaw=0,previousPitch=0,look=0,tilt=0,previousD=s.d;
  let approachX,approachYaw,closing=0;
  camera.near=.032;camera.far=116;
  camera.updateProjectionMatrix();
  rig.set('Engine',1);rig.set('Headlights',1);rig.set('Seat',1);
  // Make room for the driveway through the mansion's randomized tree ring.
  const hidden=scene.children.filter(o=>o.visible&&o.position.z>14&&o.position.z<29&&
    Math.abs(o.position.x-park.x)<4.4&&['CylinderGeometry','ConeGeometry'].includes(o.geometry?.type));
  for(const o of hidden)o.visible=false;
  function frame(dt,gas,brake,steering,gear,running){
    elapsed+=dt;
    if(cut<0){
      // A closing-speed governor eases into the parking shot without a cut
      // from full road speed to walking pace.
      const maximum=Math.sqrt(5.2**2+2*5.35*Math.max(0,s.d-STOP));
      const slowing=s.speed>maximum;
      if(slowing){gas=0;brake=Math.max(.93,brake);}
      s.drive(dt,running&&elapsed>1.42?gas:0,brake,steering,gear);
      if(s.d<=STOP){
        cut=0;approachX=s.x;approachYaw=s.yaw;
        closing=limit(s.speed,.2,6.4);
        document.body.classList.add('impala-shot');
      }
    }
    if(cut>=0){
      cut=Math.min(1,cut+dt/5);
      const f=1-blend(cut,0,.82),oldD=s.d;
      s.x=park.x+(approachX-park.x)*f;
      s.d=STOP*(1-cut)**2+(5.2-closing)*5*cut*(1-cut)**2;
      s.yaw=approachYaw*(1-blend(cut,0,.44))+(approachX-park.x)*.12*Math.sin(Math.PI*cut)*f;
      s.speed=dt>0?(oldD-s.d)/dt:0;s.spin+=(oldD-s.d)/.336;
      s.roll*=.87;s.lift*=.85;s.shock*=.84;s.contacts.fill(0);
      s.pitch=-.007*Math.sin(Math.PI*cut)-.005*Math.sin(18*cut)*cut*(1-cut);
      s.steer*=.89;gas=0;brake=cut>.18?1:0;
    }
    car.position.set(s.x,park.y,park.z+s.d);car.rotation.y=parkRot+s.yaw;
    rig.set('Steering',s.steer);rig.set('Throttle',gas);rig.set('Brake',brake);
    rig.update(dt);rig.roadFeedback(s.roll,s.pitch,s.speed,s.shock);wheels.animate(s);noise?.update(s);
    if(cut<0){
      look=limit(look+(l.yaw-previousYaw),-1.42,1.42);
      tilt=limit(tilt+(l.pitch-previousPitch),-.85,.64);
      if(Math.abs(l.yaw-previousYaw)<.00001)look*=Math.exp(-dt*1.24);
      if(Math.abs(l.pitch-previousPitch)<.00001)tilt*=Math.exp(-dt*1.6);
      const sway=reduced?.2:1;
      p.set(-.409,1.104+s.lift*sway,.076).applyAxisAngle(up,s.yaw).add(car.position);
      camera.position.copy(p);
      camera.rotation.set(-.106+tilt+s.pitch*sway,s.yaw+look,s.roll*sway,'YXZ');
      camera.fov=70+Math.abs(s.speed)*.12;
      speedOut.textContent=String(Math.round(Math.abs(s.speed)*3.6));
      distance.textContent=Math.ceil(s.d)+' м';
      const remaining=s.d-FORK;
      cue.textContent=!running?'I   Зажигание':gear===0?'G   Выберите передачу':gear===2?'G   Включите D':
        elapsed<1.42?'Запуск двигателя':s.shoulder?'Обочина · сбросьте газ':
        remaining>80?'Р–17   /   Шоссе':remaining>0?'↗   Съезд через '+Math.ceil(remaining)+' м':
        s.d<49?'Лагерь · притормозите':s.speed>14?'Неровности · сбросьте газ':'Просёлок   /   Морозово';
      if(previousD>=FORK&&s.d<FORK)hud.classList.add('dirt');
      else if(s.d>=FORK)hud.classList.remove('dirt');
      previousD=s.d;
    }else{
      // Sample the camera track exported from the Blender arrival take.
      const t=(reduced?.97:cut)*(shots.length-1),i=Math.min(shots.length-2,Math.floor(t)),a=shots[i],b=shots[i+1];
      camera.position.fromArray(a.eye).lerp(p.fromArray(b.eye),t-i).add(car.position);
      aim.fromArray(a.aim).lerp(p.fromArray(b.aim),t-i).add(car.position);
      camera.lookAt(aim);
      camera.fov=limit(a.fov+(b.fov-a.fov)*(t-i),25,60)+limit((1.65-camera.aspect)*29,0,32);
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    previousYaw=l.yaw=camera.rotation.y;previousPitch=l.pitch=camera.rotation.x;
    l.x=camera.position.x;l.y=camera.position.y;l.z=camera.position.z;
    road.update(dt,s.d,camera,s.speed);
    return cut>=1;
  }
  return {frame,state:s,get cut(){return cut;},toggleAssist(){
    s.assist=!s.assist;assist.setAttribute('aria-pressed',String(s.assist));
  },dispose(){
    wheels.dispose();road.dispose();noise?.dispose();
    car.position.copy(park);car.rotation.y=parkRot;
    Object.assign(camera,old);camera.updateProjectionMatrix();
    for(const o of hidden)o.visible=true;
    document.body.classList.remove('impala-shot');
  }};
}
