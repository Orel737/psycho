import {route,highway,surface,blend} from './handling.js?v=grove1';
import {pavement,photo} from './pavement.js?v=night8';
import {landscape} from './landscape.js?v=night8';
import {streetLamps} from './street-lamps.js?v=rain2';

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
  const paint=basic(0x747975),ochre=basic(0xbc8f46),post=basic(0x95a3a9);
  const red=basic(0xff4627),cold=basic(0xe6ded0),timber=basic(0x171a19);
  // Wear is fixed in world space so paint chips do not crawl as the car moves.
  for (const stripe of [paint,ochre]) stripe.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 roadMark;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nroadMark=(instanceMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader='varying vec2 roadMark;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `
        #include <color_fragment>
        vec2 block=floor(roadMark*47.);
        vec3 a=fract(block.xyx*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        float chip=fract((a.x+a.y)*a.z);
        float wear=sin(roadMark.y*3.2)+.56*sin(roadMark.y*8.4+roadMark.x);
        float lod=1.-smoothstep(.018,.058,length(fwidth(roadMark)));
        diffuseColor.rgb*=mix(.78,mix(.22,.95,smoothstep(.04,.32,chip+.135*wear)),lod);
      `);
  }
  const metal=photo(T,'worn-steel',1024);
  // The posts and long beams share instanced unit boxes.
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
  const glowMap=texture(128,128,c=>{
    const grd=c.createRadialGradient(64,64,0,64,64,64);
    for(const [k,f] of [[0,'#ffffffff'],[.065,'#fff5d9cc'],[.24,'#ffd39545'],[1,'#ffb75900']])grd.addColorStop(k,f);
    c.fillStyle=grd;c.fillRect(0,0,128,128);
  });
  const glow=basic(0xffde9c,{map:glowMap,opacity:.56,blending:T.AdditiveBlending,transparent:true,depthWrite:false,side:T.DoubleSide,fog:false});
  // A soft shaft of moisture centred just below each real lens. The falloff
  // is baked once, keeping the lamps in one draw call with no light volumes.
  const shaftMap=texture(96,128,(ctx,w,h)=>{
    const rgba=ctx.createImageData(w,h);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      const t=y/h,u=(2*x/w-1)/(.12+.94*t);
      const density=Math.exp(-3*u*u-2.5*t)*blend(t,0,.04)*blend(t,1,.52);
      rgba.data[i]=rgba.data[i+1]=rgba.data[i+2]=255;
      rgba.data[i+3]=Math.round(142*density);
    }
    ctx.putImageData(rgba,0,0);
  });
  const shaft=basic(0xffd098,{map:shaftMap,transparent:true,opacity:.36,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,fog:false});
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
      // The exported arm points along local -X. Turn it inwards and
      // anchor the halo, road glints and nearest light to the same lens.
      const side=d<225?-1:1,angle=theta+(side<0?PI:0);
      const matrix=new T.Matrix4().makeRotationY(angle).setPosition(x+side*4.97,0,z0+d);
      const head=new T.Vector3(-2.8,6.69,0).applyMatrix4(matrix),along=head.z-z0;
      lamps.push({matrix,head,along});
      batch(glow,head.x,head.y,along-.20,6.7,6.7,1,theta,0,quad);
      batch(shaft,head.x,head.y-3.28,along,8.6,6.56,1,theta,0,quad);
    }
  }
  const updateLamps=streetLamps(T,group,lamps,metal,photo);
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
  const wireCableMat = new T.MeshStandardMaterial({color:0x0f1218,roughness:0.55,metalness:0.18});
  const wireInsMat = new T.MeshStandardMaterial({color:0x5f7472,roughness:0.25,metalness:0.06});
  const insGeo = new T.CylinderGeometry(0.055,0.072,0.16,10);
  const poleTops = [];
  for(let d=28;d<=199;d+=20){
    const x=route(d)+3.88;
    batch(timber,x,3,d,.158,6.43,.158);batch(steel,x,5.74,d,1.16,.11,.122);
    poleTops.push({x,d,z:z0+d});
    for(const k of [-1,0,1]) batch(wireInsMat,x+k*.44,5.88,d,.08,.16,.08,0,0,insGeo);
  }
  // Wire Studio 3D sagging braided cables connecting consecutive highway utility poles
  const addSagCable = (p0, p1, sag, rad=0.024, segs=12) => {
    const pts = [];
    for(let i=0;i<=segs;i++){
      const t=i/segs;
      pts.push(new T.Vector3(
        p0.x+(p1.x-p0.x)*t,
        p0.y+(p1.y-p0.y)*t - sag*sin(t*PI),
        p0.z+(p1.z-p0.z)*t
      ));
    }
    const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), segs, rad, 5, false);
    mesh(g, wireCableMat);
  };
  for(let p=1;p<poleTops.length;p++){
    const a=poleTops[p-1], b=poleTops[p];
    for(const [ox,sag] of [[-0.44,0.68],[0.0,0.82],[0.44,0.64]]){
      addSagCable({x:a.x+ox,y:5.94,z:a.z},{x:b.x+ox,y:5.94,z:b.z},sag,0.024,10);
    }
  }
  // Connect each highway streetlight mast back to the nearest power pole with a sagging service drop
  for(const lamp of lamps){
    let best=poleTops[0], bestD=Infinity;
    for(const p of poleTops){
      const dz=Math.abs(p.z-(lamp.head.z));
      if(dz<bestD){bestD=dz;best=p;}
    }
    if(bestD<28){
      const lp = new T.Vector3(0,6.12,0).applyMatrix4(lamp.matrix);
      addSagCable({x:best.x-0.44,y:5.92,z:best.z},{x:lp.x,y:lp.y,z:lp.z},0.42,0.017,8);
    }
  }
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
  // Rusty iron signpost + SPEED LIMIT 25 right at the highway -> forest dirt road turnoff (FORK = 217)
  {
    const dSign=206, sx=route(dSign)+3.85, sz=dSign+z0;
    const spGrp=new T.Group(); spGrp.name='RoadFork_SpeedLimit25';
    spGrp.position.set(sx,0,sz); spGrp.rotation.y=-0.22;
    const ironMat=new T.MeshStandardMaterial({color:0x3a2e27,roughness:0.68,metalness:0.72});
    const colMat=new T.MeshStandardMaterial({color:0x4b4c4a,roughness:0.88,metalness:0.05});
    const pole=new T.Mesh(new T.CylinderGeometry(0.036,0.042,2.42,10),ironMat);
    pole.position.y=1.21; spGrp.add(pole);
    const foot=new T.Mesh(new T.CylinderGeometry(0.10,0.13,0.16,10),colMat);
    foot.position.y=0.08; spGrp.add(foot);
    for(const by of [1.85,2.21]){
      const cl=new T.Mesh(new T.BoxGeometry(0.10,0.045,0.10),ironMat);
      cl.position.set(0,by,0.02); spGrp.add(cl);
    }
    group.add(spGrp);
    if(T.GLTFLoader){
      new T.GLTFLoader().load('./assets_data/decor/rusty_speed_limit_sign.glb?v=1',gltf=>{
        const m=gltf.scene; m.scale.setScalar(1.04);
        m.position.set(0,1.62,0.055);
        m.traverse(ch=>{if(ch.isMesh)ch.castShadow=false;});
        spGrp.add(m);
      });
    }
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
  const spray=wheelSpray(T,group,z0,random);
  function update(dt,d,camera,speed,events,car,yaw,tail,headlights){
    spray(dt,events);
    const nearest=updateLamps(d);
    pool.position.copy(nearest.head);pool.position.y-=1.02;
    pool.intensity=10*blend(d,118,143)*blend(Math.abs(d-nearest.along),14,9);
    scenery(dt,d,camera,speed);water(dt,pool,events,car,yaw,tail,headlights,speed,lamps,d);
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
    scenery.release();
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
