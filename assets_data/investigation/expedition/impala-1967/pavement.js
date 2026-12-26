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

// A small, seamless drainage mask in metres. Only the microdetail comes
// from the repeating photographs. The broad wet patches cross sector seams.
function rainPattern(T){
  const size=128,values=new Float32Array(size*size),data=new Uint8Array(size*size*4);
  let seed=64917;
  for(let n=4,gain=1;n<=64;n*=2,gain*=.57){
    const grid=Float32Array.from({length:n*n},()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296-.5);
    for(let y=0,i=0;y<size;y++){
      const v=y*n/size,j=Math.floor(v),a=j*n,b=(j+1)%n*n,fy=blend(v-j,0,1);
      for(let x=0;x<size;x++,i++){
        const u=x*n/size,k=Math.floor(u),l=(k+1)%n,fx=blend(u-k,0,1);
        values[i]+=gain*((1-fy)*((1-fx)*grid[a+k]+fx*grid[a+l])+fy*((1-fx)*grid[b+k]+fx*grid[b+l]));
      }
    }
  }
  for(let i=0;i<values.length;i++)data[4*i]=Math.min(255,Math.max(0,128+values[i]*181));
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

// Project the actual lights onto the wet road from the current camera.
// This is evaluated in the road and water shaders. No mirrored scene,
// no extra water rectangles and no screen-edge cuts in the rear glints.
const roadLightGLSL=`
  uniform vec4 vehiclePose; // XZ and local rearward direction
  uniform vec3 vehicleLight; // tail, headlamps, tyre speed
  uniform vec3 lens[3]; // XZ and influence of approaching streetlights
  vec2 carSpace(vec2 p){
    vec2 q=p-vehiclePose.xy;
    return vec2(dot(q,vec2(vehiclePose.w,-vehiclePose.z)),dot(q,vehiclePose.zw));
  }
  vec3 rearGlint(vec2 local,vec2 ripple){
    if(local.y<2.52 || local.y>6. || vehicleLight.x<.001)return vec3(0.);
    vec2 eye=carSpace(cameraPosition.xz);
    float ratio=.72/(.72+max(cameraPosition.y,.08));
    vec2 offset=local-eye*ratio+ripple;
    float run=local.y-2.52;
    vec2 spread=vec2((abs(offset.x)-.64*(1.-ratio))/(.21+.15*run),
                     (offset.y-2.71*(1.-ratio))/(.72+.22*vehicleLight.z));
    float glow=exp(-dot(spread,spread))*smoothstep(.01,.38,run);
    float spill=exp(-1.2*run-1.1*local.x*local.x)*smoothstep(.0,.36,run);
    return vec3(1.,.026,.005)*vehicleLight.x*(1.29*glow+.36*spill);
  }
  vec3 lampGlint(vec2 p,vec2 ripple){
    float t=cameraPosition.y/(max(cameraPosition.y,.1)+6.69);
    float bright=0.,pool=0.;
    for(int i=0;i<3;i++){
      vec2 delta=mix(cameraPosition.xz,lens[i].xy,t)-p+ripple;
      float dist=abs(lens[i].y-cameraPosition.z);
      vec2 q=delta/vec2(.32+.013*dist,1.53+.159*dist);
      float k=dot(q,q)+1.;
      bright+=lens[i].z/(k*k);
      vec2 s=(p-lens[i].xy)*vec2(.22,.17);
      pool+=lens[i].z/max(1.,1.+dot(s,s)*2.);
    }
    return vec3(1.,.74,.48)*(.86*bright+.047*pool);
  }
`;

function ground(T,kind,light){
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
    normalScale:new T.Vector2().setScalar(paved?.28:grass?.61:.39),metalness:0,
    transparent:(paved||dirt),depthWrite:true,alphaTest:.008});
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
    // Soft noise-warped edge blend into verge grass (no hard razor border!)
    float eNoise=sin(roadUV.y*1.3+roadUV.x*2.1)*.22+sin(roadUV.y*3.7-roadUV.x*1.4)*.11;
    float edgeFade=abs(roadUV.x)>5.9 ? 1. : 1.-smoothstep(1.97,2.66,abs(roadUV.x)+eNoise);
    sampledDiffuseColor.rgb=mix(vec3(.13,.14,.095),sampledDiffuseColor.rgb,smoothstep(0.,.65,edgeFade));
    diffuseColor.a*=edgeFade;
  `:grass?`
    float spread=sin(roadUV.y*.72+roadUV.x*.74)+.58*sin(.94*roadUV.x-roadUV.y*.21);
    float fall=smoothstep(.22,2.98,roadUV.x+spread*.85);
    vec3 litter=texture2D(fieldMap,vUv*mat2(.91,.37,-.37,.91)).rgb;
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,litter*vec3(.83,.75,.72),fall*(.81+.095*spread));
  `:`
    // Soft weathered gravel/soil edge blending on outer asphalt shoulders (erases razor seam!)
    float aNoise=sin(roadUV.y*1.1+roadUV.x*2.4)*.24+sin(roadUV.y*3.1-roadUV.x*1.9)*.12;
    float aEdge=smoothstep(3.45,4.16,abs(roadUV.x)+aNoise);
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,vec3(.11,.108,.092),aEdge*.72);
    diffuseColor.a*=1.-smoothstep(3.68,4.18,abs(roadUV.x)+aNoise*.85);
  `;
  m.customProgramCacheKey=()=>kind+'-night5';
  m.onBeforeCompile=shader=>{
    if(overlay)shader.uniforms.fieldMap={value:overlay};
    shader.vertexShader='attribute vec2 lane; varying vec2 roadUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nroadUV=lane;');
    shader.fragmentShader='varying vec2 roadUV;\n'+shader.fragmentShader;
    if(overlay)shader.fragmentShader='uniform sampler2D fieldMap;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace(
      '#include <map_fragment>',T.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',layer+'\ndiffuseColor *= sampledDiffuseColor;'));
    if(grass)return;
    Object.assign(shader.uniforms,light);
    // The road vertices are already in world coordinates.
    shader.vertexShader='varying vec3 bedPoint;\n'+shader.vertexShader.replace('roadUV=lane;','roadUV=lane;bedPoint=position;');
    shader.fragmentShader=roadLightGLSL+'varying vec3 bedPoint; uniform sampler2D wetNoise;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float runoff=texture2D(wetNoise,bedPoint.xz*vec2(.165,.115)).r;
      float laneX=${paved?'abs(roadUV.x)-1.86':'roadUV.x'};
      float track=abs(abs(laneX+(runoff-.5)*.13)-.88);
      float rut=1.-smoothstep(.058,.29,track);
      float grit=clamp((sampledDiffuseColor.r-${paved?'.067':'.20'})*2.8,-.25,.4);
      float pools=texture2D(wetNoise,bedPoint.xz*mat2(.054,.037,-.021,.043)).r;
      float coverage=runoff-.39*grit+.57*(pools-.5);
      float film=${paved?
        '.15+.85*smoothstep(.36,.77,coverage+.17*rut)':
        'smoothstep(.37,.84,coverage+.52*rut+.14*clamp(-bedPoint.y*29.,0.,1.))*(1.-smoothstep(1.23,2.48,abs(roadUV.x)))'};
      roughnessFactor=mix(roughnessFactor,.22,film);
      diffuseColor.rgb*=1.-.31*film;
    `).replace('#include <output_fragment>',`
      vec2 q=carSpace(bedPoint.xz);
      vec3 eye=normalize(cameraPosition-bedPoint);
      vec3 N=inverseTransformDirection(normal,viewMatrix);
      vec2 wave=N.xz*(.93-.6*film)+vec2(grit*.13,(runoff-.5)*.45);
      float grazing=1.-clamp(eye.y,0.,1.);
      float glitter=clamp(.84+grit*2.6+dot(N.xz,vec2(1.04,2.45)),.15,1.66);
      // A wider slice of sky is visible over the highway than through the canopy.
      float openSky=1.-smoothstep(.07,.57,abs(eye.x+wave.x*.51));
      vec3 reflection=vec3(.105,.156,.218)*(${paved?'.21+.79*openSky':'.47+.75*openSky'})*(.26+.74*grazing*grazing);
      ${paved?`
      vec2 moon=vec2(eye.x+.007,eye.y-.165)+wave*.42;
      moon*=vec2(12.,5.7);
      float shine=1./(1.+dot(moon,moon));
      reflection+=vec3(.30,.365,.43)*shine*shine;
      reflection+=lampGlint(bedPoint.xz,wave*1.4);
      `:`
      // The sky catches in interrupted strips along the compressed tread.
      reflection+=vec3(.14,.19,.25)*rut*grazing*(.38+.62*openSky);
      `}
      outgoingLight+=reflection*film*glitter;
      // A contact shadow follows the body even where the ground is uneven.
      float contact=1.-smoothstep(.0,.59,max(abs(q.x)-.81,abs(q.y)-2.31));
      outgoingLight*=1.-contact*.86;
      outgoingLight+=rearGlint(q,wave*.55)*(.18+1.12*film)*glitter;
      float ahead=-q.y;
      float beam=smoothstep(2.6,5.,ahead)*(1.-smoothstep(9.,24.,ahead))*
        (1.-smoothstep(.48,1.8,abs(q.x)/max(1.,.27*ahead)));
      outgoingLight+=vec3(1.,.76,.49)*vehicleLight.y*beam*(diffuseColor.rgb*.52+film*.017);
      #include <output_fragment>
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
        lane.push(dirt?px:px+route(pz)-highway(pz),pz);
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
  const light={
    wetNoise:{value:rainPattern(T)},vehiclePose:{value:new T.Vector4(0,-1000,0,1)},
    vehicleLight:{value:new T.Vector3()},lens:{value:Array.from({length:3},()=>new T.Vector3())}
  };
  const asphalt=ground(T,'asphalt',light),dirt=ground(T,'dirt',light),grass=ground(T,'grass');
  asphalt.addEventListener('dispose',()=>light.wetNoise.value.dispose());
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
          // Asphalt and its stripes are centred on the highway, not the right lane.
          // Sentinel 6 marks gravel, which continues under the grass bank.
          lane.push(mat===grass?margin:mat===asphalt?x-highway(d):detail?delta:6,d);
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
  return puddles(T,group,z0,light);
}

function puddles(T,group,z0,lighting){
  const clock={value:0},lamp={value:new T.Vector4()};
  const wakes=Array.from({length:8},()=>new T.Vector4(0,0,-10,0));
  // r143 does not upload cameraPosition to unlit materials without an
  // environment map. ShaderMaterial also gets the mirror camera's position.
  const m=new T.ShaderMaterial({
    name:'Rainwater',transparent:true,depthWrite:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...lighting,rainSeconds:clock,roadLamp:lamp,impacts:{value:wakes}},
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
    fragmentShader:roadLightGLSL+`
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
      tint+=lampGlint(p,n*4.)+rearGlint(carSpace(p),n*1.8);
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
    water.renderOrder=1;
    group.add(water);
  }
  let cursor=0;
  return (dt,light,events,car,yaw,tail,headlights,speed,lamps,d)=>{
    clock.value+=dt;
    lamp.value.copy(light.position).setW(light.intensity*.1);
    if(car){
      lighting.vehiclePose.value.set(car.x,car.z,Math.sin(yaw),Math.cos(yaw));
      lighting.vehicleLight.value.set(Math.sqrt(tail),headlights,Math.min(1,Math.abs(speed)/25));
    }
    // One nearby lamp and the next two. Fade the outer ones to zero before
    // changing slots, so no reflection pops as the vehicle passes the pole.
    let first=lamps.length-1;
    while(first>0&&lamps[first].along>d+14)first--;
    for(let i=0;i<3;i++){
      const target=lighting.lens.value[i],bulb=lamps[first-i];
      if(!bulb){target.set(0,0,0);continue;}
      const distance=d-bulb.along;
      target.set(bulb.head.x,bulb.head.z,blend(distance,-13,0)*blend(distance,68,41));
    }
    if(events)for(const e of events){
      const strength=Math.min(1,Math.abs(e.speed)/14)*Math.min(1,e.depth*40);
      wakes[cursor++%wakes.length].set(e.x,e.z+z0,clock.value,strength);
    }
  };
}
