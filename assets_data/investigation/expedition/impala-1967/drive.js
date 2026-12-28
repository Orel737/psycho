import {vehicle,grade,roadHeight,limit,blend,FORK,STOP} from './handling.js?v=night13';
import {buildRoute} from './road.js?v=night15';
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
  rear.name='Live rear axle';rear.rotation.order='ZXY';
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
      rear.rotation.z=Math.atan2(rl-rr,1.758);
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

// One avatar, three views. Both interior cameras use the articulated wheel
// grip. Trim the overlapping sleeves in bind space, before the pose changes.
// The original geometry is also used by the mansion mirrors, so never edit it.
function driverViews(h){
  const parts=[];
  h.avatar.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!mesh.visible)return;
    const original=mesh.geometry,p=original.attributes.position;
    const indices=original.index?.array, count=indices?.length??p.count;
    const lap=[],body=[],coat=mesh.name==='Hero_WandererCoat';
    const sleeve=i=>{
      const bone=original.attributes.skinIndex.getX(i);
      return bone>=2&&bone<=5;
    };
    for(let i=0;i<count;i+=3){
      const a=indices?indices[i]:i,b=indices?indices[i+1]:i+1,c=indices?indices[i+2]:i+2;
      const x=Math.abs(p.getX(a)+p.getX(b)+p.getX(c))/3;
      const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
      // CC4 is in metres. The two procedural rigs have different bind
      // scales, and the woman's arms hang beside her hips in the source.
      const arm=h.female?sleeve(a)||sleeve(b)||sleeve(c)||y>.04&&y<.72&&x>(y<.39?.151:.172):
        h.isCC4?y>1.04&&x>.196:y>.234&&x>.11;
      // The long coat tails are skinned to the legs for walking. Tuck them
      // out of sight under the occupant instead of bending through the dash.
      if(arm||coat&&y<1.05)continue;
      body.push(a,b,c);
      if(!coat&&y<(h.female?.22:h.isCC4?1.09:.12))lap.push(a,b,c);
    }
    const subset=list=>!list.length?null:list.length===count?original:original.clone().setIndex(list);
    parts.push({mesh,original,lap:subset(lap),body:subset(body)});
  });
  let current;
  function show(view){
    if(view===current)return;
    for(const part of parts){
      part.mesh.visible=!!part[view];
      part.mesh.geometry=part[view]||part.original;
    }
    current=view;
  }
  return {show,dispose(){
    show('original');
    for(const {lap,body,original} of parts){
      if(lap&&lap!==original)lap.dispose();
      if(body&&body!==original)body.dispose();
    }
  }};
}

function seatDriver(T,api,rig){
  const h=api.mirrors?.hunter;
  if(!h?.avatar.parent||!api.driverPose)return null;
  const {avatar,bones,neck}=h,held=api.mirrors.held;
  const heldVisible=held?.visible,views=driverViews(h);
  const scale=avatar.scale.clone();
  // Fit the adult rigs to the 50 cm high bench without pushing the crown
  // through the roof. The source meshes have different neck pivots.
  avatar.scale.multiplyScalar(h.isCC4?.875:.84);
  const hip=h.isCC4?-1.56:-1.71;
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
    frame(car,s,t,dash){
      views.show(t>=0?'original':dash?'body':'lap');
      api.driverPose(h,{squat:.1,stride:0,swing:0,pitch:-.053,headYaw:t<0?s.steer*.23:.17*blend(t,.55,.93),
        held:false,hipRX:hip,hipLX:hip+.02,hipZ:-.13,kneeR:1.06-.08*s.gas,kneeL:1.11});
      avatar.rotation.y=Math.PI+s.yaw;
      // CC4 names the head pivot itself; the other rigs use the base of the neck.
      anchor.set(-.409,(h.isCC4?1.093:1.045)+s.lift,.085).applyAxisAngle(up,s.yaw).add(car.position);
      avatar.position.add(anchor.sub(neck.getWorldPosition(pivot)));
      if(t<0)return;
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
    dispose(){views.dispose();avatar.scale.copy(scale);avatar.visible=false;if(held)held.visible=heldVisible;}
  };
}

export function drive(T,api,car,model,rig,hud){
  const {scene,camera,local:l}=api, road=buildRoute(T,scene),wheels=axles(T,model,rig);
  // The finish pass samples these same lenses even between light pools.
  road.pool.userData.lenses=road.lamps;
  const s=vehicle(), noise=tires(api.audio);
  const restoreVisors=foldVisors(T,rig.parts.Suspension);
  const park=car.position.clone(),parkRot=car.rotation.y;
  const old={fov:camera.fov,far:camera.far,near:camera.near};
  const p=new T.Vector3(), aim=new T.Vector3(),up=new T.Vector3(0,1,0);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedOut=hud.querySelector('.speed'),cue=hud.querySelector('.route-cue'),distance=hud.querySelector('.distance');
  const assist=hud.querySelector('[data-drive="assist"]');
  let cut=-1,elapsed=0,previousYaw=0,previousPitch=0,look=0,tilt=0,previousD=s.d;
  let approachX,approachYaw,closing=0,driver=null,view=0,followYaw=s.yaw;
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
      // The wheel anchors keep sampling the ruts right through the
      // automatic parking manoeuvre; don't snap to a flat cutscene plane.
      s.elevation=grade(s.d);
      const c=s.contacts,k=1-Math.exp(-dt*10);
      for(let i=0;i<4;i++){
        const side=(i%2?1:-1)*.879,axle=i<2?1.814:-1.21;
        const z=s.d-axle*Math.cos(s.yaw)-side*Math.sin(s.yaw);
        const x=s.x-axle*Math.sin(s.yaw)+side*Math.cos(s.yaw);
        c[i]=roadHeight(z,x)-s.elevation;
      }
      s.roll+=k*((c[1]+c[3]-c[0]-c[2])/3.516-s.roll);
      s.lift+=k*((c[0]+c[1]+c[2]+c[3])*.25-s.lift);
      s.shock*=Math.exp(-dt*9);
      s.pitch+=k*((c[0]+c[1]-c[2]-c[3])/6.048-.007*Math.sin(Math.PI*cut)-.005*Math.sin(18*cut)*cut*(1-cut)-s.pitch);
      s.steer*=.89;gas=0;brake=cut>.18?1:0;
    }
    car.position.set(s.x,park.y+s.elevation,park.z+s.d);car.rotation.y=parkRot+s.yaw;
    // Ease the headlights down as the fence and pale house come into the
    // near field. The switch remains entirely in the driver's control.
    const lowBeam=1-.13*blend(s.d,45,21)-.48*blend(s.d,19,3);
    rig.exteriorLights(view===2||cut>=0,lowBeam);
    rig.set('Steering',s.steer);rig.set('Throttle',gas);rig.set('Brake',brake);
    rig.update(dt);rig.roadFeedback(s.roll,s.pitch,s.speed,s.shock,dt,s.steer);wheels.animate(s);noise?.update(s);
    driver??=seatDriver(T,api,rig);
    driver?.frame(car,s,cut,view!==0);
    followYaw+=(s.yaw-followYaw)*(1-Math.exp(-dt*6));
    if(cut<0){
      look=limit(look+(l.yaw-previousYaw),-1.42,1.42);
      tilt=limit(tilt+(l.pitch-previousPitch),-.58,.64);
      if(Math.abs(l.yaw-previousYaw)<.00001)look*=Math.exp(-dt*1.24);
      if(Math.abs(l.pitch-previousPitch)<.00001)tilt*=Math.exp(-dt*1.6);
      const sway=reduced?.2:1;
      if(view===2){
        // Chase from above with yaw lag. Keep the suspension visible below
        // the camera, without feeding the wheel impacts back into this view.
        const trail=blend(s.d,212,164)*blend(s.d,35,65);
        // Rise over the boot as the gate opens up. The left offset puts
        // the farmhouse to the left of the bonnet without a forced yaw.
        const estate=blend(s.d,42,17),gate=blend(s.d,21,13);
        const lateral=estate*blend(camera.aspect,.85,1.6);
        const yaw=followYaw+look,range=7.4+.6*estate+limit((1.55-camera.aspect)*3.5,0,4);
        camera.position.set(-1.88*trail-1.15*lateral,3.04-.14*trail+.3*estate+tilt*2.5,range).applyAxisAngle(up,yaw).add(car.position);
        aim.set(-.46*trail+.32*lateral, .84+.14*trail+.405*estate+.18*gate,-1.96).applyAxisAngle(up,yaw).add(car.position);
        camera.lookAt(aim);
        camera.fov=46.5+limit((1.65-camera.aspect)*19,0,19)+Math.abs(s.speed)*.105+1.9*gate;
      }else if(view===1){
        camera.position.set(.26,1.06+s.lift,-.526).applyAxisAngle(up,s.yaw).add(car.position);
        aim.set(-.402,.974+s.lift,.078).applyAxisAngle(up,s.yaw).add(car.position);
        camera.lookAt(aim);
        camera.fov=54+limit((1.2-camera.aspect)*30,0,22);
      }else{
        camera.position.set(-.409,1.122+s.lift*sway,.071).applyAxisAngle(up,s.yaw).add(car.position);
        camera.rotation.set(-.205+tilt+s.pitch*sway,s.yaw+look,s.roll*sway,'YXZ');
        camera.fov=74;
      }
      speedOut.textContent=String(Math.round(Math.abs(s.speed)*3.6));
      hud.classList.toggle('moving',Math.abs(s.speed)>4);
      distance.textContent=Math.ceil(s.d)+' м';
      const remaining=s.d-FORK;
      cue.textContent=!running?'I   Зажигание':gear===0?'G   Выберите передачу':gear===2?'G   Включите D':
        elapsed<1.42?'Запуск двигателя':s.shoulder?'Обочина · сбросьте газ':
        remaining>80?'Р–17   /   Шоссе':remaining>0?'↗   Съезд через '+Math.ceil(remaining)+' м':
        s.d<49?'Усадьба · притормозите':s.speed>16.5?'Неровности · сбросьте газ':'Просёлок   /   Морозово';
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
    road.update(dt,s.d,camera,s.speed,cut<0?s.sprays:null,car.position,s.yaw,rig.get('StopLamp'),rig.get('Headlights'),rig.get('Engine'));
    return cut>=1;
  }
  return {frame,state:s,lamp:road.pool,lamps:road.lamps,get cut(){return cut;},
  get showHands(){return cut<0;},
  get inCabin(){return cut<0&&view===0;},
  get chase(){return cut<0&&view===2;},
  toggleCamera(){
    if(cut<0){
      view=(view+1)%3;
      if(!driver&&view===1)view=2;
      hud.querySelector('[data-drive=Camera]').textContent=['B · Камера','B · Водитель','B · Сверху'][view];
      look=tilt=0;
    }
    return view!==0;
  },
  toggleAssist(){
    s.assist=!s.assist;assist.setAttribute('aria-pressed',String(s.assist));
  },dispose(){
    rig.exteriorLights(false);
    driver?.dispose();restoreVisors();wheels.dispose();road.dispose();noise?.dispose();
    car.position.copy(park);car.rotation.y=parkRot;
    Object.assign(camera,old);camera.updateProjectionMatrix();
    for(const o of hidden)o.visible=true;
    document.body.classList.remove('impala-shot');
  }};
}
