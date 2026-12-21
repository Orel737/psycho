// Keep the pole and glass visible during loading, including offline starts.
// All three meshes use the same base pivot and lens position as StreetLamp.glb.
export function streetLamps(T,group,lamps,metal,photo){
  const batches=[];
  function instances(name,geometry,material){
    const mesh=new T.InstancedMesh(geometry,material,lamps.length);
    mesh.name='Street lamp | '+name;
    mesh.frustumCulled=false;
    lamps.forEach(({matrix},i)=>mesh.setMatrixAt(i,matrix));
    batches.push(mesh);group.add(mesh);
    return mesh;
  }
  function glass(name){
    const map=photo(T,name,512);
    return new T.MeshPhongMaterial({color:0x182431,map,emissive:0xffb263,emissiveMap:map,
      emissiveIntensity:1.24,bumpMap:map,bumpScale:.021,transparent:true,depthWrite:false,
      opacity:.72,specular:0x151d23,shininess:22});
  }
  const frame=new T.MeshPhongMaterial({map:metal,color:0xc4cbd2,emissive:0x030505,
    specular:0x242a31,shininess:38});
  const path=new T.CatmullRomCurve3([[0,-.06],[0,6.19],[-.14,6.63],[-.59,6.77],[-3.13,6.77]]
    .map(([x,y])=>new T.Vector3(x,y,0)));
  const parts={
    Steel:instances('Steel',new T.TubeGeometry(path,36,.061,7),frame),
    Ribs:instances('Ribs',new T.BoxGeometry(.61,.088,.28).translate(-2.8,6.69,0),glass('ribbed-glass')),
    Lens:instances('Lens',new T.BoxGeometry(.61,.01,.28).translate(-2.8,6.641,0),glass('ripple-glass'))
  };
  const core=new T.SphereGeometry(1,10,6).scale(.244,.024,.107).rotateZ(.09).translate(-2.8,6.692,0);
  instances('Bulb',core,new T.MeshBasicMaterial({color:0xffedbf}));

  async function load(){
    const url=new URL('./StreetLamp.glb?v=1',import.meta.url);
    const {scene}=await new T.GLTFLoader().loadAsync(url.href);
    const geometry=new Map();
    scene.traverse(o=>{
      if(!o.isMesh)return;
      geometry.set(o.material.name,o.geometry);
      o.material.dispose(); // The GLB only carries geometry and slot names.
    });
    // Exiting the drive removes the road group and disposes its resources.
    // A late response must never attach a mesh to that detached route.
    if(!group.parent||!Object.keys(parts).every(name=>geometry.has(name))){
      geometry.forEach(g=>g.dispose());
      return;
    }
    for(const [name,mesh] of Object.entries(parts)){
      mesh.geometry.dispose();
      mesh.geometry=geometry.get(name);
    }
  }
  load().catch(error=>{
    if(group.parent)console.warn('Street lamp model unavailable, using simple fixtures.',error);
  });

  // Three r143 culls a whole InstancedMesh at once. Keep the road ahead
  // and the shorter rear-view range, updating the buffers only at crossings.
  let first=-1,last=-1;
  return d=>{
    let nearest=lamps[0],start=0,end=0;
    for(const lamp of lamps){
      const dz=lamp.along-d;
      if(Math.abs(dz)<Math.abs(nearest.along-d))nearest=lamp;
      if(dz < -124)start++;
      if(dz < 68)end++;
    }
    if(start!==first||end!==last){
      first=start;last=end;
      for(const mesh of batches){
        mesh.count=end-start;mesh.visible=mesh.count>0;
        for(let i=start;i<end;i++)mesh.setMatrixAt(i-start,lamps[i].matrix);
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    return nearest;
  };
}
