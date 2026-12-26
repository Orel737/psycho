// A conservative visibility test against the solid parts of the Blender shell.
// Project a whole object's bounds onto a wall. Only a box hidden in its entirety
// behind ONE opaque rectangle may be skipped. Doors and panes are never blockers.
const MansionSightlines = (() => {
  const panels = [], items = [], hidden = [];
  const eye = new THREE.Vector3(), view = new THREE.Frustum(), pv = new THREE.Matrix4();
  function reset() {
    items.length = panels.length = hidden.length = 0;
  }
  function watch(node, dynamic=false) {
    if (!node) return;
    node.updateWorldMatrix(true,true);
    const bounds = new THREE.Box3().setFromObject(node);
    if (bounds.isEmpty()) return;
    items.push({node, bounds, dynamic, matrix:node.matrixWorld.clone(), last:null});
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
  return {reset,watch,build,render};
})();
