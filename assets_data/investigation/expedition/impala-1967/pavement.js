import {route,highway,surface,pits,pitRadius,blend,poolLevel,FORK} from './handling.js?v=grove1';
import {chips} from './potholes.js?v=grove1';

// Metre-scaled base layers. The supplied photographs carry colour; the
// small normal and roughness tiles keep fine relief visible in the headlights.
export function photo(T,name,size=2048){
  const url=new URL('../../../materials/'+name+'.jpg',import.meta.url);
  const t=new T.Texture();
  t.name=name;
  t.wrapS=t.wrapT=T.MirroredRepeatWrapping;
  t.encoding=T.sRGBEncoding;t.anisotropy=8;
  let gone=false;
  t.addEventListener('dispose',()=>{gone=true;t.image?.close?.();});
  new T.ImageLoader().load(url.href,async img=>{
    if(gone)return;
    let source=img;
    if(img.width>size&&window.createImageBitmap){
      try{
        source=await createImageBitmap(img,{resizeWidth:size,resizeHeight:size,resizeQuality:'high',imageOrientation:'flipY'});
        t.flipY=false;
      }catch{/* The original JPEG also works on older WebViews. */}
    }
    if(gone){source.close?.();return;}
    t.image=source;t.needsUpdate=true;
  });
  return t;
}

function ground(T,kind){
  const dirt=kind==='dirt',grass=kind==='grass',paved=kind==='asphalt';
  const tile=name=>{
    const t=new T.TextureLoader().load(new URL('./terrain/'+kind+'-'+name+'.jpg',import.meta.url).href);
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;
    return t;
  };
  const base=grass?tile('color'):photo(T,dirt?'soil':'asphalt');
  base.encoding=T.sRGBEncoding;
  const m=new T.MeshStandardMaterial({map:base,vertexColors:true,roughness:grass?.96:dirt?.86:.77,
    normalMap:tile('normal'),roughnessMap:tile('rough'),
    normalScale:new T.Vector2().setScalar(paved?.28:grass?.61:.39),metalness:0});
  if(paved)m.color.setRGB(.63,.74,.83);
  if(dirt)m.color.setRGB(.76,.79,.83);
  const overlay=grass?photo(T,'leaves',1024):dirt?photo(T,'tracks'):null;
  if(overlay)m.addEventListener('dispose',()=>overlay.dispose());

  // One pair of continuous prints follows the route. Fade to bare soil at
  // the sides and on the highway shoulders. Do not repeat tyres across U.
  const layer=dirt?`
    float u=roadUV.x+.032*sin(.41*roadUV.y)+.018*sin(.89*roadUV.y);
    float tread=1.-smoothstep(.13,.36,abs(abs(u)-.88));
    float band=1.-smoothstep(1.04,1.42,abs(u));
    vec2 tc=vec2(.5+u/2.84,-roadUV.y/2.99);
    vec3 mud=texture2D(fieldMap,tc).rgb;
    float weight=band*(.46+.54*tread)*smoothstep(0.,8.,roadUV.y)*(1.-smoothstep(192.,209.,roadUV.y));
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,mud,weight);
  `:grass?`
    float spread=sin(roadUV.y*.72+roadUV.x*.74)+.58*sin(.94*roadUV.x-roadUV.y*.21);
    float fall=smoothstep(.22,2.98,roadUV.x+spread*.85);
    vec3 litter=texture2D(fieldMap,vUv*mat2(.91,.37,-.37,.91)).rgb;
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,litter*vec3(.83,.75,.72),fall*(.81+.095*spread));
  `:'';
  m.customProgramCacheKey=()=>kind+'-wet4';
  m.onBeforeCompile=shader=>{
    if(overlay)shader.uniforms.fieldMap={value:overlay};
    shader.vertexShader='attribute vec2 lane; varying vec2 roadUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nroadUV=lane;');
    shader.fragmentShader='varying vec2 roadUV;\n'+shader.fragmentShader;
    if(overlay)shader.fragmentShader='uniform sampler2D fieldMap;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',T.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',layer+'\ndiffuseColor *= sampledDiffuseColor;'));
    if(!grass)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float wheelPath=abs(abs(roadUV.x)-.88);
      float runoff=sin(roadUV.y*.79+sin(roadUV.x*7.))*sin(roadUV.x*3.7+roadUV.y*.38);
      float film=clamp(.37+.27*runoff+.47*(1.-smoothstep(.07,.38,wheelPath)),0.,1.);
      roughnessFactor=clamp(roughnessFactor*(1.-.6*film)+.13*(sampledDiffuseColor.r-.15),.16,.97);
      diffuseColor.rgb*=1.-.32*film;
    `);
  };
  return m;
}

// Embed bevelled asphalt flakes and loose gravel in the same sector and
// material as their bed. Small clusters collect at breaks in the lip.
function scatter(pit,z0,spacing,pos,color,lane,uv,idx){
  const [d,x,w,l]=pit,dirt=d<FORK;
  let seed=d;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let j=0;j<13;j++){
    const t=rand()*Math.PI*2;
    const cx=w*Math.cos(t),cz=l*Math.sin(t);
    // Find the broken edge in the exported lip-distance field.
    let r=.5;
    while(r<1.34&&pitRadius(pit,d+r*cz,x+r*cx)<.88)r+=.045;
    const count=3+Math.floor(rand()*6);
    for(let k=0;k<count;k++){
      const scale=(k===0?.044+rand()*.051:.008+rand()**2*.038)*(dirt?.73:1);
      const spread=k===0?.042:.27;
      const u=x+r*cx+spread*(rand()-.5),z=d+r*cz+spread*(rand()-.5);
      const y=surface(z,u)+(dirt?.005:0);
      const a=rand()*6.283,c=Math.cos(a),s=Math.sin(a);
      const [points,faces]=chips[(k===0?0:3)+Math.floor(rand()*3)],base=pos.length/3;
      const value=.49+rand()*1.23;
      const width=scale*.01,thickness=Math.min(.021,scale*(dirt?.54:.28));
      for(let i=0;i<points.length;i+=3){
        const dx=points[i]*width,dz=points[i+1]*width*(dirt?.76:.58);
        const px=u+dx*c-dz*s,pz=z+dz*c+dx*s,h=points[i+2]*.01;
        // Sink the base into the slope. Keep the chipped top planar.
        const baseY=h<0?Math.min(y,surface(pz,px)+(dirt?.005:0)):y;
        pos.push(route(pz)+px,baseY+h*thickness,pz+z0);
        lane.push(px,pz);
        uv.push(px/spacing,-pz/spacing);
        const light=value*(h<0?.26:1);
        color.push(light,light*.96,light*.86);
      }
      // Blender's Z-up to road Y-up swaps handedness.
      for(let i=0;i<faces.length;i+=3)idx.push(base+faces[i],base+faces[i+2],base+faces[i+1]);
    }
  }
}

// Split into short independently culled sectors. Increase sampling locally
// around the potholes; the wheel physics uses the exact same surface().
export function pavement(T,group,z0){
  const asphalt=ground(T,'asphalt'),dirt=ground(T,'dirt'),grass=ground(T,'grass');
  function strip(name,from,to,step,n,point,mat,detail=false){
    const spacing=mat===dirt?2.32:mat===asphalt?1.68:2.21;
    const regular=Array.from({length:n+1},(_,i)=>2*i/n-1);
    const cuts=detail?pits.filter(p=>(p[0]>FORK)===(mat===asphalt)):[];
    const rows=new Map();
    for(const p of cuts)if(p[5]){
      const half=mat===asphalt?4.18:2.58;
      const laneOffset=mat===asphalt?route(p[0])-highway(p[0]):0;
      const centre=(p[1]+laneOffset)/half;
      const dx=p[2]/(16*half);
      // Spend the additional vertices on the damaged lane and wheel
      // tracks. A coarse grid suffices for the flat opposite lane.
      const columns=regular.filter((u,i)=>Math.abs(u-centre)>24*dx+.0001&&
        (i%3===0||i===n||Math.abs(Math.abs(u*half-laneOffset)-.88)<.42));
      for(let i=-24;i<=24;i++)columns.push(centre+i*dx);
      rows.set(p,columns.sort((a,b)=>a-b));
    }
    for(let begin=from;begin<to;begin+=32){
      const end=Math.min(begin+32,to),pos=[],uv=[],idx=[],color=[],lane=[];
      let prev=null,d=begin;
      while(true){
        const pit=cuts.find(p=>Math.abs(p[0]-d)<p[3]*1.5+step);
        const columns=rows.get(pit)||regular,start=pos.length/3;
        for(const u of columns){
          const [x,y]=point(d,u);
          const delta=x-route(d);
          pos.push(x,y,d+z0);
          uv.push((detail?delta:x)/spacing,-d/spacing);
          const margin=Math.min(Math.abs(x-highway(d))-4.18,d<211?Math.abs(delta)-2.58:Infinity);
          lane.push(mat===grass?margin:detail?delta:6,d);
          const wave=.5+.5*Math.sin(x*1.66+d*.69+Math.sin(d*.4))*Math.sin(x*.73-d*.22);
          let tint=.85+.24*wave;
          if(detail){
            const ruts=Math.exp(-(((Math.abs(delta)-.87)/.22)**2));
            tint*=1-(mat===dirt?.21:.13)*ruts;
            if(pit){
              const r=pitRadius(pit,d,delta);
              const wet=Number.isFinite(poolLevel(pit));
              // A darker wet margin, a sliver of exposed stone and a
              // diffuse damp stain beyond the fractured top edge.
              tint*=.48+.52*blend(r,.57,1.25);
              if(wet)tint*=.54+.46*blend(r,.76,1.38);
              if(pit[5])tint+=.29*blend(r,.86,.94)*blend(r,1.08,.97);
            }
            if(mat===dirt)tint*=1-.44*blend(Math.abs(delta),1.76,2.61);
          }
          color.push(tint,tint,tint*(mat===grass?.83:1));
        }
        // Stitch ordinary sections to the denser Blender grid without
        // T-junctions or holes, including cuts crossing a sector boundary.
        if(prev){
          const base=start-prev.length;
          let a=0,b=0;
          while(a<prev.length-1||b<columns.length-1){
            idx.push(base+a,start+b);
            const left=prev[a+1]??Infinity,right=columns[b+1]??Infinity;
            if(left<right||(left===right&&pit?.[5]<0))idx.push(base+(++a));
            else idx.push(start+(++b));
          }
        }
        prev=columns;
        if(d===end)break;
        let next=d+step;
        if(pit){
          const dz=pit[3]/16;
          const row=Math.floor((d-pit[0])/dz+1e-6)+1;
          if(row<=24)next=pit[0]+Math.max(-24,row)*dz;
        }
        d=Math.min(end,next);
      }
      for(const p of cuts)if(p[5]&&begin<=p[0]&&p[0]<end)scatter(p,z0,spacing,pos,color,lane,uv,idx);
      const g=new T.BufferGeometry();
      for(const [slot,data,size] of [['position',pos,3],['color',color,3],['uv',uv,2],['lane',lane,2]])
        g.setAttribute(slot,new T.Float32BufferAttribute(data,size));
      g.setIndex(idx);g.computeVertexNormals();
      const o=new T.Mesh(g,mat);o.name=name;group.add(o);
    }
  }
  strip('Highway',103,529,.53,89,(d,u)=>{
    const x=highway(d)+4.18*u;
    return [x,surface(d,x-route(d))*blend(d,199,217)-.021*blend(d,205,191)];
  },asphalt,true);
  const exitX=(d,u)=>Math.max(route(d)+2.58*u,d>177?highway(d)+4.14:-Infinity);
  strip('Forest track',-2.8,210,.224,66,(d,u)=>{
    const x=exitX(d,u);
    return [x,surface(d,x-route(d))-.024*blend(d,6,-2)+.005];
  },dirt,true);
  strip('Verge',12,530,1,42,(d,u)=>{
    // The deepest washouts extend below the surrounding grass layer.
    const x=-16+u*85;
    return [x,-.145-.081*blend(d,198,185)*blend(Math.abs(x-route(d)),7,3)];
  },grass);
  for(const k of [-1,1]){
    strip('Soft shoulder',15,k<0?191:210,.32,5,(d,u)=>{
      const x=exitX(d,k)-route(d)+(u+k)*.36;
      return [route(d)+x,surface(d,k*2.58)+.005-.091*(1+u*k)];
    },dirt);
    strip('Gravel',105,523,.7,4,(d,u)=>[highway(d)+k*4.18+.66*(u+k),
      .008-.088*(1+k*u)-(k>0?.14*blend(d,212,205)*blend(d,183,191):0)],dirt);
    for(const paved of [true,false]){
      strip('Grassy bank',paved?105:17,paved?524:192,.44,7,(d,u)=>{
        const f=.5+.5*u*k;
        const edge=(paved?4.37:2.76)+.13*Math.sin(d*1.5)+.065*Math.cos(d*5.);
        const x=(paved?highway(d):route(d))+k*(edge+f*3.7);
        const y=-.048+.11*Math.sin(Math.PI*f)+.041*Math.sin(d*.87+f*5)-.15*f**4;
        return [x,y-(paved&&k>0?.38*blend(d,224,209)*blend(d,170,192):0)];
      },grass);
    }
  }
  return puddles(T,group,z0);
}

function puddles(T,group,z0){
  const clock={value:0},lamp={value:new T.Vector4()};
  const wakes=Array.from({length:8},()=>new T.Vector4(0,0,-10,0));
  // r143 does not upload cameraPosition to unlit materials without an
  // environment map. ShaderMaterial also gets the mirror camera's position.
  const m=new T.ShaderMaterial({
    name:'Rainwater',transparent:true,depthWrite:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),rainSeconds:clock,roadLamp:lamp,impacts:{value:wakes}},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute float waterDepth;
      varying vec3 poolPos;
      varying float depthM;
      void main(){
        poolPos=(modelMatrix*vec4(position,1.)).xyz;
        depthM=waterDepth;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
    #include <common>
    #include <fog_pars_fragment>
      uniform float rainSeconds;
      uniform vec4 roadLamp;
      uniform vec4 impacts[8];
      varying vec3 poolPos;
      varying float depthM;
    void main(){
      if(depthM<=.0001)discard;
      vec2 p=poolPos.xz;
      vec2 cell=p*3.2;
      float seed=fract(sin(dot(floor(cell),vec2(18.47,67.82)))*2487.);
      float age=fract((.68+.58*seed)*rainSeconds+seed*8.);
      vec2 delta=fract(cell)-.5+.29*(fract(seed*vec2(13.7,56.3))-.5);
      vec2 wind=.012*sin(p.yx*32.+rainSeconds)+.015*sin(p*7.-rainSeconds*.74);
      float ring=length(delta+.29*wind)-age*.39;
      float ripple=sin(ring*66.)*exp(-abs(ring)*22.)*(1.-age);
      vec2 n=wind+delta*ripple*.74;
      float foam=0.;
      // Every contact launches a short dispersing wave at its world-space
      // point of impact. Older waves survive the rear axle crossing.
      for(int i=0;i<8;i++){
        vec4 hit=impacts[i];
        float t=rainSeconds-hit.z;
        if(t<1.36){
          vec2 v=p-hit.xy;
          float r=length(v);
          float band=r-.065-t*.74+dot(v,wind)*2.;
          float power=hit.w*(1.-smoothstep(.07,1.36,t))*exp(-abs(band)*12.);
          n+=v/(.016+r)*sin(band*68.)*power*.15;
          foam+=power*smoothstep(.62,.98,cos(band*71.));
        }
      }
      vec3 eye=normalize(cameraPosition-poolPos);
      vec3 bounce=reflect(-eye,normalize(vec3(n.x,1.,n.y)));
      float fresnel=.055+.945*pow(1.-clamp(eye.y,0.,1.),4.);
      // Approximate the irregular opening over the road. A narrow track
      // sees higher tree crowns. The horizon breaks up in the rain waves.
      float forest=1.-smoothstep(176.,224.,p.y);
      float crown=.087+.058*sin(bounce.x*67.)+.045*sin(bounce.z*56.);
      crown+=abs(bounce.x)*(.87+.72*forest)+forest*.14;
      float clearSky=smoothstep(crown-.05,crown+.05,bounce.y);
      vec3 sky=mix(vec3(.015,.024,.03),vec3(.16,.24,.32),clearSky);
      vec3 ray=normalize(roadLamp.xyz-poolPos);
      float spec=max(0.,dot(bounce,ray));
      float lamp=(.29*pow(spec,18.)+1.48*pow(spec,135.))*roadLamp.w;
      float deep=smoothstep(.001,.038,depthM);
      float edge=1.-smoothstep(.0001,.004,depthM);
      vec3 water=mix(vec3(.064,.051,.036),vec3(.016,.028,.036),deep);
      vec3 tint=mix(water,sky,.32+.68*fresnel)+vec3(1.,.66,.32)*lamp;
      tint+=vec3(.59,.8,.91)*(.21*abs(ripple)+.088*edge+.16*min(1.,foam));
      gl_FragColor=vec4(tint,clamp(.38+.44*deep+.58*fresnel+lamp+foam,.23,.96));
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      #include <fog_fragment>
    }
    `
  });
  for(const pit of pits){
    const [d,x,w,l]=pit,level=poolLevel(pit);
    if(!Number.isFinite(level))continue;
    // Use the bed's grid and diagonal. The mesh stays horizontal and its
    // interpolated water column clips at the exact intersection with land.
    const pos=[],depth=[],idx=[];
    const n=49;
    for(let j=-24;j<=24;j++)for(let i=-24;i<=24;i++){
      const z=d+j*l/16,u=x+i*w/16;
      const h=surface(z,u)+(d<FORK?.005:0);
      const k=depth.length;
      pos.push(route(z)+u-route(d)-x,0,z-d);
      depth.push(pitRadius(pit,z,u)<1.12?level-h:-.01);
      if(i===-24||j===-24||Math.max(depth[k],depth[k-1],depth[k-n],depth[k-n-1])<=0)continue;
      if(pit[5]>0)idx.push(k-n-1,k-1,k,k-n-1,k,k-n);
      else idx.push(k-n-1,k-1,k-n,k-n,k-1,k);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('waterDepth',new T.Float32BufferAttribute(depth,1));
    g.setIndex(idx);
    const water=new T.Mesh(g,m);
    water.name='Rain pool '+d;
    water.position.set(route(d)+x,level,z0+d);
    water.renderOrder=-1;
    group.add(water);
  }
  let cursor=0;
  return (dt,light,events)=>{
    clock.value+=dt;
    lamp.value.copy(light.position).setW(light.intensity*.1);
    if(events)for(const e of events){
      const strength=Math.min(1,Math.abs(e.speed)/14)*Math.min(1,e.depth*40);
      wakes[cursor++%wakes.length].set(e.x,e.z+z0,clock.value,strength);
    }
  };
}
