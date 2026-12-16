// Offline mastering. Run with node tools/voice_pass.cjs and FFmpeg on PATH.
// Inputs remain unmodified. Mono masters are spatialized in the game's 3D scene.
'use strict';
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const base=path.join(__dirname,'../assets_data/investigation');
const rate=32000,sec=t=>Math.round(rate*t),bin=process.env.FFMPEG||'ffmpeg';
const ff=(args,input)=>execFileSync(bin,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:16*1024*1024});
const pcm=['-ar',String(rate),'-ac','1','-f','f32le'];
const floats=buffer=>new Float32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
function read(name,filter){
  return floats(ff(['-i',name,'-af',filter,...pcm,'pipe:1']));
}
function write(samples,file){
  ff(['-y',...pcm,'-i','pipe:0','-c:a','libmp3lame','-b:a','112k',file],Buffer.from(samples.buffer));
}
function rms(a,from=0,to=a.length){
  let sum=0;
  for(let i=from;i<to;i++)sum+=a[i]*a[i];
  return Math.sqrt(sum/Math.max(1,to-from));
}
// Orthogonal feedback matrix with unequal delay lines. The highs decay sooner
// than the voice formants. Diffuse the first few reflections before the tail.
function room(input,decay){
  const lengths=[1009,1223,1433,1559,1831,2081,2339,2687];
  const buffers=lengths.map(l=>new Float32Array(l)),states=new Float32Array(8);
  const out=new Float32Array(input.length),gains=lengths.map(l=>Math.pow(.001,l/(rate*decay)));
  for(let i=0;i<input.length;i++){
    let sum=0;
    for(let j=0;j<8;j++){
      const delayed=buffers[j][i%lengths[j]];
      states[j]+=.74*(delayed-states[j]);sum+=states[j];
    }
    for(let j=0;j<8;j++){
      buffers[j][i%lengths[j]]=input[i]*(j%3?1:-1)+(states[j]-.25*sum)*gains[j];
    }
    out[i]=(states[1]+states[2]-states[0]+states[3]-states[4]-states[5]+states[6]-states[7])*.24;
  }
  return out;
}
const list=JSON.parse(fs.readFileSync(path.join(base,'voices.json'),'utf8'));
fs.mkdirSync(path.join(base,'voice/processed'),{recursive:true});
for(const [kind,files] of Object.entries(list))for(const file of files){
  const name=path.join(base,file),out=path.join(base,'voice/processed',path.basename(name));
  const breath=kind==='breath',sleep=kind==='sleep',radio=kind==='radio',rep=kind==='hunt'||kind==='caught';
  const band='aresample=32000,highpass=f=108,lowpass=f=8700';
  const dry=read(name,band+',equalizer=f=2500:width_type=o:width=1.6:g=2.2');
  const low=read(name,band+',asetrate=25200,aresample=32000,atempo=1.259,lowpass=f=1460');
  const high=read(name,band+',asetrate=35200,aresample=32000,atempo=0.91,highpass=f=1520');
  const start=sec(breath?.01:rep?.055:.23);
  const voice=new Float32Array(start+dry.length+sec(breath?.48:3.54));
  const excitation=new Float32Array(voice.length);
  function add(target,src,offset,volume){
    for(let i=0;i<src.length&&i+offset<target.length;i++)target[i+offset]+=src[i]*volume;
  }
  add(voice,dry,start,1);
  if(!breath){
    add(voice,low,start+sec(.031),rep?.45:.34);
    add(voice,high,start+sec(.068),.145);
    add(voice,dry,start+sec(.163),.137);
    add(voice,low,start+sec(.307),.136);
    // Reverse the reflections leading into each phrase, including after pauses.
    const backwards=room(dry.slice().reverse(),1.06).reverse();
    add(voice,backwards,0,.22);
    add(excitation,high,start+sec(.057),.68);
    add(excitation,low,start+sec(.083),.38);
  }
  add(excitation,dry,start+sec(.043),1);
  const tail=room(excitation,breath?.56:sleep?4.65:radio?3.0:4.2);
  const level=rms(dry);
  const tailGain=level/Math.max(.0001,rms(tail,0,start+dry.length))*(breath?.1:radio?.47:rep?.55:.76);
  add(voice,tail,0,tailGain);
  const scale=(breath?.091:.129)/Math.max(.004,rms(voice,start,start+dry.length));
  for(let i=0;i<voice.length;i++){
    voice[i]=.81*Math.tanh(voice[i]*scale/.81)*Math.min(1,i/320,(voice.length-i)/sec(.22));
  }
  write(voice,out);
  const echo=rms(voice,start+dry.length+sec(.14),start+dry.length+sec(.43));
  console.log(path.basename(name),(dry.length/rate).toFixed(2),'s, tail',Math.round(20*Math.log10(echo||1e-8)),'dBFS');
}
