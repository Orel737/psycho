// One bank per vehicle, sharing the game's context and existing master bus.
export async function createImpalaAudio(context, {
  destination = context.destination,
  base = new URL('./', import.meta.url), signal,
  spatial = false, volume = .68,
} = {}) {
  const root = new URL(base, import.meta.url);
  async function get(name) {
    const response = await fetch(new URL(name,root), {signal});
    if (!response.ok) throw Error('Impala audio: '+name+' '+response.status);
    return response;
  }
  const {sounds,fps,timeline} = await (await get('cues.json')).json();
  const stations=[90.7,96.6,105.3];
  ['night-drive','dead-air','side-b'].forEach((name,i)=>{
    sounds['program'+(i+1)]={file:name+'.mp3',loop:true,anchor:'radio'};
  });
  const bank = new Map(await Promise.all(Object.entries(sounds).map(async ([name,s]) => {
    const bytes = await (await get(s.file)).arrayBuffer();
    return [name, await context.decodeAudioData(bytes)];
  })));
  const master = context.createGain();
  master.gain.value = volume;
  master.connect(destination);
  const anchors = new Map(), active = new Set();
  let engine = false, radio = false, disposed = false;
  let tape=0, frequency=100.73, current=0, program=null, hiss=null, knob=.65;
  const speaker=context.createGain(), filter=context.createBiquadFilter();
  speaker.gain.value=knob;
  filter.type='lowpass';filter.frequency.value=5400;filter.Q.value=.45;
  filter.connect(speaker);speaker.connect(master);

  function position(anchor,x,y,z) {
    if (!spatial || disposed) return;
    let p = anchors.get(anchor);
    if (!p) {
      p = context.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 1.25;
      p.rolloffFactor = .95;
      p.connect(master);
      anchors.set(anchor,p);
      if(anchor==='radio'){speaker.disconnect();speaker.connect(p);}
    }
    p.positionX.value=x;
    p.positionY.value=y;
    p.positionZ.value=z;
  }
  function play(name,{at=context.currentTime,anchor,rate=1,gain=1,duration,output,offset=0}={}) {
    if (disposed) throw Error('Impala audio is disposed');
    if (!bank.has(name)) throw Error('Unknown Impala cue: '+name);
    const meta = sounds[name];
    const source = context.createBufferSource(), envelope = context.createGain();
    source.buffer = bank.get(name);
    source.loop = !!meta.loop;
    source.playbackRate.value = rate;
    source.connect(envelope);
    envelope.connect(output || anchors.get(anchor || meta.anchor) || master);
    if (meta.loop) {
      envelope.gain.setValueAtTime(0,at);
      envelope.gain.linearRampToValueAtTime(gain,at+.012);
    } else envelope.gain.setValueAtTime(gain,at);
    const voice = {name,speed(ratio){
      if(voice.end===Infinity)source.playbackRate.setTargetAtTime(ratio,context.currentTime,.046);
    },level(value,when=context.currentTime) {
      if(voice.end!==Infinity)return;
      const t=Math.max(at,when);
      envelope.gain.cancelScheduledValues(t);
      envelope.gain.setTargetAtTime(value,t,.028);
    },stop(when=context.currentTime,fade=.026) {
      if (when >= voice.end || !active.has(voice)) return;
      voice.end=when;
      // Cancels future scheduled ignition, stray cooling and radio tails as well.
      if (when <= at) { source.stop(when); return; }
      const g = envelope.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(when);
      else { g.cancelScheduledValues(when); g.setValueAtTime(gain,when); }
      g.linearRampToValueAtTime(0,when+fade);
      source.stop(when+fade);
    },end:Infinity};
    source.onended=()=>{
      active.delete(voice);
      source.disconnect();
      envelope.disconnect();
    };
    active.add(voice);
    source.start(at,offset);
    if (duration != null) voice.stop(at+duration-.012,.012);
    return voice;
  }
  function stop(names,at=context.currentTime) {
    for (const v of active) if (!names || names.includes(v.name)) v.stop(at);
  }
  function rev(amount){
    if(!engine||disposed)return;
    for(const v of active)if(v.name==='idle'){
      v.speed(1+amount*.81);
      v.level(1+amount*.19);
    }
  }
  function setEngine(on) {
    if (engine === on || disposed) return;
    engine=on;
    const now=context.currentTime;
    stop(['key','starter','idle','shutdown','cooling'],now);
    if (on) {
      play('key',{at:now});
      const start=now+.16;
      play('starter',{at:start});
      play('idle',{at:start+bank.get('starter').duration-.012});
    } else {
      play('shutdown',{at:now});
      play('cooling',{at:now+.64});
    }
  }
  function updateDeck(at=context.currentTime,restart=false) {
    if(!radio || disposed)return;
    // Receiver noise falls away as the needle locks. Only one station is
    // decoded into the output bus at any time, even when sweeping rapidly.
    let next=tape,strength=tape?1:0;
    if(!tape){
      for(const [i,f] of stations.entries()){
        const d=Math.abs(f-frequency)/.84;
        if(d<1){next=i+1;strength=1-d*d*(3-2*d);break;}
      }
      if(!hiss)hiss=play('radio_static',{at,gain:0,output:filter});
      hiss.level(.73*(1-strength)**1.3,at);
    }else if(hiss){hiss.stop(at);hiss=null;}
    filter.frequency.setTargetAtTime(tape?7250:2100+strength*3700,at,.048);
    if(restart || next!==current){
      program?.stop(at,.055);program=null;
      current=next;
      if(current){
        const id='program'+current;
        program=play(id,{at,gain:0,output:filter,offset:tape?0:at%bank.get(id).duration});
      }
    }
    program?.level(strength,at);
  }
  function setVolume(amount){
    if(disposed || !Number.isFinite(amount))return;
    knob=Math.max(0,Math.min(1,amount));
    speaker.gain.setTargetAtTime(knob,context.currentTime,.018);
  }
  function tune(freqMHz){
    if(disposed || !Number.isFinite(freqMHz))return;
    frequency=Math.max(88,Math.min(108,freqMHz));
    if(!tape)updateDeck();
  }
  function setTape(id){
    if(disposed || !Number.isInteger(id) || id<0 || id>3 || id===tape)return;
    tape=id;updateDeck(context.currentTime,true);
  }
  function setRadio(on) {
    if (radio===on || disposed) return;
    radio=on;
    const now=context.currentTime;
    play('radio_click',{at:now});
    if(on)updateDeck(now+.044);
    else {
      program?.stop(now);hiss?.stop(now);
      program=hiss=null;current=0;
    }
  }
  function door(open,anchor='door_fl') {
    const now=context.currentTime;
    // Small variations on mechanical sounds only. Preserve the ignition timing.
    const rate=.96+.08*Math.random();
    if (open) {
      play('door_open',{at:now,anchor,rate});
      play('seal',{at:now+.127,anchor,rate,gain:.7});
      play('hinge',{at:now+.18,anchor,rate});
    } else play('door_slam',{at:now,anchor,rate});
  }
  function stopAll() {
    engine=radio=false;
    current=0;program=hiss=null;
    stop(null);
  }
  function demo(at=context.currentTime+.035) {
    stopAll();
    for (const [frame,name,length] of timeline) {
      play(name,{at:at+(frame-1)/fps,duration:length ? length/fps : undefined});
    }
  }
  function dispose() {
    stopAll();
    disposed=true;
    master.disconnect();
    speaker.disconnect();filter.disconnect();
    anchors.forEach(a=>a.disconnect());
    anchors.clear();
    bank.clear();
  }
  return {play,position,door,rev,setEngine,setRadio,setVolume,tune,setTape,stopAll,dispose,demo,volume:master.gain};
}
