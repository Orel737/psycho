import {vehicle,limit,blend,FORK,STOP} from './handling.js?v=ride2';
import {buildRoute} from './road.js?v=ride2';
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
      level.gain.setTargetAtTime(Math.min(1,v)*.024+Math.min(v,24)*(gravel?.006:.003)+s.shock*.09,ctx.currentTime,.035);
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

// The export batches both visors with the cabin trim. Fold the pads about
// the chrome pins, keeping the rest of the shared trim in its bind pose.
function foldVisors(T,body){
  const pin=new T.Vector3(0,.964,.513),axis=new T.Vector3(1,0,0),v=new T.Vector3();
  const changed=[];
  body.traverse(mesh=>{
    if(mesh.material?.name!=='12_Caramel')return;
    const original=mesh.geometry;
    const a=original.attributes.position,indices=[];
    for(let i=0;i<a.count;i++){
      v.fromBufferAttribute(a,i);
      if(Math.abs(v.x)>.14&&Math.abs(v.x)<.59&&v.y>.853&&v.y<.976&&v.z>.46&&v.z<.545)indices.push(i);
    }
    if(!indices.length)return;
    const g=mesh.geometry=original.clone(),{position,normal}=g.attributes;
    for(const i of indices){
      v.fromBufferAttribute(position,i).sub(pin).applyAxisAngle(axis,1.39).add(pin);
      position.setXYZ(i,v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).applyAxisAngle(axis,1.39);
      normal.setXYZ(i,v.x,v.y,v.z);
    }
    g.computeBoundingSphere();
    changed.push([mesh,original]);
  });
  return ()=>{for(const [mesh,original] of changed){mesh.geometry.dispose();mesh.geometry=original;}};
}

// In the exterior shot the investigator's full body replaces the isolated
// first-person hands. Use the same avatar the mansion mirrors already load.
function seatDriver(T,api,rig){
  const h=api.mirrors?.hunter;
  if(!h||!api.driverPose)return null;
  const {avatar,bones,neck}=h,held=api.mirrors.held;
  const heldVisible=held?.visible;
  const up=new T.Vector3(0,1,0),anchor=new T.Vector3(),pivot=new T.Vector3();
  const wrist=[avatar.getObjectByName('CC_Base_R_Hand'),avatar.getObjectByName('CC_Base_L_Hand')];
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),hand=a.clone(),pole=a.clone(),line=a.clone();
  const inv=new T.Quaternion(),q=new T.Quaternion();
  function align(bone,from,to){
    bone.parent.getWorldQuaternion(inv).invert();
    q.setFromUnitVectors(from.normalize().applyQuaternion(inv),to.normalize().applyQuaternion(inv));
    bone.quaternion.premultiply(q);
  }
  if(held)held.visible=false;
  avatar.visible=true;
  return {
    frame(car,s,t){
      api.driverPose(h,{squat:.1,stride:0,swing:0,pitch:-.053,headYaw:.17*blend(t,.55,.93),
        held:false,hipRX:-1.44,hipLX:-1.44,hipZ:.045,kneeR:1.08,kneeL:1.16});
      avatar.rotation.y=Math.PI+s.yaw;
      // CC4 names the head pivot itself; the other rigs use the base of the neck.
      anchor.set(-.409,(h.isCC4?1.07:1.01)+s.lift,.103).applyAxisAngle(up,s.yaw).add(car.position);
      avatar.position.add(anchor.sub(neck.getWorldPosition(pivot)));
      for(let i=0;i<2;i++){
        const side=i?-1:1,upper=bones[2+2*i],lower=bones[3+2*i];
        upper.getWorldPosition(a);lower.getWorldPosition(b);
        if(wrist[i])wrist[i].getWorldPosition(c);
        else lower.localToWorld(c.copy(lower.position).multiplyScalar(.86));
        rig.parts.Steering.getWorldPosition(hand);
        hand.add(pivot.set(side*.177,.037,.056).applyAxisAngle(up,s.yaw));
        const u=b.distanceTo(a),v=b.distanceTo(c),d=Math.max(.01,a.distanceTo(hand));
        const reach=limit((u*u+d*d-v*v)/(2*d),0,u);
        line.subVectors(hand,a).normalize();
        pole.set(.37*side,-1,0).applyAxisAngle(up,s.yaw);
        pole.addScaledVector(line,-pole.dot(line)).normalize().multiplyScalar(Math.sqrt(Math.max(0,u*u-reach*reach)));
        align(upper,b.sub(a),pole.addScaledVector(line,reach));
        lower.getWorldPosition(b);
        if(wrist[i])wrist[i].getWorldPosition(c);
        else lower.localToWorld(c.copy(lower.position).multiplyScalar(.86));
        align(lower,c.sub(b),hand.sub(b));
      }
    },
    dispose(){avatar.visible=false;if(held)held.visible=heldVisible;}
  };
}

export function drive(T,api,car,model,rig,hud){
  const {scene,camera,local:l}=api, road=buildRoute(T,scene),wheels=axles(T,model,rig);
  const s=vehicle(), noise=tires(api.audio);
  const restoreVisors=foldVisors(T,rig.parts.Suspension);
  const park=car.position.clone(),parkRot=car.rotation.y;
  const old={fov:camera.fov,far:camera.far,near:camera.near};
  const p=new T.Vector3(), aim=new T.Vector3(),up=new T.Vector3(0,1,0);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedOut=hud.querySelector('.speed'),cue=hud.querySelector('.route-cue'),distance=hud.querySelector('.distance');
  const assist=hud.querySelector('[data-drive="assist"]');
  let cut=-1,elapsed=0,previousYaw=0,previousPitch=0,look=0,tilt=0,previousD=s.d;
  let approachX,approachYaw,closing=0,driver=null;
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
      gas=s.gas;brake=s.brake;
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
      p.set(-.409,1.127+s.lift*sway,.045).applyAxisAngle(up,s.yaw).add(car.position);
      camera.position.copy(p);
      camera.rotation.set(-.17+tilt+s.pitch*sway,s.yaw+look,s.roll*sway,'YXZ');
      camera.fov=74+Math.abs(s.speed)*.10;
      speedOut.textContent=String(Math.round(Math.abs(s.speed)*3.6));
      hud.classList.toggle('moving',Math.abs(s.speed)>4);
      distance.textContent=Math.ceil(s.d)+' м';
      const remaining=s.d-FORK;
      cue.textContent=!running?'I   Зажигание':gear===0?'G   Выберите передачу':gear===2?'G   Включите D':
        elapsed<1.42?'Запуск двигателя':s.shoulder?'Обочина · сбросьте газ':
        remaining>80?'Р–17   /   Шоссе':remaining>0?'↗   Съезд через '+Math.ceil(remaining)+' м':
        s.d<49?'Лагерь · притормозите':s.speed>16.5?'Неровности · сбросьте газ':'Просёлок   /   Морозово';
      if(previousD>=FORK&&s.d<FORK)hud.classList.add('dirt');
      else if(s.d>=FORK)hud.classList.remove('dirt');
      previousD=s.d;
    }else{
      driver??=seatDriver(T,api,rig);
      driver?.frame(car,s,cut);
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
    driver?.dispose();restoreVisors();wheels.dispose();road.dispose();noise?.dispose();
    car.position.copy(park);car.rotation.y=parkRot;
    Object.assign(camera,old);camera.updateProjectionMatrix();
    for(const o of hidden)o.visible=true;
    document.body.classList.remove('impala-shot');
  }};
}
