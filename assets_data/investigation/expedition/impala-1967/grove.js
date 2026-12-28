// The near meshes and the six distant silhouettes are derived from the
// same GroveScape specimens (see art/impala-1967/grove.py).
const species=[5,8,10,15,17,7];
// One phase per animation frame, even when camera mirrors and both grass
// levels are drawn at different times. No per-instance JS animation.
const windClock={get value(){return (document.timeline?.currentTime??performance.now())*.001;}};
const breeze=`
  uniform float groveWind;
  // Two gust fronts travel through the clearing in metres, not tree UVs.
  // Convert horizontal motion back to the yaw and width of this instance.
  vec2 branchWind(vec2 root,float delay,float flutter){
    float t=groveWind-delay;
    float front=sin(dot(root,vec2(.217,.074))-.985*t);
    float ripple=sin(dot(root,vec2(.476,-.169))-1.91*t);
    float lean=.46+.52*front+.23*ripple+flutter*(.68+.32*front);
    vec2 flow=vec2(lean,.34*lean+.19*ripple-.32*flutter);
    vec2 right=instanceMatrix[0].xz,forward=instanceMatrix[2].xz;
    return (flow*mat2(right,forward))/max(vec2(.0001),vec2(dot(right,right),dot(forward,forward)));
  }
`;

// Short grass, the tall shoulder tufts, bracken and shrubs share the same
// wave as the canopy. Only the flexible ends flutter with the smaller eddies.
export function bendGrass(mat,lawn=false){
  mat.customProgramCacheKey=()=>lawn?'estate-breeze':'verge-breeze';
  mat.onBeforeCompile=s=>{
    s.uniforms.groveWind=windClock;
    s.vertexShader=breeze+'varying float skyAtTip;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 anchor=instanceMatrix[3].xyz;
      #ifdef NEAR_BLADES
        transformed.y*=1.-smoothstep(7.,12.,distance(anchor.xz,cameraPosition.xz));
      #endif
      float height=transformed.y*instanceMatrix[1].y;
      float tip=clamp(transformed.y*${lawn?'5.2':'1.'},0.,1.);
      float flutter=.23*sin(dot(anchor.xz,vec2(1.94,-.82))+position.x*4.3-4.91*groveWind);
      vec2 bend=branchWind(anchor.xz,.09,flutter);
      transformed.xz+=bend*height*tip*${lawn?'.23':'.123'};
      skyAtTip=tip*(.82+.18*flutter);
      ${lawn?'':`
        // Let the most exposed side lean away from the trunk; a group of
        // identical sprays now opens out differently at each location.
        float exposure=dot(position.xz,instanceMatrix[0].xz);
        float bushPhase=sin(dot(anchor.xz,vec2(.714,1.461)));
        transformed.y*=1.+.24*exposure*bushPhase;
        transformed.xz+=position.xz*(.22*tip*bushPhase);
        skyAtTip*=.94+.27*exposure;
      `}
    `);
    s.fragmentShader='varying float skyAtTip;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // The roots sit in contact shadow. The thin edges pick up the blue
      // sky and transmit headlight spill from the reverse face of the leaf.
      diffuseColor.rgb*=.64+.36*skyAtTip;
      totalEmissiveRadiance+=diffuseColor.rgb*(
        vec3(.061,.103,.156)*(.32+skyAtTip)
        ${lawn?'':'+vec3(.15,.183,.084)*skyAtTip*(gl_FrontFacing?vLightBack:vLightFront)'});
      ${lawn?'':`
      // Broad sky fill only on the exposed parts of the sprays. Even
      // backfacing fronds keep their colour in the gaps between lamps.
      totalEmissiveRadiance+=skyAtTip*(vec3(.004,.007,.009)
        +diffuseColor.rgb*vec3(.084,.181,.216));
      `}
    `);
  };
  mat.needsUpdate=true;
}
let library;
function resources(T){
  if(library)return library;
  const path=new URL('./grove/',import.meta.url).href;
  const atlas=new T.TextureLoader().load(path+'Grove.webp');
  atlas.encoding=T.sRGBEncoding;
  atlas.anisotropy=4;
  function material(map,leaf,far=false){
    const m=far?new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.29}):
      new T.MeshLambertMaterial({map,side:leaf?T.DoubleSide:T.FrontSide,alphaTest:leaf?.30:0});
    if(!far)m.color.setRGB(...(leaf?[.53,.54,.47]:[.31,.34,.39]));
    m.customProgramCacheKey=()=>far?'backwoods':leaf?'foliage':'bole';
    m.onBeforeCompile=s=>{
      s.uniforms.groveWind=windClock;
      const light='varying float treeHeight, crownSky;\n'+(leaf&&!far?'varying vec2 leafLight;\n':'');
      s.vertexShader=breeze+light+s.vertexShader;
      s.fragmentShader=light+s.fragmentShader;
      // A negative blue tint flags paper bark in the existing instance
      // buffer. Restore its magnitude before the leaf and bark passes.
      s.vertexShader=s.vertexShader.replace('#include <color_vertex>',
        '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.b=abs(vColor.b);\n#endif');
      if(!leaf){
        s.vertexShader='varying vec3 birch;\n'+s.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n birch=instanceColor.b<0.?position*instanceMatrix[1].y:vec3(-1.);');
        s.fragmentShader='varying vec3 birch;\n'+s.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          if(birch.y>-.5){
            float lane=birch.y*19.+.34*sin(21.*birch.x+birch.y)+.13*sin(birch.z*46.);
            float salt=fract(sin(floor(lane)*42.3+11.1)*8734.9);
            float cut=abs(fract(lane)-.5);
            float flake=1.-smoothstep(.086,.17,cut+.16*sin(17.*birch.x+salt*23.));
            float paper=smoothstep(.12,1.13,birch.y+.3*sin(birch.z*24.))*
              (1.-smoothstep(4.1,7.2,birch.y));
            vec3 ivory=vec3(.38,.375,.349)*(.68+salt*.31)*
              (1.-.94*flake*smoothstep(.41,.62,salt));
            diffuseColor.rgb=mix(diffuseColor.rgb,ivory,.94*paper);
          }
        `);
      }
      if(far)s.vertexShader='attribute vec2 cell;\n'+s.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\nvUv=(cell+vUv)/vec2(3.,2.);');
      s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        treeHeight=position.y*instanceMatrix[1][1];
        float flex=smoothstep(.055,1.,position.y);
        float flutter=${leaf&&!far?'.124*sin(dot(root.xz,vec2(.8,.23))+dot(position,vec3(32.,19.,27.))-4.3*groveWind)':'0.'};
        transformed.xz+=branchWind(root.xz,.41,flutter)*(.023*instanceMatrix[1].y*flex);
        // Apply the same twist to the stem and crown, avoiding detached
        // branches and repeated outlines in a row of the same species.
        float slope=sin(root.x*.73+root.z*.527);
        transformed.xz+=vec2(.041*slope,.019*slope)*flex*flex;
        transformed.xz+=vec2(-position.z,position.x)*(.17*flex*slope);
        ${far?'crownSky=flex;':`
          vec3 worldN=inverseTransformDirection(transformedNormal,viewMatrix);
          float edge=dot(worldN,vec3(-.49,.65,-.58));
          crownSky=(.26+.74*flex)*smoothstep(-.43,.92,edge);
          ${leaf?`
            vec3 eye=normalize(cameraPosition-root-mat3(instanceMatrix)*transformed);
            vec3 incident=normalize(vec3(-.042,.138,-1.));
            float facing=abs(dot(worldN,eye));
            float rim=pow(1.-min(facing,1.),3.);
            float forward=pow(max(0.,dot(incident,-eye)),4.);
            leafLight.x=(.18+.82*forward)*(.31+.69*rim)*(.24+.76*flex);
            vec3 reflection=reflect(-eye,worldN);
            leafLight.y=pow(max(0.,dot(reflection,incident)),12.)*flex;
          `:''}
        `}
      `).replace('#include <fog_vertex>',`
        #include <fog_vertex>
        #ifdef USE_FOG
          // Keep aerial perspective on the crowns, particularly the
          // silhouettes beyond the last lamp seen through a clearing.
          vFogDepth*=1.04-.115*smoothstep(2.,14.,treeHeight);
        #endif
      `);
      // Keep the far cards dark against the scene's own mist. Adding a
      // second full fog colour here would light their cut-out silhouettes.
      s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>',`
        #include <fog_fragment>
        #ifdef USE_FOG
          float depthBand=smoothstep(6.,42.,vFogDepth);
          float lowMist=(1.-smoothstep(.2,5.5,treeHeight))*depthBand;
          gl_FragColor.rgb+=vec3(.004,.007,.012)*depthBand+vec3(.003,.005,.007)*lowMist;
        #endif
      `);
      if(far)s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.rgb=diffuseColor.rgb*vec3(.14,.20,.25)*(.46+.78*crownSky)
          +vec3(.003,.006,.009)*(.64+.92*crownSky);
      `);
      else s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        float foot=smoothstep(.1,2.3,treeHeight);
        diffuseColor.rgb*=.55+.45*foot;
        totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.085,.142,.209)+vec3(.26,.37,.55)*crownSky)
          +vec3(.0015,.003,.005)*(.47+.53*foot+1.54*crownSky);
        ${leaf?`
          vec3 through=gl_FrontFacing?vLightBack:vLightFront;
          // Warm, leaf-filtered backlighting and a cool wet specular rim
          // are evaluated separately from direct diffuse illumination.
          totalEmissiveRadiance+=diffuseColor.rgb*(
              vec3(.133,.159,.079)*through+vec3(.56,.93,.77)*leafLight.x)
            +vec3(.003,.006,.008)*(.20+1.65*crownSky)
            +vec3(.052,.076,.103)*leafLight.y;
        `:''}
      `);
    };
    return m;
  }
  const distant=material(atlas,true,true);
  const models=new T.GLTFLoader().loadAsync(path+'Woodland.glb').then(({scene})=>species.map(id=>
    ['Stem','Crown'].map((suffix,i)=>{
      const o=scene.getObjectByName('Tree'+id+'_'+suffix);
      const mat=material(o.material.map,!!i);
      mat.map.anisotropy=4;
      // Treat each cluster as a canopy volume when the headlights skim it.
      if(i){
        const {position:p,normal:n}=o.geometry.attributes,v=new T.Vector3(),face=new T.Vector3();
        for(let j=0;j<p.count;j++){
          v.fromBufferAttribute(p,j);v.y-=.52;v.normalize();
          // Retain a portion of the individual branch normals, otherwise
          // all leaves on an entire side of the tree catch one flat highlight.
          face.fromBufferAttribute(n,j);
          v.addScaledVector(face,v.dot(face)<0?-.43:.43).normalize();
          n.setXYZ(j,v.x,v.y,v.z);
        }
      }
      return {geometry:o.geometry,mat};
    })
  )).catch(err=>{console.warn('GroveScape mesh fallback',err);return null;});
  return library={models,distant};
}

function plates(T,count){
  const g=new T.BufferGeometry(),xyz=[],uv=[],index=[];
  for(const [x,z] of [[.61,0],[0,.61]]){
    const k=xyz.length/3;
    for(const y of [-.125,1.125])for(const s of [-1,1]){
      xyz.push(x*s,y,z*s);uv.push(.5+.61*s/1.3,.5+(y-.5)/1.3);
    }
    index.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('cell',new T.InstancedBufferAttribute(new Float32Array(2*count),2));
  g.setIndex(index);
  return g;
}

// WebGLRenderer r143 culls an InstancedMesh as one object. Keep a coarse
// distance window, then compact its visible members immediately before
// each view. The mirror, side windows and chase camera get independent
// frusta. Reuse the last buffer when the same plants remain in view.
export function plantBatch(T,mesh,kind='ground'){
  const candidates=[],previous=[];
  const cell=mesh.geometry.attributes.cell;
  const sphere=new T.Sphere();
  const tree=kind==='stem'||kind==='crown';
  let count=0;
  if(tree&&!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  function inside(frustum,p){
    if(tree)return frustum.intersectsBox(p[kind]);
    // A conservative sphere includes the tip of a leaning grass blade
    // or both crossed silhouettes, even at the strongest wind phase.
    const m=p.m.elements;
    sphere.center.set(m[12],m[13]+m[5]*.5,m[14]);
    sphere.radius=p.radius;
    return frustum.intersectsSphere(sphere);
  }
  function upload(attr,n){
    attr.updateRange.count=n*attr.itemSize;
    attr.needsUpdate=true;
  }
  return {
    clear(){count=0;},
    push(p){
      candidates[count++]=p;
      const m=p.m.elements;
      if(tree){
        if(!p[kind]){
          // Stem and canopy have distinct extents. Include the sway,
          // shear and twist in the vertex shader in the bounds once.
          const w=Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[8],m[9],m[10]));
          p[kind]=mesh.geometry.boundingBox.clone().applyMatrix4(p.m)
            .expandByScalar(.16*w+.05*m[5]);
        }
      }else if(!p.radius){
        const w=Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[8],m[9],m[10]));
        p.radius=cell ? .83*(w+m[5]) : 1.72*w+m[5];
      }
    },
    draw(frustum){
      let n=0,dirty=false;
      for(let i=0;i<count;i++){
        const p=candidates[i];
        if(frustum&&!inside(frustum,p))continue;
        if(previous[n]!==p){
          mesh.setMatrixAt(n,p.m);mesh.setColorAt(n,p.tint);
          if(cell)cell.setXY(n,p.type%3,1-Math.floor(p.type/3));
          previous[n]=p;dirty=true;
        }
        n++;
      }
      mesh.count=n;mesh.visible=n>0;
      if(!dirty)return;
      upload(mesh.instanceMatrix,n);
      upload(mesh.instanceColor,n);
      if(cell)upload(cell,n);
    }
  };
}

export function forest(T,parent,locations,yard=false,perView=false){
  const lib=resources(T),root=new T.Group(),byType=species.map(()=>[]);
  root.name=yard?'Estate woodland':'Roadside woodland';parent.add(root);
  for(const p of locations)byType[p.type].push(p);
  let closed=false,last=Infinity,near=null;
  const detail=matchMedia('(pointer:coarse)').matches?26:43;
  function batch(geometry,mat,count,name,kind){
    const mesh=new T.InstancedMesh(geometry,mat,count);
    mesh.name=name;mesh.count=0;mesh.frustumCulled=false;mesh.raycast=()=>{};
    root.add(mesh);
    return plantBatch(T,mesh,kind);
  }
  const farGeo=plates(T,locations.length);
  const far=batch(farGeo,lib.distant,locations.length,'GroveScape | edge','edge');
  function draw(frustum){
    far.draw(frustum);
    if(near)for(let k=0;k<near.length;k++){
      near[k][0].draw(frustum);near[k][1].draw(frustum);
    }
  }
  let lastX=0;
  function update(d=0,x=0){
    if(Math.abs(last-d)<2.6&&Math.abs(lastX-x)<3)return;
    last=d;lastX=x;
    if(yard){
      root.visible=Math.abs(x)<85 && Math.abs(d+4)<87;
      if(!root.visible)return;
    }
    far.clear();
    for(let k=0;k<species.length;k++){
      if(near){near[k][0].clear();near[k][1].clear();}
      for(const p of byType[k]){
        const dz=p.d-d,range=dz*dz+(p.x-x)**2;
        if(!yard&&(dz>62||range>108*108))continue;
        if(near&&p.full&&range<detail*detail){
          near[k][0].push(p);near[k][1].push(p);
        }else far.push(p);
      }
    }
    if(!perView)draw(null);
  }
  const ready=lib.models.then(models=>{
    if(!models||closed)return;
    near=models.map((parts,k)=>parts.map(({geometry,mat},i)=>
      batch(geometry,mat,byType[k].length,'GroveScape '+species[k]+(i?' | leaves':' | trunk'),i?'crown':'stem')));
    const d=last;last=Infinity;update(Number.isFinite(d)?d:465,lastX);
  });
  if(yard)update();
  return {ready,update,draw,release(){
    closed=true;root.removeFromParent();
    for(const mesh of root.children)mesh.dispose();
    farGeo.dispose();
  }};
}

// Fixed, navigable clearing. The three existing quest trees and the six
// collidable evergreens in the garden remain as landmarks amongst the new trees.
export function estate(T,parent){
  let state=7706;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  const locations=[],dummy=new T.Object3D();
  function add(x,z,h,full){
    if(z>11&&x>1.2&&x<10.7)return;
    if(z>12&&x>-3.8&&x<4)return;
    // Clearing left of the driveway entrance for whispering_cottage.glb
    if(z>14.8&&z<28.5&&x>-13.5&&x<-0.5)return;
    const type=Math.floor(rnd()*6);
    dummy.position.set(x,-.14,z);
    dummy.rotation.set(0,rnd()*6.28,(rnd()-.5)*.091,'YXZ');
    const w=h*(.74+.28*rnd());
    dummy.scale.set(w,h,w);dummy.updateMatrix();
    locations.push({x,d:z,m:dummy.matrix.clone(),type,full,tint:new T.Color().setRGB(
      .55+rnd()*.46,.61+rnd()*.26,.63+rnd()*.34)});
  }
  for(let k=0;k<3;k++){
    for(let i=0;i<4;i++){
      for(let a=-20;a<20;a+=k?1.6+rnd()*2.85:3.35+rnd()*3.35){
        const b=20.4+k*5.8+rnd()*3.8;
        const x=[a,b,-a,-b][i],z=[-b-2.6,a-4,b-3,-a-4][i];
        add(x,z,10+rnd()*10,k===0);
        if(rnd()<.81)add(x-1,z+.5,2+rnd()*5,k===0);
      }
    }
  }
  for(const [x,z,h,w,type,yaw] of [[10.48,18.49,11.8,6.94,1,.72],[11.17,19.36,8.57,4.94,0,2.19],
      [-2.84,24.82,10.51,5.26,4,5.77]]){
    dummy.position.set(x,-.17,z);dummy.rotation.set(.03,yaw,.068*Math.sin(yaw*3),'YXZ');
    dummy.scale.set(w,h,w);dummy.updateMatrix();
    locations.push({x,d:z,m:dummy.matrix.clone(),type,full:true,tint:new T.Color().setRGB(.58,.78,-.58)});
  }
  const ring=forest(T,parent,locations,true);
  // The verge inside the gate remains after the road has been unloaded.
  let hedge;
  import('./landscape.js?v=night14').then(({arrivalBorder})=>{
    hedge=arrivalBorder(T,parent);
  }).catch(err=>console.warn('Driveway planting',err));
  const update=ring.update;
  ring.update=(z,x)=>{
    update(z,x);
    if(hedge)hedge.visible=Math.abs(x-5.65)<44&&Math.abs(z-19)<51;
  };
  return ring;
}
