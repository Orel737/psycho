const fs=require('fs'),P=require('path'),{chromium}=require('playwright-core'),assert=require('node:assert/strict'),cp=require('node:child_process')
const T=P.resolve(P.dirname(require.resolve('three')),'..')+'/'
const pub=process.argv.includes('--public'), base=pub?'https://orel737.github.io/psycho/':'http://scene.local/'
const dir=process.env.IMPALA_SHOTS||'output/Impala/check'
fs.mkdirSync(dir,{recursive:true})
const read=p=>process.argv.includes('--head')&&['index.html','assets_data/investigation/expedition.js'].includes(p)?cp.execFileSync('git',['show','HEAD:'+p],{encoding:'utf8',maxBuffer:3e6}):fs.readFileSync(p,'utf8')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']})
 try{
 const page=await browser.newPage({viewport:{width:1080,height:612}})
 const errors=[],loads=new Map()
 page.on('pageerror',e=>{console.log('ERROR',e.stack);errors.push(e.message)})
 page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|Impala material lighting/.test(m.text()))errors.push(m.text().slice(0,1400));if(!m.text().includes('net::ERR_FAILED')&&(m.type()==='error'||m.text().includes('Impala')))console.log(m.text().slice(0,240))})
 await page.route('**/*',async r=>{
 const url=r.request().url(),u=new URL(url),p=decodeURIComponent(u.pathname)
 if(url.startsWith(base)){
   const file=decodeURIComponent(url.slice(base.length).split('?')[0])||'index.html'
   if(file==='index.html'){
    const raw=pub?await(await r.fetch()).text():read(file);
    if(!raw.includes('Impala ’67'))return r.fulfill({contentType:'text/html',body:'OLD'})
    const html=raw.replace('  setupTitleMenu();','  setupTitleMenu();window.debug={services,local,match,camera,impala,scene,checkLookInteract,mainLoop,triggerInteract,field,canStandAt,keys};').replaceAll('requestAnimationFrame(mainLoop);','')
    return r.fulfill({contentType:'text/html',body:html})
   }
   if(pub)return r.continue()
   if(file==='assets_data/investigation/expedition.js')return r.fulfill({contentType:'application/javascript',body:read(file)})
   if(P.resolve(file).startsWith(process.cwd()+P.sep)&&fs.existsSync(file))return r.fulfill({path:P.resolve(file),...(file.endsWith('.mjs')?{contentType:'application/javascript'}:{})})
   console.log('missing',file);return r.fulfill({status:404,body:'missing'})
 }
 if(p.includes('/three@0.143.0/'))return r.fulfill({path:T+p.split('three@0.143.0/')[1]})
 if(p.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body:''})
 return r.abort()})
 page.on('response',r=>{if(r.url().includes('impala-1967/'))loads.set(r.url().split('/').pop().split('?')[0],r.status())})
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
 if(await page.locator('body').innerText()==='OLD')throw Error('Pages still has old menu')
 await page.waitForFunction(()=>window.debug&&document.querySelector('#menu-time').textContent)
 await page.evaluate(()=>Promise.all(Array.from(__MOD.cache.values())))
 const shoot=name=>page.screenshot({path:dir+'/'+name+'.png'})
 await shoot('Menu')
 if(process.argv.includes('--drive'))await page.evaluate(()=>{window.driveTest=true})
 await page.evaluate(quality=>{
 document.getElementById('graphics-select').value=quality;document.getElementById('graphics-select').onchange({target:{value:quality}})
 document.querySelector('[data-ride=car]').click()
 document.getElementById('btn-solo').click()
 document.getElementById(window.driveTest?'case-drive':'case-accept').click()
 },process.argv.includes('--ultra')?'ultra':'fast')
 if(process.argv.includes('--drive')){
  await page.waitForFunction(()=>debug.impala.travelling&&debug.impala.ready,null,{timeout:90000})
  const frame=async(n=1)=>page.evaluate(n=>{
    const {impala:i,keys,local:l}=debug;window.now??=performance.now()
    for(let j=1;j<n&&i.travelling;j++)i.driveFrame(.05,keys,{x:0,y:0})
    debug.mainLoop(window.now+=50)
    return [i.travelling,i.journey?.state.d,i.journey?.state.speed,i.journey?.cut,i.value('Steering'),i.seated,l.x,l.z]
  },n)
  await page.waitForTimeout(800)
  console.log('start',await frame())
  await page.waitForFunction(()=>debug.scene.getObjectByName('Driver | hands'),null,{timeout:30000})
  await page.waitForFunction(()=>['Highway','Forest track','Verge'].every(name=>{
    const mat=debug.scene.getObjectByName(name)?.material
    return [mat?.map,mat?.normalMap,mat?.roughnessMap].every(t=>(t?.image?.naturalWidth??t?.image?.width)>=1024)
  }),null,{timeout:30000})
  await page.waitForFunction(()=>debug.scene.getObjectByName('RoadFork_SpeedLimit40')?.material[1]?.map?.image?.width===512)
  assert.equal(loads.get('glass-beads.png'),200,'windshield bake')
  const facing=await page.evaluate(()=>{
    const sign=debug.scene.getObjectByName('RoadFork_SpeedLimit40')
    const up=new THREE.Vector3(1,0,0).applyQuaternion(sign.quaternion)
    return {normal:new THREE.Vector3(0,1,0).applyQuaternion(sign.quaternion).z,up:up.y}
  })
  assert(facing.normal>.9,'sign should face approaching drivers')
  assert(facing.up>.99,'speed limit upright')
  const fit=await page.evaluate(()=>['L','R'].map(side=>{
    const hand=debug.scene.getObjectByName('Driver | hands').getObjectByName('FPHandMesh'+side)
    const {skinWeight:w,skinIndex:b,position:p,padCoord:n}=hand.geometry.attributes
    let maxError=0,thumbLeak=0,nails=0
    for(let i=0;i<p.count;i++){
      let sum=0
      const index=p.getY(i)>.644&&p.getY(i)<.671&&Math.abs(p.getX(i))<.04&&p.getZ(i)>-.01
      for(let k=i*4;k<i*4+4;k++){
        sum+=w.array[k]
        if(index&&hand.skeleton.bones[b.array[k]].name.startsWith('thumb'))thumbLeak+=w.array[k]
      }
      maxError=Math.max(maxError,Math.abs(1-sum))
      if(n.getZ(i)>.85)nails++
    }
    return {maxError,thumbLeak,nails}
  }))
  for(const hand of fit){
    assert(hand.maxError<.0001,'normalized hand skin weights')
    assert(hand.thumbLeak<.001,'index finger should not follow the thumb')
    assert(hand.nails>0,'hand nail anchors')
  }
  await page.keyboard.down('KeyW')
  await page.keyboard.press('KeyB');await page.keyboard.press('KeyB')
  await frame(99)
  assert(await page.evaluate(()=>debug.scene.getObjectByName('Tyre spray').count>0),'expected tyre spray')
  await shoot('Splash')
  await page.keyboard.press('KeyB')
  console.log('highway',await frame(15))
  await shoot('Highway')
  for(const on of [false,true]){
    await page.keyboard.press('KeyF')
    await frame(12)
    assert.equal(await page.evaluate(()=>debug.impala.value('Headlights')>.5),on)
    console.log('headlights',on)
  }
  await page.keyboard.press('KeyB');await frame()
  assert(await page.evaluate(()=>!debug.impala.journey.inCabin))
  await shoot('Dashboard')
  await page.keyboard.press('KeyB');await frame()
  assert(await page.evaluate(()=>debug.impala.journey.chase))
  await shoot('Chase')
  await page.keyboard.press('KeyB');await frame()
  assert(await page.evaluate(()=>debug.impala.journey.inCabin))
  await page.keyboard.down('KeyD');assert((await frame(6))[4]<0)
  await page.keyboard.up('KeyD')
  const prev=await frame(7)
  await page.keyboard.down('KeyS');assert((await frame(12))[2]<prev[2])
  await page.keyboard.up('KeyS')
  async function reach(d){
    let r=await frame()
    for(let j=0;j<50&&r[1]>d;j++)r=await frame(Math.max(1,Math.min(150,Math.floor((r[1]-d)*20/Math.max(r[2],5)))))
    console.log('route',d,r)
    assert(r[1]<=d+.05)
  }
  await reach(251);await shoot('Turn')
  await reach(153);await shoot('Dirt')
  await reach(68);await shoot('Forest')
  await reach(12);await page.keyboard.up('KeyW')
  await frame(14);await shoot('Arriving')
  await frame(59);await shoot('Camp')
  const parked=await frame(38)
  console.log('parked',parked);assert(!parked[0]&&parked[5]);assert(Math.abs(parked[7]-9.826)<.02)
  await shoot('Parked')
  await page.keyboard.press('KeyX')
  await page.evaluate(()=>{for(let k=0;k<32;k++)debug.impala.update(.05,debug.keys,{x:0,y:0})})
  const end=await frame()
  assert(await page.evaluate(()=>!debug.scene.getObjectByName('Road to the manor')))
  console.log('on foot',end);assert(!end[5]&&Math.abs(end[6]-3.62)<.02)
  assert(await page.evaluate(()=>debug.canStandAt(debug.local.x,debug.local.z,0)))
  assert(!errors.length,errors.join(' '));console.log('PASSED drive');return
 }
 await page.waitForFunction(()=>debug.impala.ready,null,{timeout:65000})
 console.log('GLB ready')
 await page.evaluate(async()=>{
 await Promise.all(Array.from(__MOD.cache.values()))
 const {services:a,local:l,match:m,impala:i,camera:c}=debug
 m.activityTimer=120;m.huntCooldown=200
 Object.assign(l,{x:3.62,y:1.65,z:9.36,floorY:0,pitch:-.55,yaw:-Math.PI/2,flashOn:false,crouch:false})
 window.now=performance.now()
 window.tick=(seconds=0)=>{
  for(let t=0;t<seconds;t+=.04)i.update(.04,debug.keys,{x:0,y:0})
  debug.mainLoop(window.now+=50)
  return [i.aim(),i.seated,l.x,l.y,l.z,i.value('Door_FL'),a.target()?.impala]
 }
 })
 const tick=(n=0)=>page.evaluate(n=>window.tick(n),n)
 console.log('closed',await tick());await shoot('Door')
 const key=k=>page.keyboard.press(k)
 await key('KeyE')
 const door=await tick(1);console.log('opened',door);assert.equal(door[0],'Sit')
 await shoot('Opened')
 await key('KeyE');const inside=await tick(1.6);console.log('inside',inside);assert(inside[1]);assert.equal(inside[5],0)
 await key('KeyI');await key('KeyR');await key('KeyT');await key('KeyG')
 await page.keyboard.down('KeyA');await tick(2);await page.keyboard.up('KeyA')
 await tick(.55);await shoot('Cabin');assert.equal(errors.length,0,errors.join(' '))
 const values=await page.evaluate(()=>['Steering','Engine','Tape1','Radio','Shifter','Headlights'].map(n=>debug.impala.value(n)))
 console.log('controls',values);assert(values.slice(0,4).every(x=>x>.75)&&Math.abs(values[4]-.2)<.001&&values[5]>.75)
 const get=n=>page.evaluate(n=>debug.impala.value(n),n)
 assert.equal(await get('RangeIndex'),.2);assert.equal(await get('Reverse'),1)
 await key('KeyG');await key('KeyG');await tick(.85)
 assert.equal(await get('RangeIndex'),.6);assert.equal(await get('Reverse'),0)
 assert(await get('Knuckle_L')>await get('Knuckle_R'))
 for(const [k,n] of [['KeyW','Throttle'],['KeyS','Brake']]){
   await page.keyboard.down(k);await tick(.36);assert.equal(await get(n),1);if(n==='Brake')assert.equal(await get('StopLamp'),1)
   await page.keyboard.up(k);await tick(.46);assert.equal(await get(n),0)
 }
 const view=async(yaw,pitch,name)=>{
  await page.evaluate(([yaw,pitch])=>Object.assign(debug.local,{yaw,pitch}),[yaw,pitch])
  await tick();await tick(.17);await tick(.09);await shoot(name)
  if(['Rearview','Driver','Passenger'].includes(name)){
   const surface=await page.evaluate(name=>debug.scene.getObjectByName('Mirror | '+name)?.visible,name==='Rearview'?'Interior':name)
   console.log('Mirror',name,surface);assert(surface)
  }
 }
 await view(-.54,.085,'Rearview')
 await view(.82,-.15,'Driver')
 await view(-1.15,-.13,'Passenger')
 await key('KeyB');await key('Minus');await key('BracketLeft');await tick(1)
 assert.equal(await get('Tape1'),0);assert(Math.abs(await get('Volume')-.6)<.01)
 assert(Math.abs(await get('Tuning')-.63)<.01)
 await key('Digit2');await tick(1);assert.equal(await get('Tape2'),1)
 await key('Digit3');await tick(2);assert.equal(await get('Tape2'),0);assert.equal(await get('Tape3'),1)
 await view(-.68,-.65,'Radio')
 await key('KeyT');await tick(1);assert.equal(await get('Tape3'),0)
 await key('KeyB')
 await key('KeyL');await tick(.52);await view(-.39,-.53,'Dome')
 await page.setViewportSize({width:824,height:418});await page.waitForTimeout(330);await tick(.1);await tick()
 await shoot('Narrow')
 await key('KeyX');const outside=await tick(2);console.log('outside',outside);assert(!outside[1]);assert.equal(outside[2],3.62)
 assert(!errors.length);console.log('FILES',Object.fromEntries(loads))
 for (const f of ['finish.js','seat.js','rig.js','Cinematic.glb','controller.js','idle.wav','radio_static.wav','night-drive.mp3','dead-air.mp3','side-b.mp3','mirrors.js'])assert.equal(loads.get(f),200,f)
 console.log('PASSED')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
