'use strict';
// Calibrate the original skinned FPHandMesh. All distances in the grip table
// are millimetres in the instrument's grasp frame, +Z facing the thumb pad.
const FieldHands=(()=>{
  const upright=-Math.PI/2;
  // pose, right edge, finger centre, rear face, thumb face, pitch, roll, finger bends
  const grips={
    emf:['emf',73,-59,-24,34,upright,0,[.35,.418,.474,.71]],
    spiritBox:['radio',53,-49,10,54,upright,0,[.49,.58,.8,1.24]],
    thermometer:['thermo',36,-51,16,50,0,0,[.69,.85,1.4,2.6]],
    uv:['uv',35,-39,-32,32,upright,1.09,[.52,.57,.57,.62]],
    camera:['camera',108,-42,4,85,0,0,[.34,.43,.41,.34]],
    book:['book',121,-83,-13,18,upright,0,[.32,.36,.39,.37]],
    cctv:['cctv',62,-94,-14,36,0,0,[.49,.53,.46,.36]],
    crucifix:['cross',29,-74,-6,11,0,0,[.76,.89,1.33,2.45]],
    salt:['salt',40,-19,-32,32,0,0,[.48,.58,.79,1.13]],
    smudge:['smudge',31,-52,-19,26,-1.208,0,[.68,.84,1.2,2.12]]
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
        emf:[-.51,-.96,.56,-.245],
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
    // Both palms track the same folded tripod, which runs across the lower frame.
    const carry=poses.pose_cctv;
    carry.rPos=[.145,-.157,-.368];carry.lPos=[-.149,-.157,-.368];
    carry.rRot=[-1.65,.18,.08];carry.lRot=[-1.65,-.18,-.08];
    carry.lCurls=carry.rCurls={anatomical:true,t1:-.22,t2:-.34,spread:.12,opposition:-.51,f:[-.685,-.62,-.51,-.44]};
    const hand=rotate(carry.rRot,'XZY').setPosition(...carry.rPos).multiply(socket);
    const folded=hand.invert().multiply(rotate([0,0,-Math.PI/2]).setPosition(.196,-.193,-.485));
    mounts.cctv={pos:position(folded),rot:angles(folded,'XYZ')};
    const lowered=poses.pose_shotgun;
    for(const key of ['lPos','rPos'])lowered[key][1]-=.092;
  }
  function carryCamera(group,field){
    if(!group)return;
    const data=group.userData;
    data.inHouse=field;
    if(data.folded){
      data.folded.visible=field;
      data.original.visible=!field;
    }else if(field&&!data.loading){
      data.loading=true;
      data.cameraSource().then(proto=>{
        data.loading=false;
        const source=proto?.getObjectByProperty('isMesh',true);
        if(!source)return;
        // Compress only the legs towards the collar. The placed camera stays full size.
        const geometry=source.geometry.clone(),p=geometry.attributes.position;
        for(let i=0;i<p.count;i++){
          const h=p.getY(i)-.055;
          const radius=h<0?.245/(1-4.65*h):.28;
          p.setXYZ(i,(p.getX(i)+.137)*radius,h*(h<0?.69:.31),p.getZ(i)*radius);
        }
        geometry.computeVertexNormals();geometry.computeBoundingSphere();
        data.folded=new THREE.Mesh(geometry,source.material);
        data.folded.name='Folded field camera';
        group.add(data.folded);
        carryCamera(group,data.inHouse);
      });
    }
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
    carryCamera(rig.toolObjects.cctv,field);
  }
  return {fit,calibrate};
})();
