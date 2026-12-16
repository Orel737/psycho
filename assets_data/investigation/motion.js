'use strict';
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
    root.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      m.color.setHex(m.name==='Vermilion rubber'?0x992719:m.name==='Aged ivory'?0xc09761:m.name==='Cold nail'?0x332423:0x887368);
      m.roughness=.77;
    });
    root.visible=false;
    return {root,ball,hand,seek(t){for(const a of scrub)a.time=Math.min(t,a.getClip().duration-.001);mixer.update(0);hand.visible=t>2.24&&t<3.91;}};
  }
  return {bind,bedside,sampler};
})();
