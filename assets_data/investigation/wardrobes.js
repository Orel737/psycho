// Freestanding casework for the mansion. Keep the original moving leaf, its
// interaction proxies and its network ID. All new trim is fixed to the carcass.
const Wardrobes=(()=>{
  const placements=[
    // x, z, face, floor, depth, hinge on the high-coordinate jamb
    [1.61,-8.34,'pz',0,1.04,false],      // linen press in the lower hall
    [8.24,-4.49,'nx',0,1.02,true],       // study, between the bookcase and sash
    [-8.22,-5.50,'px',3.25,1.06,true],   // master bedroom, clear of the bathroom
    [4.24,-9.20,'pz',3.25,.97,true]      // archive, away from the hall door
  ];

  // The scan has a few normals from the back of the recessed panels welded
  // into their fronts. Repair only the large, front-facing field triangles,
  // leaving the bevels and hardware alone. All instances share the geometry.
  const repaired=new WeakSet();
  function finish(model,door){
    model.traverse(part=>{
      if(!part.isMesh)return;
      const g=part.geometry;
      if(g.index&&!repaired.has(g)){
        const {position:p,normal:n}=g.attributes;
        const idx=g.index.array;
        for(let i=0;i<idx.length;i+=3){
          const a=idx[i],b=idx[i+1],c=idx[i+2];
          const x=p.getX(a),y=p.getY(a);
          const area=(p.getX(b)-x)*(p.getY(c)-y)-(p.getX(c)-x)*(p.getY(b)-y);
          if(area<.003||Math.min(p.getZ(a),p.getZ(b),p.getZ(c))<.13)continue;
          for(const j of [a,b,c])n.setXYZ(j,0,0,1);
        }
        n.needsUpdate=true;
        repaired.add(g);
      }
      part.material=part.material.clone();
      part.material.color.multiplyScalar(door.pos.y<0?.53:door.pos.y>3?.68:.77);
    });
  }

  function install({scene,worldState,createCloset}){
    for(const [x,z,facing,y,depth,reverse] of placements){
      createCloset(x,z,facing,y,depth);
      if(!reverse)continue;
      const door=worldState.closets[worldState.closets.length-1].door;
      const axis=door.axis==='x'?'z':'x';
      door.reverseHinge=true;
      door.pivot.position[axis]=2*door.pos[axis]-door.pivot.position[axis];
      door.pivot.scale[axis]=-1;
      door.swing*=-1;
    }
    const oak=new THREE.TextureLoader().load('./assets_data/textures/wood/dark_oak_trim.jpg');
    oak.encoding=THREE.sRGBEncoding;
    oak.wrapS=oak.wrapT=THREE.RepeatWrapping;
    oak.anisotropy=4;
    const material=new THREE.MeshStandardMaterial({
      map:oak,bumpMap:oak,bumpScale:.004,roughness:.68,vertexColors:true
    });
    const cube=new THREE.BoxGeometry().toNonIndexed();
    for(const {bounds:b,door} of worldState.closets){
      const x=(b.minX+b.maxX)*.5,z=(b.minZ+b.maxZ)*.5;
      const depth=door.axis==='x'?b.maxX-b.minX+.24:b.maxZ-b.minZ+.24;
      const angle=door.axis==='x'?Math.sign(door.pos.x-x)*Math.PI*.5:0;
      const profile=b.yBase<0?0:b.yBase>3?(x<0?2:1):1;
      const mesh=new THREE.Mesh(cabinet(cube,depth,profile,x+z),material);
      mesh.name='Oak case | '+door.id;
      mesh.position.set(x,b.yBase,z);
      mesh.rotation.y=angle;
      mesh.castShadow=mesh.receiveShadow=true;
      scene.add(mesh);
    }
    cube.dispose();
  }

  // One draw per cabinet. Grain follows each board's long axis, with its
  // own offset, so the rails and upright stiles read as separate cuts of wood.
  function cabinet(cube,depth,profile,seed){
    const {position:p,normal:n}=cube.attributes;
    const xyz=[],normals=[],colors=[],uv=[];
    const tone=profile===0?[.85,.71,.59]:profile===1?[1.24,1,.86]:[1.05,.86,.75];
    const front=depth*.5;
    function board(w,h,d,x,y,z,shade,tilt=0){
      const c=Math.cos(tilt),s=Math.sin(tilt);
      seed+=.371;
      for(let k=0;k<p.count;k++){
        const a=p.getX(k)*w,b=p.getY(k)*h,t=p.getZ(k)*d;
        const nx=n.getX(k),ny=n.getY(k),nz=n.getZ(k);
        xyz.push(x+a*c-b*s,y+b*c+a*s,z+t);
        normals.push(nx*c-ny*s,ny*c+nx*s,nz);
        const length=w>h&&w>d?a:d>h?t:b;
        const cross=nx?(d>h?b:t):ny?(w>d?t:a):w>h?b:a;
        uv.push(cross*.97+seed,length*.63+seed*.7);
        const v=shade*(1+.08*p.getY(k));
        colors.push(tone[0]*v,tone[1]*v,tone[2]*v);
      }
    }
    // Stepped oak crown with shadow lines and a shallow overhanging drip.
    for(const [y,h,w,shade] of [
      [2.229,.055,1.528,.66],[2.271,.036,1.55,1.04],
      [2.302,.035,1.574,.47],[2.329,.025,1.59,1.21]
    ])board(w,h,depth+w-1.455,0,y,.018,shade);
    if(profile===2){
      // Split pediment on the older bedroom cupboards.
      for(const k of [-1,1]){
        board(.72,.073,.076,k*.35,2.409,front+.041,.87,-k*.19);
        board(.76,.027,.094,k*.355,2.451,front+.038,1.13,-k*.19);
      }
      board(.094,.149,.093,0,2.427,front+.037,.66);
      board(.126,.032,.121,0,2.51,front+.037,1.05);
    }
    for(const k of [-1,1]){
      // The reveal and fluting stop short of both the moving panel and sill.
      board(.084,2.17,.042,k*.718,1.116,front+.077,.78);
      for(const i of [-1,0,1])
        board(.009,1.807,.009,k*.718+i*.019,1.129,front+.101,1.24);
      for(const y of [.141,2.109]){
        board(.105,.126,.053,k*.723,y,front+.08,.87);
        for(const t of [-1,1])board(.111,.016,.061,k*.723,y+t*.063,front+.081,1.17);
      }
      // Plinth returns, recessed side panels and thin raised beads.
      board(.055,.14,depth+.083,k*.741,.09,.002,.64);
      board(.068,.029,depth+.087,k*.741,.165,.004,1.17);
      for(const t of [-1,1]){
        board(.023,2.045,.093,k*.759,1.19,t*(front-.06),.91);
        board(.009,1.845,.015,k*.766,1.196,t*(front-.116),1.29);
      }
      for(const y of [.218,.895,2.155])
        board(.024,.082,depth-.22,k*.759,y,0,.9);
      for(const [y,h] of [[.557,.567],[1.524,1.147]]){
        board(.007,h,depth-.256,k*.753,y,0,.49);
        board(.012,h-.047,depth-.303,k*.759,y,0,.81);
      }
    }
    // Lining inside the hiding space, where the player can see it up close.
    for(let i=-4;i<=4;i++)
      board(.139,2.18,.013,i*.142,1.1,-front+.056,.54+.085*Math.cos(seed+i));
    board(1.295,.092,.036,0,1.89,-front+.076,.75);
    const g=new THREE.BufferGeometry();
    for(const [key,data] of [['position',xyz],['normal',normals],['uv',uv],['color',colors]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(data,key==='uv'?2:3));
    return g;
  }
  return {install,finish};
})();
