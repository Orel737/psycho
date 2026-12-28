// A conservative visibility test against the solid parts of the Blender shell.
// Project a whole object's bounds onto a wall. Only a box hidden in its entirety
// behind ONE opaque rectangle may be skipped. Doors and panes are never blockers.
const MansionSightlines = (() => {
  // r143 normally duplicates the entire material BRDF for every lamp.
  // On D3D11 a new material in the doorway can take seconds to compile.
  // Loop over the same uniforms in order. Keep Three's path for shadow
  // samplers (which require constant indexing), WebGL1 and small sets.
  function prepareLighting(renderer) {
    if (!renderer.capabilities.isWebGL2 || THREE.REVISION !== '143') return;
    const chunks=THREE.ShaderChunk, source=chunks.lights_fragment_begin;
    const original='#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
    if (!source.includes(original)) return;
    // A uniform start keeps ANGLE from unrolling the fixed loop a second time.
    // Custom shaders using the chunk also get WebGL's default value of zero.
    chunks.lights_pars_begin='uniform int firstPointLight;\n'+chunks.lights_pars_begin;
    for(const shader of Object.values(THREE.ShaderLib)){
      if(shader.uniforms.pointLights)shader.uniforms.firstPointLight={value:0};
    }
    chunks.lights_fragment_begin=source.replace(original,`
      #if ( NUM_POINT_LIGHTS > 4 ) && ( NUM_POINT_LIGHT_SHADOWS == 0 ) && defined( RE_Direct )
        for ( int lamp = firstPointLight; lamp < NUM_POINT_LIGHTS; ++lamp ) {
          PointLight pt = pointLights[lamp];
          if ( pt.color == vec3(0.0) ) continue;
          getPointLightInfo( pt, geometry, directLight );
          if ( directLight.visible ) RE_Direct( directLight, geometry, material, reflectedLight );
        }
      #elif ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )`);
  }
  const panels = [], items = [], hidden = [];
  const eye = new THREE.Vector3(), view = new THREE.Frustum(), pv = new THREE.Matrix4();
  // WebGLRenderer unrolls a lighting loop for every visible light, even
  // unlit ones. Keep a few spare slots so a flicker or candle doesn't
  // recompile the whole scene. Never drop a light that contributes energy.
  const fixtures=[],muted=[];
  let slots=8;
  function registerLights(world){
    const known=new Set();
    for(const {light} of world.roomLights.values())known.add(light);
    for(const {light} of world.candles)known.add(light);
    for(const {light} of world.chandeliers||[])known.add(light);
    for(const light of known)if(light?.isPointLight&&!light.castShadow&&!light.children.length)fixtures.push(light);
  }
  function packLights(){
    let lit=0;
    for(const light of fixtures)if(light.visible&&light.intensity!==0)lit++;
    // If many rooms are switched on at once, grow once and keep the
    // allocation for the rest of this round. Mirrors see the same set.
    if(lit>slots)slots=Math.ceil(lit/8)*8;
    let spare=slots-lit;
    for(const light of fixtures){
      if(!light.visible||light.intensity!==0)continue;
      if(spare>0){spare--;continue;}
      light.visible=false;
      muted.push(light);
    }
  }
  function restoreLights(){
    for(const light of muted)light.visible=true;
    muted.length=0;
  }
  function reset() {
    restoreLights();
    fixtures.length=0;slots=8;
    items.length = panels.length = hidden.length = 0;
  }
  function watch(node, dynamic=false) {
    if (!node) return;
    node.updateWorldMatrix(true,true);
    const bounds = new THREE.Box3().setFromObject(node);
    if (bounds.isEmpty()) return;
    items.push({node, bounds, dynamic, matrix:node.matrixWorld.clone(), last:null});
  }
  // The facade mesh is cut at each opening. Join its contiguous sills
  // and lintels to their neighbours so a seam through a solid wall
  // doesn't make everything behind that seam visible.
  function joinWalls(){
    const runs=new Map();
    for(const p of panels){
      const key=p.n+Math.round(p.pos*1000);
      if(!runs.has(key))runs.set(key,[]);
      runs.get(key).push(p);
    }
    for(const group of runs.values()){
      group.sort((a,b)=>a.l-b.l);
      for(const p of group){
        let l=p.l,r=p.r;
        for(const q of group){
          if(q.b>p.b+.001||q.t<p.t-.001)continue;
          if(Math.abs(q.r-l+.08)<.002)l=q.l;
          if(Math.abs(q.l-r-.08)<.002)r=q.r;
        }
        if(l!==p.l||r!==p.r)panels.push({...p,l,r});
      }
    }
  }
  function build(shell,worldState,scene) {
    shell.updateWorldMatrix(true,true);
    shell.traverseVisible(o=>{
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.material?.transparent) return;
      if (!/^F[12]_(Int|Ext)_\w+_(p\d+|end|sill\d+|lin\d+)$/.test(o.name)) return;
      const b=new THREE.Box3().setFromObject(o), lo=b.min, hi=b.max;
      const zWall=hi.x-lo.x > hi.z-lo.z;
      const n=zWall?'z':'x', u=zWall?'x':'z';
      if (hi[n]-lo[n]>.4 || hi[u]-lo[u]<.35 || hi.y-lo.y<.3) return;
      panels.push({n,u,pos:(lo[n]+hi[n])*.5,l:lo[u]+.04,r:hi[u]-.04,b:lo.y+.04,t:hi.y-.04});
    });
    joinWalls();
    // Include static interior trim, partitions and cellar meshes, leaving
    // interactive glass, moving leaves and light-bearing groups untouched.
    shell.traverseVisible(o=>{
      if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.children.length||
         o.material?.transparent||!o.geometry||!/^F[12]_Int_|^Basement_|^Cellar_/.test(o.name))return;
      watch(o);
    });
    // Pivot bounds follow rotating doors and include the original handle.
    for (const door of worldState.doors) watch(door.pivot,true);
    for (const node of scene.children) {
      if (node.isMesh && !node.isInstancedMesh && !node.isSkinnedMesh &&
          node.castShadow && node.geometry && !node.userData.interactType &&
          node.position.z<0 && Math.abs(node.position.x)<9.1) watch(node,true);
    }
  }
  function blocks(p,lo,hi) {
    const n=p.n, u=p.u, k=p.pos-eye[n];
    if (k>0 ? lo[n]<p.pos+.08 : hi[n]>p.pos-.08) return false;
    if (Math.abs(k)<.12) return false;
    const a=k/(lo[n]-eye[n]), b=k/(hi[n]-eye[n]);
    // Extrema occur at endpoints on each of the two parallel faces.
    const x=eye[u],y=eye.y,L=lo[u]-x,R=hi[u]-x;
    if (x+Math.min(a*L,b*L)<p.l || x+Math.max(a*R,b*R)>p.r) return false;
    const B=lo.y-y,T=hi.y-y;
    return y+Math.min(a*B,b*B)>p.b && y+Math.max(a*T,b*T)<p.t;
  }
  function begin(cam) {
    if (!panels.length) return;
    cam.updateWorldMatrix(true,false);
    eye.setFromMatrixPosition(cam.matrixWorld);
    view.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    for (const item of items) {
      const {node,bounds}=item;
      if (!node.visible || !node.parent) continue;
      if(item.dynamic) {
        node.updateWorldMatrix(true,false);
        if(!item.matrix.equals(node.matrixWorld)){
          item.matrix.copy(node.matrixWorld);
          node.updateWorldMatrix(false,true);
          bounds.setFromObject(node);
        }
      }
      if (!view.intersectsBox(bounds)) continue;
      const {min,max}=bounds;
      // There is no external opening into the cellar from the front yard.
      if(eye.z>3&&eye.y>0&&max.y<-.1&&max.z<0&&min.x>-9&&max.x<9){
        hidden.push(node);node.visible=false;continue;
      }
      let obstruction=item.last;
      if (!obstruction || !blocks(obstruction,min,max)) {
        obstruction=null;
        for(const p of panels) if(blocks(p,min,max)){obstruction=p;break;}
        item.last=obstruction;
      }
      if (obstruction) {hidden.push(node);node.visible=false;}
    }
  }
  function end(){
    for (const node of hidden) node.visible=true;
    hidden.length=0;
  }
  // Only the final player view. Mirrors, CCTV, physics and interactions see all props.
  function render(ultraPipeline,dt,now,cam) {
    try {begin(cam); ultraPipeline.render(dt,now,cam);}
    finally {end();}
  }
  return {reset,watch,build,render,registerLights,packLights,restoreLights,prepareLighting};
})();
