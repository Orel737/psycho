/** Live rear-view optics, mounted on the same pivots as the exported chrome. */
export function createMirrors(THREE, api, model, rig) {
  const {renderer, camera, scene} = api;
  const root = model.getObjectByName('Impala1967');
  const compact = !!api.local?.touchMode;
  const vec = (...v) => new THREE.Vector3(...v);
  const eye = vec(), point = vec(), heading = vec(), normal = vec();
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  const mirrors = [];
  let lastFrame=-1;
  let elapsed = 0, credit = 1, painting = false, closed = false;

  function mount(name, anchor, position, direction, side) {
    // The view moves with the door even if it is opened while sitting.
    // Orient the effective silver backing for the driver's position. The
    // overlay follows the original housing so it cannot stick out of the rim.
    const carrier = rig.parts[anchor];
    const axis = vec(...direction).normalize();
    const incident = vec(.409,1.091,-.076).sub(position).normalize();
    const optical = axis.add(incident).normalize();
    const mountPose=root.userData.reflectors?.[name];
    if(mountPose){
      position.fromArray(mountPose);
      optical.fromArray(mountPose,3).normalize();
    }
    const aspect = side ? 1 : .207/.055;
    const height = side ? (compact ? 96 : 160) : (compact ? 64 : 108);
    const target = new THREE.WebGLRenderTarget(Math.round(height * aspect),height,{
      minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
      generateMipmaps:false,depthBuffer:true,stencilBuffer:false
    });
    target.texture.name = 'Impala reflection '+name;
    target.texture.repeat.x = -1;
    target.texture.offset.x = 1;
    const optics = new THREE.PerspectiveCamera(side ? 25 : 12,aspect,.009,58);
    const geo = side ? new THREE.CircleGeometry(.056,48) : new THREE.PlaneGeometry(.207,.055);
    const surface = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
      map:target.texture,color:0xe4eeef,fog:false
    }));
    // The landscape is exposed for the main post pass. Restore its shadow
    // detail in the small silvered surfaces without relighting the courtyard.
    surface.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
        'outgoingLight=pow(max(outgoingLight,vec3(0.)),vec3(.56))*.94+vec3(.009,.014,.017);\n#include <output_fragment>');
    };
    surface.raycast = () => {};
    surface.name = 'Mirror | '+name;
    surface.visible = false;
    surface.position.copy(position).applyMatrix4(root.matrixWorld);
    carrier.worldToLocal(surface.position);
    surface.rotation.y = Math.PI;
    if(mountPose){
      const z=optical.clone(), x=vec(0,1,0).cross(z).normalize();
      surface.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,z.clone().cross(x),z));
    }
    carrier.add(surface);
    mirrors.push({surface,carrier,target,optics,optical,last:-Infinity});
  }
  root.updateWorldMatrix(true,true);
  mount('Interior','Suspension',vec(0,1.191,.5268),[0,-.034,-1],false);
  mount('Driver','Door_FL',vec(1.005,1.0243,.5488),[.16,-.13,-1],true);
  mount('Passenger','Door_FR',vec(-1.005,1.0243,.4518),[-.16,-.13,-1],true);

  function update(dt,seated) {
    if (closed || painting) return;
    if (!seated) {
      for(const m of mirrors){m.surface.visible=false;m.last=-Infinity;}
      credit=1;
      return;
    }
    elapsed+=Math.max(0,dt);
    // One pass per frame at most, sharing a time budget across visible mirrors.
    credit=Math.min(1.6,credit+Math.max(0,dt)*(compact ? 15 : 30));
    camera.updateWorldMatrix(true,false);
    camera.getWorldPosition(eye);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let active = null;
    for(const m of mirrors){
      m.surface.updateWorldMatrix(true,false);
      point.setFromMatrixPosition(m.surface.matrixWorld);
      normal.copy(m.optical).transformDirection(m.carrier.matrixWorld);
      const facing=normal.dot(heading.subVectors(eye,point))>.04;
      if(!facing||!frustum.intersectsObject(m.surface)){
        m.surface.visible=false;m.last=-Infinity;
        continue;
      }
      m.surface.visible=Number.isFinite(m.last);
      if((!active||m.last<active.last) && elapsed-m.last>=(compact?.079:.049)) active=m;
    }
    if(!active||credit<1)return;
    if(lastFrame===renderer.info.render.frame)return;
    credit-=1;
    const {optics,surface,carrier,target,optical}=active;
    point.setFromMatrixPosition(surface.matrixWorld);
    normal.copy(optical).transformDirection(carrier.matrixWorld);
    heading.subVectors(point,eye).normalize().reflect(normal);
    optics.position.copy(point);
    optics.up.set(0,1,0).transformDirection(carrier.matrixWorld);
    optics.lookAt(heading.add(point));
    const previous=renderer.getRenderTarget(), shadow=renderer.shadowMap.autoUpdate;
    const hands=api.hands?.(), shown=hands?.visible;
    painting=true;
    try{
      // Never sample the same buffer being written. The baked silver remains
      // underneath the three live surfaces if one of them is seen from behind.
      for(const m of mirrors){m.wasVisible=m.surface.visible;m.surface.visible=false;}
      if(hands)hands.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene,optics);
      lastFrame=renderer.info.render.frame;
      active.last=elapsed;
      active.wasVisible=true;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate=shadow;
      if(hands)hands.visible=shown;
      for(const m of mirrors)m.surface.visible=m.wasVisible;
      painting=false;
    }
  }
  function dispose() {
    if(closed)return;
    closed=true;
    for(const m of mirrors){
      m.surface.removeFromParent();
      m.surface.geometry.dispose();m.surface.material.dispose();m.target.dispose();
    }
    mirrors.length=0;
  }
  return {update,dispose};
}
