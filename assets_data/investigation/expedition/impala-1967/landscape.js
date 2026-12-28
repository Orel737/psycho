import {forest,bendGrass,plantBatch} from './grove.js?v=night14';
import {route,highway,blend,grade} from './handling.js?v=night13';

// Small seed heads for the roadside tufts.
function atlas(T,rnd){
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  canvas.width=canvas.height=1024;
  function line(ctx,x,y,u,v,w,color){
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();
    ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  for(let i=0;i<225;i++){
    const x=759+260*(rnd()-.5),y=756;
    const lean=(x-759)*.94+70*(rnd()-.5),h=(.19+.81*rnd())*(436-Math.abs(lean)*1.2);
    const tip=x+lean,Y=y-h;
    c.beginPath();c.moveTo(x-3,y);
    c.quadraticCurveTo(x+lean*.3,y-h*.78,tip,Y);
    c.quadraticCurveTo(x+lean*.3+5,y-h*.77,x+4,y);
    c.fillStyle=['#54622d','#344424','#88904e','#74703d','#4a583b'][i%5];c.fill();
    if(i%9===0)line(c,tip,Y,tip-lean*.06,Y+18,3,'#ba985d');
  }
  c.fillStyle='#fff';c.fillRect(600,830,340,120);
  // Small hazel sprays share the unused half of the grass atlas. Use a
  // separate sequence so changes here never re-seed the roadside trees.
  let seed=4312;
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  c.save();c.beginPath();c.rect(4,8,500,744);c.clip();
  for(let j=0;j<36;j++){
    const lean=(r()-.5)*405,h=(360+290*r())*(1-Math.abs(lean)/460);
    const x=253+69*(r()-.5),y=750,shade=.54+r()*.42;
    c.strokeStyle='#574535';c.lineWidth=2+r()*3;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+lean*.7,y-h*.52,x+lean,y-h);c.stroke();
    for(let i=0;i<13;i++){
      const t=.24+.75*i/12;
      const u=x+lean*t*(1.4-.4*t),v=y-h*t;
      const a=(i%2?1:-1)*(.6+.8*r())+lean*.002;
      const dx=(1-t*.65)*(43+r()*87)*Math.sin(a),dy=-Math.abs(dx)*(.3+.35*r());
      line(c,u,v,u+dx,v+dy,1.7,'#554631');
      for(let l=0;l<7;l++){
        const f=(l+1)/7,lum=shade*(.43+.55*t)*(.72+.45*r());
        c.fillStyle='rgb('+Math.round(111*lum)+','+Math.round(141*lum)+','+Math.round(68*lum)+')';
        c.beginPath();c.ellipse(u+dx*f,v+dy*f+(l%2?7:-9),7+r()*7,3+r()*3,a+(l%2?.9:-.2),0,Math.PI*2);c.fill();
      }
    }
  }
  c.restore();
  // A cut-out frond in the unused top right of the same atlas. Each
  // leaflet grows from the centre line and tapers towards the tip.
  c.save();c.translate(768,282);c.scale(1,-1);
  line(c,0,0,0,270,3,'#645831');
  for(let i=0;i<19;i++)for(const s of [-1,1]){
    const f=i/19,y=30+i*12+(s>0?4:0);
    const a=s*(80+24*r())*(1-f**2)*(.7+.3*Math.sin(f*5.1));
    c.fillStyle=['#5b612d','#454f21','#425526','#646834'][i%4];
    c.beginPath();c.moveTo(0,y);
    c.bezierCurveTo(a*.48,y+3,a*.8,y+14,a,y+29);
    c.quadraticCurveTo(.56*a,y+15,0,y+9);c.fill();
    line(c,0,y+4,.85*a,y+23,.86,'#8d8647');
  }
  c.restore();
  // Reed grass with branching panicles. Turn the artwork sideways to fit
  // the strip below the shrubs without displacing the white blade texel.
  c.save();c.translate(570,893);c.rotate(-Math.PI/2);
  c.beginPath();c.rect(-114,-552,228,552);c.clip();
  for(let i=0;i<31;i++){
    const x=(r()-.5)*54,lean=(r()-.5)*118,h=175+265*r();
    const tip=x+lean;
    c.beginPath();c.moveTo(x,0);
    c.quadraticCurveTo(x,-.61*h,tip,-h);
    c.quadraticCurveTo(x+3,-.58*h,x+5,0);
    c.fillStyle=['#758049','#9b8b59','#67764a','#535735'][i%4];c.fill();
    if(i%3)continue;
    for(let j=0;j<10;j++){
      const s=(j%2?1:-1)*(1-j*.064);
      const u=tip+lean*j*.015,v=-h-8*j;
      const a=u+(10+17*r())*s,b=v-12-15*r();
      line(c,u,v,a,b,2,'#ac995e');
      line(c,u,v,u+lean*.015,v-8,2.5,'#c3a06a');
      for(let l=1;l<=4;l++){
        c.fillStyle=l===4?'#e1d5ab':'#b79e69';
        c.beginPath();c.ellipse(u+(a-u)*l*.25,v+(b-v)*l*.25,2.4,5,s*.78,0,Math.PI*2);c.fill();
      }
    }
  }
  c.restore();
  const texture=new T.CanvasTexture(canvas);
  texture.anisotropy=4;
  return texture;
}

function shapes(T,rnd){
  let pos=[],uv=[],color=[],index=[];
  function point(x,y,z,u,v,shade){
    pos.push(x,y,z);uv.push(u/1024,1-v/1024);
    color.push(shade,shade,shade);
  }
  function quad(){
    const a=pos.length/3-4;
    index.push(a,a+1,a+2,a+2,a+1,a+3);
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(color,3));
    g.setIndex(index);g.computeVertexNormals();
    pos=[];uv=[];color=[];index=[];return g;
  }
  const {PI,sin,cos}=Math;
  for(let j=0;j<3;j++){
    const a=j*PI/3;
    for(const r of [0,1])for(const k of [-1,1])
      point(k*.8*cos(a),r,k*.8*sin(a),768+k*251,761-r*494,r?1:.41);
    quad();
  }
  const tuft=finish();
  // Hazel grows from a common root in curved sprays. The outer shoots
  // droop under the rain, with the leading branch catching the sky.
  for(let j=0;j<6;j++){
    const a=j*2.4,reach=.13+.085*j,height=1.16-.078*j;
    const width=.49+.093*sin(a*1.73);
    for(let row=0;row<=3;row++){
      const t=row/3,spread=.025+t*(.17+reach*t),twist=a+.37*(t-.4);
      for(const k of [-1,1]){
        const side=k*width*(.66+.34*t);
        const y=height*t*(1.36-.36*t)+side*.13*t;
        point(side*cos(twist)+spread*sin(a),y,side*sin(twist)-spread*cos(a),
          254+(j%2?-k:k)*248,754-t*739,.16+.84*t);
      }
      if(row)quad();
    }
  }
  const shrub=finish();
  // Projecting blades break up the profile when looking along a grass card.
  for(let j=0;j<23;j++){
    const a=rnd()*PI*2,r=rnd()*.29,w=.012+rnd()*.026;
    const x=r*cos(a),z=r*sin(a),h=.54+.66*rnd()-r;
    const i=pos.length/3;
    for(const k of [-1,1])point(x+k*w*sin(a),0,z-k*w*cos(a),700,900,.18);
    point(1.7*x,.59*h,1.7*z,700,900,.75);
    point(1.7*x+w*sin(a),.59*h,1.7*z-w*cos(a),700,900,.77);
    point(2.69*x,h,2.69*z,700,900,1);
    index.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
  }
  const blades=finish();
  for(let i=0;i<8;i++){
    const a=i*2.4,h=.79+.21*cos(i*4.),reach=.24+.38*(1.-cos(i*1.8))*.5;
    for(let j=0;j<5;j++){
      const t=j*.25,r=reach*t**1.42;
      for(const k of [-1,1])point(r*cos(a)+k*.106*sin(a),h*t*(1.66-t*(.62+reach)),
        r*sin(a)-k*.106*cos(a),768+k*115,282-t*271,.28+t*.76);
      if(j)quad();
    }
  }
  const fern=finish();
  for(let i=0;i<3;i++){
    const a=i*PI/3;
    for(const r of [0,1])for(const k of [-1,1]){
      const width=k*(.22+.17*r);
      point(width*cos(a)+.13*r*sin(a),r*(1-.076*i),width*sin(a)-.13*r*cos(a),
        572-r*557,893-k*118,r?1.27:.24);
    }
    quad();
  }
  return {tuft,shrub,blades,fern,reed:finish()};
}

// Brush runs parallel to the ruts, in alternating clumps rather than a
// continuous strip. Place the sedge down low and the dry seed heads above.
function ditch(T,rnd,start,end,emit){
  for(const side of [-1,1]){
    for(let d=start;d<end;d+=.25+.41*rnd()){
      const band=.5+.5*Math.sin(d*1.27+side*3.8+.71*Math.sin(.93*d));
      const rise=blend(d,4,9)*blend(d,40,29);
      const bend=.23*Math.sin(d*2.48+side)+.09*Math.sin(6.6*d);
      const offset=2.69+.21*rnd()+bend;
      const x=route(d)+side*offset;
      const h=.29+(.26+.29*band)*rise;
      emit('tuft',x,d,.78+.31*rnd(),h*(.81+.39*rnd()),0xd5c9a9);
      if(rnd()<.42)emit('blades',x+side*.16,d+.12,.68,h*.88,0x8e8350);
      if(band>.38)emit('reed',x+side*(.14+.41*rnd()),d+.16,.65+.44*rnd(),h*(1.21+.42*rnd()),0xf5cd96);
      if(d>31&&rnd()<.57)continue;
      for(let j=0;j<3;j++){
        const y=.33+2.73*rnd()**1.42;
        const height=.27+rise*(.22+.44*rnd()+.21*band);
        emit('tuft',x+side*y,d+.41*rnd(),.67+.75*rnd(),height,j===1?0xafa975:0x809362);
      }
      if(rnd()<.29)emit('fern',x+side*(.59+.88*rnd()),d,1.38+.66*rnd(),.77+.65*rnd(),0xadb676);
      if(d>6&&band>.38&&rnd()<.43){
        const reach=1.38+2.6*rnd(),bush=.67+.44*band+.48*rnd();
        emit('shrub',x+side*reach,d,bush*1.34,bush,0x8b9c79);
      }
    }
  }
}

export function arrivalBorder(T,parent){
  let seed=417;
  const rnd=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const root=new T.Group(),dummy=new T.Object3D(),batches={};
  root.name='Gate | hedge and bank';
  const geo=shapes(T,rnd);
  const mat=new T.MeshLambertMaterial({map:atlas(T,rnd),vertexColors:true,side:T.DoubleSide,
    color:0x939283,alphaTest:.33});
  bendGrass(mat);
  function emit(kind,x,d,w,h,col){
    const z=d+9.75;
    const floor=z>21?grade(d)-.08:typeof MansionGrass!=='undefined'?MansionGrass.height(x,z):-.08;
    const tint=new T.Color(col).multiplyScalar(.66+.47*rnd());
    dummy.position.set(x,floor-.034,z);
    dummy.rotation.set((rnd()-.5)*.25,rnd()*6.28,(rnd()-.5)*.19,'YXZ');
    dummy.scale.set(w,h,w*(.71+.48*rnd()));dummy.updateMatrix();
    (batches[kind]??=[]).push({m:dummy.matrix.clone(),tint});
  }
  ditch(T,rnd,3.6,15.4,emit);
  // The picket fence runs along Z 14.8. Leave broken sight lines through
  // the pickets and the full gate opening between X 1.44 and X 8.4.
  for(const [from,to] of [[-12.9,1.13],[8.96,16.23]]){
    for(let x=from;x<to;x+=.43+.44*rnd()){
      const mound=.5+.5*Math.sin(1.41*x);
      const d=5.2+.63*rnd();
      const h=.44+.68*mound+.41*rnd();
      emit('shrub',x,d,1.19+h*.48,h,0x839263);
      emit('tuft',x,d+.42,.78+.43*rnd(),h*.69,0xcaba84);
      if(rnd()<.6)emit('fern',x,d+.78,1.7,.81+.42*rnd(),0x9aa976);
    }
  }
  for(const [kind,items] of Object.entries(batches)){
    const mesh=new T.InstancedMesh(geo[kind],mat,items.length);
    mesh.name='Gate | '+kind;mesh.frustumCulled=false;mesh.raycast=()=>{};
    items.forEach(({m,tint},i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,tint);});
    root.add(mesh);
  }
  parent.add(root);
  return root;
}

// Bake the shadow of each stand into the existing verge vertices just once.
// The bank has denser vertices for the tighter shadows near the roots.
function shadeFloor(group,trees){
  const rows=new Map();
  for(const {x,d,m} of trees){
    const radius=2.4+Math.min(3.5,m.elements[5]*.21);
    const trunk={x,d,r2:radius*radius};
    for(let row=Math.floor(d-radius);row<=d+radius;row++){
      if(!rows.has(row))rows.set(row,[]);
      rows.get(row).push(trunk);
    }
  }
  for(const mesh of group.children){
    if(mesh.name!=='Verge'&&mesh.name!=='Grassy bank')continue;
    const {position,lane,color}=mesh.geometry.attributes;
    for(let i=0;i<color.count;i++){
      const x=position.getX(i),d=lane.getY(i);
      const cover=blend(lane.getX(i),.95,4.8);
      let shade=0;
      for(const t of rows.get(Math.floor(d))||[]){
        const q=(x-t.x)**2+(d-t.d)**2;
        if(q<t.r2)shade+=(1-q/t.r2)**2;
      }
      const exposure=1/(1+2.3*shade);
      color.setXYZ(i,color.getX(i)*exposure*(1-.58*cover),
        color.getY(i)*exposure*(1-.34*cover),color.getZ(i)*exposure*(1-.13*cover));
    }
    color.needsUpdate=true;
  }
}

export function landscape(T,group){
  // Preserve the woodland layout independently of sky texture resolution.
  let state=1456464033;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  const sky=typeof StormWeather==='undefined'?null:StormWeather.sky(T,group);
  const map=atlas(T,rnd),geo=shapes(T,rnd);
  const common={map,vertexColors:true,side:T.DoubleSide,alphaTest:.34};
  const trees=[];
  const grass=new T.MeshLambertMaterial({...common,color:0x888c7f,alphaTest:.32});
  bendGrass(grass);
  const dummy=new T.Object3D(),plants={tuft:[],blades:[],shrub:[],fern:[],reed:[]};
  const signs=[443,223,97];
  function plant(kind,x,d,w,h,tint){
    const verge=!!plants[kind];
    // Leave room for the whole sign and the sight line on its approach.
    if(!verge&&x>route(d))for(const sign of signs){
      if(d>sign-5&&d<sign+26)x=Math.max(x,route(d)+(sign===97?10.6:11.4)*(1-.64*blend(d,sign,sign+26)));
    }
    // A coppice on the outside of each bend opens the skyline. Short,
    // irregular young stands give way to taller trees behind the clearing.
    // The gaps are anchored to the ground and seen in the mirrors too.
    if(!verge){
      const lane=d>208?highway(d):route(d),offset=x-lane;
      const growth=.5+.5*Math.sin(x*.73+d*.39+Math.sin(x*.4-d*.36));
      const cut=d>208
        ?blend(d,292,322)*blend(d,388,365)*blend(offset,3,7)*blend(offset,26,14)
        :blend(d,67,93)*blend(d,144,129)*blend(offset,2.8,6)*blend(offset,44,29);
      const height=Math.min(h,4.2+2.8*growth+Math.max(0,offset-14)*.143);
      const scale=1-cut*(1-height/h);
      h*=scale;
      w*=(kind==='far'?.71:.82)*scale;
      // Limit only the broadest crowns near the lane, leaving asymmetric
      // overhangs where there's room for a drooping lower branch.
      const vergeGap=(d>208?4.55:3.28)+growth*1.43;
      const span=Math.max(1.25,Math.abs(offset)-vergeGap);
      w=Math.min(w,span*1.97);
      if(h>2.3*w)h=2.3*w;
    }
    // Keep the roots below the uneven grassy bank but let short blades
    // emerge from the raised lip, instead of sinking into the verge.
    const bank=Math.min(Math.abs(x-highway(d))-4.37,d<210?Math.abs(x-route(d))-2.76:Infinity);
    const floor=-.165-.081*blend(d,198,185)*blend(Math.abs(x-route(d)),7,3);
    // Apply the long slope once at each root. Both tree LODs and their
    // reflection data use this same matrix, even outside the paved bank.
    const base=verge?-.09+(floor+.09)*blend(bank,2.25,3.52):floor-.055;
    dummy.position.set(x,grade(d)+base,d+9.75);
    dummy.rotation.set(0,rnd()*Math.PI*2,(rnd()-.5)*.074,'YXZ');
    const widthMix=verge?.91+.26*Math.sin(d*4.18+x):.96+.18*Math.sin(d*.93+x*.57);
    dummy.scale.set(w,h,w*widthMix);dummy.updateMatrix();
    if(!verge){
      const type=Math.floor(rnd()*6);
      tint.multiply(new T.Color().setRGB(.8+.47*rnd(),.68+.21*rnd(),.61+.29*rnd()));
      // Offset warm and cool stands without reseeding the sign clearances.
      const age=.5+.5*Math.sin(x*.86+d*.39+type*3.7);
      tint.r*=.5+.56*age;tint.g*=.46+.54*age;tint.b*=.38+.61*age;
      trees.push({x,d,m:dummy.matrix.clone(),tint,type,full:kind!=='far'||Math.abs(x-route(d))<13});
      return;
    }
    plants[kind].push({x,d,m:dummy.matrix.clone(),tint});
  }
  function clear(d,x,padding){
    if(d>99&&Math.abs(x-highway(d))<5.04+padding)return false;
    if(d<213&&Math.abs(x-route(d))<3+padding)return false;
    if(d<29&&x>-1&&x<14)return false;
    return true;
  }
  for(const paved of [true,false]){
    const axis=paved?highway:route,start=paved?105:16,end=paved?528:209;
    for(const k of [-1,1]){
      for(let d=start;d<end;d+=1.8+rnd()*2.8){
        const x=axis(d)+k*((paved?7.65:k>0?6.7:5.35)+rnd()*4.7);
        if(!clear(d,x,2.2))continue;
        if(k>0&&signs.some(sign=>Math.abs(d-sign)<4.2))continue;
        const tall=rnd()<.41;
        const h=(tall?10:5.4)+rnd()*8;
        plant(tall?'scots':'fir',x,d,h*(.75+.46*rnd()),h,
          new T.Color(0xb9dbdc).multiplyScalar(.68+.55*rnd()));
        if(rnd()<.69)plant('fir',x+.69,d+1.37,1.6+rnd()*1.4,1.58+2.7*rnd(),new T.Color(0xcee7af));
      }
      for(let d=start;d<end;d+=.38+.63*rnd()){
        const x=axis(d)+k*(10+rnd()*27);
        if(!clear(d,x,4.5))continue;
        const h=5+rnd()*14;
        plant('far',x,d,h*(.65+.5*rnd()),h,new T.Color(0xc7dfed).multiplyScalar(.5+.47*rnd()));
      }
      for(let d=start;d<end;d+=.19+rnd()*.29){
        const edge=(paved?5.22:3.12)+rnd()**2*3.94;
        const x=axis(d)+k*edge;
        if(!clear(d,x,0))continue;
        const patch=.5+.5*Math.sin(.57*d+3*k+Math.sin(d*.12));
        const h=.32+(.13+.63*patch)*rnd();
        plant('tuft',x,d,.44+.63*rnd(),h,new T.Color(0xf3f0d7).multiplyScalar(.63+.68*rnd()));
        if(rnd()<.47)plant('blades',x,d,.48+.42*rnd(),h*1.14,new T.Color(rnd()<.72?0x77823e:0x917344));
      }
    }
  }
  // Mixed patches of shade grass under the pines, out past the ditch.
  for(const paved of [true,false])for(const k of [-1,1]){
    const axis=paved?highway:route;
    for(let d=paved?105:17;d<(paved?527:207);d+=.43+rnd()*.72){
      const x=axis(d)+k*((paved?6.1:4.2)+9*rnd()**2);
      if(!clear(d,x,1))continue;
      for(let j=0;j<3;j++)plant('tuft',x+k*rnd(),d+rnd(),.9+rnd(),.43+rnd()*.73,
        new T.Color(0x719188).multiplyScalar(.67+.5*rnd()));
    }
  }
  for(const paved of [true,false])for(const k of [-1,1]){
    const axis=paved?highway:route;
    for(let d=paved?110:20;d<(paved?525:202);d+=1.63+4.4*rnd()){
      if(k>0&&signs.some(sign=>Math.abs(d-sign)<4.1))continue;
      const edge=(paved?5.16:3.36)+2.7*rnd()**2;
      const h=.64+.97*rnd(),x=axis(d)+k*edge;
      if(!clear(d,x,.12))continue;
      plant('shrub',x,d,h*(.8+rnd()*.39),h*.79,new T.Color(0x777b61));
      if(rnd()<.67)plant('shrub',x+k*.48,d+.82,h*.75,h*.61,new T.Color(0x959064));
    }
  }
  // Three r143 has no per-instance frustum culling. Refresh a compact
  // window every few metres, retaining the 58 m view in the mirrors.
  group.userData.roadTrees=trees;
  const scene=group.parent?.isScene?group.parent:null;
  const grove=forest(T,group,trees,false,!!scene);
  // Short secondary layer grows along the damp shoulder. Insert it
  // after laying out the trees so their original silhouettes stay put.
  for(const k of [-1,1])for(let d=19;d<510;d+=.27+.48*rnd()){
    const paved=d>202,edge=paved?4.49:2.82;
    const x=(paved?highway(d):route(d))+k*(edge+.82*rnd()**2);
    if(k>0&&paved&&d<213&&x<route(d)+2.8)continue;
    if(!paved&&Math.abs(x-highway(d))<4.63)continue;
    const h=.35+.26*rnd()+.12*Math.sin(d*2.6);
    plant('tuft',x,d,.73+rnd()*.48,h,new T.Color(0xd7c790).multiplyScalar(.5+.34*rnd()));
    if(rnd()<.33)plant('fern',x+k*.39,d,.9+rnd()*.61,h*1.27,new T.Color(0x899365));
  }
  shadeFloor(group,trees);
  // Broken groups of hazel and bracken behind the grassy shoulder.
  // The taller stems favour gaps in the canopy and taper towards the road.
  for(const {x,d,m} of trees){
    const margin=Math.min(d>99?Math.abs(x-highway(d))-4.2:Infinity,
      d<213?Math.abs(x-route(d))-2.6:Infinity);
    if(margin>18||m.elements[5]<4)continue;
    const high=.5+.5*Math.sin(.37*d+.81*x);
    const n=1+Math.floor(3*high);
    for(let j=0;j<n;j++){
      const a=rnd()*Math.PI*2,r=.7+rnd()*2.35;
      const u=x+r*Math.sin(a),v=d+r*Math.cos(a);
      if(!clear(v,u,1.22)||u>route(v)&&signs.some(s=>Math.abs(v-s)<4.1))continue;
      const h=.46+(.42+high)*rnd();
      const shaded=new T.Color(j%2?0x849982:0x929d73).multiplyScalar(.56+.55*rnd());
      plant('shrub',u,v,1.09+h*.62,h,shaded);
      if(margin<8&&j===0)plant('fern',u,v,1.28+rnd(),.87+rnd()*.49,new T.Color(0xbfc8a0));
    }
  }
  for(const k of [-1,1])for(let d=21;d<516;d+=.95+2.3*rnd()){
    const paved=d>203,axis=paved?highway:route;
    const edge=(paved?5.04:3.14)+rnd()**2*2.22;
    const h=.55+.33*rnd()+.16*Math.sin(.87*d+k);
    for(let j=0;j<3;j++){
      const v=d+rnd()*1.3,u=axis(v)+k*(edge+rnd()*.68);
      if(!clear(v,u,.09))continue;
      const tint=new T.Color(j===0?0xe5d4b1:0xaabca3).multiplyScalar(.51+rnd()*.47);
      plant('reed',u,v,.68+.56*rnd(),h*(.86+.59*rnd()),tint);
    }
  }
  ditch(T,rnd,15.4,40,(kind,x,d,w,h,col)=>{
    plant(kind,x,d,w,h,new T.Color(col).multiplyScalar(.66+.47*rnd()));
  });
  const ranges={tuft:47,blades:28,shrub:53,fern:22,reed:31};
  const batches=Object.entries(plants).map(([kind,items])=>{
    const mesh=new T.InstancedMesh(geo[kind],grass,items.length);
    mesh.name='Roadside '+kind;
    mesh.frustumCulled=false;group.add(mesh);
    // Keep the layout and wind phases. Select only the stretches of
    // ditch that can fall within this species' original visibility radius.
    const sectors=[];
    for(const item of items)(sectors[Math.floor(item.d/16)]??=[]).push(item);
    mesh.count=0;
    return {batch:plantBatch(T,mesh),sectors,radius:ranges[kind]};
  });
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  const previous=scene?.onBeforeRender;
  let last=Infinity,closed=false;
  function before(renderer,world,camera,target){
    previous.call(this,renderer,world,camera,target);
    if(closed||!group.visible)return;
    // r143 has already updated the view matrix here. Mesh callbacks
    // instead run too late to upload the compacted instance buffers.
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    grove.draw(frustum);
    for(let k=0;k<batches.length;k++)batches[k].batch.draw(frustum);
  }
  if(scene)scene.onBeforeRender=before;
  function update(dt,d,camera,speed){
    sky?.(dt);grove.update(d,camera.position.x);
    if(Math.abs(d-last)<4)return;
    last=d;
    for(const {batch,sectors,radius} of batches){
      batch.clear();
      const end=Math.floor((d+radius)/16);
      for(let r=Math.floor((d-radius)/16);r<=end;r++){
        const items=sectors[r];
        if(!items)continue;
        for(let j=0;j<items.length;j++){
          const p=items[j],dz=p.d-d,dx=p.x-camera.position.x;
          if(dz*dz+dx*dx<=radius*radius)batch.push(p);
        }
      }
      if(!scene)batch.draw(null);
    }
  }
  update.release=()=>{
    closed=true;
    if(scene?.onBeforeRender===before)scene.onBeforeRender=previous;
    grove.release();
  };
  return update;
}
