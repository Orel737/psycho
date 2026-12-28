// Hands are independent of the inventory pose, but share its anatomical bind
// corrections and skin atlas. The reference frame is the column, not the camera.
export async function createGrip(THREE,model) {
  const wheel=model.getObjectByName('Steering');
  if(!wheel)throw Error('Missing Impala steering wheel');
  const {scene}=await new THREE.GLTFLoader().loadAsync('assets_data/fp_hands_rigged.glb');
  const V=(...p)=>new THREE.Vector3(...p), Q=()=>new THREE.Quaternion();
  const column=new THREE.Group();
  column.name='Driver | hands';
  column.position.copy(wheel.position);
  // Local +X to driver's right, +Y toward chest, +Z down along wheel face.
  // Rebuild the basis from the spindle so loading mid-turn is also safe.
  const axis=V(0,1,0).applyQuaternion(wheel.quaternion);
  const right=V(-1,0,0);
  const down=V().crossVectors(right,axis).normalize();
  right.crossVectors(axis,down).normalize();
  column.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,axis,down));
  const neutral=column.quaternion.clone().invert();
  column.visible=false;
  column.add(scene);
  wheel.parent.add(column);
  const resources=new Set(), sides=[];
  // Measured grip centres in the skinned hand, plus independent wrist roll,
  // pitch, splay and finger flexion for the asymmetric source meshes.
  const settings={
    R:[.0838,-.0543,-.429,-.151,.291,[.455,.529,.65,.712],[-.078,-.309,-.427,.332]],
    L:[.081,-.052,-.305,-.179,.272,[.501,.578,.745,.945],[-.145,-.05,-.023,.26]]
  };
  const digits=['index','middle','ring','pinky'];
  const flex=[[1,1.18,.61],[.78,.92,.47],[.53,.65,.34],[.31,.40,.23]];
  const splay=[-.022,0,.025,.038];
  const baseScale=.9, handScale=.76;
  for(const side of ['L','R']){
    const s=side==='R'?1:-1;
    const mesh=scene.getObjectByName('FPHandMesh'+side);
    const bones=mesh.skeleton;
    const bone=name=>bones.getBoneByName(name+side);
    const root=scene.getObjectByName('FPArmature'+side);
    const upper=bone('upperArm'),fore=bone('forearm'),wrist=bone('wrist');
    resources.add(mesh.geometry).add(mesh.material).add(bones);
    for(const t of Object.values(mesh.material))if(t?.isTexture)resources.add(t);
    if(typeof FieldSkin!=='undefined')FieldSkin.fit(mesh,true,side);
    resources.add(mesh.geometry).add(mesh.material);
    mesh.frustumCulled=false;
    mesh.material.roughness=.71;
    mesh.material.envMapIntensity=.38;
    mesh.material.emissive.copy(mesh.material.color);
    mesh.material.emissiveMap=mesh.material.map;
    mesh.material.emissiveIntensity=.128;
    root.scale.setScalar(baseScale);
    wrist.scale.setScalar(handScale/baseScale);
    const [y,z,roll,pitch,yaw,curl,thumb]=settings[side];
    const tilt=Q().setFromEuler(new THREE.Euler(pitch,s*roll,s*yaw,'XZY'));
    const anchor=V(.008*s,y,z).multiplyScalar(handScale);
    const grip=Q().setFromAxisAngle(V(1,0,s).normalize(),Math.PI);
    const fingers=digits.map(name=>[1,2,3].map(i=>bone(name+i)));
    // The source thumb axes differ. Roll each pad onto the leather once
    // in joint space, without accumulating twist during repeated turns.
    const thumb1=bone('thumb1'),thumb2=bone('thumb2');
    const padTwist=Q().setFromAxisAngle(V(s<0?.45:-.57,.76,s<0?-.61:-.31).normalize(),-s*.49);
    const palm=Q(),target=Q(),lower=Q(),alignment=Q(),direction=V(),forward=V();
    const hand=V(),elbow=V(),shoulder=V(),reach=V();
    const foreLength=wrist.position.y*baseScale,upperLength=fore.position.y*baseScale;
    // Transport the wrist's twist up the sleeve, keeping both elbows low
    // and outside the wheel instead of rotating the arms around the column.
    function aim(out,from,to){
      direction.subVectors(to,from).normalize();
      forward.set(0,1,0).applyQuaternion(target);
      return out.copy(alignment.setFromUnitVectors(forward,direction)).multiply(target);
    }
    sides.push((angle,release)=>{
      palm.setFromAxisAngle(up,angle+s*.475).multiply(grip);
      target.copy(palm).multiply(tilt);
      hand.set(0,0,.190).sub(anchor).applyQuaternion(palm);
      // Solve a two-link arm from the seated shoulder to the wrist. The elbow
      // bends down and out. At full reach allow the shoulder to follow through.
      shoulder.set(s*.149,.443,.006);
      reach.subVectors(hand,shoulder);
      const d=Math.min(reach.length(),upperLength+foreLength-.003);
      reach.normalize();
      shoulder.copy(hand).addScaledVector(reach,-d);
      const along=(upperLength**2-foreLength**2+d*d)/(2*d);
      elbow.set(s*.46,0,1);
      elbow.addScaledVector(reach,-elbow.dot(reach)).setLength(Math.sqrt(Math.max(0,upperLength**2-along**2)));
      elbow.add(shoulder).addScaledVector(reach,along);
      root.position.copy(shoulder);
      aim(upper.quaternion,shoulder,elbow);
      aim(lower,elbow,hand);
      fore.quaternion.copy(upper.quaternion).invert().multiply(lower);
      wrist.quaternion.copy(lower).invert().multiply(target);
      for(let d=0;d<4;d++)for(let j=0;j<3;j++){
        const f=curl[d]*flex[d][j]*(1-.065*release);
        fingers[d][j].rotation.set(-f,0,j===0?s*splay[d]:0);
      }
      thumb1.rotation.set(thumb[0],s*thumb[2],s*thumb[3]);
      thumb2.rotation.set(thumb[1],0,0);
      thumb2.quaternion.multiply(padTwist);
      thumb2.rotation.z+=s*.016;
    });
  }
  const up=V(0,1,0),relative=Q();
  let last=NaN;
  function update(dt,visible,steer){
    column.visible=!!visible;
    if(!visible)return;
    // Read actual rotation after rig easing. Near full lock, let the rim
    // slide through slightly relaxed fingers before the arms would cross.
    relative.copy(neutral).multiply(wheel.quaternion);
    const turn=Number.isFinite(relative.y)?2*Math.atan2(relative.y,relative.w):steer*1.623;
    if(Math.abs(turn-last)<1e-5)return;
    last=turn;
    const magnitude=Math.abs(turn),extra=Math.max(0,magnitude-.62);
    const angle=Math.sign(turn)*(Math.min(magnitude,.62)+.367*Math.tanh(extra/.367));
    const release=THREE.MathUtils.smoothstep(extra,0,.47);
    for(const pose of sides)pose(angle,release);
  }
  function dispose(){
    column.removeFromParent();
    for(const resource of resources)resource.dispose?.();
    resources.clear();
  }
  return {update,dispose};
}
