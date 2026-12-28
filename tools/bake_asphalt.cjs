// Bake a sparse, tiling fracture map at ~7 mm/texel. R = opened joints,
// G = rough, broken shoulders, B = bitumen repairs. Run offline with sharp.
const sharp = require('sharp');
const path = require('path');
const size=1536, rgb=Buffer.alloc(size*size*3);
let seed=241024;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function stamp(x,y,s,age){
  const r=Math.ceil(s*3+1),ix=Math.floor(x),iy=Math.floor(y);
  for(let v=iy-r;v<=iy+r;v++)for(let u=ix-r;u<=ix+r;u++){
    const d=Math.hypot(x-u,y-v),t=3*(((v+size*4)%size)*size+(u+size*4)%size);
    const k=.72+.42*random(),core=Math.min(1,Math.max(0,s*k+.55-d));
    rgb[t]=Math.max(rgb[t],core*240);
    rgb[t+1]=Math.max(rgb[t+1],Math.max(0,1-d/(3.2*s+.5))*215*k);
    if(age>.8)rgb[t+2]=Math.max(rgb[t+2],Math.min(1,Math.max(0,s*2.8*k+.5-d))*204);
  }
}
function fissure(x,y,axis,len,width,age,generation){
  let a=axis,w=width;
  for(let s=0;s<len;){
    a+=.19*(axis-a)+.72*(random()-.5);
    if(random()<.087)a+=random()-.5;
    const dist=2+random()*6;
    if(generation>0&&random()<.06){
      fissure(x,y,a+(random()>.5?-1:1)*(.78+random()*.82),len*(.11+.29*random()),w*.68,age*.69,generation-1);
    }
    const dx=Math.cos(a),dy=Math.sin(a);
    for(let t=0;t<dist;t+=.83){
      stamp(x+dx*t+random()*.58,y+dy*t+random()*.58,w*Math.min(1,(len-s)/32,(s+17)/32),age);
    }
    x+=dist*dx;y+=dist*dy;s+=dist;
    w+=(random()-.5)*.34+.12*(width-w);
  }
}
for(let i=0;i<52;i++){
  const across=random()<.26;
  fissure(random()*size,random()*size,(across?0:Math.PI/2)+random()-.5,112+random()*410,.76+random()**2*1.4,random(),2);
}
sharp(rgb,{raw:{width:size,height:size,channels:3}}).png({compressionLevel:9})
 .toFile(path.join(__dirname,'../assets_data/investigation/expedition/impala-1967/terrain/fractures.png'))
 .then(info=>console.log(info.size,'bytes'));
