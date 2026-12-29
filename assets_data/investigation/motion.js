'use strict';
// The ghost type controls behaviour and evidence. Every manifestation uses
// the same sculpt. Decode it once, sharing geometry but never joints or poses.
const Wraith=(()=>{
  const url='./assets_data/characters/wraith_ashen.glb?v=1';
  let source, pending=[];
  function instance(gltf){
    const scene=gltf.scene.clone(true), copies=new Map(), skeletons=new Map(), materials=new Map(), mouth=[];
    function pair(original,clone){
      copies.set(original,clone);
      original.children.forEach((child,i)=>pair(child,clone.children[i]));
    }
    pair(gltf.scene,scene);
    function surface(mat){
      if(!materials.has(mat)){
        const m=mat.clone();
        m.envMapIntensity=.20;
        materials.set(mat,m);
      }
      return materials.get(mat);
    }
    for(const [original,mesh] of copies){
      if(!mesh.isMesh)continue;
      mesh.frustumCulled=false;
      mesh.material=Array.isArray(original.material)?original.material.map(surface):surface(original.material);
      if(original.isSkinnedMesh){
        const skeleton=original.skeleton;
        if(!skeletons.has(skeleton)){
          const copy=skeleton.clone();
          copy.bones=skeleton.bones.map(b=>copies.get(b));
          skeletons.set(skeleton,copy);
        }
        mesh.bind(skeletons.get(skeleton),original.bindMatrix);
      }
      const index=original.morphTargetDictionary?.Scream;
      if(index!==undefined){
        mesh.morphTargetInfluences=original.morphTargetInfluences.slice();
        mesh.morphTargetDictionary={...original.morphTargetDictionary};
        mouth.push([mesh.morphTargetInfluences,index]);
      }
    }
    const face={
      scream:0,
      set(value){
        this.scream=Math.max(0,Math.min(1,value));
        for(const [influences,i] of mouth)influences[i]=this.scream;
      }
    };
    face.set(0);
    return {scene,face,materials:[...materials.values()],animations:gltf.animations.slice()};
  }
  function load(ready,fail=err=>console.warn('Wraith unavailable',err)){
    function deliver(){
      try{ready(instance(source));}catch(err){fail(err);}
    }
    if(source){deliver();return;}
    pending.push({deliver,fail});
    if(pending.length>1)return;
    const loader=new THREE.GLTFLoader();
    if(typeof MeshoptDecoder!=='undefined')loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(url,gltf=>{
      source=gltf;
      for(const request of pending.splice(0))request.deliver();
    },undefined,err=>{
      for(const request of pending.splice(0))request.fail(err);
    });
  }
  function create(){return new Promise((resolve,reject)=>load(resolve,reject));}
  return {url,load,create};
})();

// Every observer uses the same authored clips as the visible ghost. Cache the library,
// not a mixer or a scene node, so each client can scrub its own private performance.
const PresenceMotion=(()=>{
  let bundle;
  function clips(){
    if(!bundle)bundle=new THREE.GLTFLoader().loadAsync('./assets_data/investigation/presence.glb')
      .then(g=>g.animations).catch(err=>{console.warn('Motion library',err);return [];});
    return bundle;
  }
  async function bind(gltf){
    const list=await clips(),anim=new Map(gltf.animations.map(c=>[c.name,c]));
    // Validate the full set of targets before replacing any clip.
    const names=new Set();gltf.scene.traverse(o=>names.add(o.name));
    for(const clip of list)if(clip.tracks.every(t=>names.has(t.name.split('.')[0])))anim.set(clip.name,clip);
    gltf.animations=[...anim.values()];
  }
  function sampler(gltf){
    const mixer=new THREE.AnimationMixer(gltf.scene),actions={};
    let curve;
    for(const source of gltf.animations){
      let c=source;
      if(c.name==='RushStart'){
        c=source.clone();
        const hips=c.tracks.find(track=>track.name.endsWith('.position'));
        if(hips){
          const metres=new Float32Array(hips.times.length);
          for(let i=0;i<metres.length;i++){
            metres[i]=Math.max(metres[i-1]||0,hips.values[3*i+2]);
            hips.values[3*i+2]=0;
          }
          curve={times:hips.times,metres};
        }
      }
      actions[c.name]=mixer.clipAction(c);
    }
    let last;
    function pose(name,t,loop=false){
      const a=actions[name]||actions.Idle;if(!a)return;
      if(a!==last){last?.stop();a.reset().play();a.paused=true;last=a;}
      const d=a.getClip().duration;
      a.time=loop?t%d:Math.min(d-.0001,Math.max(0,t));mixer.update(0);
    };
    // Cut the original sprint at the correct stride for this encounter.
    if(curve)pose.rush=distance=>{
      const {metres,times}=curve;
      let end=1;
      while(end<metres.length-1&&metres[end]<distance)end++;
      const length=metres[end];
      return u=>{
        const frame=Math.min(end,Math.max(0,u)*end);
        const i=Math.min(end-1,Math.floor(frame)),f=frame-i;
        return {t:times[i]+(times[i+1]-times[i])*f,
          fraction:(metres[i]+(metres[i+1]-metres[i])*f)/length};
      };
    };
    return pose;
  }
  async function bedside(){
    const g=await new THREE.GLTFLoader().loadAsync('./assets_data/investigation/bedside.glb');
    const root=g.scene,ball=root.getObjectByName('LureSphere'),hand=root.getObjectByName('Reach');
    const mixer=new THREE.AnimationMixer(root),scrub=[];
    for(const clip of g.animations){
      for(const part of [true,false]){
        const tracks=clip.tracks.filter(t=>t.name.startsWith('LureSphere.')===part);
        if(!tracks.length)continue;
        if(!part)for(const t of tracks)t.shift(2.2);
        const a=mixer.clipAction(new THREE.AnimationClip(part?'Ball':'Fingers',-1,tracks));
        a.play();a.paused=true;scrub.push(a);
      }
    }
    const size=128,grit=new Uint8Array(size*size*4),shade=new Uint8Array(size*size*4);
    let seed=741;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<size*size;i++){
      const x=i%size,y=i>>7;
      const speck=random()>.97?.54:1;
      const a=(194+random()*45+11*Math.sin(.2*x+Math.cos(.37*y)))*speck;
      grit.set([a,a,a,255],i*4);
      const r=Math.hypot(x-64,y-64)/64;
      shade.set([0,0,0,Math.round(222*Math.max(0,1-r*r)**3)],i*4);
    }
    function texture(bytes){
      const map=new THREE.DataTexture(bytes,size,size);
      map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;return map;
    }
    const wear=texture(grit),shadow=texture(shade);
    root.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      if(m.name==='Bride skin'){
        m.color.setHex(0xa59aaf);m.emissiveMap=m.map;m.emissive.setHex(0x354559);
      }else{
        m.color.setHex(m.name==='Vermilion rubber'?0xaf301c:0xc6ac77);
        m.map=wear;m.bumpMap=wear;m.bumpScale=.00031;
      }
      m.roughness=.83;
    });
    function contact(w,d){
      const o=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({
        map:shadow,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
      }));
      o.rotation.x=-Math.PI/2;root.add(o);return o;
    }
    const ballShadow=contact(.25,.23),armShadow=contact(.31,.71);
    // The recess behind the rail stays dark, including on the low lighting preset.
    const recess=contact(2.32,1.12),depth=contact(1.94,.48);
    recess.material.opacity=.99;recess.position.set(0,.004,-.36);
    depth.rotation.x=0;depth.position.set(0,.09,-.21);
    depth.material.side=THREE.DoubleSide;
    const cowl=depth.clone();cowl.position.z=-.33;root.add(cowl);
    root.visible=false;
    return {root,ball,hand,seek(t){
      for(const a of scrub)a.time=Math.min(t,a.getClip().duration-.001);
      mixer.update(0);
      hand.visible=t>2.24&&t<3.91;
      ballShadow.position.set(ball.position.x,.003,ball.position.z);
      armShadow.position.set(hand.position.x,.004,hand.position.z+.025);
      armShadow.visible=hand.visible;
    },withdraw(){hand.visible=armShadow.visible=false;}};
  }
  return {bind,bedside,sampler};
})();
