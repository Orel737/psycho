import {route,highway,surface,blend} from './handling.js?v=ride5';
import {pavement,photo} from './pavement.js?v=ride5';
import {landscape} from './landscape.js?v=ride5';

// Local road set. One strip of geometry per surface; all roadside furniture
// is batched, including trees and the reflectors on the delineators.
export function buildRoute(T,scene){
  const group=new T.Group();group.name='Road to the manor';scene.add(group);
  const z0=9.75, {PI,sin,cos}=Math;
  let seed=6741;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const mesh=(g,m)=>{const o=new T.Mesh(g,m);group.add(o);return o;};
  const basic=(color,props)=>new T.MeshBasicMaterial({color,...props});
  function texture(w,h,draw){
    const cn=document.createElement('canvas');cn.width=w;cn.height=h;
    draw(cn.getContext('2d'),w,h);
    const t=new T.CanvasTexture(cn);t.anisotropy=4;return t;
  }
  const water=pavement(T,group,z0);
  const batches=new Map(),unit=new T.BoxGeometry(),quad=new T.PlaneGeometry();
  const dummy=new T.Object3D();
  function batch(m,x,y,d,w,h,b,angle=0,tilt=0,g=unit){
    dummy.position.set(x,y,d+z0);dummy.rotation.set(tilt,angle,0,'YXZ');dummy.scale.set(w,h,b);dummy.updateMatrix();
    if(!batches.has(m))batches.set(m,{g,items:[]});
    batches.get(m).items.push(dummy.matrix.clone());
  }
  const paint=basic(0x999786),ochre=basic(0xd4a950),post=basic(0x8897a2);
  const red=basic(0xff4627),cold=basic(0xe6ded0),timber=basic(0x171a19);
  const metal=photo(T,'worn-steel',1024);
  // The posts, long beams and lamp brackets share instanced unit boxes.
  // Project the metal at the same physical scale on every face.
  const steel=new T.MeshPhongMaterial({color:0xb5c0cc,map:metal,emissive:0x030505,specular:0x11181f,shininess:32});
  steel.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec3 p=position*size;
      vUv=(abs(normal.x)>.5?p.zy:abs(normal.y)>.5?p.xz:p.xy)/1.35+instanceMatrix[3].xz*.37;
    `);
  };
  const guard=steel;
  const bulb=basic(0xffe6b0),lampCore=new T.SphereGeometry(.5,14,9);
  function diffuser(name){
    const map=photo(T,name,512);
    return new T.MeshPhongMaterial({color:0x182431,map,emissive:0xffaf5a,emissiveMap:map,
      emissiveIntensity:.89,bumpMap:map,bumpScale:.021,transparent:true,depthWrite:false,
      opacity:.68,specular:0x0e1722,shininess:22});
  }
  const lens=diffuser('ribbed-glass'),bottom=diffuser('ripple-glass');
  const glowMap=texture(128,128,c=>{
    const grd=c.createRadialGradient(64,64,0,64,64,64);
    for(const [k,f] of [[0,'#ffffffff'],[.065,'#fff5d9cc'],[.24,'#ffd39545'],[1,'#ffb75900']])grd.addColorStop(k,f);
    c.fillStyle=grd;c.fillRect(0,0,128,128);
  });
  const glow=basic(0xffde9c,{map:glowMap,opacity:.56,blending:T.AdditiveBlending,transparent:true,depthWrite:false,side:T.DoubleSide,fog:false});
  const stripe=basic(0xfbc178,{map:glowMap,transparent:true,opacity:.24,depthWrite:false,blending:T.AdditiveBlending});
  const lamps=[];
  for(let j=0;j<208;j++){
    const d=106+2*j,x=highway(d),theta=Math.atan((highway(d+1)-highway(d-1))*.5);
    for(const k of [-1,1]){
      const y=(d<199?-.021:surface(d,3.83*k-1.86))+.011;
      if(k===-1||d<171||d>215)batch(paint,x+k*3.82,y,d,.107,.008,2.04,theta);
      if(k<0||j%4<2)batch(ochre,x+.102*k,y+.006,d,.09,.007,2.04,theta);
      if(k<0||d>227){
        batch(guard,x+k*4.54,.69,d,.063,.205,2.07,theta);
        for(const y of [.62,.76])batch(guard,x+k*4.5,y,d,.046,.074,2.07,theta);
        batch(steel,x+k*4.54,.32,d,.12,.92,.135);
        batch(guard,x+k*4.54,.798,d,.085,.018,2.07,theta);
        if(j%3===0)batch(k>0?red:cold,x+k*4.48,.70,d,.104,.085,.106);
      }
    }
    if(j%14===0){
      const side=d<225?-1:1,X=x+side*4.97;
      batch(steel,X,3.43,d,.12,7.1,.12);
      batch(steel,X-side*1.41,6.89,d,2.92,.094,.112);
      const head=X-side*2.80;
      batch(steel,head,6.817,d,.695,.105,.437);
      for(const k of [-1,1]){
        batch(steel,head+k*.316,6.727,d,.041,.135,.409);
        batch(bulb,head+k*.137,6.724,d,.25,.107,.29,0,0,lampCore);
      }
      for(const sideZ of [-1,1])batch(lens,head,6.718,d+sideZ*.192,.602,.127,.009);
      batch(bottom,head,6.651,d,.616,.009,.405);
      batch(glow,head,6.69,d-.36,6.7,6.7,1,0,0,quad);
      lamps.push([X-side*2.8,d]);
      batch(stripe,X-side*3.58,.036,d+2,6.9,17,1,0,-PI/2,quad);
      for(let m=0;m<17;m++)batch(stripe,X-side*3.45+(random()-.5)*1.6,.038,d+random()*10,
        .31+random(),.11+random()*.71,1,0,-PI/2,quad);
    }
  }
  const pool=new T.PointLight(0xffbd75,10,17,1.75);group.add(pool);
  const ambient=new T.HemisphereLight(0x9ac4ed,0x695341,.54);group.add(ambient);
  const scenery=landscape(T,group);
  for(const k of [-1,1]){
    for(let d=19;d<197;d+=9){
      if(d>169&&k<0)continue;
      const x=route(d)+k*3.02;
      batch(post,x,.35,d,.11,.96,.11);batch(timber,x,.704,d,.123,.203,.123);
      batch(k>0?red:cold,x,.71,d,.134,.077,.129);
    }
  }
  const cable=[];
  for(let d=28;d<=199;d+=20){
    const x=route(d)+3.88;
    batch(timber,x,3,d,.158,6.43,.158);batch(steel,x,5.74,d,1.16,.11,.122);
    if(d===28)continue;
    for(let i=0;i<12;i++)for(const k of [-1,1])for(let j=i;j<=i+1;j++){
      const t=j/12;
      cable.push(x*t+(1-t)*(route(d-20)+3.88)+k*.44,5.82-.46*sin(t*PI),z0+d-20+20*t);
    }
  }
  const wire=new T.BufferGeometry();wire.setAttribute('position',new T.Float32BufferAttribute(cable,3));
  group.add(new T.LineSegments(wire,new T.LineBasicMaterial({color:0x0a0d13})));
  function sign(d,offset,title,subtitle,arrow){
    const x=route(d)+offset;
    const map=texture(768,284,(c,w,h)=>{
      c.fillStyle='#112929';c.fillRect(0,0,w,h);
      c.lineWidth=7;c.strokeStyle='#dbdecb';c.strokeRect(10,10,w-20,h-20);
      c.fillStyle='#eeefdf';c.font='bold 74px Arial';c.fillText(title,43,116,565);
      c.fillStyle='#f1c977';c.font='bold 51px Arial';c.fillText(subtitle,45,216,554);
      c.font='bold 110px Arial';c.fillText(arrow,600,181);
    });
    const panel=mesh(new T.PlaneGeometry(3.65,1.35),basic(0xffffff,{map}));
    panel.position.set(x,2.04,d+z0);panel.rotation.y=-.19;
    for(const k of [-1,1])batch(steel,x+k,1.09,d-.08+k*.19,.087,2.55,.079);
  }
  sign(443,5.77,'МОРОЗОВО','СЪЕЗД   230 м','↗');sign(223,5.77,'МОРОЗОВО','УСАДЬБА','↗');
  sign(97,5.19,'УСАДЬБА','ОСТАЛОСЬ   100 м','↑');
  for(const [m,{g,items}] of batches){
    const o=new T.InstancedMesh(g,m,items.length);
    items.forEach((value,i)=>o.setMatrixAt(i,value));o.frustumCulled=false;group.add(o);
  }
  // Wind-slanted rain around the eye, not a screen overlay.
  const rainGeo=new T.BufferGeometry(),drops=new Float32Array(1100*6);
  for(let j=0;j<drops.length;j+=6){drops[j]=random()*32-16;drops[j+1]=random()*11-3;drops[j+2]=random()*32-16;}
  rainGeo.setAttribute('position',new T.BufferAttribute(drops,3));
  const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0x98bada,transparent:true,opacity:.24,depthWrite:false}));
  rain.frustumCulled=false;group.add(rain);
  const fog=scene.fog,background=scene.background;
  scene.fog=new T.FogExp2(0x293b4a,.023);
  scene.background=new T.Color(0x293b4a);
  const spray=wheelSpray(T,group,z0,random);
  function update(dt,d,camera,speed,events){
    spray(dt,events);
    let nearest=lamps[0];
    for(const l of lamps)if(Math.abs(l[1]-d)<Math.abs(nearest[1]-d))nearest=l;
    pool.position.set(nearest[0],5.67,z0+nearest[1]);
    pool.intensity=10*blend(d,118,143)*blend(Math.abs(d-nearest[1]),14,9);
    scenery(dt,d,camera,speed);water(dt,pool);
    ambient.intensity=.22+.37*blend(d,2,38);
    scene.fog.density=.018+.021*blend(d,55,5);
    rain.position.copy(camera.position);
    for(let i=0;i<drops.length;i+=6){
      drops[i+1]-=dt*9;drops[i+2]+=dt*speed;
      if(drops[i+1]<-3)drops[i+1]+=11;
      if(drops[i+2]>16)drops[i+2]-=32;
      if(drops[i+2]<-16)drops[i+2]+=32;
      drops[i+3]=drops[i]+.033;drops[i+4]=drops[i+1]-.149;drops[i+5]=drops[i+2]+speed*.004;
    }
    rain.geometry.attributes.position.needsUpdate=true;
  }
  function dispose(){
    scene.fog=fog;scene.background=background;scene.remove(group);
    const assets=new Set();
    group.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      for(const v of [o.material?.map,o.material?.normalMap,o.material?.roughnessMap,o.material,o.geometry])if(v)assets.add(v);
    });
    assets.forEach(o=>o.dispose());
  }
  return {update,dispose};
}

// A fixed pool of drops in world space, emitted at the four tyre contacts.
// Lower speed makes a shorter fan and shallower water releases fewer drops.
function wheelSpray(T,group,z0,random){
  const capacity=380,drops=Array.from({length:capacity},()=>({life:0}));
  const g=new T.SphereGeometry(1,5,3);
  const m=new T.MeshBasicMaterial({color:0xa5c2d0,transparent:true,opacity:.52,depthWrite:false});
  const mesh=new T.InstancedMesh(g,m,capacity),dummy=new T.Object3D();
  mesh.name='Tyre spray';mesh.count=0;mesh.frustumCulled=false;group.add(mesh);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const v=new T.Vector3(),up=new T.Vector3(0,1,0);
  let cursor=0;
  return (dt,events)=>{
    if(events)for(const e of events){
      const energy=Math.min(1,Math.abs(e.speed)/18),num=Math.ceil(6+15*energy*Math.min(1,e.depth*22));
      const c=Math.cos(e.yaw),s=Math.sin(e.yaw);
      for(let j=0;j<num;j++){
        const p=drops[cursor++%capacity];
        const side=e.side*(.7+random()*4.4)*energy,trail=e.speed*(random()*.4-.15);
        p.x=e.x+e.side*.066;p.y=e.y+.045;p.z=e.z+z0;
        p.vx=side*c+trail*s;p.vz=trail*c-side*s;
        p.vy=(1.1+random()*4.6)*energy;
        p.radius=.005+.019*random();p.life=.48+random()*.34;
      }
    }
    let n=0;
    for(const p of drops){
      if(p.life<=0)continue;
      p.life-=dt;p.vy-=9.81*dt;
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt;
      if(p.y<-.04){p.life=0;continue;}
      dummy.position.set(p.x,p.y,p.z);
      v.set(p.vx,p.vy,p.vz);
      const r=p.radius*blend(p.life,0,.37);
      dummy.scale.set(r,r*(1+v.length()*.53),r);
      dummy.quaternion.setFromUnitVectors(up,v.normalize());
      dummy.updateMatrix();mesh.setMatrixAt(n++,dummy.matrix);
    }
    mesh.count=n;
    if(n)mesh.instanceMatrix.needsUpdate=true;
  };
}
