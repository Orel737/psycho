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
  const bank = new Map(await Promise.all(Object.entries(sounds).map(async ([name,s]) => {
    const bytes = await (await get(s.file)).arrayBuffer();
    return [name, await context.decodeAudioData(bytes)];
  })));
  const master = context.createGain();
  master.gain.value = volume;
  master.connect(destination);
  const anchors = new Map(), active = new Set();
  let engine = false, radio = false, disposed = false;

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
    }
    p.positionX.value=x;
    p.positionY.value=y;
    p.positionZ.value=z;
  }
  function play(name,{at=context.currentTime,anchor,rate=1,gain=1,duration}={}) {
    if (disposed) throw Error('Impala audio is disposed');
    if (!bank.has(name)) throw Error('Unknown Impala cue: '+name);
    const meta = sounds[name];
    const source = context.createBufferSource(), envelope = context.createGain();
    source.buffer = bank.get(name);
    source.loop = !!meta.loop;
    source.playbackRate.value = rate;
    source.connect(envelope);
    envelope.connect(anchors.get(anchor || meta.anchor) || master);
    if (meta.loop) {
      envelope.gain.setValueAtTime(0,at);
      envelope.gain.linearRampToValueAtTime(gain,at+.012);
    } else envelope.gain.setValueAtTime(gain,at);
    const voice = {name,stop(when=context.currentTime,fade=.026) {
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
    source.start(at);
    if (duration != null) voice.stop(at+duration-.012,.012);
    return voice;
  }
  function stop(names,at=context.currentTime) {
    for (const v of active) if (!names || names.includes(v.name)) v.stop(at);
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
  function setRadio(on) {
    if (radio===on || disposed) return;
    radio=on;
    const now=context.currentTime;
    play('radio_click',{at:now});
    stop(['radio_static'],now);
    if (on) play('radio_static',{at:now+.044});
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
    anchors.forEach(a=>a.disconnect());
    anchors.clear();
    bank.clear();
  }
  return {play,position,door,setEngine,setRadio,stopAll,dispose,demo,volume:master.gain};
}
