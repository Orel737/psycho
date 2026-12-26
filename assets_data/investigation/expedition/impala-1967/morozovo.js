import {route,tangent} from './handling.js?v=grove1';

const {PI,sin,cos,abs}=Math;
// Distance, bank, setback, gable width, length, rise, yaw from the road,
// clapboard paint, trim, roof. The first and fourth cottages have side doors.
const lots=[
  [106,-1,12.6,7.3,9.4,2.75, .24,0x996f51,0xc7b790,0x464c51],
  [ 95, 1,14.3,8.0,9.8,3.12,-1.23,0x75968f,0xe0d9bd,0x58443d],
  [ 84,-1,12.8,6.7,8.5,2.52, 1.31,0x995a45,0xd7cab4,0x424953],
  [ 71, 1,12.7,7.8,9.1,2.18,-.29,0xb29e79,0x71918e,0x445655],
  [ 60,-1,13.3,7.2,10,3.06, 1.18,0x6c858d,0xd5c6a4,0x53423e]
];

// Keep the roofs clear of the crowns and the curve leading into town open.
export function villageClearing(x,d){
  if(d<43||d>150)return false;
  const offset=x-route(d);
  if(offset>0&&d>100&&d<150&&offset<13)return true;
  return lots.some(([z,k])=>abs(d-z)<13&&offset*k>0&&offset*k<26);
}

// All the lots share one half-megapixel mip chain, including the sign and
// the curtains. Keep a margin around each tile to guard against mip bleed.
const siding=[4,4,504,248],iron=[4,260,504,120],wood=[4,388,248,120],
  brick=[260,388,248,120],sign=[514,2,508,124],lit=[516,132,248,248],
  cold=[772,132,248,248],boards=[516,388,248,120],shade=[770,386,124,124],
  plain=[930,413,60,68];

function atlas(T,rnd){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const c=canvas.getContext('2d');
  function rect(x,y,w,h,color){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function grey(v){
    const n=v|0;
    return 'rgb('+n+','+n+','+n+')';
  }
  function streaks(x,y,w,h,count,vertical){
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    for(let i=0;i<count;i++){
      const l=3+58*rnd()**2,b=.35+1.7*rnd();
      rect(x+w*rnd(),y+h*rnd(),vertical?b:l,vertical?l:b,rnd()<.46?'#1c141127':'#fffff31d');
    }
    c.restore();
  }
  rect(0,0,1024,512,'white');
  for(let y=0;y<256;y+=16){
    rect(0,y,512,16,grey(144+65*rnd()));
    rect(0,y,512,3,'#211c1acc');rect(0,y+3,512,3,'#27231e42');
    rect(0,y+14,512,2,'#ffffff59');
    for(let j=0;j<2;j++)rect(512*rnd(),y,1.4,16,'#21171377');
  }
  streaks(0,0,512,256,5200,false);
  const eaves=c.createLinearGradient(0,0,0,256);
  eaves.addColorStop(0,'#080c14aa');eaves.addColorStop(.31,'#080c1400');
  eaves.addColorStop(.72,'#100f0800');eaves.addColorStop(1,'#170e085e');
  rect(0,0,512,256,eaves);
  // The metal runs down the pitch. Wider, darkened laps mark sheet joins.
  for(let y=0;y<128;y++)
    rect(0,256+y,512,1,grey(172+43*sin(y*2.1)-(y%16<2?66:0)+18*rnd()));
  for(let x=120;x<510;x+=124){
    rect(x,256,5,128,'#24130576');rect(x+5,256,2,128,'#f5faff55');
  }
  streaks(0,256,512,128,2800,false);
  for(let x=0;x<256;x+=16){
    rect(x,384,16,128,grey(173+61*rnd()));
    rect(x+512,384,16,128,grey(114+75*rnd()));
    rect(x+512,384,3,128,'#221712a0');rect(x+515,384,2,128,'#ffffed68');
  }
  streaks(0,384,256,128,2200,true);streaks(512,384,256,128,1400,true);
  rect(256,384,256,128,'#514f4d');
  for(let j=0;j<16;j++)for(let i=0;i<12;i++)
    rect(256+i*22+(j%2)*11,384+j*8,20,6.5,grey(128+94*rnd()));
  streaks(256,384,256,128,950,false);

  c.save();c.translate(512,0);
  rect(0,0,512,128,'#d7d7cd');c.strokeStyle='#101212';c.lineWidth=5;
  c.beginPath();c.moveTo(20,9);c.arcTo(503,9,503,119,12);c.arcTo(503,119,9,119,12);
  c.arcTo(9,119,9,9,12);c.arcTo(9,9,20,9,12);c.stroke();
  c.fillStyle='#0b1015';c.textAlign='center';c.textBaseline='middle';
  c.font='bold 86px Arial';c.fillText('МОРОЗОВО',256,70,447);
  for(const x of [21,491])for(const y of [20,108])rect(x,y,4,4,'#606060');
  c.restore();
  for(const x of [512,768]){
    c.save();c.translate(x,128);
    const light=x===512,g=light?c.createRadialGradient(114,106,5,128,125,167):c.createLinearGradient(0,0,48,256);
    g.addColorStop(0,light?'#fff9d9':'#364d66');g.addColorStop(.56,light?'#cba377':'#253540');
    g.addColorStop(1,light?'#4f3422':'#090f15');
    rect(0,0,256,256,g);
    // A pair of gathered curtains. Leave a narrow view of the room between them.
    for(const side of [-1,1]){
      c.save();c.translate(128,0);c.scale(side,1);
      for(let i=0;i<39;i++){
        const u=i/39;
        const edge=light?8:47+side*18;
        c.beginPath();c.moveTo(edge+(128-edge)*u,0);
        c.quadraticCurveTo(95+41*u,146,edge+20+(108-edge)*u,256);
        c.lineWidth=4.5;
        c.strokeStyle='rgba(23,13,13,'+(.46+.27*sin(i*.9))+')';c.stroke();
      }
      c.restore();
    }
    if(!light)for(let i=0;i<16;i++){
      const u=i*17,h=60+93*rnd();
      c.beginPath();c.moveTo(u,256-h);c.lineTo(u+28,256);c.lineTo(u-28,256);
      c.fillStyle='#0c11176b';c.fill();
    }
    for(let i=0;i<460;i++)rect(rnd()*256,rnd()*256,1,1+7*rnd(),'#cee9ff23');
    c.restore();
  }
  c.clearRect(768,384,128,128);
  const g=c.createRadialGradient(832,448,10,832,448,62);
  g.addColorStop(0,'#000000cb');g.addColorStop(.68,'#00000099');g.addColorStop(1,'#00000000');
  rect(768,384,128,128,g);
  const map=new T.CanvasTexture(canvas);map.anisotropy=4;
  return map;
}

// Build indexed faces in local frames. A single draw per lot lets Three
// cull the houses and their fences independently, including in the mirrors.
function batch(T,group,z0,material){
  const pos=[],uv=[],color=[],index=[];
  let x0=0,d0=0,s=0,c=1;
  function place(x,d,yaw){
    x0=x;d0=d;s=sin(yaw);c=cos(yaw);
  }
  function face(tile,tint,a,b,e,f,light=1){
    const i=pos.length/3,[u,v,w,h]=tile;
    function point([x,y,z],U,V){
      pos.push(x0+x*c+z*s,y,z0+d0-x*s+z*c);
      uv.push((u+w*U)/1024,1-(v+h*V)/512);
      color.push((tint>>16)*light,(tint>>8&255)*light,(tint&255)*light);
    }
    point(a,0,1);point(b,1,1);point(e,f?1:.5,0);
    index.push(i,i+1,i+2);
    if(f){point(f,0,0);index.push(i,i+2,i+3);}
  }
  function front(tile,tint,x,y,z,w,h){
    const l=x-w/2,r=x+w/2,t=y+h/2,b=y-h/2;
    face(tile,tint,[l,b,z],[r,b,z],[r,t,z],[l,t,z]);
  }
  function box(tile,tint,x,y,z,w,h,b,angle=0){
    const C=cos(angle),S=sin(angle);
    function corner(i,j,k){
      return [x+(C*i*w-S*j*h)/2,y+(C*j*h+S*i*w)/2,z+k*b/2];
    }
    const A=corner(-1,-1,1),B=corner(1,-1,1),C1=corner(1,1,1),D=corner(-1,1,1),
      E=corner(-1,-1,-1),F=corner(1,-1,-1),G=corner(1,1,-1),H=corner(-1,1,-1);
    face(tile,tint,A,B,C1,D);
    face(tile,tint,F,E,H,G,.82);
    face(tile,tint,D,C1,G,H);
    face(tile,tint,E,F,B,A,.48);
    face(tile,tint,E,A,D,H,.69);
    face(tile,tint,B,F,G,C1,.81);
  }
  function finish(name){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new T.Uint8BufferAttribute(color,3,true));
    geo.setIndex(index);
    if(!material.isMeshBasicMaterial)geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.name='Morozovo | '+name;
    group.add(mesh);
  }
  return {place,box,face,front,finish};
}

const timber=0x6f523c,deep=0x322924,slate=0x393d43;

function roof({box},half,rise,peak,z,length,tint){
  const pitch=Math.atan2(rise,half),slope=Math.hypot(half,rise);
  for(const k of [-1,1]){
    box(iron,tint,k*half/2,peak-rise/2,z,slope+.055,.15,length,-k*pitch);
    // Barge boards are recessed just under the wet metal drip edge.
    for(const end of [-1,1])
      box(wood,timber,k*half/2,peak-rise/2-.13,z+end*(length/2-.09),slope,.18,.095,-k*pitch);
  }
  box(plain,slate,0,peak+.057,z,.24,.12,length+.04);
}

function windowFrame({box,front},glass,x,y,w,h,trim,on,shutters=false){
  box(wood,deep,x,y,.032,w+.25,h+.28,.092);
  const panes=on?lit:x<0?[1020,132,-248,248]:cold;
  const color=on?(x>0?0xc9844d:0xf2bd81):x>0?0xa9bed0:0x7a8c9d;
  glass.front(panes,color,x,y,.084,w,h);
  for(const k of [-1,1]){
    box(wood,trim,x+k*(w/2+.047),y,.103,.105,h+.21,.087);
    if(shutters){
      const sx=x+k*(w*.74+.12);
      box(boards,0x42635f,sx,y,.073,w*.46,h+.18,.093);
      for(const f of [-1,1])front(wood,0x78948b,sx,y+h*.35*f,.126,w*.46,.077);
    }
  }
  front(plain,trim,x,y,.105,.043,h);
  front(plain,trim,x,y+h*.18,.107,w,.05);
  box(wood,trim,x,y-h/2-.045,.14,w+.38,.09,.28);
  box(wood,trim,x,y+h/2+.083,.127,w+.28,.166,.12);
  box(wood,timber,x,y+h/2+.177,.15,w+.47,.058,.24);
}

function porch(b,glass,trim,on,leanTo){
  const {box,front,face}=b;
  box(wood,deep,0,1.39,.06,1.36,2.32,.16);
  front(boards,0x70543d,0,1.4,.153,1.05,2.17);
  glass.front(on?lit:cold,0xa2896a,0,1.94,.162,.62,.6);
  box(plain,0xa98f62,.41,1.32,.19,.082,.087,.08);
  for(let i=0;i<3;i++)box(wood,timber,0,.043-i*.077,.71+i*.187,2.16-.32*i,.55-.16*i,1.42+i*.38);
  for(const k of [-1,1]){
    box(wood,trim,k*1.024,1.45,1.32,.128,2.47,.125);
    box(wood,trim,k*1.024,1.014,.694,.118,.11,1.36);
    if(leanTo)for(let i=1;i<=4;i++)box(wood,trim,k*1.024,.653,.252*i,.05,.65,.05);
    box(wood,timber,k*.855,2.31,1.32,.55,.093,.11,k*PI/4);
    box(wood,trim,k*.596,1.39,.157,.105,2.28,.082);
  }
  box(wood,trim,0,2.49,1.34,2.48,.127,.15);
  if(leanTo){
    const A=[-1.36,2.54,1.78],B=[1.36,2.54,1.78],C=[1.36,3.1,0],D=[-1.36,3.1,0];
    face(iron,slate,A,B,C,D);face(boards,timber,D,C,B,A);
    face(boards,timber,A,D,[-1.36,2.54,0]);face(boards,timber,B,[1.36,2.54,0],C);
    box(wood,timber,0,2.49,1.75,2.77,.13,.09);
  }else{
    face(boards,timber,[-1.23,2.47,1.36],[1.23,2.47,1.36],[0,3.09,1.36]);
    roof(b,1.37,.654,3.15,.83,1.89,slate);
  }
}

function woodpile({box,face}){
  box(wood,deep,0,.353,.426,2.65,.96,.66);
  for(const k of [-1,1])box(wood,timber,1.33*k,.38,.456,.11,1.1,.83);
  box(iron,slate,0,.928,.456,2.97,.102,1.04);
  for(let j=0;j<4;j++)for(let i=0;i<10-j%2;i++){
    const x=(i-4.5+.5*(j%2))*.26,y=.029+j*.221,z=.803+.028*sin(i*8+j*71);
    const tint=[0x956e4e,0x664333,0x805c40][(i+j)%3];
    const a=[x-.063,y-.11,z],b=[x+.063,y+.11,z];
    face(wood,tint,a,[x+.063,y-.11,z],[x+.123,y,z],b);
    face(wood,tint,b,[x-.063,y+.11,z],[x-.123,y,z],a);
  }
}

function cottage(b,glass,shadows,lot,n){
  const [d,k,offset,w,l,rise,angle,paint,trim,tint]=lot;
  const x=route(d)+k*offset,a=tangent(d)+angle,sideDoor=abs(angle)<1;
  const {place,box,front,face}=b;
  const plate=3.16+n%3*.13,peak=plate+rise;
  place(x,d,a);shadows.place(x,d,a);
  const W=w*.89,L=l*.82,Y=-.133;
  shadows.face(shade,0xffffff,[-W,Y,L],[W,Y,L],[W,Y,-L],[-W,Y,-L]);
  box(brick,0x514f4b,0,.019,0,w+.14,.684,l+.14);
  box(wood,deep,0,.38,0,w+.19,.125,l+.19);
  roof(b,w/2+.48,rise*(1+.96/w),peak,0,l+1.15,tint);
  const cx=(n%2?1:-1)*1.26,cz=(n%3-1)*1.9,top=peak+.79;
  box(brick,0x986750,cx,peak-.33,cz,.57,2.24,.63);
  box(brick,0xa67b60,cx,top-.081,cz,.67,.18,.73);
  box(plain,slate,cx,top+.045,cz,.76,.085,.82);
  box(plain,deep,cx,top+.147,cz,.378,.154,.41);
  for(let i=0;i<4;i++){
    const gable=i%2===0,half=(gable?l:w)/2,span=gable?w:l;
    const yaw=a+i*PI/2,X=x+sin(yaw)*half,D=d+cos(yaw)*half;
    place(X,D,yaw);glass.place(X,D,yaw);
    front(siding,paint,0,(plate+.42)/2,0,span,plate-.42);
    if(gable){
      face(boards,paint,[-w/2,plate,0],[w/2,plate,0],[0,peak,0]);
      box(wood,timber,0,plate,.048,w+.2,.15,.165);
      box(wood,trim,0,plate-.105,.06,w+.25,.058,.177);
      windowFrame(b,glass,0,plate+rise*.375,.65,.74,trim,n===1&&i===0);
      box(wood,trim,0,peak-.15,.495,.107,.74,.092);
    }
    // One corner post per wall. The opposite end shares the next post.
    box(wood,trim,span/2,(plate+.34)/2,0,.175,plate-.27,.175);
    const entrance=i===(sideDoor?(k<0?1:3):0);
    if(entrance)porch(b,glass,trim,n===0||n===3,n===1||n===2);
    const nearSide=i===(k<0?3:1);
    if(i===2||nearSide&&sideDoor)continue;
    if(nearSide&&(n===1||n===4))woodpile(b);
    for(const j of [-1,0,1]){
      if(!j&&(entrance||n===3))continue;
      const warm=i===0?j===[1,-1,1,-1,-1][n]:nearSide?n===2&&j===-1:n===0&&j===-1;
      windowFrame(b,glass,j*span*.306,1.787,n===3?1.24:1.04,1.31,trim,warm,
        (n===0||n===3)&&(!entrance||!gable));
    }
  }
}

function fence(b,lot,n,rnd){
  const [d,k,,,,,angle]=lot,a=tangent(d)-k*PI/2;
  const {box,face,front}=b;
  // Keep the first fence on the right behind the existing manor sign.
  const x=route(d)+k*(n===1?7.83:5.74);
  b.place(x,d,a);
  const gate=6*sin(abs(angle)<1?angle:angle+k*PI/2);
  const stain=[0x806852,0x68594a,0x5a5146,0x7b614a,0x635f58][n];
  function run(start,end,side=false){
    const direction=Math.sign(end-start),len=abs(end-start);
    const count=Math.ceil(len/.21),spans=Math.ceil(len/2.6);
    for(let i=side?1:0;i<=spans;i++){
      const u=start+direction*len*i/spans,h=i?1.41:1.62;
      box(wood,timber,u,h/2-.228,0,.166,h,.165);
      box(wood,stain,u,h-.195,0,.207,.07,.205);
    }
    for(const y of [.23,.87])box(wood,timber,(start+end)/2,y,0,len,.117,.107);
    for(let i=0;i<count;i++){
      if(rnd()<(side?.085:.032))continue;
      const u=start+direction*len*(i+.5)/count;
      const h=1.18+.114*sin(u*1.3+n)+.166*rnd()-(rnd()<.036?.32:0);
      const tint=[stain,stain,stain,0x524636,0x837260][Math.floor(5*rnd())];
      box(wood,tint,u,h/2-.122,.091,.138+.034*rnd(),h,.053,(rnd()-.5)*.092);
    }
  }
  const left=-7.3-rnd()*2.15,right=7.3+rnd()*2.15;
  run(gate-.854,left);run(gate+.854,right);
  box(boards,stain,gate,.564,.046,1.54,1.33,.112);
  for(const y of [.123,1.04])box(wood,timber,gate,y,.125,1.55,.122,.07);
  box(wood,timber,gate,.585,.125,1.69,.104,.075,.584);
  if(n%2===0){
    box(wood,stain,gate,1.99,0,2.26,.16,.53);
    for(const k of [-1,1])box(wood,stain,gate+k*.854,1.59,0,.142,.79,.159);
    face(boards,stain,[gate-1.13,2.06,.17],[gate+1.13,2.06,.17],[gate,2.49,.17]);
    for(const k of [-1,1])box(iron,slate,gate+.58*k,2.281,0,1.31,.09,.663,-k*.37);
  }
  box(plain,n%2?0x873e33:0x315564,gate+.854,1.075,.185,.411,.343,.174);
  box(plain,slate,gate+.854,1.264,.185,.45,.038,.21);
  front(plain,deep,gate+.854,1.158,.277,.27,.033);
  if(n===0||n===3){
    const u=gate-2.58;
    for(const side of [-1,1])box(wood,deep,u+.66*side,.14,.55,.135,.67,.32);
    for(const z of [.446,.68])box(wood,timber,u,.49,z,1.92,.075,.204);
    box(wood,stain,u,.79,.355,1.92,.207,.063);
    for(const side of [-1,1])box(wood,deep,u+.66*side,.605,.316,.068,.635,.06);
  }
  // Turn the fence back into the garden on the approach side of each yard.
  const end=k<0?left:right;
  b.place(x+end*cos(a),d-end*sin(a),a+PI/2);
  run(0,4.1+n%3,true);
}

export function village(T,group,z0){
  let seed=65114;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const common={map:atlas(T,rnd),vertexColors:true};
  const opaque=new T.MeshLambertMaterial(common);
  const glass=batch(T,group,z0,new T.MeshBasicMaterial(common));
  const shadows=batch(T,group,z0,new T.MeshBasicMaterial({...common,transparent:true,depthWrite:false}));
  lots.forEach((lot,i)=>{
    const b=batch(T,group,z0,opaque);
    cottage(b,glass,shadows,lot,i);
    fence(b,lot,i,rnd);
    if(i===0){
      const d=117.5,x=route(d)+5.15;
      b.place(x,d,-.49);glass.place(x,d,-.49);
      for(const k of [-1,1])b.box(plain,0x9aacae,1.18*k,.67,-.08,.081,1.81,.082);
      b.box(plain,0x485256,0,1.27,0,3.84,.966,.088);
      glass.front(sign,0xffffff,0,1.27,.055,3.81,.937);
    }
    b.finish('Lot '+(i+1));
  });
  glass.finish('Glass and enamel');
  shadows.finish('Foundation shade');
}
