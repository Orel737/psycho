'use strict';
// Fixed investigation coordinates keep the shelf, monitor rays, medical point and co-op spawns in sync.
function buildFieldCamp(api,root,box,sign){
  const {worldState:w,makeCanvasTex:tex}=api;
  const v=(...a)=>new THREE.Vector3(...a),pi=Math.PI;
  const ink=0x1d2322,brass=0xa48a56,alloy=0x8c9088,olive=0x44483b;
  function part(geometry,mat,x,y,z){
    const obj=new THREE.Mesh(geometry,mat);obj.position.set(x,y,z);root.add(obj);return obj;
  }
  const batches=new Map(),up=v(0,1,0);
  function rod(a,b,r,color=alloy){
    const d=b.clone().sub(a);
    if(!batches.has(color))batches.set(color,[]);
    batches.get(color).push(new THREE.Matrix4().compose(a.clone().lerp(b,.5),
      new THREE.Quaternion().setFromUnitVectors(up,d.clone().normalize()),v(r,d.length(),r)));
  }
  function flex(list,r=.014,color=ink){
    const pts=new THREE.CatmullRomCurve3(list.map(p=>v(...p))).getPoints(24);
    for(let i=1;i<pts.length;i++)rod(pts[i-1],pts[i],r,color);
  }
  function cord(x,y,z,a,b,r=.11){
    let prev;
    for(let i=0;i<=24;i++){
      const u=pi*i/12,p=v(x+a*Math.sin(u),y+b*Math.cos(u),z+r*Math.cos(u));
      if(prev)rod(prev,p,.009,ink);
      prev=p;
    }
  }
  function solid(x,z,width,depth){
    w.colliders.push({minX:x-width/2,maxX:x+width/2,minZ:z-depth/2,maxZ:z+depth/2,minY:-.3,maxY:3,active:true,kind:'van'});
  }
  function textile(base){
    const t=tex(512,512,c=>{
      c.fillStyle=base;c.fillRect(0,0,512,512);
      for(let i=0;i<512;i+=2){
        c.fillStyle=i%4?'#13140d15':'#ffffff08';c.fillRect(i,0,1,512);c.fillRect(0,i,512,1);
      }
      for(let i=0;i<28000;i++){
        c.fillStyle=i%2?'#2320201c':'#fffcde12';c.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*4,1);
      }
      for(let i=0;i<20;i++){
        const x=i*27,g=c.createLinearGradient(x,0,x+31,0);
        g.addColorStop(0,'#a4977300');g.addColorStop(.5,'#b6b29d14');g.addColorStop(1,'#0a0c0a12');
        c.fillStyle=g;c.fillRect(x,0,31,512);
      }
      for(const y of [8,497]){
        c.fillStyle='#00000031';c.fillRect(0,y-3,512,9);c.fillStyle='#ffffff27';
        for(let x=0;x<512;x+=7)c.fillRect(x,y,4,1);
      }
    },2,1);t.anisotropy=4;
    return new THREE.MeshStandardMaterial({map:t,side:THREE.DoubleSide,roughness:.9});
  }
  const cloth=textile('#454638'),roof=textile('#3b3a2e'),ground=textile('#3e4035');
  function skin(p,sx,sy,yaw,tilt,mat,phase=0){
    const geo=new THREE.PlaneGeometry(sx,sy,62,18),a=geo.attributes.position;
    for(let i=0;i<a.count;i++){
      const x=a.getX(i),y=a.getY(i),u=.5+x/sx,t=.5+y/sy;
      const sag=Math.sin(pi*u)*Math.sin(pi*t);
      a.setZ(i,(.078*Math.sin(6*x+phase+.55*y)+.019*Math.sin(17*x+Math.sin(y*2))+Math.sin(30*x+2*y)*.008)*(.4+.6*sag)-.05*sag);
    }
    geo.computeVertexNormals();
    const plane=part(geo,mat,...p);plane.rotation.set(tilt,yaw,0,'YXZ');return plane;
  }
  const mat=part(new THREE.PlaneGeometry(6.34,6.97),ground,0,.012,11);mat.rotation.x=-pi/2;
  skin([0,1.343,14.42],6.28,2.69,pi,0,cloth);
  for(const s of [-1,1]){
    skin([s*3.075,1.34,11],6.97,2.69,-s*pi/2,0,cloth,s);
    skin([s*2.162,1.34,7.53],1.94,2.69,0,0,cloth,s);
    solid(s*2.162,7.56,1.94,.12);
    skin([s*1.56,3.158,11],7.22,3.3,s*pi/2,-1.275,roof,s);
    for(const z of [7.56,9.27,11,12.73,14.38]){
      rod(v(s*2.992,.014,z),v(s*2.992,2.648,z),.032);
      rod(v(s*2.992,2.531,z),v(0,3.406,z),.028);
      rod(v(s*2.99,2.1,z),v(s*2.13,2.783,z),.017);
      box(ink,s*2.993,2.57,z,.12,.104,.116);
      box(ink,s*2.992,.064,z,.139,.122,.131);
    }
    for(let i=0;i<4;i++)for(const u of [1,-1]){
      const z=7.56+i*1.705;
      rod(v(s*2.936,2.46+u*.165,z),v(s*2.936,2.46-u*.165,z+1.705),.018);
      box(ink,s*2.936,2.46,z+.85,.07,.079,.09);
    }
    for(const z of [7.55,14.42]){
      rod(v(3*s,2.6,z),v(-3*s,2.6,z),.025);
      rod(v(3*s,2.6,z),v(0,3.54,z),.027);
      const shape=new THREE.Shape();shape.moveTo(-3.12,0);shape.lineTo(0,.98);shape.lineTo(3.12,0);
      if(s===1)part(new THREE.ShapeGeometry(shape),roof,0,2.67,z);
    }
    rod(v(s*1.194,.01,7.57),v(s*1.194,2.61,7.57),.036,ink);
    rod(v(s*1.203,.01,7.55),v(s*1.203,2.6,7.55),.082,olive);
    for(const y of [.43,1.84,2.4])box(ink,1.20*s,y,7.55,.191,.041,.183);
  }
  rod(v(0,3.407,7.54),v(0,3.407,14.45),.045);
  rod(v(-1.26,2.54,7.55),v(1.26,2.54,7.55),.121,olive);
  for(const z of [8.18,10.53,12.56]){
    const x=z===10.53?-1.18:1.38,bulb=z===8.18?0xdbeaff:z===10.53?0xffedcc:0xffcd75;
    rod(v(-2.96,2.488,z),v(2.96,2.488,z),.023);
    flex([[-2.96,2.61,z],[-2.41,2.39,z],[x,2.49,z],[x,2.41,z]]);
    box(ink,x,2.42,z,.127,.145,.127);
    const o=part(new THREE.SphereGeometry(.068,16,12),new THREE.MeshBasicMaterial({color:bulb}),x,2.29,z);
    o.scale.y=1.36;
    for(let i=0;i<8;i++){
      const a=i*pi/4,dx=Math.sin(a)*.105,dz=Math.cos(a)*.105;
      rod(v(x+dx,2.39,z+dz),v(x+dx,2.168,z+dz),.006,brass);
      rod(v(x+dx,2.168,z+dz),v(x,2.141,z),.006,brass);
    }
    for(const y of [2.19,2.33])cord(x,y,z,.106,0,.106);
    const halo=tex(64,64,c=>{const g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#fffcdfab');g.addColorStop(.26,'#fffde14a');g.addColorStop(1,'#ffe1ac00');c.fillStyle=g;c.fillRect(0,0,64,64);});
    const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:halo,color:bulb,blending:THREE.AdditiveBlending,depthWrite:false}));
    spr.position.copy(o.position);spr.scale.setScalar(.83);root.add(spr);
  }
  function transit(x,y,z,s){
    box(olive,x,y,z,.63*s,.315*s,.455*s);
    box(ink,x,y+.071*s,z,.639*s,.036*s,.46*s);
    box(ink,x,y-.022*s,z-.236*s,.214*s,.043*s,.024*s);
    for(const u of [-1,1])box(alloy,x+.224*s*u,y+.06*s,z-.24*s,.046*s,.11*s,.018*s);
  }
  for(const i of [0,1,2,3,4])transit(-2.31,2.192,9.43+i*.921,.89);
  for(let i=0;i<3;i++)cord(-1.854,1.869,9.12+i*.009,.122+i*.012,.166+i*.019,.031);
  for(let i=0;i<4;i++)cord(-1.842,1.926,13.631+i*.009,.151,.214+i*.017,.024);
  flex([[-1.95,1.86,13.63],[-1.84,.043,13.34],[-1.36,.043,13.68],[0,.041,13.59],[.64,.762,14.06]]);
  flex([[2.92,2.43,12.7],[2.94,.21,12.42],[2.79,.039,11.94],[1.86,.035,12.33],[1.51,.043,13.76],[1.096,.87,14.09]]);
  for(const x of [-.85,0,.79])transit(x,.208,13.8,1.12);
  // Auxiliary table, tripod radio, clipboard and a wall-mounted medical case.
  box(olive,2.573,.844,12.42,.81,.079,2.25);solid(2.573,12.42,.81,2.25);
  for(const x of [2.25,2.88])for(const z of [11.41,13.39])rod(v(x,.025,z),v(x,.844,z),.032);
  box(ink,2.649,.936,12.97,.39,.098,.552);
  for(let i=0;i<7;i++)for(let j=0;j<3;j++)box(j===1?brass:alloy,2.55+j*.082,1.002,12.776+i*.066,.034,.038,.034);
  box(ink,2.44,.986,11.568,.09,.218,.138);
  rod(v(2.44,1.05,11.59),v(2.44,1.38,11.59),.009);
  box(0xbeb698,2.505,.893,12.592,.306,.014,.24);
  box(ink,2.636,.905,12.592,.013,.009,.081);
  box(0x752f28,2.79,1.25,10.04,.23,.451,.55);
  box(0xebe4d4,2.666,1.25,10.04,.018,.245,.077);
  box(0xebe4d4,2.666,1.25,10.04,.018,.077,.245);
  sign('МЕДПОМОЩЬ',2.658,1.583,10.04,-pi/2,.576,.094);
  // Parked survey vehicle. Wheel centres sit one tyre radius above the wet ground.
  const x=-5.32,z=10.41,body=0x525b57;
  solid(x,z,2.45,5.74);
  box(ink,x,.52,z,2.27,.28,5.43);
  box(body,x,1.3,z+.68,2.29,1.92,4.32);
  box(body,x,.848,z-2.05,2.26,.737,1.64);
  box(body,x,2.22,z-.32,2.32,.137,4.88);
  box(ink,x,1.68,z-2.46,2.18,.92,.082);
  box(0x172b37,x,1.7,z-2.51,2.084,.813,.024);
  box(ink,x,.805,z-2.89,1.29,.41,.074);
  box(ink,x,.54,z-2.924,2.39,.264,.226);
  for(let i=0;i<6;i++)box(alloy,x,.67+i*.05,z-2.936,1.18,.01,.03);
  for(const s of [-1,1]){
    for(const axle of [-1.88,1.88]){
      rod(v(x+s*.975,.375,z+axle),v(x+s*1.22,.375,z+axle),.377,0x101312);
      rod(v(x+s*1.22,.375,z+axle),v(x+s*1.235,.375,z+axle),.21,alloy);
    }
    box(0x15252e,x+s*1.106,1.69,z-1.972,.054,.891,1.06);
    box(body,x+s*1.109,1.735,z-2.52,.102,1.05,.135);
    box(ink,x+s*1.16,1.135,z-1.069,.04,.048,.264);
    box(ink,x+s*1.149,1.332,z+1.184,.032,1.679,.012);
    box(ink,x+s*1.206,1.534,z-2.373,.16,.314,.176);
    box(0xffedc2,x+s*.882,.935,z-2.897,.386,.179,.054,true);
    box(0x99472e,x+s*1.08,.948,z-2.912,.069,.18,.051,true);
    box(0x9e241d,x+s*1.017,.908,z+2.861,.135,.513,.069,true);
  }
  sign('СЛУЖБА   /   07',x+1.16,1.657,z+.079,pi/2,1.534,.203);
  // Generator beside the flap, with the cable routed under the left sleeve.
  solid(-2.25,6.69,1.09,.655);
  box(ink,-2.24,.358,6.69,.896,.481,.511);
  box(0x967043,-2.24,.565,6.69,.88,.159,.532);
  for(const x of [-2.73,-1.75]){
    for(const z of [6.39,6.99])rod(v(x,.061,z),v(x,.725,z),.027);
    rod(v(x,.725,6.39),v(x,.725,6.99),.027);
  }
  for(const z of [6.39,6.99])rod(v(-2.73,.725,z),v(-1.75,.725,z),.027);
  flex([[-1.82,.39,6.68],[-1.36,.038,6.62],[-.97,.033,7.11],[-1.49,.02,7.49],[-2.38,.012,8.74]],.018);
  // Archive board. Use the six local case photographs, with hardware and paper edges.
  function card(material,x,y,z,width,height,yaw,roll=0){
    const p=part(new THREE.PlaneGeometry(width,height),material,x,y,z);
    p.rotation.set(0,yaw,roll,'YXZ');return p;
  }
  const paper=new THREE.MeshStandardMaterial({color:0xe4d4b7,roughness:.89});
  const cork=tex(384,288,c=>{
    c.fillStyle='#574533';c.fillRect(0,0,384,288);
    for(let i=0;i<7300;i++){
      c.fillStyle=i%2?'#bc906837':'#24180843';
      c.fillRect(Math.random()*384,Math.random()*288,3,2);
    }
  });
  box(ink,2.96,1.73,13.35,.028,1.41,1.11);
  card(new THREE.MeshStandardMaterial({map:cork}),2.927,1.73,13.35,1.045,1.34,-pi/2);
  const pin=new THREE.MeshBasicMaterial({color:0xa94532});
  for(const i of [0,1,2,3,4,5]){
    const z=13.142+i%2*.408,y=2.144-Math.floor(i/2)*.399,roll=Math.sin(i*1.481+.2)*.122;
    const img=new THREE.TextureLoader().load('assets_data/investigation/case'+i+'.webp');
    img.encoding=THREE.sRGBEncoding;
    card(paper,2.897,y,z,.347,.303,-pi/2,roll);
    card(new THREE.MeshBasicMaterial({map:img,color:0xc6c4b6}),2.894,y+.016,z,.315,.235,-pi/2,roll);
    part(new THREE.SphereGeometry(.014,8,6),pin,2.877,y+.136,z);
  }
  // A live map of the party. No phantom blips are used for evidence.
  const laptop=tex(512,292,()=>{});
  box(ink,2.617,1.134,12.097,.034,.433,.714);
  const screen=card(new THREE.MeshBasicMaterial({map:laptop}),2.592,1.134,12.097,.675,.385,-pi/2);
  const pc=part(new THREE.BoxGeometry(.425,.041,.704),new THREE.MeshStandardMaterial({color:0x474a4b}),2.405,.916,12.095);
  pc.userData.interactType=screen.userData.interactType='vanBoard';
  const keys=tex(512,270,c=>{
    c.fillStyle='#454749';c.fillRect(0,0,512,270);
    for(let y=0;y<5;y++)for(let x=0;x<15;x++){
      c.fillStyle='#161a1b';c.fillRect(11+x*33,10+y*31,29,27);
      c.fillStyle='#8e9599';c.fillRect(17+x*33,14+y*31,5,4);
    }
    c.strokeStyle='#171c1c';c.strokeRect(167,178,175,82);
  });
  const kb=card(new THREE.MeshStandardMaterial({map:keys}),2.411,.938,12.095,.689,.399,-pi/2);
  kb.rotateX(-pi/2);
  let wait=0;
  w.refreshCamp=dt=>{
    if((wait-=dt)>0||api.local.z<6)return;
    wait=.25;
    const c=laptop.image.getContext('2d');c.fillStyle='#0c2021';c.fillRect(0,0,512,292);
    c.font='bold 17px Segoe UI';c.fillStyle='#b5e2d2';c.fillText('ГРУППА    /    РАСПОЛОЖЕНИЕ',17,26);
    for(const r of api.rooms().filter(r=>r.inside)){
      c.strokeStyle='#53827a';c.strokeRect(17+(r.floor?249:0)+(r.minX+9)*12,48+(r.minZ+13.5)*12,(r.maxX-r.minX)*12,(r.maxZ-r.minZ)*12);
    }
    c.fillStyle='#80b597';c.fillText('01',16,246);c.fillText('02',266,246);
    let i=0;
    for(const [id,p] of api.match.players){
      if(!p.alive)continue;
      const here=api.getRoomAt(p.x,p.z,p.y);
      c.fillStyle=id===api.net.myId?'#f8db91':'#a2ddd7';
      if(here.inside){c.beginPath();c.arc(17+(here.floor?249:0)+(p.x+9)*12,48+(p.z+13.5)*12,6,0,pi*2);c.fill();}
      c.fillText(here.name.split(' (')[0],17+i*119,275,110);i++;
    }
    laptop.needsUpdate=true;
  };
  // Folding desk supports, monitor stands, wire bundles and power boxes.
  for(const x of [-.74,.84]){
    box(ink,x,1.118,14.06,.105,.424,.11);
    box(ink,x,.909,14.033,.448,.042,.329);
    box(0x343433,x+.486,.934,13.749,.088,.041,.139);
    for(let i=0;i<6;i++)box(0x474f51,x-.426+i*.146,.942,13.671,.137,.011,.014);
    flex([[x+.486,.945,13.835],[x+.45,.93,14.07],[x+.105,.94,14.125],[x,.99,14.08]],.006);
  }
  for(const x of [-1.617,1.621]){
    box(ink,x,.688,13.86,.139,1.33,.186);
    box(ink,x,1.178,13.857,.185,.461,.238);
    for(const y of [1.095,1.26])rod(v(x,y,13.726),v(x,y,13.716),.072,alloy);
  }
  for(const z of [9.14,10.65,12.2,13.7]){
    box(ink,-1.881,1.345,z,.035,1.485,.046);
    for(let i=0;i<15;i++)box(alloy,-1.855,.82+i*.079,z,.013,.013,.017);
  }
  for(let i=0;i<5;i++)for(const s of [-1,1]){
    box(ink,-2.001,2.189,9.423+i*.921+s*.16,.031,.099,.039);
    box(alloy,-1.98,2.178,9.423+i*.921+s*.16,.019,.053,.03);
  }
  for(const z of [8.18,10.53,12.56]){
    for(const x of [-2.94,2.94])rod(v(x,2.488,z),v(x,2.595,z),.023);
  }
  const headlights=new THREE.PointLight(0xffd693,2.35,4.73,1.47);
  headlights.position.set(-4.67,1.215,6.624);root.add(headlights);
  for(const u of [-1,1]){
    const glow=tex(72,72,c=>{
      const g=c.createRadialGradient(36,36,1,36,36,36);
      g.addColorStop(0,'#fffddcde');g.addColorStop(.3,'#ffebbf70');g.addColorStop(1,'#ffe4a000');
      c.fillStyle=g;c.fillRect(0,0,72,72);
    });
    const light=new THREE.Sprite(new THREE.SpriteMaterial({map:glow,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    light.position.set(x+.882*u,.935,z-2.973);light.scale.set(1.6,1.15,1);root.add(light);
  }
  for(const [color,ms] of batches){
    const item=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,color===0x101312?28:10),new THREE.MeshStandardMaterial({color,roughness:.63,metalness:.25}),ms.length);
    ms.forEach((m,i)=>item.setMatrixAt(i,m));root.add(item);
  }
}
