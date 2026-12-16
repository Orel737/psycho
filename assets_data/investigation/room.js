'use strict';
function createMansionDetails(api) {
  const {scene,worldState:w,local:l,audio,makeCanvasTex,models,$,randPick:pick,randRange:range}=api;
  const v=(...args)=>new THREE.Vector3(...args);
  const voiceSets={}, last={}, playing=new Set();
  let voice,lineOut,voiceUntil=0,nextLine=0,nextSigh=0;
  async function loadVoices(){
    if(!audio.ctx)return;
    try{
      const folder='assets_data/investigation/';
      const attacks=['rush','bed','shock'].map(id=>audio.loadSample('impact/'+id,folder+'hits/'+id+'.mp3'));
      const config=await (await fetch(folder+'voices.json',{cache:'no-cache'})).json();
      await Promise.all(Object.entries(config).map(async ([group,files])=>{
        const keys=await Promise.all(files.map(async file=>{
          const master=file.replace('voice/','voice/processed/');
          const key='master/'+file,raw='dialogue/'+file;
          await audio.loadSample(key,folder+master);
          if(audio.samples.has(key))return key;
          await audio.loadSample(raw,folder+file);
          return audio.samples.has(raw)?raw:null;
        }));
        voiceSets[group]=keys.filter(Boolean);
      }));
      await Promise.all(attacks);
    }catch(err){console.warn('Не удалось прочитать список реплик',err);}
  }
  function track(src){
    playing.add(src);src.onended=()=>{playing.delete(src);src.disconnect();};
    return src;
  }
  function cancelLine(){
    if(lineOut){lineOut.gain.value=0;lineOut=null;}
    if(voice){voice.stop();voice=null;}
    voiceUntil=0;
  }
  function stopVoice(){
    cancelLine();
    for(const src of playing)src.stop();
    playing.clear();voice=null;voiceUntil=nextLine=nextSigh=0;
  }
  let impulse=null;
  function frost(src,dest,far){
    const ctx=audio.ctx;
    if(!impulse||impulse.sampleRate!==ctx.sampleRate){
      impulse=ctx.createBuffer(2,ctx.sampleRate*3.25,ctx.sampleRate);
      for(let c=0;c<2;c++){
        const data=impulse.getChannelData(c);
        for(let i=0;i<data.length;i++){
          const t=i/ctx.sampleRate;
          data[i]=(Math.random()*2-1)*Math.pow(1-i/data.length,2.18)*Math.min(1,t*16);
        }
      }
    }
    const high=ctx.createBiquadFilter(),ir=ctx.createConvolver(),gain=ctx.createGain(),pre=ctx.createDelay();
    high.type='highpass';high.frequency.value=335;ir.buffer=impulse;
    pre.delayTime.value=far?.046:.024;
    gain.gain.value=far?1.38:.89;
    src.connect(high);high.connect(pre);pre.connect(ir);ir.connect(gain);gain.connect(dest);
    const twin=track(ctx.createBufferSource()),low=ctx.createGain(),f=ctx.createBiquadFilter();
    twin.buffer=src.buffer;twin.playbackRate.value=src.playbackRate.value*.88;
    low.gain.value=.195;f.type='lowpass';f.frequency.value=1660;
    twin.connect(f);f.connect(low);low.connect(dest);twin.start(ctx.currentTime+.044);
    twin.connect(high);
    // Reverse the onset into the first consonant; never reverse the whole sentence.
    const n=Math.min(src.buffer.length,Math.floor(ctx.sampleRate*.207));
    const air=track(ctx.createBufferSource()),env=ctx.createGain(),start=ctx.currentTime;
    air.buffer=ctx.createBuffer(1,n,ctx.sampleRate);
    air.buffer.copyToChannel(src.buffer.getChannelData(0).slice(0,n).reverse(),0);
    env.gain.setValueAtTime(.02,start);env.gain.linearRampToValueAtTime(.26,start+.18);
    env.gain.linearRampToValueAtTime(0,start+.207);air.connect(env);env.connect(high);air.start();
  }
  function duck(duration){
    const ctx=audio.ctx;if(!ctx||!audio.dryBus?.gain)return;
    const g=audio.dryBus.gain,t=ctx.currentTime;
    const steady=audio.dryBus.userDataLevel??=g.value;
    g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);
    g.linearRampToValueAtTime(steady*.24,t+.065);g.linearRampToValueAtTime(steady,t+duration);
  }
  function sting(pos=null,kind='shock'){
    if(!audio.ctx)return;
    const dest=audio.createSpatialEmitter(pos,{refDist:1.2,reverb:.72,cleanupMs:3900});
    dest.gain.value=Number($('scare-audio').value);
    if(audio.playSample('impact/'+kind,{useStart:true,vol:.91,pitch:1,pitchJitter:.033,fadeIn:.003,fadeOut:.19,dest}))return;
    audio.playSample('scareHit',{useStart:true,sliceDur:1.16,vol:.87,pitch:range(.82,1.06),dest});
    if(!audio.playSample('ghostScream',{sliceDur:1.1,vol:.62,pitch:range(.78,.94),dest}))
      audio.playSample('womanCry',{sliceDur:1.28,vol:.74,pitch:.82,dest});
    audio.playSample('breakerBoom',{useStart:true,sliceDur:.68,vol:.48,pitch:.67,filterFreq:143,dest});
  }
  function playVoice(group,pos,waking=false){
    const clips=voiceSets[group],ctx=audio.ctx;if(!ctx||!clips?.length)return false;
    if(group!=='breath'&&!api.getRoomAt(l.x,l.z,l.floorY).inside)return false;
    const breath=group==='breath', urgent=group==='sleep'||group==='caught'||group==='hunt';
    if(ctx.currentTime<voiceUntil&&!urgent&&!waking)return true;
    if(breath&&ctx.currentTime<nextSigh&&!waking)return true;
    const key=pick(clips.length>1?clips.filter(k=>k!==last[group]):clips);
    last[group]=key;
    if(voice&&!breath)cancelLine();
    const src=track(ctx.createBufferSource()),radio=group==='radio';
    if(!breath)voice=src;
    src.buffer=audio.samples.get(key).buf;
    const mastered=key.startsWith('master/');
    src.playbackRate.value=group==='sleep'?1.024:waking?1.12:breath?range(.97,1.04):mastered?range(.96,1.01):range(.89,.98);
    if(!breath)voiceUntil=ctx.currentTime+src.buffer.duration/src.playbackRate.value+(mastered?-1.3:.4);
    else nextSigh=ctx.currentTime+range(5,9);
    const out=audio.createSpatialEmitter(waking?null:pos,{refDist:1.45,rolloff:1.5,reverb:breath?.17:mastered?.32:.94,cleanupMs:3600+src.buffer.duration*1460});
    const filter=ctx.createBiquadFilter(),delay=ctx.createDelay(),wet=ctx.createGain();
    filter.type=radio?'bandpass':'lowpass';filter.frequency.value=radio?1660:mastered?8650:3650;filter.Q.value=.64;
    if(!breath)lineOut=out;
    out.gain.value=waking?.47:breath?.22:radio?.69:urgent?.58:.62;delay.delayTime.value=range(.111,.167);wet.gain.value=mastered?.038:.15;
    if(!mastered&&!breath&&!radio)frost(src,out,pos?.distanceTo?.(api.camera.position)>1.7);
    src.connect(filter);filter.connect(out);filter.connect(delay);delay.connect(wet);wet.connect(out);src.start();
    return true;
  }
  function hiss(pos,seconds,volume,freq,delay=0){
    const ctx=audio.ctx;if(!ctx||!audio.noiseBuf)return;
    const src=track(ctx.createBufferSource()),f=ctx.createBiquadFilter(),amp=ctx.createGain(),t=ctx.currentTime+delay;
    src.buffer=audio.noiseBuf;src.loop=true;
    f.type='bandpass';f.frequency.value=freq;f.Q.value=.91;
    amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(volume,t+.14);
    amp.gain.setValueAtTime(volume,t+seconds-.28);amp.gain.linearRampToValueAtTime(0,t+seconds);
    src.connect(f);f.connect(amp);
    amp.connect(audio.createSpatialEmitter(pos,{refDist:1.24,cleanupMs:(seconds+delay)*1000+300,reverb:.52}));
    src.start(t);src.stop(t+seconds);return src;
  }
  function radio(story,line,pos=v(-3.65,.68,-5.61)){
    hiss(pos,2.85,.113,2810);
    if(!playVoice(story===undefined?'radio':'record'+story,pos)){
      if(line)api.speak(line,.74,.47);
      else audio.ghostEvent('whisper',pos);
    }
  }
  function stream(pos,len){
    hiss(pos,len,.085,1750,1.53);
    hiss(pos,len-.7,.068,545,2.12);
  }

  function line(group,pos){
    const now=audio.ctx?.currentTime||0;
    if(now<nextLine||now<voiceUntil||api.match.banished||!l.alive||api.match.huntActive||api.scares.active)return false;
    if(!playVoice(group,pos))return false;
    nextLine=now+range(24,44);return true;
  }
  function windows(shell){
    shell.updateWorldMatrix(true,true);
    const panes=[];
    shell.traverse(o=>{if(o.isMesh&&/^F[12]_Ext_\w+_glass\d+$/.test(o.name))panes.push(o);});
    for(const pane of panes){
      const bounds=new THREE.Box3().setFromObject(pane),size=bounds.getSize(v()),pos=bounds.getCenter(v());
      const yaw=pane.name.includes('South')?Math.PI:pane.name.includes('West')?Math.PI/2:pane.name.includes('East')?-Math.PI/2:0;
      const frame=new THREE.Group();frame.position.copy(pos);frame.rotation.y=yaw;scene.add(frame);
      pane.castShadow=pane.receiveShadow=false;
      w.glassPanes.push({id:pane.name,pane,pos,group:frame,broken:false});
      // The two solid faces from the scanned model were removed at export. The original pane is still breakable.
      models.attach(frame,'weatheredWindow',{scaleVec:[(Math.max(size.x,size.z)+.24)/.75,size.y+.16,1.35],
        onAttach:()=>{
          for(const strip of ['wbot','wtop']){
            const old=shell.getObjectByName(pane.name.replace('glass',strip));if(old)old.visible=false;
          }
        }});
    }
  }
  function lamp(inst){
    inst.traverse(o=>{
      if(!o.isMesh)return;o.castShadow=o.receiveShadow=false;
      o.material=o.material.clone();
      Object.assign(o.material,{side:THREE.DoubleSide,normalMap:null,metalness:.075,roughness:.82,transparent:false});
    });
  }
  function switchKey(sw){
    const porcelain=new THREE.MeshStandardMaterial({color:0xafa58e,roughness:.61});
    const key=new THREE.Mesh(api.slab(.073,.103,.019,.004),porcelain);
    key.position.z=.044;sw.add(key);
    const mark=new THREE.Mesh(new THREE.BoxGeometry(.025,.006,.003),new THREE.MeshBasicMaterial({color:0x755f44}));
    mark.position.set(0,.033,.011);key.add(mark);return key;
  }
  // A vertical grip turns the wrist and the instrument in opposite directions.
  // Keep the display facing the camera while the fingers wrap behind it.
  function fitHands(mounts,poses){
    function vertical(id,pose,turn,pos,rot,curls){
      const q=new THREE.Quaternion().setFromAxisAngle(v(0,0,1),turn);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)));
      mounts[id]={pos,rot:new THREE.Euler().setFromQuaternion(q).toArray().slice(0,3)};
      const p=poses[pose];p.rRot[1]+=turn;p.rCurls.f=curls;
    }
    vertical('emf','pose_emf',1.41,[-.019,-.015,-.017],[1.21,-.13,.17],[-.49,-.56,-.58,-.56]);
    vertical('spiritBox','pose_radio',1.48,[-.014,-.013,-.052],[1.16,-.16,.14],[-.42,-.48,-.51,-.5]);
    poses.pose_thermo.rCurls.f=[-.21,-.55,-.60,-.61];
    Object.assign(mounts,{
      uv:{pos:[-.008,-.012,-.063],rot:[.05,0,.04]},
      thermometer:{pos:[-.006,.061,-.054],rot:[.085,-.1,.085]},
      camera:{pos:[-.066,.054,-.073],rot:[.13,-.15,.04]},
      cctv:{pos:[-.05,.089,-.095],rot:[.12,.08,.16]},
      salt:{pos:[-.021,.03,-.08],rot:[.16,0,-.08]},
      book:{pos:[-.117,.004,-.105],rot:[.52,.04,0]},
      crucifix:{pos:[0,.077,-.031],rot:[.09,0,.12]},
      smudge:{pos:[0,.044,-.062],rot:[.99,.03,.13]}
    });
  }
  function fixtureBulbs(group,light,key){
    // Socket centers in the two supplied fixtures, measured in the unscaled mesh.
    const dusty=key==='dustyChandelier';
    const tips=dusty?[[-.226,.156],[-.252,-.14],[.037,-.253],[.037,.254],[.251,.005]]:
      [[.418,0],[.21,.369],[-.211,-.369],[.211,-.368],[-.211,.369],[-.418,0]];
    const glow=new THREE.MeshBasicMaterial({color:0xffe1ac,transparent:true,opacity:0,depthWrite:false});
    const geometry=new THREE.SphereGeometry(dusty?.028:.012,12,10);
    light.position.y=-.78*(dusty?.626:.383);
    for(const [x,z] of tips){
      const bulb=new THREE.Mesh(geometry,glow);
      bulb.position.set(.78*x,light.position.y,.78*z);bulb.scale.y=dusty?1:2.3;group.add(bulb);
    }
    return glow;
  }
  function tick(dt){
    w.refreshCamp?.(dt);
    for(const item of w.vanRackItems)item.mesh.visible=w.vanSupply[item.toolId]>0;
    for(const s of w.switches){
      if(s.rocker)s.rocker.rotation.x+=((w.roomLights.get(s.roomId)?.on?-.21:.21)-s.rocker.rotation.x)*Math.min(1,dt*24);
    }
    for(const ch of w.chandeliers){
      if(ch.glow)ch.glow.opacity=Math.min(1,ch.light.intensity*1.35);
    }
  }
  function woodGrain(part,axis){
    const g=part.geometry,{position:p,normal:n,uv}=g.attributes;
    g.computeBoundingBox();const sz=g.boundingBox.getSize(v()),wide=Math.max(sz.x,sz.z)>sz.y;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const u=Math.abs(n.getZ(i))>Math.abs(n.getX(i))?x:z;
      const t=Math.abs(n.getY(i))>.7?(axis==='z'?z:x):y;
      uv.setXY(i,(wide?t:u)*1.27+part.position.y*.71,(wide?u:t)*.84+part.position.x+part.position.z);
    }
    uv.needsUpdate=true;
  }
  function closet(door,facing){
    const alongZ=door.axis==='x',sign=facing==='nx'?-1:1;
    const wood=door.panel.material;
    models.attach(door.pivot,'wardrobe',{
      scaleVec:[.87,1.045,.18],rotY:alongZ?sign*Math.PI/2:0,
      pos:alongZ?[sign*.018,.004,.65]:[.65,.004,.018],
      hideMeshes:door.pivot.children.slice(),
      onAttach:()=>{
        // Line the interior face so the back of the door is solid even from the hiding spot.
        const panel=new THREE.Mesh(new THREE.BoxGeometry(alongZ?.018:1.32,2.17,alongZ?1.32:.018),wood);
        panel.position.set(alongZ?-.05*sign:.65,1.1,alongZ?.65:-.05);
        panel.userData={...door.pivot.userData};door.pivot.add(panel);
      }
    });
  }
  function dinnerware(mesh,type,mat){
    const brass=new THREE.MeshStandardMaterial({color:0xad864b,metalness:.44,roughness:.48});
    const lathe=pts=>new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(...p)),48);
    function loop(rad,width,y,tilt=0){
      const o=new THREE.Mesh(new THREE.TorusGeometry(rad,width,8,48),brass);
      o.position.y=y;o.rotation.x=Math.PI/2+tilt;mesh.add(o);return o;
    }
    if(type==='cup'){
      mesh.geometry=lathe([[0,0],[.031,0],[.033,.006],[.03,.01],[.037,.022],[.043,.057],[.046,.093],[.047,.098],[.045,.1],[.042,.098],[.039,.054],[.034,.022],[.028,.014],[0,.014]]);
      mat.color.lerp(new THREE.Color(0xe4dfcb),.76);mat.metalness=.02;mat.roughness=.32;
      const handle=new THREE.Mesh(new THREE.TorusGeometry(.027,.005,9,36),mat);
      handle.position.set(.043,.056,0);handle.scale.x=.79;mesh.add(handle);
      loop(.046,.0015,.098);loop(.045,.0009,.086);loop(.032,.001,.005);
    }else if(type==='plate'){
      const o=mesh.children[0];
      o.geometry=lathe([[0,0],[.077,0],[.085,.004],[.109,.008],[.144,.022],[.154,.025],[.153,.03],[.145,.029],[.107,.015],[.082,.012],[0,.012]]);
    }else if(type==='globe'){
      mesh.geometry=new THREE.SphereGeometry(.089,48,32);
      mat.roughness=.41;mat.metalness=.34;
      loop(.101,.003,0,1.57).rotation.y=.38;
      loop(.093,.002,0,.24);loop(.091,.0012,0,-.43);
      mesh.add(new THREE.Mesh(lathe([[0,-.11],[.066,-.11],[.062,-.105],[.021,-.1],[.012,-.08]]),brass));
    }
  }

  function van(saltBox){
    const hull=new THREE.Group();hull.name='Полевой штаб';scene.add(hull);
    const steel=0x485562,trim=0x171f27,metal=0x778591,amber=0xe69d52,light=0xd9f3ff;
    // Batch the ribs, fasteners, rack dividers and anti-slip strips by finish.
    const batches=new Map();
    function box(color,x,y,z,a,b,c,lit=false){
      const k=color+(lit?'L':'');if(!batches.has(k))batches.set(k,{color,lit,matrices:[]});
      batches.get(k).matrices.push(new THREE.Matrix4().makeScale(a,b,c).setPosition(x,y,z));
    }
    function sign(title,x,y,z,yaw,width,height,color='#dae6eb'){
      const map=makeCanvasTex(768,96,c=>{
        c.fillStyle='#111a22';c.fillRect(0,0,768,96);
        c.fillStyle='#d49b5c';c.fillRect(0,0,10,96);
        c.fillStyle=color;c.font='600 54px Segoe UI';c.textAlign='center';c.fillText(title,384,68,700);
      });
      const o=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map}));
      o.position.set(x,y,z);o.rotation.y=yaw;hull.add(o);
    }
    buildFieldCamp(api,hull,box,sign);
    box(steel,-2.38,.475,11.37,1,.83,4.88);
    box(steel,0,.855,13.82,3.14,.062,.85);
    for(const x of [-1.45,1.45])for(const z of [13.5,14.15])box(trim,x,.46,z,.071,.82,.071);
    sign('ВЫХОД    /    01',0,2.405,7.62,0,1.09,.116);
    for(let i=0;i<=6;i++){
      const z=9.02+i*.775;
      box(steel,-2.85,1.34,z,.109,1.43,.044);
      box(steel,-1.99,1.36,z,.048,1.27,.044);
      if(i===6)continue;
      box(steel,-1.882,.512,z+.386,.052,.61,.749);
      box(trim,-1.84,.68,z+.386,.041,.049,.27);
    }
    for(const h of [.93,1.47,2.025]){
      box(metal,-2.384,h-.048,11.35,1,.084,4.78);
      box(trim,-2.386,h-.004,11.35,.978,.012,4.75);
      if(h>1)box(light,-2.127,h-.097,11.35,.062,.01,4.56,true);
    }
    sign('01      /      СНАРЯЖЕНИЕ',-1.878,2.075,11.35,Math.PI/2,2,.189);
    const rack=w.vanRackItems;
    function settle(){
      for(const [i,it] of rack.entries()){
        const y=i<6?1.477:.937,z=9.41+(i%6)*.775,o=it.mesh;
        o.scale.setScalar(1);o.position.set(-2.29,y,z);o.updateWorldMatrix(true,true);
        const bounds=new THREE.Box3();
        o.traverseVisible(p=>{
          if(!p.isMesh||p.material?.opacity===0)return;
          if(!p.geometry.boundingBox)p.geometry.computeBoundingBox();
          bounds.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrixWorld));
        });
        if(!bounds.isEmpty()){
          const center=bounds.getCenter(v());
          o.position.add(v(-2.29-center.x,y-bounds.min.y,z-center.z));
        }
        it.pos.copy(o.position);
      }
    }
    settle();
    Promise.all([...models.cache.values()]).then(()=>{if(hull.parent)settle();});
    rack.forEach((it,i)=>{
      sign(String(i+1).padStart(2,'0')+'    '+api.tools[it.toolId].name.toUpperCase(),-1.878,i<6?1.421:.881,9.41+(i%6)*.775,Math.PI/2,.652,.07);
    });
    saltBox.material.color.setHex(steel);saltBox.material.metalness=.31;
    for(const z of [8.2,8.52])box(trim,-2.4,.365,z,.865,.427,.045);
    box(metal,-2.4,.56,8.36,.864,.04,.565);
    sign('РЕЗЕРВ',-1.952,.365,8.36,Math.PI/2,.26,.056);
    sign('02      /      НАБЛЮДЕНИЕ',0,2.265,14.235,Math.PI,2.46,.19);
    sign('ЗАВЕРШИТЬ ВЫЕЗД',2.887,1.765,8.6,-Math.PI/2,1.02,.117);
    box(steel,2.955,1.364,8.6,.112,.61,.59);
    for(const x of [-.74,.84]){
      box(steel,x,.901,13.73,.672,.021,.215);
      for(let i=0;i<13;i++)for(let j=0;j<4;j++)box(trim,x-.295+i*.049,.92,13.65+j*.049,.045,.017,.044);
      box(0xaacebd,x-.53,1.051,14.208,.04,.016,.007,true);
    }
    const map=makeCanvasTex(1024,640,c=>{
      c.fillStyle='#15202a';c.fillRect(0,0,1024,640);c.fillStyle='#c7d3d4';c.font='26px Segoe UI';
      c.fillText('ПЛАН ОСОБНЯКА',55,72);c.fillStyle='#cf9e65';c.fillRect(55,91,910,2);
      for(const r of api.rooms().filter(r=>r.inside)){
        const x=56+(r.minX+9)*24+(r.floor?478:0),y=139+(r.minZ+13.5)*24,dx=(r.maxX-r.minX)*24,dy=(r.maxZ-r.minZ)*24;
        c.strokeStyle='#92adb9';c.lineWidth=2;c.strokeRect(x,y,dx,dy);
        c.fillStyle='#d3dce0';c.font='15px Segoe UI';c.fillText(r.name.split(' (')[0].split(' /')[0],x+6,y+dy*.53,dx-12);
      }
      c.font='21px Segoe UI';c.fillText('01    /    ПЕРВЫЙ ЭТАЖ',56,539);c.fillText('02    /    ВТОРОЙ ЭТАЖ',534,539);
    });
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(2.24,1.4),new THREE.MeshBasicMaterial({map}));
    panel.position.set(2.848,1.55,11.49);panel.rotation.y=-Math.PI/2;hull.add(panel);
    box(metal,2.91,1.55,11.49,.105,1.45,2.29);
    for(const {lit,color,matrices} of batches.values()){
      const mat=lit?new THREE.MeshBasicMaterial({color}):new THREE.MeshStandardMaterial({color,metalness:.18,roughness:.64});
      const o=new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,matrices.length);
      matrices.forEach((m,i)=>o.setMatrixAt(i,m));hull.add(o);
    }
    for(const z of [9.92,12.58]){
      const strip=new THREE.PointLight(0xc9e1ec,1.51,2.34,1.84);strip.position.set(-1.83,1.98,z);hull.add(strip);
    }
    const lamp=w.roomLights.get('van').light;
    lamp.position.set(-1.18,2.27,10.53);lamp.intensity=2.4;lamp.distance=6;lamp.color.setHex(0xffedcc);
    const ramp=new THREE.PointLight(0xd2e7fa,1.74,4.8,1.84);ramp.position.set(1.4,2.36,8.18);hull.add(ramp);
    const desk=new THREE.PointLight(0xffcf88,2.44,5.6,1.82);desk.position.set(1.38,2.27,12.56);hull.add(desk);
  }
  return {duck,sting,ready:group=>!!voiceSets[group]?.length,loadVoices,stopVoice,cancelLine,voice:playVoice,line,radio,stream,van,fitHands,fixtureBulbs,tick,windows,switchKey,lamp,closet,dinnerware,woodGrain};
}
