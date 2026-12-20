import {route,highway,surface,blend,pits} from './handling.js?v=ride2';

// Local road set. One strip of geometry per surface; all roadside furniture
// is batched, including trees and the reflectors on the delineators.
export function buildRoute(T,scene){
  const group=new T.Group();group.name='Road to the manor';scene.add(group);
  const z0=9.75, {PI,sin,cos}=Math;
  let seed=6741;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const vec=(...a)=>new T.Vector3(...a);
  const mesh=(g,m)=>{const o=new T.Mesh(g,m);group.add(o);return o;};
  const basic=(color,props)=>new T.MeshBasicMaterial({color,...props});
  function texture(w,h,draw){
    const cn=document.createElement('canvas');cn.width=w;cn.height=h;
    draw(cn.getContext('2d'),w,h);
    const t=new T.CanvasTexture(cn);t.anisotropy=4;return t;
  }
  function grit(dirt){
    const map=texture(512,1024,(c,w,h)=>{
      const pixels=c.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=4*(y*w+x);
        const u=x/w-.5+.006*sin(2*PI*y/h);
        const rut=Math.exp(-((Math.abs(u)-.181)**2)/.00165);
        const rim=blend(Math.abs(u),.345,.50);
        const noise=sin(x*1.41+.5*sin(y/20))*6+sin(.083*x+sin(y*.0184))*7;
        const f=(dirt?95:68)+noise+(random()-.5)*(dirt?59:35)-rut*18+rim*12;
        pixels.data.set([dirt?f*1.16:f*.81,dirt?f*.93:f*.96,dirt?f*.66:f*1.04,255],i);
      }
      c.putImageData(pixels,0,0);
      for(let i=0;i<8500;i++){
        const x=random()*w,y=random()*h,r=random()**3*(dirt?3:.85);
        c.fillStyle=random()<.52?'#0b0c1459':'#d0c5a454';
        c.fillRect(x,y,r+.25,r*(1+random()));
      }
      if(!dirt)for(let i=0;i<14;i++){
        c.strokeStyle='#080d154c';c.beginPath();
        let x=random()*w,y=random()*h;c.moveTo(x,y);
        for(let j=0;j<16;j++)c.lineTo(x+=random()*9-4,y+=random()*8);
        c.stroke();
      }
    });
    map.wrapT=T.RepeatWrapping;
    return map;
  }
  const asphalt=grit(false),soil=grit(true);
  function strip(name,from,to,step,n,point,mat){
    const m=Math.ceil((to-from)/step);
    const pos=[],uv=[],idx=[];
    for(let j=0;j<=m;j++){
      const d=from+(to-from)*j/m;
      for(let i=0;i<=n;i++){
        const u=i/n, [x,y]=point(d,u*2-1);
        pos.push(x,y,d+z0);uv.push(u,d/7);
        const a=j*(n+1)+i;
        if(i*j)idx.push(a-n-2,a-1,a,a-n-2,a,a-n-1);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
    const o=mesh(g,mat);o.name=name;return o;
  }
  const roadMat=(map,dirt)=>new T.MeshPhongMaterial({map,shininess:dirt?13:42,
    specular:dirt?0x473728:0x7c8893,bumpMap:map,bumpScale:dirt?.026:.011,
    emissive:dirt?0x171209:0x080c13});
  strip('Highway',103,529,.46,12,(d,u)=>[highway(d)+4.18*u,surface(Math.max(217,d),4.18*u-1.86)*blend(d,191,217)-.021*blend(d,205,191)],roadMat(asphalt,false));
  // Fan the mouth out from the asphalt edge. The right tyre crosses the
  // highway verge before the car centre, especially under manual steering.
  const exitX=(d,u)=>Math.max(route(d)+2.58*u,d>177?highway(d)+4.14:-Infinity);
  strip('Forest track',-2.8,210,.145,32,(d,u)=>{
    const x=exitX(d,u);
    return [x, surface(d,x-route(d))-.024*blend(d,6,-2)+.005];
  },roadMat(soil,true));
  strip('Verge',12,530,1,6,(d,u)=>[-16+u*85,-.145],new T.MeshLambertMaterial({color:0x212620,emissive:0x070a08}));
  for(const k of [-1,1]){
    strip('Soft shoulder',15,k<0?191:210,.5,4,(d,u)=>{
      const x=exitX(d,k)-route(d)+(u+k)*.33;
      return [route(d)+x,surface(d,k*2.58)+.005-.086*(1+u*k)];
    },roadMat(soil,true));
    strip('Gravel',105,523,1,3,(d,u)=>[highway(d)+k*4.18+.66*(u+k),
      .008-.088*(1+k*u)-(k>0?.14*blend(d,212,205)*blend(d,183,191):0)],roadMat(soil,true));
  }
  const batches=new Map(),unit=new T.BoxGeometry(),quad=new T.PlaneGeometry();
  const dummy=new T.Object3D();
  function batch(m,x,y,d,w,h,b,angle=0,tilt=0,g=unit){
    dummy.position.set(x,y,d+z0);dummy.rotation.set(tilt,angle,0,'YXZ');dummy.scale.set(w,h,b);dummy.updateMatrix();
    if(!batches.has(m))batches.set(m,{g,items:[]});
    batches.get(m).items.push(dummy.matrix.clone());
  }
  const paint=basic(0x999786),ochre=basic(0xd4a950),steel=basic(0x38454f),post=basic(0x8897a2);
  const red=basic(0xff4627),cold=basic(0xe6ded0),timber=basic(0x171a19);
  const bulb=basic(0xffe8ae),guard=basic(0x465869);
  const glowMap=texture(128,128,c=>{
    const grd=c.createRadialGradient(64,64,0,64,64,64);
    for(const [k,f] of [[0,'#ffffffff'],[.065,'#fff5d9cc'],[.24,'#ffd39545'],[1,'#ffb75900']])grd.addColorStop(k,f);
    c.fillStyle=grd;c.fillRect(0,0,128,128);
  });
  const glow=basic(0xffde9c,{map:glowMap,blending:T.AdditiveBlending,transparent:true,depthWrite:false,side:T.DoubleSide,fog:false});
  const stripe=basic(0xfbc178,{map:glowMap,transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending});
  const lamps=[];
  for(let j=0;j<208;j++){
    const d=106+2*j,x=highway(d),theta=Math.atan((highway(d+1)-highway(d-1))*.5);
    for(const k of [-1,1]){
      const y=(d<199?-.021:surface(d,3.83*k-1.86))+.011;
      if(k===-1||d<171||d>215)batch(paint,x+k*3.82,y,d,.107,.008,2.04,theta);
      if(k<0||j%4<2)batch(ochre,x+.102*k,y+.006,d,.09,.007,2.04,theta);
      if(k<0||d>227){
        batch(guard,x+k*4.54,.69,d,.08,.23,2.07,theta);
        batch(steel,x+k*4.54,.32,d,.12,.92,.135);
        batch(post,x+k*4.54,.798,d,.085,.018,2.07,theta);
        if(j%3===0)batch(k>0?red:cold,x+k*4.52,.70,d,.104,.085,.106);
      }
    }
    if(j%14===0){
      const side=d<225?-1:1,X=x+side*4.97;
      batch(steel,X,3.43,d,.12,7.1,.12);
      batch(steel,X-side*1.41,6.89,d,2.92,.094,.112);
      batch(bulb,X-side*2.80,6.79,d,.53,.077,.39);
      batch(glow,X-side*2.8,6.72,d,7.6,7.6,1,0,0,quad);
      lamps.push([X-side*2.8,d]);
      batch(stripe,X-side*3.58,.036,d+2,6.9,17,1,0,-PI/2,quad);
      for(let m=0;m<17;m++)batch(stripe,X-side*3.45+(random()-.5)*1.6,.038,d+random()*10,
        .31+random(),.11+random()*.71,1,0,-PI/2,quad);
    }
  }
  const pool=new T.PointLight(0xffbd75,10,17,1.75);group.add(pool);
  const ambient=new T.HemisphereLight(0x9ac4ed,0x695341,.54);group.add(ambient);
  const pine=texture(384,768,(c,w,h)=>{
    c.fillStyle='#0b141b';c.fillRect(w*.49,h*.18,7,h);
    c.lineCap='round';
    for(let i=0;i<152;i++){
      const t=1-i/153,side=i%2?-1:1;
      const y=t*h*.81+13,r=side*(.42+random()*.53)*w*.51*(.05+t**.76);
      c.strokeStyle=i%6===0?'#19282b':'#0c1a21';
      c.lineWidth=1+t*6;c.beginPath();c.moveTo(192,y);
      c.quadraticCurveTo(192+r*.54,y+30*t,192+r,y+57*t);c.stroke();
      for(let j=0;j<32;j++){
        const f=random(),X=192+r*f,Y=y+f*57*t;
        c.lineWidth=random()*3.5+1;
        c.beginPath();c.moveTo(X,Y);c.lineTo(X+side*random()*27*t,Y+(random()*68-23)*t);c.stroke();
      }
    }
  });
  const pines=basic(0xffffff,{map:pine,alphaTest:.32,side:T.DoubleSide});
  for(const k of [-1,1]){
    for(let i=0;i<810;i++){
      const d=17+random()*494;
      const x=route(d)+k*((d>194?7.5:4.86)+23*random()**1.7);
      if(d>96&&Math.abs(x-highway(d))<6||d<28&&x>0&&x<13)continue;
      const h=6+random()*13;
      for(let r=0;r<2;r++)batch(pines,x,h*.5-.35,d,h*(.37+random()*.3),h,1,i+r*PI/2,0,quad);
    }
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
  for(const [d,x,w,l,h] of pits){
    if(h>=0)continue;
    const water=mesh(new T.CircleGeometry(1,24),new T.MeshPhongMaterial({color:0x142532,emissive:0x111923,shininess:85,specular:0x999999}));
    water.rotation.x=-PI/2;water.scale.set(w*.57,l*.62,1);
    water.position.set(route(d)+x,h*.36-.008,z0+d);
  }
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
  function update(dt,d,camera,speed){
    let nearest=lamps[0];
    for(const l of lamps)if(Math.abs(l[1]-d)<Math.abs(nearest[1]-d))nearest=l;
    pool.position.set(nearest[0],5.67,z0+nearest[1]);pool.visible=d>119;
    ambient.intensity=.22+.37*blend(d,2,38);
    scene.fog.density=.023+.018*blend(d,55,5);
    rain.position.copy(camera.position);
    for(let i=0;i<drops.length;i+=6){
      drops[i+1]-=dt*9;drops[i+2]+=dt*speed;
      if(drops[i+1]<-3)drops[i+1]+=11;
      if(drops[i+2]>16)drops[i+2]-=32;
      if(drops[i+2]<-16)drops[i+2]+=32;
      drops[i+3]=drops[i]+.033;drops[i+4]=drops[i+1]-.226;drops[i+5]=drops[i+2]+speed*.012;
    }
    rain.geometry.attributes.position.needsUpdate=true;
  }
  function dispose(){
    scene.fog=fog;scene.background=background;scene.remove(group);
    const assets=new Set();
    group.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      for(const v of [o.material?.map,o.material,o.geometry])if(v)assets.add(v);
    });
    assets.forEach(o=>o.dispose());
  }
  return {update,dispose};
}
