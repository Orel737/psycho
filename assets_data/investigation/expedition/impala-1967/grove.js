// The near meshes and the six distant silhouettes are derived from the
// same GroveScape specimens (see art/impala-1967/grove.py).
const species=[5,8,10,15,17,7];
let library;
function resources(T){
  if(library)return library;
  const path=new URL('./grove/',import.meta.url).href;
  const atlas=new T.TextureLoader().load(path+'Grove.webp');
  atlas.encoding=T.sRGBEncoding;
  atlas.anisotropy=4;
  const time={value:0};
  function material(map,leaf,far=false){
    const m=far?new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.29}):
      new T.MeshLambertMaterial({map,side:leaf?T.DoubleSide:T.FrontSide,alphaTest:leaf?.34:0});
    if(!far)m.color.setRGB(...(leaf?[.53,.54,.47]:[.31,.34,.39]));
    m.customProgramCacheKey=()=>far?'backwoods':leaf?'foliage':'bole';
    m.onBeforeCompile=s=>{
      s.uniforms.groveWind=time;
      s.vertexShader='uniform float groveWind;\nvarying float treeHeight;\n'+s.vertexShader;
      s.fragmentShader='varying float treeHeight;\n'+s.fragmentShader;
      if(far)s.vertexShader='attribute vec2 cell;\n'+s.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\nvUv=(cell+vUv)/vec2(3.,2.);');
      s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        treeHeight=position.y*instanceMatrix[1][1];
        float gust=groveWind+.19*root.x+.082*root.z;
        float weight=smoothstep(.14,1.,position.y);
        transformed.x+=weight*.012*sin(gust);
        transformed.z+=weight*.007*cos(1.6*gust+.1*root.z);
        ${leaf&&!far?'transformed.x+=.0038*weight*sin(gust*3.+dot(position,vec3(23.,39.,18.)));':''}
      `).replace('#include <fog_vertex>',`
        #include <fog_vertex>
        #ifdef USE_FOG
          vFogDepth*=1.-.27*smoothstep(2.,14.,treeHeight);
        #endif
      `);
      // Blue atmospheric scatter separates successive ranks even in the garden.
      s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>',`
        #include <fog_fragment>
        #ifdef USE_FOG
          float depthBand=smoothstep(6.,42.,vFogDepth);
          float lowMist=(1.-smoothstep(.2,5.5,treeHeight))*depthBand;
          gl_FragColor.rgb+=vec3(.046,.070,.093)*depthBand+vec3(.042,.056,.068)*lowMist;
        #endif
      `);
      if(far)s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.rgb=diffuseColor.rgb*vec3(.12,.17,.21)+vec3(.0018,.0037,.0053);
      `);
      else s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.15,.22,.30)+vec3(.003,.006,.009);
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
        const {position:p,normal:n}=o.geometry.attributes,v=new T.Vector3();
        for(let j=0;j<p.count;j++){
          v.fromBufferAttribute(p,j);v.y-=.52;v.normalize();
          n.setXYZ(j,v.x,v.y,v.z);
        }
      }
      return {geometry:o.geometry,mat};
    })
  )).catch(err=>{console.warn('GroveScape mesh fallback',err);return null;});
  return library={models,distant,time};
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

export function forest(T,parent,locations,yard=false){
  const lib=resources(T),root=new T.Group(),byType=species.map(()=>[]);
  root.name=yard?'Estate woodland':'Roadside woodland';parent.add(root);
  for(const p of locations)byType[p.type].push(p);
  let closed=false,last=Infinity,near=null;
  const detail=matchMedia('(pointer:coarse)').matches?26:43;
  function batch(geometry,mat,count,name){
    const mesh=new T.InstancedMesh(geometry,mat,count);
    mesh.name=name;mesh.count=0;mesh.frustumCulled=false;mesh.raycast=()=>{};
    mesh.onBeforeRender=()=>{lib.time.value=performance.now()*.00108;};
    root.add(mesh);
    return mesh;
  }
  const far=batch(plates(T,locations.length),lib.distant,locations.length,'GroveScape | edge');
  const cell=far.geometry.attributes.cell;
  function show(o,n){
    o.count=n;o.visible=n>0;
    if(n)for(const attr of [o.instanceMatrix,o.instanceColor]){
      attr.updateRange.count=n*attr.itemSize;
      attr.needsUpdate=true;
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
    let nf=0;
    for(let k=0;k<species.length;k++){
      let n=0;
      for(const p of byType[k]){
        const dz=p.d-d,range=dz*dz+(p.x-x)**2;
        if(!yard&&(dz>62||range>108*108))continue;
        if(near&&p.full&&range<detail*detail){
          for(const mesh of near[k]){
            mesh.setMatrixAt(n,p.m);mesh.setColorAt(n,p.tint);
          }
          n++;
        }else{
          far.setMatrixAt(nf,p.m);far.setColorAt(nf,p.tint);
          cell.setXY(nf,k%3,1-Math.floor(k/3));nf++;
        }
      }
      if(near)for(const mesh of near[k])show(mesh,n);
    }
    show(far,nf);
    cell.updateRange.count=nf*2;cell.needsUpdate=true;
  }
  const ready=lib.models.then(models=>{
    if(!models||closed)return;
    near=models.map((parts,k)=>parts.map(({geometry,mat},i)=>
      batch(geometry,mat,byType[k].length,'GroveScape '+species[k]+(i?' | leaves':' | trunk'))));
    const d=last;last=Infinity;update(Number.isFinite(d)?d:465,lastX);
  });
  if(yard)update();
  return {ready,update,release(){
    closed=true;root.removeFromParent();
    for(const mesh of root.children)mesh.dispose();
    far.geometry.dispose();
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
  return forest(T,parent,locations,true);
}
