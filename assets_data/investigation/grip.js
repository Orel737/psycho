'use strict';
// Calibrate the original skinned FPHandMesh. All distances in the grip table
// are millimetres in the instrument's grasp frame, +Z facing the thumb pad.
const FieldHands=(()=>{
  const upright=-Math.PI/2;
  // pose, right edge, finger centre, rear face, thumb face, pitch, roll, finger bends
  const grips={
    emf:['emf',63,-61,-25,33,upright,0,[.38,.405,.36,.33]],
    spiritBox:['radio',53,-49,10,54,upright,0,[.42,.45,.405,.36]],
    thermometer:['thermo',32,-54,9,55,0,0,[.56,.59,.54,.36]],
    uv:['uv',35,-39,-32,32,upright,1.09,[.43,.46,.41,.38]],
    camera:['camera',108,-42,4,85,0,0,[.34,.43,.41,.34]],
    book:['book',121,-83,-13,18,upright,0,[.32,.36,.39,.37]],
    cctv:['cctv',62,-94,-14,36,0,0,[.49,.53,.46,.36]],
    crucifix:['cross',32,-74,-6,11,0,0,[.61,.56,.51,.49]],
    salt:['salt',40,-19,-32,32,0,0,[.36,.35,.33,.32]],
    smudge:['smudge',31,-52,-19,26,-1.208,0,[.56,.52,.48,.45]]
  };
  const matrix=()=>new THREE.Matrix4();
  const rotate=(angles,order='XYZ')=>matrix().makeRotationFromEuler(new THREE.Euler(...angles,order));
  function calibrate(mounts,poses){
    const socket=rotate([Math.PI/2,0,0]).setPosition(-.004,.068,-.032);
    const mount=m=>rotate(m.rot).setPosition(...m.pos);
    const reference=socket.clone().multiply(mount(mounts.emf)).multiply(rotate([upright,0,0]));
    const palm=new THREE.Vector3(.049,-.022,.001).applyMatrix4(reference);
    const position=m=>new THREE.Vector3().setFromMatrixPosition(m).toArray();
    const angles=(m,order)=>new THREE.Euler().setFromRotationMatrix(m,order).toArray().slice(0,3);
    for(const [id,[pose,x,y,z0,z1,pitch,roll,bend]] of Object.entries(grips)){
      const spec=poses['pose_'+pose],m=mounts[id];
      const view=rotate(spec.rRot,'XZY').setPosition(...spec.rPos).multiply(socket).multiply(mount(m));
      const frame=rotate([pitch,roll,0]);
      const scale=id==='emf'||id==='spiritBox'?.92:1;
      const center=new THREE.Vector3(x,y,(z0+z1)*.5).multiplyScalar(.001*scale);
      const grip=reference.clone().setPosition(0,0,0);
      grip.setPosition(palm.clone().sub(center.applyMatrix4(grip)));
      const local=grip.multiply(frame.invert());
      const wrist=view.multiply(local.clone().invert());
      const offset=socket.clone().invert().multiply(local);
      spec.rRot=angles(wrist,'XZY');spec.rPos=position(wrist);
      m.pos=position(offset);m.rot=angles(offset,'XYZ');
      const [t1,opposition,spread,t2]=({
        emf:[-.5,-.95,.55,-.16],
        spiritBox:[-.46,-.82,.53,-.06],
        thermometer:[-.42,-.76,.38,-.13],
        book:[-.44,-.44,.38,-.28],
        smudge:[-.34,-.71,.39,-.1],
        crucifix:[-.43,-.71,.29,-.16],
        salt:[-.22,-.59,.62,-.16],
        camera:[-.46,-.86,.54,-.17],
        cctv:[-.46,-.79,.38,-.11]
      })[id]||[-.20,-.37,.43,-.24];
      spec.rCurls={t1,t2,f:bend.map(a=>-a),spread,opposition};
      spec.rCurls.anatomical=true;
      if(['cctv','crucifix'].includes(id))spec.lPos=[-.21,-.44,-.14];
      if(id==='book'){
        spec.lPos=[-spec.rPos[0]+.003,spec.rPos[1]+.026,spec.rPos[2]+.002];
        spec.lRot=[spec.rRot[0],-spec.rRot[1],-spec.rRot[2]];
        spec.lCurls={...spec.rCurls};
      }
    }
    const lowered=poses.pose_shotgun;
    for(const key of ['lPos','rPos'])lowered[key][1]-=.092;
  }
  function fit(rig){
    for(const side of ['L','R']){
      const arm=rig.armSides[side];
      for(const mesh of arm.fallbackMeshes)mesh.visible=!arm.model;
      if(arm.model)arm.model.visible=true;
      FieldSkin.fit(arm.skinMesh,rig.gripMap==='mansion',side);
    }
    const field=rig.gripMap==='mansion';
    const sage=rig.toolObjects.smudge?.userData;
    if(sage?.sprig)sage.sprig.rotation.x=(field?-1:1)*Math.PI/2.6;
    const led=rig.toolObjects.camera?.userData.recLed;
    if(led)led.visible=!field;
    const tripod=rig.toolObjects.cctv?.userData.tripod;
    if(tripod)tripod.position.set(field?.042:0,field?-.146:-.125,field?-.006:.004);
    const indicators=rig.toolObjects.cctv?.userData.status;
    if(indicators)for(const mesh of indicators)mesh.visible=!field;
  }
  return {fit,calibrate};
})();
