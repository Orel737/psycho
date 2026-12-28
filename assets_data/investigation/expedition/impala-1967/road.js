import {route,highway,blend,grade} from './handling.js?v=night13';
import {pavement,photo} from './pavement.js?v=night13';
import {landscape} from './landscape.js?v=night13';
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
    dummy.position.set(x,y+grade(d),d+z0);dummy.rotation.set(tilt,angle,0,'YXZ');dummy.scale.set(w,h,b);dummy.updateMatrix();
    if(!batches.has(m))batches.set(m,{g,items:[]});
    batches.get(m).items.push(dummy.matrix.clone());
  }
  const post=new T.MeshStandardMaterial({color:0xb3b6b4,emissive:0x172027,roughness:.65});
  const red=basic(0xff4627),cold=basic(0xe6ded0),timber=new T.MeshStandardMaterial({color:0x342a21,roughness:.88});
  const wood=photo(T,'soil',512);
  wood.repeat.set(.16,2.2);
  const pole=new T.MeshStandardMaterial({map:wood,color:0x967958,emissive:0x070708,roughness:.9});
  const metal=photo(T,'worn-steel',1024);
  // The posts share instanced unit boxes.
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
  // Continuous folded W-beam with hemmed lips. Each fold gets its own
  // specular normal. No boxes poking through their neighbours on bends.
  const rib=[[.007,-.135],[.002,-.151],[.023,-.151],[.09,-.101],[.091,-.077],
    [.028,-.023],[.028,.022],[.091,.077],[.091,.102],[.023,.151],[.002,.151],[.007,.135]];
  const railPos=[],railUV=[],railIndex=[];
  const steelY=d=>.688+.016*sin(.44*d)+.007*sin(.94*d);
  const setback=d=>4.519+.011*sin(.87*d)+.078*blend(Math.abs(d-407),2,0);
  const reflected={value:new T.Vector4()};
  const guard=new T.MeshPhongMaterial({map:metal,color:0xb6c2cf,specular:0x808c96,
    emissive:0x040609,side:T.DoubleSide,shininess:46});
  guard.onBeforeCompile=s=>{
    s.uniforms.rearLamp=reflected;
    s.vertexShader='varying vec3 railPoint;\n'+s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nrailPoint=position;');
    s.fragmentShader='varying vec3 railPoint; uniform vec4 rearLamp;\n'+s.fragmentShader.replace(
      '#include <output_fragment>',`
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 toEye=normalize(cameraPosition-railPoint);
        vec3 ray=reflect(-toEye,n);
        vec3 toRed=rearLamp.xyz-railPoint;
        float glint=pow(max(0.,dot(normalize(toRed),ray)),11.);
        outgoingLight+=vec3(.067,.083,.105)*smoothstep(-.08,.68,ray.y);
        outgoingLight+=vec3(1.,.025,.008)*rearLamp.w*(.48+1.8*glint)/(1.+dot(toRed,toRed));
        #include <output_fragment>
      `);
  };
  const cap=new T.SphereGeometry(.021,6,4).scale(.49,1,1);
  const bolt=new T.MeshPhongMaterial({color:0x67707a,specular:0xe9e8e6,shininess:44});
  for(const [side,start,end] of [[-1,105,281],[-1,431,521],[1,227,521]]){
    for(let d=start;d<end;d+=2){
      for(let j=1;j<rib.length;j++){
        const a=railPos.length/3;
        for(const z of [d,d+2])for(const [depth,y] of [rib[j-1],rib[j]]){
          railPos.push(highway(z)+side*(setback(z)-depth),grade(z)+steelY(z)+y,z0+z);
          railUV.push(z*.77,y*1.8);
        }
        if(side>0)railIndex.push(a,a+2,a+1,a+1,a+2,a+3);
        else railIndex.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
  }
  const rail=new T.BufferGeometry();
  rail.setAttribute('position',new T.Float32BufferAttribute(railPos,3));
  rail.setAttribute('uv',new T.Float32BufferAttribute(railUV,2));
  rail.setIndex(railIndex);rail.computeVertexNormals();
  mesh(rail,guard).name='W-beam roadside barrier';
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
  const shaft=basic(0xffd098,{map:shaftMap,transparent:true,opacity:.13,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,fog:false});
  const lamps=[];
  for(let j=0;j<208;j++){
    const d=106+2*j,x=highway(d),theta=Math.atan((highway(d+1)-highway(d-1))*.5);
    for(const k of [-1,1]){
      if(k<0?(d<282||d>431):d>227){
        const rx=x+k*setback(d),y=steelY(d);
        batch(steel,rx+k*.039,y-.345,d,.128,.968,.135,theta);
        batch(bolt,rx-k*.034,y,d,1,1,1,theta,0,cap);
        if(j%3===0)batch(k>0?red:cold,rx-k*.09,y,d,.042,.084,.105,theta+k*.31);
      }
    }
    if(j%14===0){
      // The exported arm points along local -X. Turn it inwards and
      // anchor the halo, road glints and nearest light to the same lens.
      const side=d<225?-1:1,angle=theta+(side<0?PI:0);
      const matrix=new T.Matrix4().makeRotationY(angle).setPosition(x+side*4.97,grade(d),z0+d);
      const head=new T.Vector3(-2.8,6.69,0).applyMatrix4(matrix),along=head.z-z0;
      lamps.push({matrix,head,along});
      batch(glow,head.x,head.y-grade(along-.20),along-.20,6.7,6.7,1,theta,0,quad);
      batch(shaft,head.x,head.y-grade(along)-3.28,along,8.6,6.56,1,theta,0,quad);
    }
  }
  const updateLamps=streetLamps(T,group,lamps,metal,photo);
  const pool=new T.PointLight(0xffbd75,10,17,1.75);group.add(pool);
  const ambient=new T.HemisphereLight(0x9ac4ed,0x695341,.54);group.add(ambient);
  const scenery=landscape(T,group);
  for(const k of [-1,1]){
    for(let d=19;d<197;d+=9){
      if(d>169&&k<0)continue;
      const x=route(d)+k*2.8;
      batch(post,x,.35,d,.11,.96,.11);batch(timber,x,.704,d,.123,.203,.123);
      batch(k>0?red:cold,x,.71,d,.134,.077,.129);
    }
  }
  const wireCableMat = new T.MeshStandardMaterial({color:0x0f1218,roughness:0.55,metalness:0.18});
  const wireInsMat = new T.MeshStandardMaterial({color:0x5f7472,roughness:0.25,metalness:0.06});
  const insGeo = new T.CylinderGeometry(0.055,0.072,0.16,10);
  const poleTops = [];
  for(let d=24;d<=199;d+=22){
    const x=route(d)+4.14;
    batch(pole,x,3,d,.184,6.43,.184);batch(steel,x,5.74,d,1.16,.11,.122);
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
      addSagCable({x:a.x+ox,y:5.94+grade(a.d),z:a.z},{x:b.x+ox,y:5.94+grade(b.d),z:b.z},sag,0.024,10);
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
      addSagCable({x:best.x-0.44,y:5.92+grade(best.d),z:best.z},{x:lp.x,y:lp.y,z:lp.z},0.42,0.017,8);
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
    panel.position.set(x,grade(d)+2.04,d+z0);panel.rotation.y=-.19;
    for(const k of [-1,1])batch(steel,x+k,1.09,d-.08+k*.19,.087,2.55,.079);
  }
  sign(443,5.77,'МОРОЗОВО','СЪЕЗД   230 м','↗');sign(223,5.77,'МОРОЗОВО','УСАДЬБА','↗');
  sign(97,5.19,'УСАДЬБА','ОСТАЛОСЬ   100 м','↑');
  // Hand-painted board on the island between the asphalt and the ruts.
  // Extrude the broken corners so the edge still reads when passing it.
  {
    const d=187,x=highway(d)+5.56;
    const wood=texture(512,128,(c,w,h)=>{
      let state=329;
      const grain=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
      const wash=c.createLinearGradient(0,0,0,h);
      for(const [t,color] of [[0,'#b29976'],[.08,'#866d52'],[.76,'#725941'],[1,'#43352c']])wash.addColorStop(t,color);
      c.fillStyle=wash;c.fillRect(0,0,w,h);
      for(let i=0;i<380;i++){
        const u=grain()*w-75,v=grain()*h;
        c.strokeStyle=i%3?'#3c281b44':'#ffe1a947';
        c.lineWidth=.4+grain()*2;
        c.beginPath();c.moveTo(u,v);
        c.quadraticCurveTo(u+55,v+grain()*11-6,u+35+grain()*214,v+grain()*5-2);c.stroke();
      }
      c.font='bold 76px Georgia';c.textAlign='center';c.fillStyle='#ead9ad';
      c.fillText('УСАДЬБА',221,88,350);
      for(let i=0;i<1100;i++){
        c.fillStyle=i%5?'#4a301e75':'#d8ba9277';
        c.fillRect(grain()*w,grain()*h,grain()**3*17+1,.5+grain()*2);
      }
      for(const v of [21,107]){
        c.fillStyle='#332923';c.beginPath();c.arc(256,v,5,0,2*PI);c.fill();
        c.fillStyle='#aa9d87';c.beginPath();c.arc(255,v-1,3,0,2*PI);c.fill();
      }
    });
    wood.encoding=T.sRGBEncoding;
    const outline=new T.Shape();
    outline.moveTo(-.87,-.18);outline.lineTo(-.86,.18);outline.lineTo(.62,.18);
    outline.lineTo(.6,.225);outline.lineTo(.87,0);outline.lineTo(.59,-.225);
    outline.lineTo(.61,-.18);outline.closePath();
    const board=new T.ExtrudeGeometry(outline,{depth:.058,bevelEnabled:false});
    const {position,normal,uv}=board.attributes;
    for(let i=0;i<uv.count;i++){
      const v=position.getY(i)/.45+.5;
      // Only the front face carries the lettering.
      uv.setXY(i,position.getX(i)/1.74+.5,normal.getZ(i)>.9?v:.04+v*.12);
    }
    const pointer=mesh(board,new T.MeshStandardMaterial({map:wood,roughness:.82,emissiveMap:wood,emissive:0x73604b}));
    pointer.name='RoadFork_ManorPointer';
    pointer.position.set(x,grade(d)+1.46,d+z0+.065);pointer.rotation.set(0,-.14,.033,'YXZ');
    batch(timber,x,.76,d,.124,1.78,.117,-.14);
  }
  // Enamel disc, rolled edge and two rivets. Keep the road furniture on
  // the verge outside the simulated drive line, facing approaching traffic.
  {
    const d=206,x=route(d)+3.44;
    const plate=texture(512,512,c=>{
      c.fillStyle='#8e928b'; c.fillRect(0,0,512,512);
      for(const [radius,paint] of [[249,'#981c16'],[211,'#e1dfd1']]){
        c.fillStyle=paint;c.beginPath();c.arc(256,256,radius,0,2*PI);c.fill();
      }
      c.fillStyle='#101116';c.font='bold 248px Arial';c.textAlign='center';
      c.fillText('40',254,342,320);
      let age=875;
      const grain=()=>((age=Math.imul(age,1664525)+1013904223>>>0)/4294967296);
      for(let i=0;i<7400;i++){
        const a=grain()*2*PI,r=256*(1-grain()**2);
        c.fillStyle=i%6?'rgba(41,29,19,.28)':'rgba(245,235,220,.44)';
        c.fillRect(256+r*sin(a),256+r*cos(a),.6+grain()*4,1+grain()*3);
      }
      for(const y of [76,436]){
        c.fillStyle='#4a4339';c.beginPath();c.arc(256,y,6,0,2*PI);c.fill();
        c.fillStyle='#aaa59c';c.beginPath();c.arc(255,y-2,4,0,2*PI);c.fill();
      }
    });
    plate.encoding=T.sRGBEncoding;
    const face=new T.MeshStandardMaterial({map:plate,roughness:.57,emissive:0x777471,emissiveMap:plate,emissiveIntensity:.56});
    const rim=new T.MeshStandardMaterial({color:0x77756e,metalness:.58,roughness:.58});
    const sign40=mesh(new T.CylinderGeometry(.425,.425,.033,48),[rim,face,rim]);
    sign40.name='RoadFork_SpeedLimit40';
    sign40.rotation.set(PI/2,-.21,0,'YXZ');
    sign40.rotateY(PI/2);
    sign40.position.set(x,grade(d)+2.02,d+z0+.045);
    batch(steel,x,.98,d,.074,2.14,.075,-.21);
    batch(steel,x,.06,d,.18,.12,.18,-.21);
  }
  for(const [m,{g,items}] of batches){
    const o=new T.InstancedMesh(g,m,items.length);
    items.forEach((value,i)=>o.setMatrixAt(i,value));o.frustumCulled=false;group.add(o);
  }
  const rain=typeof StormWeather==='undefined'?null:StormWeather.rain(T,group);
  const fog=scene.fog,background=scene.background;
  scene.fog=new T.FogExp2(0x293b4a,.023);
  scene.background=new T.Color(0x293b4a);
  const spray=wheelSpray(T,group,z0,random);
  const exhaust=condensation(T,group);
  function update(dt,d,camera,speed,events,car,yaw,tail,headlights,engine){
    reflected.value.set(car.x+sin(yaw)*2.72,car.y+.72,car.z+cos(yaw)*2.72,tail);
    exhaust(dt,car,yaw,speed,engine);
    spray(dt,events);
    const nearest=updateLamps(d);
    pool.position.copy(nearest.head);pool.position.y-=1.02;
    pool.intensity=10*blend(d,118,143)*blend(Math.abs(d-nearest.along),14,9);
    scenery(dt,d,camera,speed);water(dt,pool,events,car,yaw,tail,headlights,speed,lamps,d);
    ambient.intensity=.27+.46*blend(d,2,24)+.17*blend(d,44,28)*blend(d,3,15);
    scene.fog.density=.018+.021*blend(d,55,5);
    rain?.(dt,speed,car,yaw,headlights,pool);
  }
  function dispose(){
    scenery.release();
    scene.fog=fog;scene.background=background;scene.remove(group);
    const assets=new Set();
    group.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.geometry)assets.add(o.geometry);
      for(const m of Array.isArray(o.material)?o.material:[o.material])
        if(m)for(const v of [m.map,m.normalMap,m.roughnessMap,m])if(v)assets.add(v);
    });
    assets.forEach(o=>o.dispose());
  }
  return {update,dispose,pool,lamps};
}

// Cold starts leave two short wisps, anchored to the exhaust tips. One
// draw, with no particle allocations or translucent sorting per puff.
function condensation(T,group){
  const t={value:0},motion={value:0},opacity={value:0};
  const mat=new T.ShaderMaterial({
    uniforms:{t,motion,opacity},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float t,motion;
      varying vec2 centre;
      varying float fade;
      void main(){
        float seed=instanceMatrix[3].x;
        float direction=sign(seed);
        float age=fract(abs(seed)+t);
        float radius=.046+.141*age;
        vec3 centre3=vec3(direction*.586+age*.065*sin(t*4.+seed*19.),
             .228+age*(.124+.10*sin(seed*22.)),2.655+age*(.74+motion*1.25));
        vec4 eye=modelViewMatrix*vec4(centre3,1.);
        eye.xy+=position.xy*radius*2.0;
        gl_Position=projectionMatrix*eye;
        centre=uv*2.-1.;
        fade=smoothstep(.0,.19,age)*(1.-smoothstep(.16,.98,age));
      }
    `,
    fragmentShader:`
      uniform float opacity;
      varying vec2 centre;
      varying float fade;
      void main(){
        float r=clamp(1.-dot(centre,centre),0.,1.);
        gl_FragColor=vec4(.42,.46,.51,.155*opacity*fade*r*r);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }
    `
  });
  const cloud=new T.InstancedMesh(new T.PlaneGeometry(),mat,12);
  const matrix=new T.Matrix4();
  for(let i=0;i<12;i++)cloud.setMatrixAt(i,matrix.makeTranslation(i<6?(i+.08)/6:-(i-5.61)/6,0,0));
  cloud.name='Impala | cold exhaust';
  cloud.frustumCulled=false;
  group.add(cloud);
  return (dt,car,yaw,speed,engine)=>{
    motion.value=Math.min(1,Math.abs(speed)*.06);
    opacity.value=(engine||0)*(1.-.85*motion.value);
    t.value+=dt*(1.27+motion.value*2.2);
    cloud.visible=opacity.value>.02;
    if(cloud.visible){cloud.position.copy(car);cloud.rotation.y=yaw;}
  };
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
