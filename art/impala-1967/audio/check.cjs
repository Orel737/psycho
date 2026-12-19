// Run from the repository root with Chrome and playwright-core available.
const {chromium} = require('playwright-core');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root=path.resolve('assets_data/investigation/expedition/impala-1967/audio');
const cues=JSON.parse(fs.readFileSync(path.join(root,'cues.json')));
for (const sound of Object.values(cues.sounds)){
  const b=fs.readFileSync(path.join(root,sound.file));
  assert.equal(b.readUInt32LE(24),cues.sampleRate);
  assert.equal(b.readUInt16LE(22),1);
  assert.equal(b.length-44,2*sound.frames*cues.sampleRate/cues.fps);
}
(async()=>{
  const chrome=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await chrome.newPage();
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if (u.origin !== 'http://impala.local') return route.abort();
      if (u.pathname === '/') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Impala</title>'});
      return route.fulfill({path:path.join(root,path.basename(u.pathname))});
    });
    await page.goto('http://impala.local/');
    const res=await page.evaluate(async cues=>{
      const {createImpalaAudio}=await import('./controller.js');
      const ctx=new OfflineAudioContext(1,cues.frames*cues.sampleRate/cues.fps,cues.sampleRate);
      const bank=await createImpalaAudio(ctx);
      bank.demo(0);
      const mix=(await ctx.startRendering()).getChannelData(0);
      bank.dispose();
      const peak=(start=1,frames=cues.frames)=>mix.slice((start-1)*2000,(start-1+frames)*2000)
        .reduce((v,x)=>Math.max(v,Math.abs(x)),0);
      const test=new OfflineAudioContext(2,48000*4,48000);
      const car=await createImpalaAudio(test,{spatial:true});
      car.position('door_fr',1,0,-.2);
      car.door(true,'door_fr');
      car.setEngine(true);
      car.setEngine(true);
      car.setEngine(false);
      car.setEngine(true);
      car.setRadio(true);
      car.setRadio(false);
      car.stopAll();
      car.door(false,'door_fr');
      const rendered=await test.startRendering();
      car.dispose();
      const rms=b=>Math.sqrt(b.reduce((sum,x)=>sum+x*x,0)/b.length);
      return {peak:peak(),before:peak(1,11),after:peak(504,1),events:cues.timeline.map(([start])=>peak(start,8)),
        spatial:[0,1].map(i=>rms(rendered.getChannelData(i))),tail:rms(rendered.getChannelData(0).slice(2*48000))};
    },cues);
    assert(res.peak<.98 && res.peak>.4);
    assert.equal(res.before,0);
    assert(res.after<.02 && res.events.every(x=>x>.01));
    assert(res.spatial[1]>res.spatial[0]);
    assert.equal(res.tail,0);
    console.log('Impala audio OK',res);
  } finally { await chrome.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
