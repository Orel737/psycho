// Run from the repo root with Chrome, playwright-core and three@0.143.0.
// Route only local files. Instrument the in-memory page, keeping playtest controls out of normal matches.
const fs=require('fs'),P=require('path'),{chromium}=require('playwright-core'),assert=require('assert')
const T=P.resolve(P.dirname(require.resolve('three')),'..')+'/', html=fs.readFileSync('index.html','utf8').replace("  setupTitleMenu();","  setupTitleMenu();window.debug={rig:FirstPersonRigSystem,kit,spawnPlacedCameraMesh,equipToolFromVan,checkLookInteract,mainLoop,worldState,canStandAt,rebuildViewmodel,services,getRoomAt,scene,renderer,camera,net,match,local,ScareDirector,audio,field,haunt};").replaceAll("requestAnimationFrame(mainLoop);","")
;(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']})
try{
const page=await browser.newPage({viewport:{width:700,height:450},hasTouch:true})
page.setDefaultTimeout(40000)
let errors=[],missing=[]
await page.route('**/*',async r=>{
 let u=new URL(r.request().url()), p=decodeURIComponent(u.pathname)
 if(p==='/')return r.fulfill({contentType:'text/html',body:html})
 if(p.endsWith('/haunt.js'))return r.fulfill({contentType:'application/javascript',body:fs.readFileSync('assets_data/investigation/haunt.js','utf8').replace("return {begin,end,tick","return {setTime:v=>{time=v;pause=v+50;quietEnd=0},getStage:()=>stage,bedspots,getActor:()=>actor,pathClear,ahead,bedData,observer:observers,major,teamProgress,director,bedroom,hurt,react,rest,quiet,rawTime:()=>time,setStory:n=>stage.story=n,stop,spawn,play,effects,choose,stage,footsteps,doorPeek,getEvent:()=>event,returnView:()=>stage.props?.hand,begin,end,tick")})
 if(u.hostname==='scene.local'){
 let f=P.resolve('.'+p)
 if(f.startsWith(process.cwd()+P.sep)&&fs.existsSync(f))return r.fulfill({path:f})
 missing.push(p);return r.fulfill({status:404,body:'missing'})}
 if(p.includes('/three@0.143.0/'))return r.fulfill({path:T+p.split('three@0.143.0/')[1]})
 if(p.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body:''})
 return r.abort()})
page.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.stack)})
await page.goto('http://scene.local/',{waitUntil:'load'})
await page.waitForFunction(()=>window.__NET&&document.querySelector('#menu-time').textContent)
await page.evaluate(()=>Promise.all(Array.from(__MOD.cache.values())))

page.on('console',m=>{if(!m.text().includes('Failed to load')&&(m.type()==='error'||m.type()==='log'||m.text().includes('THREE.PropertyBinding')))console.log(m.type(),m.text().slice(0,220))})
const ride=process.argv.includes('--bike')?'bike':'car'
await page.evaluate(ride=>{
 document.getElementById('graphics-select').value='fast';document.getElementById('graphics-select').onchange({target:{value:'fast'}})
 document.querySelector('[data-avatar="woman"]').click()
 document.querySelector('[data-ride="'+ride+'"]').click()
 document.getElementById('btn-solo').click()
 debug.field.offer.story=0
 document.getElementById('case-accept').click()
},ride)
await page.evaluate(async()=>{await Promise.all([...__MOD.cache.values()]);await debug.ScareDirector.prepare()})
await page.waitForFunction(()=>!!debug.haunt.getActor()&&!!debug.haunt.getStage().props&&debug.rig.glbHandsLoaded)
if(ride==='car')await page.waitForFunction(()=>debug.services.impala.ready)
await page.waitForTimeout(360)

const checks=await page.evaluate(async ride=>{
const {match:m,local:l,worldState:w,camera:c,scene,net,field:f,haunt:h,renderer:r,mainLoop,ScareDirector:d,services:a}=debug
const imgs={},v=(...args)=>new THREE.Vector3(...args),assert=(val,msg)=>{if(!val)throw Error(msg)}
const step=(n=1)=>{for(let i=0;i<n;i++)h.tick(.05,performance.now(),0)}
w.breaker.on=true;for(const [id,rl] of w.roomLights)rl.on=true
let now=performance.now()
function frame(name,x,y,z,yaw,pitch){
 Object.assign(l,{x,z,floorY:y,y:y+1.65,yaw,pitch,flashOn:false,crouch:false})
 m.activityTimer=120;m.huntCooldown=200
 mainLoop(now+=45)
 if(name)imgs[name]=r.domElement.toDataURL('image/jpeg',.9)
}
frame(null,0,0,11.2,0,0)
const intro=a.expedition.establishingShot()
frame(null,0,0,10,0,.1)

const st=h.getStage(),actor=h.getActor(),go=(x,y,z,yaw=0,pitch=0)=>{
 Object.assign(l,{x,z,y:y+1.62,floorY:y,yaw,pitch,crouch:false,cctvOpen:false,alive:true})
 Object.assign(m.players.get(net.myId),{x,y,z,yaw,alive:true})
 c.position.set(x,l.y,z);c.rotation.set(pitch,yaw,0,'YXZ')
}
const result=[]
function ok(t,msg){if(!t)throw Error(msg);result.push(msg)}
const shot=n=>{r.render(scene,c);imgs[n]=true}

await a.kit.loadVoices()
ok([...debug.audio.samples.keys()].filter(k=>k.startsWith('master/')).length===18,"18 spatial tracks"); ok([...debug.audio.samples.keys()].filter(k=>k.startsWith('impact/')).length===3,"3 impact cues"); console.log('ready',a.kit.ready('sleep'),!!st.props,'clips',Object.keys(w.ghostEntity.actions||{}))
go(0,0,11.2);h.stop();m.huntActive=m.ghostVisible=false
for(let i=0;i<70;i++)h.tick(1,i*1e3,0)
ok(st.inside===0&&st.teamTime===0,'time outside')
go(-1.76,0,-1.1);for(let i=0;i<32;i++)h.tick(1,i*1e3,0)
go(-5.63,0,-.88);for(let i=0;i<24;i++)h.tick(1,i*1e3,0)
ok(!h.getEvent()&&!h.major()&&st.oddity&&st.rooms.size>1,'soft opening')
for(let i=0;i<6;i++)h.tick(1,i*1e3,0)
ok(h.observer()&&!h.major(),'watchers only');h.stop()
const b=h.bedspots[0]
const lamp=new THREE.HemisphereLight(0xccddec,0x786959,.58);scene.add(lamp)
const orig=Math.random
st.encounter=true;st.inside=st.teamTime=200
const reset=()=>{h.stop();h.setTime(210);st.lastPeak='';st.encounter=true;st.inside=200}
reset();go(-1.89,0,-1.3)
ok(h.major(),'peak opened')
for(const attempt of ['fade','rush']){
 reset();let target
 for(const pos of [[-1.89,0,-1.23],[-1.66,0,-1.76],[-.8,3.25,-6.88],[1.89,3.25,-3.25],[-1.85,0,-6.6],[0,0,-1,-1.57]]){
   go(...pos);target=h.ahead();if(target&&Math.abs(target.x-l.x)<.25)break
 }
 console.log('path',JSON.stringify([target,l.x,l.z]),!!target&&h.pathClear(target));h.spawn('stand',target,7)
 try{Math.random=()=>attempt==='fade'?.55:.05
 for(let i=0;i<38;i++){h.play(.05,false)
 let e=h.getEvent();if(e?.stride){ if(!e.run||!Number.isFinite(e.stride.fraction))throw Error("bad curve");if([15,18,20].includes(i))shot("stride"+i) } if(e?.cried&&!imgs.rushNow)shot('rushNow')
 if(i===14)console.log('phase',attempt,e?.outcome,e?.gaze,e?.react)
 }
 }finally{Math.random=orig}
 ok(!h.getEvent()&&actor.root.visible===false,'ended '+attempt)
 if(attempt==='rush')ok(!h.major()&&imgs.stride15&&imgs.rushNow,'cooldown after rush')
}
reset()
go(5.95,3.25,-2.55,-1.571,-.69);let room=a.getRoomAt(l.x,l.z,l.floorY)
st.bedDone=false;h.setStory('sleep')
ok(h.bedroom(room)&&h.locked(),'sleep entry')
let asleep=0
for(let i=0;i<112;i++){h.play(.05,false);if(document.body.classList.contains('night-sleep'))asleep++}
ok(asleep===60&&!h.locked()&&a.hands().visible,'three seconds and release '+asleep)
reset()
go(5.8,3.25,-2.55,-1.571,-.57); h.spawn('bed',v(b.x,3.25,b.z),22,h.bedData(b))
for(let i=0;i<99;i++)h.play(.05,false)
ok(h.getEvent()&&!h.getEvent().strike&&!st.props.hand.visible,'wait for choice')
l.crouch=true;l.y=4.16;c.position.y=4.16
for(let i=0;i<83;i++){
 h.play(.05,false)
 if(i===51){ok(actor.root.visible&&!h.getEvent()?.cried,'crawl precedes burst');shot('crawlNow')}
 if(h.getEvent()?.cried&&!imgs.burstNow)shot('burstNow')
}
ok(!h.getEvent()&&!!imgs.burstNow,'bed lunge')
reset();go(-1.66,0,-1.76);h.spawn('face',v(-1.66,0,-2.36),.95,{strike:.14})
for(let i=0;i<4;i++)h.play(.05,false)
ok(actor.root.visible&&h.getEvent()?.cried,'face and sting in sync')
for(let i=0;i<11;i++)h.play(.05,false)
ok(!h.getEvent()&&a.hands().visible,'release after face')
reset();go(5.95,3.25,-2.55,-1.571,-.62);h.spawn('sleep',v(b.x,3.25,b.z),6,{...h.bedData(b),eye:c.position.clone(),pitch:l.pitch,from:l.yaw})
for(let i=0;i<40;i++)h.play(.05,false)
m.huntActive=true;h.tick(.03,0,0)
ok(!h.locked()&&!document.body.classList.contains('night-sleep')&&!actor.root.visible,'hunt preemption')
m.huntActive=false;reset()
h.hurt(true);ok(st.wounded,'injury');go(2.17,0,10);h.tick(.04,0,0)
ok(st.wounded,'heal requires interaction')
const car=ride==='car',bootZ=car?13.53:12.02
const btn=id=>document.getElementById('cargo-'+id)
const advanceLid=()=>{
 for(let i=0;i<20;i++){a.impala.update(.1,{},{x:0,y:0});a.cargo.update(.1)}
}
function openBoot(){
 go(5.65,0,bootZ,0,-.46)
 debug.checkLookInteract()
 ok(a.target()?.interactType==='cargo','aim at '+ride+' equipment')
 a.triggerInteract();advanceLid()
 ok(a.cargo.active&&scene.getObjectByName('Equipment tray')?.visible,'open equipment tray')
 if(car)ok(a.impala.value('Trunk')>.99,'raised boot lid')
}
a.cargo.open()
ok(!a.cargo.active,'no remote inventory')
openBoot()
const first=btn('name').textContent
btn('next').click()
ok(btn('name').textContent!==first,'next tool')
btn('prev').click()
ok(btn('name').textContent===first,'previous tool')
btn('heal').click()
ok(!st.wounded,'medkit')
if(car){
 btn('secret').click();advanceLid()
 ok(a.impala.value('FalseFloor')>.99&&!scene.getObjectByName('Equipment tray').visible,'hidden compartment')
}
btn('close').click();advanceLid()
ok(!a.cargo.active&&(!car||!a.impala.value('Trunk')&&!a.impala.value('FalseFloor')),'close equipment storage')
reset();go(0,0,-1);h.spawn('stand',v(0,0,-2),5);m.ghostVisible=true;h.tick(.05,0,0)
ok(!h.getEvent()&&!actor.root.visible,'one ghost')
ok(!h.spawn('clone',v(),5)&&!h.spawn('extra',v(),5),'no doppelgangers')
ok(!w.refreshCamp&&!w.colliders.some(o=>o.kind==='van'&&o.active),'no tent or van colliders')
ok(debug.canStandAt(0,7.7,0)&&debug.canStandAt(-5.32,10.4,0)&&debug.canStandAt(5.65,bootZ,0),'yard and boot walkable')
reset();m.ghostVisible=false

h.stop()
for(const [i,bed] of h.bedspots.entries()){
  h.stop();h.setTime(260);st.inside=40;st.story='bed';st.bedDone=false;st.encounter=false
  const {x,z,dx,dz}=bed
  // The master closet door crosses the bed's axis. Approach from the
  // aisle at the same 1.68 m distance and keep the camera aimed at the bed.
  const [ax,az]=bed.room==='master_bed'?[.6,-.8]:[dx,dz]
  go(x+ax*1.68,3.25,z+az*1.68,Math.atan2(ax,az),-.57)
  const currentRoom=debug.getRoomAt(l.x,l.z,l.floorY)
  ok(currentRoom.id===bed.room&&debug.canStandAt(l.x,l.z,l.floorY),'clear bed approach '+bed.room)
  h.director(.05,false,currentRoom)
  ok(h.getEvent()?.mode==='bed','first bedroom '+bed.room)
  for(let j=0;j<66;j++)h.play(.05,false)
  const hand=st.props.hand.getObjectByName('Fingers')
  ok(st.props.hand.visible&&hand.morphTargetInfluences.some(x=>x>0),'animated fingers '+i)
  h.stop()
  ok(st.props.root.visible&&!st.props.hand.visible,'ball left behind '+i)
}
const {rig}=debug
for(const id of ['emf','spiritBox','thermometer','uv','camera','book','cctv','crucifix','smudge','salt','detector']){
  l.belt[0]={toolId:id,active:true};l.slotIdx=0;debug.rebuildViewmodel()
  rig.mixer.update(.57);rig.syncGlbHands();rig.rigRoot.updateMatrixWorld(true)
  for(const arm of Object.values(rig.armSides)){
    const mesh=arm.model.getObjectByProperty('isSkinnedMesh',true)
    assert(mesh.visible&&arm.model.visible&&mesh.skeleton.bones.length===18,'missing hand '+id)
    assert(mesh.skeleton.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)),'bad pose '+id)
  }
}
ok(true,'11 equipment grips')
const switchTo=id=>{
 l.belt[0]={toolId:id,active:true};l.slotIdx=0;debug.rebuildViewmodel()
 rig.mixer.update(.58);rig.syncGlbHands()
}
switchTo('thermometer')
const meter=rig.toolObjects.thermometer
const initial=meter.position.clone(),rotation=meter.quaternion.clone()
l.thermoScanTimer=1
for(let j=0;j<30;j++)rig.update(1/60,now+j*16,1)
ok(meter.position.distanceTo(initial)<.0001&&meter.quaternion.angleTo(rotation)<.0001&&rig.scanLift>.9,'probe stays in palm during scan')
l.thermoScanTimer=0
for(const id of ['cctv','book']){
 switchTo(id)
 const point=()=>{
   // These simulated turns run without a render. Three r143's worldToLocal
   // reads the last matrixWorld, whereas getWorldPosition updates its branch.
   const tool=rig.toolObjects[id]
   tool.updateWorldMatrix(true,false)
   return tool.worldToLocal(rig.bones.wristL.getWorldPosition(v()))
 }
 const start=point()
 let drift=0
 for(let j=0;j<96;j++){
   l.yaw=.91*Math.sin(j*.22);l.pitch=.73*Math.cos(j*.23)
   rig.update(1/60,now+j*16,1)
   drift=Math.max(drift,point().distanceTo(start))
 }
 ok(drift<.008,id+' supporting hand during turns '+Math.round(1000*drift)+' mm')
}
switchTo('detector')
for(const side of ['L','R']){
 const mesh=rig.armSides[side].skinMesh,weights=mesh.geometry.attributes.skinWeight
 assert(weights.count>5000,'skin refinement')
 for(let i=0;i<weights.count;i++){
   const total=weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)
   assert(Math.abs(total-1)<.0001,'skin weight sum')
 }
}
ok(true,'normalized skin weights')
const tripod=rig.toolObjects.cctv.userData
tripod.folded.geometry.computeBoundingBox()
ok(tripod.folded.visible&&!tripod.original.visible&&tripod.folded.geometry.boundingBox.max.y-tripod.folded.geometry.boundingBox.min.y>.86,'full length carry')
const grass=scene.getObjectByName('Bent meadow grass'),loc=new THREE.Matrix4()
ok(grass?.count>3000,'yard foliage')
// The path ends in the yard. Grass beyond its far edge now covers the old campsite.
const walk=new THREE.Box3().setFromObject(scene.getObjectByName('Yard_Walkway_Concrete'))
for(let i=0;i<grass.count;i++){
  grass.getMatrixAt(i,loc)
  const x=loc.elements[12],z=loc.elements[14]
  assert(!(x>walk.min.x&&x<walk.max.x&&z>walk.min.z&&z<walk.max.z),'walkway blocked at '+x+','+z)
  for(const [cx,cz] of [[-5.12,-18.35],[-7.76,-18.79],[-5.21,-20.95]])assert(Math.hypot(cx-x,cz-z)>.74,'cache obscured')
}
ok(true,'clear yard and locket sites')

const exp=a.expedition
ok(intro&&!exp.establishingShot(),'arrival and movement skip')
ok(exp.avatar==='woman'&&exp.ride===ride&&a.mirrors.hunter.female,'selection and rig')
ok(!!scene.getObjectByName('expedition_'+ride)&&!__MOD.cache.has(car?'ex_bike':'ex_car'),'only chosen transport')
const remote=new a.TeammateAvatar('test','Co-op')
const snapshot={x:1,z:0,y:0,alive:true,yaw:0,pitch:0,avatar:'woman',toolId:'emf'}
remote.updateFromState(snapshot,.05,0)
await Promise.resolve();remote.updateFromState(snapshot,.05,0)
ok(remote.rig?.female&&remote.rig.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)),'remote rig')
remote.dispose()
const placed=debug.spawnPlacedCameraMesh('test',0,0,-1,.4,.1)
await Promise.all([...__MOD.cache.values()])
ok(placed.headPivot.children.some(o=>o.visible&&o.geometry?.attributes.position.count>2000),'cinema head on pivot')
const aim=(x,z,tx,ty,tz)=>{
 go(x,0,z,Math.atan2(x-tx,z-tz),Math.atan2(ty-1.62,Math.hypot(tx-x,tz-z)))
 scene.updateMatrixWorld(true);debug.checkLookInteract()
 return a.target()?.action
}
go(0,0,10)
exp.interact('box');ok(!exp.pack().box,'no remote loot')
const paintings=w.glbProps.filter(o=>['fadedFrontierPainting','ex_portrait'].includes(o.userData.asset))
const clue=paintings.findIndex(o=>o.userData.asset==='ex_portrait')
h.apply({kind:'fall',index:clue})
ok(!paintings[clue].userData.loose&&paintings[clue].rotation.z>.1,'case portrait remains accessible')
ok(aim(-4,-3.4,-4,1.66,-4.94)==='portrait','portrait ray')
a.triggerInteract()
ok(exp.pack().portrait,'portrait clue')
l.belt[0]={toolId:'emf',active:true};openBoot()
const stock=w.vanSupply.detector
for(let i=0;i<Object.keys(a.tools).length&&btn('name').textContent!==a.tools.detector.fullName;i++)btn('next').click()
btn('slots').firstElementChild.click();btn('equip').click()
ok(l.belt[0].toolId==='detector'&&w.vanSupply.detector===stock-1,'detector taken from stock')
btn('return').click()
ok(!l.belt[0].toolId&&w.vanSupply.detector===stock,'detector returned')
btn('equip').click();btn('close').click();advanceLid()
const slot=a.getActiveSlot()
m.players.get(net.myId).toolId=slot.toolId
exp.power(slot)
ok(!slot.active&&slot.toolId==='detector','no power without cell')
ok(aim(5.82,-11.7,5.82,.14,-13.05)==='box','workshop ray')
a.triggerInteract()
ok(exp.pack().box,'box opened')
for(let i=0;i<15;i++)exp.tick(.05)
ok(scene.getObjectByName('hinge').rotation.x<-1.62,'open lid')
ok(aim(5.82,-11.7,5.98,.171,-13.012)==='cell','cell ray')
a.triggerInteract();exp.power(slot)
ok(exp.pack().powered&&slot.active,'detector running')
const sites=[[-5.12,-18.35],[-7.76,-18.79],[-5.21,-20.95]]
for(const [x,z] of sites)ok(debug.canStandAt(x,z,0)&&debug.canStandAt(x,z+1.12,0),'clear approach '+x)
const [sx,sz]=sites[Number(f.offer.num)%3]
go(sx,0,sz+1.12);exp.tick(.05)
ok(debug.canStandAt(sx,sz+1.12,0)&&aim(sx,sz+1.12,sx,.012,sz)==='dig','detector identifies the ground')
a.triggerInteract()
ok(!exp.pack().dug,'cannot dig without spade')
// Keep the powered detector while picking up the shovel in another slot.
const shovel=w.worldItems.find(item=>item.toolId==='spade')
l.slotIdx=(l.slotIdx+1)%l.belt.length;debug.rebuildViewmodel()
const handle=shovel.mesh.localToWorld(v(0,.65,0))
aim(-4.35,-15.7,handle.x,handle.y,handle.z)
ok(a.target()?.itemId===shovel.id,'yard spade ray')
a.triggerInteract()
ok(l.belt.some(item=>item.toolId==='spade'),'spade collected')
l.slotIdx=l.belt.indexOf(slot);debug.rebuildViewmodel()
m.players.get(net.myId).toolId=slot.toolId
go(sx,0,sz+1.12);exp.tick(.05)
ok(aim(sx,sz+1.12,sx,.012,sz)==='dig','detector after spade')
a.triggerInteract()
ok(exp.pack().dug,'dig exposes grave')
// The locket now rests on the ribcage, offset from the centre of the grave.
const pendant=exp.targets().find(o=>o.userData.action==='locket'&&o.isGroup)
ok(pendant&&aim(sx,sz+1.12,...pendant.position.toArray())==='locket','pendant ray')
a.triggerInteract()
ok(f.checks.relic&&f.checks.name&&f.identity()===m.ghostName&&exp.pack().locket,'shared identity and reward')
ok(!exp.advance('locket',m.players.get(net.myId),f.pack()),'no duplicate reward')
ok(f.pack().survey.locket&&f.offer.jobs.includes('relic'),'shared case and contract')
const cash=f.profile.cash
const solved={correct:true,anyAlive:true,ghostName:m.ghostName,actualName:m.ghostType.name,ghostRoom:'Дом',actualEvidences:'',guessedName:m.ghostType.name}
f.payout(solved)
const paid=f.profile.cash
f.payout(solved)
ok(paid>=cash+210&&paid===f.profile.cash,'contract payout once')

return result
},ride)
if(errors.length||missing.length)throw Error(JSON.stringify({errors,missing}))
console.log(checks.length+' checks passed',checks)
}finally {await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
