'use strict';
// The ghost type controls behaviour and evidence. Every manifestation uses
// the same sculpt. Decode it once, sharing geometry but never joints or poses.
const Wraith=(()=>{
  const url='./assets_data/characters/wraith_ashen.glb?v=5';
  let source, pending=[];
  // The roots are fitted to the actual scalp. Only the loose lengths can
  // cross the cheek or the collar when Head and Spine2 twist independently.
  // Project in bone space after skinning, using the palette already on GPU.
  function guardLocks(mesh){
    const {material:mat,skeleton}=mesh;
    const joint=name=>skeleton.bones.findIndex(b=>b.name.endsWith(name));
    const head=joint('Head'),chest=joint('Spine2');
    if(head<0||chest<0)return;
    const viewport=new THREE.Vector2();
    const pixelHeight={value:2/900};
    mesh.onBeforeRender=renderer=>{
      pixelHeight.value=2/Math.max(1,renderer.getDrawingBufferSize(viewport).y);
    };
    mat.transparent=true;
    mat.customProgramCacheKey=()=>'ashen-groom-'+head+'-'+chest;
    mat.onBeforeCompile=shader=>{
      // The X coordinate of the groom UVs stores the physical lock radius
      // in units of 4 mm. Conserve coverage when a wisp falls below a pixel.
      shader.uniforms.ashPixelHeight=pixelHeight;
      const coverage='varying float ashCoverage;\n';
      shader.vertexShader=coverage+'uniform float ashPixelHeight;\n'+
        shader.vertexShader.replace('#include <skinning_vertex>',`
        #include <skinning_vertex>
        ashCoverage = 1.;
        #ifdef USE_SKINNING
          if (position.y < 1.689) {
            mat4 skull = bindMatrixInverse * getBoneMatrix(${head}.0) * bindMatrix;
            mat4 bust = bindMatrixInverse * getBoneMatrix(${chest}.0) * bindMatrix;
            vec3 scaleHead = vec3(.094, .133, .121);
            vec3 scalp = ((transformed - skull[3].xyz) * mat3(skull)
                         - vec3(0., 1.704, .048)) / scaleHead;
            float radius = max(length(scalp), .0001);
            transformed += mat3(skull) * (scalp * scaleHead) * max(0., 1./radius-1.)
                         * (1.-smoothstep(1.63,1.689,position.y));
            vec3 local = (transformed - bust[3].xyz) * mat3(bust);
            float neck = 1.-smoothstep(1.491,1.602,local.y);
            float shoulder = 1.-smoothstep(1.39,1.52,local.y);
            float depth = (.064+.035*neck+.028*shoulder)
                        * (1.-smoothstep(.158,.228,abs(local.x)));
            // Stable front/back assignment from the bind pose. A soft
            // transition keeps tight curls attached during a fast turn.
            float side = 2.*smoothstep(-.03,.067,position.z)-1.;
            transformed += bust[2].xyz * side * max(0.,depth-side*local.z)
                         * neck * (1.-smoothstep(1.57,1.66,position.y));
          }
          float distanceAsh = -(modelViewMatrix * vec4(transformed,1.)).z;
          float pixel = ashPixelHeight * distanceAsh / max(.001,projectionMatrix[1][1]);
          float strand = max(.00003, uv.x * .004);
          float expanded = max(strand, min(.0032, .86*pixel));
          transformed += normalize(objectNormal) * (expanded - strand);
          ashCoverage = pow(strand / expanded, .78);
        #endif
      `);
      shader.fragmentShader=coverage+shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.a *= ashCoverage;');
    };
  }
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
        // Preserve the edge of the cloudy cornea under the foyer cue light.
        if(m.name==='Clouded eyes'){
          m.color.setRGB(.78,.76,.75);
          m.roughness=.56;
          m.envMapIntensity=.035;
          m.customProgramCacheKey=()=>'ashen-cataract';
          m.onBeforeCompile=shader=>{
            shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',
              '#include <lights_physical_fragment>\nmaterial.specularColor *= .22;');
          };
        }
        if(m.name==='Sodden hair'){
          m.roughness=.64;
          m.envMapIntensity=.046;
        }
        if(m.name==='Maw')m.roughness=.52;
        if(m.name==='Pallor'){
          m.roughness=.94;
          // Sample the same pore normals a second time at cheek scale in
          // bind space. The mouth can change shape without dragging a screen-
          // space texture, and the existing mip chain handles distant shots.
          m.customProgramCacheKey=()=>'ashen-dermis';
          m.onBeforeCompile=shader=>{
            const rest='varying vec3 ashSkin;\n';
            shader.vertexShader=rest+shader.vertexShader.replace('#include <begin_vertex>',
              '#include <begin_vertex>\nashSkin=position;');
            shader.fragmentShader=rest+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
              #include <normal_fragment_maps>
              #ifdef USE_NORMALMAP
                float ashFace = smoothstep(1.545,1.624,ashSkin.y)*smoothstep(.075,.126,ashSkin.z);
                vec2 ashPatch = fract(vec2(.52,.45)+vec2(ashSkin.x+.32*ashSkin.z,ashSkin.y-1.67)*2.7);
                vec3 ashGrain = texture2D(normalMap,ashPatch).xyz*2.-1.;
                float ashVeil = ashFace*(1.-smoothstep(.003,.008,length(fwidth(ashSkin))));
                diffuseColor.rgb *= 1. + .28*ashGrain.y*ashVeil;
                #if defined(TANGENTSPACE_NORMALMAP) && !defined(USE_TANGENT)
                  normal = perturbNormal2Arb(-vViewPosition,normal,vec3(ashGrain.xy*.33*ashVeil,1.),faceDirection);
                #endif
              #endif
            `);
          };
        }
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
        if(mesh.material.name==='Sodden hair'&&mesh.geometry.attributes.uv)guardLocks(mesh);
      }
      const index=original.morphTargetDictionary?.Scream;
      if(index!==undefined){
        mesh.morphTargetInfluences=original.morphTargetInfluences.slice();
        mesh.morphTargetDictionary={...original.morphTargetDictionary};
        mouth.push([mesh.morphTargetInfluences,index,original.morphTargetDictionary.JawArc]);
      }
    }
    const face={
      scream:0,
      set(value){
        this.scream=Math.max(0,Math.min(1,value));
        // Lower jaw and tongue advance along the same curve. Bone and soft
        // tissue meet at both endpoints without a linear slide through the neck.
        for(const [influences,i,arc] of mouth){
          influences[i]=this.scream;
          if(arc!==undefined)influences[arc]=4*this.scream*(1-this.scream);
        }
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

  // Sample the animated attachment points in world space. A turn of the
  // head or an individual stride must move the strands/skirt even if the
  // actor's origin is stationary (e.g. when scrubbing a doorway shot).
  function inertia(skeleton){
    const panels=[],offset=new THREE.Quaternion();
    const velocity=new THREE.Vector3(),force=new THREE.Vector3(),point=new THREE.Vector3();
    for(const bone of skeleton.bones){
      const m=bone.name.match(/(Hair|Hem)(Front|Back)(L|R)([12]?)$/);
      if(!m)continue;
      const hem=m[1]==='Hem',tip=m[4]==='2';
      const side=m[3]==='L'?1:-1,front=m[2]==='Front'?1:-1;
      // The head and thighs carry the anchors. Compute the neutral endpoint
      // relative to that bone so the solver never reads back its own offset,
      // or treats the baked flutter in an authored take as another impulse.
      const anchor=tip?bone.parent.parent:bone.parent;
      const frame=skeleton.boneInverses[skeleton.bones.indexOf(anchor)].clone()
        .multiply(skeleton.boneInverses[skeleton.bones.indexOf(bone)].clone().invert());
      panels.push({bone,base:bone.quaternion.clone(),x:0,z:0,vx:0,vz:0,
        anchor,frame,side,front,world:new THREE.Matrix4(),lastPoint:new THREE.Vector3(),
        drift:new THREE.Vector3(),length:hem ? .416 : tip ? .181 : .135,
        omega:(hem?11:tip?12.5:18)*(1+.048*side+.035*front),
        limit:hem ? .21 : tip ? .33 : .18,drag:hem ? .48 : .62});
    }
    let x=0,y=0,z=0,yaw=0,last=null,applied=false;
    function restore(){
      if(!applied)return;
      for(let i=0;i<panels.length;i++)panels[i].bone.quaternion.copy(panels[i].base);
      applied=false;
    }
    function reset(){
      if(last===null)return;
      restore();
      last=null;
      for(let i=0;i<panels.length;i++){
        const p=panels[i];
        p.x=p.z=p.vx=p.vz=0;
        p.drift.set(0,0,0);
      }
    }
    function apply(root,dt,now){
      const pos=root.position,angle=root.rotation.y;
      const dx=pos.x-x,dy=pos.y-y,dz=pos.z-z;
      const turn=Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw));
      const cut=last===null||dt<=0||dt>.16||now-last>180||dx*dx+dy*dy+dz*dz>1||Math.abs(turn)>1.48;
      if(cut)reset();
      x=pos.x;y=pos.y;z=pos.z;yaw=angle;last=now;
      root.updateMatrixWorld(true);
      const steps=Math.max(1,Math.ceil(dt*240)),h=dt/steps;
      const filter=1-Math.exp(-dt*14);
      const impulse=cut?0:1.4*filter/(14*dt);
      for(let i=0;i<panels.length;i++){
        const p=panels[i],k=p.omega*p.omega,d=1.19*p.omega;
        const m=p.world.multiplyMatrices(p.anchor.matrixWorld,p.frame).elements;
        point.set(0,p.length,0).applyMatrix4(p.world);
        if(cut){p.lastPoint.copy(point);continue;}
        velocity.subVectors(point,p.lastPoint).multiplyScalar(1/dt);
        p.lastPoint.copy(point);
        // Smoothed acceleration resists sudden stops, while air drag also
        // acts at constant speed. Project gravity onto the two swing axes.
        force.subVectors(p.drift,velocity).multiplyScalar(impulse)
          .addScaledVector(velocity,-p.drag);
        p.drift.lerp(velocity,filter);
        force.y-=1.22;
        let pitch=p.limit*Math.tanh(force.x*m[8]+force.y*m[9]+force.z*m[10]);
        let sway=-p.limit*Math.tanh(force.x*m[0]+force.y*m[1]+force.z*m[2]);
        // Limit inward travel across the chest and the two legs.
        if(pitch*p.front>0)pitch*=.28;
        if(sway*p.side>0)sway*=.48;
        for(let j=0;j<steps;j++){
          p.vx+=((pitch-p.x)*k-d*p.vx)*h;
          p.vz+=((sway-p.z)*k-d*p.vz)*h;
          p.x+=p.vx*h;p.z+=p.vz*h;
        }
        p.base.copy(p.bone.quaternion);
        // A small local X/Z rotation expressed as a unit quaternion.
        offset.set(.5*p.x,0,.5*p.z,1).normalize();
        p.bone.quaternion.multiply(offset);
      }
      applied=!cut;
    }
    return {restore,apply,reset};
  }
  return {url,load,create,inertia};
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
    for(const clip of list){
      if(!clip.tracks.every(t=>names.has(t.name.split('.')[0])))continue;
      // Keep the mansion-specific poses (especially the low crawl), but
      // carry over Ashen's finger curls at the new stride duration. Hair
      // and skirt follow the actual pose via inertia, not the old stride.
      const source=anim.get(clip.name);
      const fingers=source?.tracks.filter(t=>/Hand\w+\d\.quaternion$/.test(t.name)&&
        !clip.tracks.some(other=>other.name===t.name));
      if(fingers?.length&&source.duration>0){
        const ratio=clip.duration/source.duration;
        const extra=fingers.map(t=>t.clone().scale(ratio));
        anim.set(clip.name,new THREE.AnimationClip(clip.name,clip.duration,clip.tracks.concat(extra)));
      }else anim.set(clip.name,clip);
    }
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
    const g=await new THREE.GLTFLoader().loadAsync('./assets_data/investigation/bedside.glb?v=ashen1');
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
      if(m.name==='Ashen hand'){
        m.color.setHex(0xffffff);m.emissive.setHex(0x020305);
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
