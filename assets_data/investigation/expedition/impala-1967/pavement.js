import {route,highway,surface,pits,pitRadius,blend} from './handling.js?v=ride3';

// World units are metres. Reuse the dirt set on both road shoulders.
const decoded=new Map();
function image(name){
  if(!decoded.has(name)){
    const img=new Image();
    img.decoding='async';
    img.src=new URL('./terrain/'+name+'.jpg',import.meta.url).href;
    decoded.set(name,img);
  }
  return decoded.get(name);
}
for(const kind of ['asphalt','dirt','grass'])for(const map of ['color','normal','rough'])image(kind+'-'+map);

function ground(T,kind){
  const dirt=kind==='dirt',grass=kind==='grass',paved=kind==='asphalt';
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:grass?.98:dirt?.82:.73,
    normalScale:new T.Vector2().setScalar(paved?.38:grass?.7:.62),metalness:0});
  m.color.setHex(paved?0x36373a:dirt?0x523f2b:0x343921);
  let disposed=false;
  m.addEventListener('dispose',()=>{disposed=true;});
  for(const [map,slot] of [['color','map'],['normal','normalMap'],['rough','roughnessMap']]){
    const img=image(kind+'-'+map);
    const attach=()=>{
      if(disposed||!img.naturalWidth)return;
      const tex=new T.Texture(img);
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.anisotropy=8;
      if(slot==='map'){
        tex.encoding=T.sRGBEncoding;
        if(paved)m.color.setRGB(1.15,1.77,2.16);
        else m.color.setScalar(dirt?1.22:.93);
      }
      tex.needsUpdate=true;m[slot]=tex;m.needsUpdate=true;
    };
    if(img.complete)attach();else img.addEventListener('load',attach,{once:true});
  }
  if(!grass){
    // A continuous wet film is shinier in the ruts and fractured at the edges.
    m.customProgramCacheKey=()=>kind+'-wet3';
    m.onBeforeCompile=shader=>{
      shader.vertexShader='attribute vec2 lane; varying vec2 roadUV;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nroadUV=lane;');
      shader.fragmentShader='varying vec2 roadUV;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float wheelPath=abs(abs(roadUV.x)-.88);
        float runoff=sin(roadUV.y*.79+sin(roadUV.x*7.))*sin(roadUV.x*3.7+roadUV.y*.38);
        float film=clamp(.37+.27*runoff+.47*(1.-smoothstep(.07,.38,wheelPath)),0.,1.);
        roughnessFactor=clamp(roughnessFactor*(1.-.62*film),.14,.98);
        diffuseColor.rgb*=1.-.29*film;
      `);
    };
  }
  return m;
}

// Split into short independently culled sectors. Increase sampling locally
// around the potholes; the wheel physics uses the exact same surface().
export function pavement(T,group,z0){
  const asphalt=ground(T,'asphalt'),dirt=ground(T,'dirt'),grass=ground(T,'grass');
  function strip(name,from,to,step,n,point,mat,detail=false){
    const spacing=mat===dirt?2.17:2;
    for(let begin=from;begin<to;begin+=32){
      const end=Math.min(begin+32,to),pos=[],uv=[],idx=[],color=[],lane=[];
      let row=0,d=begin;
      while(true){
        const pit=detail&&pits.find(p=>Math.abs(p[0]-d)<p[3]*1.65+step);
        for(let i=0;i<=n;i++){
          const [x,y]=point(d,2*i/n-1);
          const delta=x-route(d);
          pos.push(x,y,d+z0);
          uv.push((detail?delta:x)/spacing,-d/spacing);
          lane.push(delta,d);
          const wave=.5+.5*Math.sin(x*1.66+d*.69+Math.sin(d*.4))*Math.sin(x*.73-d*.22);
          let tint=.85+.24*wave;
          if(detail){
            const ruts=Math.exp(-(((Math.abs(delta)-.87)/.22)**2));
            tint*=1-(mat===dirt?.38:.13)*ruts;
            if(pit){
              const r=pitRadius(pit,d,delta);
              tint*=.34+.66*blend(r,.4,1.12);
            }
            if(mat===dirt)tint*=1-.44*blend(Math.abs(delta),1.76,2.61);
          }
          color.push(tint*(mat===grass?.62:1),tint,tint*(mat===grass?.74:1));
          const a=row*(n+1)+i;
          if(row&&i)idx.push(a-n-2,a-1,a,a-n-2,a,a-n-1);
        }
        if(d===end)break;
        d=Math.min(end,d+(pit?.073:step));row++;
      }
      const g=new T.BufferGeometry();
      for(const [slot,data,size] of [['position',pos,3],['color',color,3],['uv',uv,2],['lane',lane,2]])
        g.setAttribute(slot,new T.Float32BufferAttribute(data,size));
      g.setIndex(idx);g.computeVertexNormals();
      const o=new T.Mesh(g,mat);o.name=name;group.add(o);
    }
  }
  strip('Highway',103,529,.53,53,(d,u)=>{
    const x=highway(d)+4.18*u;
    return [x,surface(d,x-route(d))*blend(d,199,217)-.021*blend(d,205,191)];
  },asphalt,true);
  const exitX=(d,u)=>Math.max(route(d)+2.58*u,d>177?highway(d)+4.14:-Infinity);
  strip('Forest track',-2.8,210,.224,46,(d,u)=>{
    const x=exitX(d,u);
    return [x,surface(d,x-route(d))-.024*blend(d,6,-2)+.005];
  },dirt,true);
  strip('Verge',12,530,1,42,(d,u)=>[-16+u*85,-.145],grass);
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
  // Level water intersects the bowl geometry. Reflections vary with the eye,
  // street lamp azimuth and travelling capillary ripples.
  const clock={value:0},lamp={value:new T.Vector3()};
  const m=new T.MeshBasicMaterial({color:0x263348});
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{rainSeconds:clock,roadLamp:lamp});
    shader.vertexShader='varying vec3 poolPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npoolPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='uniform float rainSeconds; uniform vec3 roadLamp; varying vec3 poolPos;\n'+shader.fragmentShader.replace('#include <output_fragment>',`
      vec2 cell=poolPos.xz*3.6;
      float seed=fract(sin(dot(floor(cell),vec2(18.47,67.82)))*2487.);
      float age=fract((.57+.47*seed)*rainSeconds+seed*8.);
      vec2 delta=fract(cell)-.5+.43*(fract(seed*vec2(13.7,56.3))-.5);
      float ring=length(delta)-age*.36;
      float ripple=sin(ring*81.)*exp(-abs(ring)*25.)*(1.-age);
      vec2 n=delta*ripple*.55+.016*sin(poolPos.zx*32.+rainSeconds)+.027*sin(poolPos.xz*7.-rainSeconds*.74);
      vec3 eye=normalize(cameraPosition-poolPos);
      vec3 bounce=reflect(-eye,normalize(vec3(n.x,1.,n.y)));
      float fresnel=pow(1.-clamp(eye.y,0.,1.),4.);
      float spark=pow(max(dot(bounce,normalize(roadLamp-poolPos)),0.),75.);
      float crown=.08+.04*sin(bounce.x*67.)+.036*sin(bounce.z*56.);
      vec3 sky=mix(vec3(.011,.018,.023),vec3(.145,.2,.27),smoothstep(crown-.025,crown+.025,bounce.y));
      outgoingLight=mix(vec3(.019,.024,.031),sky,.26+.74*fresnel)+vec3(1.,.67,.34)*spark*1.6+abs(ripple)*.09;
      #include <output_fragment>
    `);
  };
  for(const [d,x,w,l,depth] of pits){
    if(depth>=0)continue;
    const g=new T.CircleGeometry(1,56);
    g.rotateX(-Math.PI/2);
    const a=g.attributes.position;
    for(let i=1;i<a.count;i++){
      const t=(i-1)/56*Math.PI*2;
      const r=.87+.061*Math.sin(t*5+d)+.039*Math.cos(t*9);
      const z=-Math.sin(t)*r*l;
      a.setXYZ(i,Math.cos(t)*r*w+route(d+z)-route(d),0,z);
    }
    g.computeBoundingSphere();
    const water=new T.Mesh(g,m);
    water.name='Rain pool '+d;
    water.position.set(route(d)+x,d>217?-.009:-.022,z0+d);
    group.add(water);
  }
  return (dt,light)=>{clock.value+=dt;lamp.value.copy(light.position);};
}
