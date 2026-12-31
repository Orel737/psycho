const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
// Run from the repository root with three@0.143.0 on NODE_PATH.
global.THREE=require('three')
global.self=global
global.createImageBitmap=async()=>({width:1,height:1})
const pathUtils=require('node:path')
require(pathUtils.resolve(pathUtils.dirname(require.resolve('three')),'../examples/js/loaders/GLTFLoader.js'))
const {Wraith,PresenceMotion}=vm.runInNewContext(fs.readFileSync('assets_data/investigation/motion.js','utf8')+'\n;({Wraith,PresenceMotion})',{THREE})
const read=p=>fs.readFileSync(p)
const path=process.argv[2]||'assets_data/characters/wraith_ashen.glb'
const raw=read(path)
const spec=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)))
for(const name of ['Pallor','Talons']){
 const m=spec.materials.find(m=>m.name===name)
 assert.ok(m.normalTexture && m.pbrMetallicRoughness.baseColorTexture && m.pbrMetallicRoughness.metallicRoughnessTexture, name)
}
const expressions=spec.meshes.filter(m=>m.extras?.targetNames?.includes('Scream'))
assert.equal(expressions.length,2)
for(const m of expressions)assert.ok(m.extras.targetNames.includes('JawArc'),m.name)
const locks=spec.meshes.flatMap(m=>m.primitives).find(p=>spec.materials[p.material].name==='Sodden hair')
assert.ok(Number.isInteger(locks.attributes.TEXCOORD_0),'physical radius for subpixel wisps')
const gauge=spec.accessors[locks.attributes.TEXCOORD_0]
assert.equal(gauge.count,spec.accessors[locks.attributes.POSITION].count)
const parse=buffer=>new THREE.GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),'')
async function run(){
 const g=await parse(raw), tested=[]
 const model=g.scene,skin=model.getObjectByProperty('isSkinnedMesh',true)
 const joints=skin.skeleton.bones.filter(b=>/Hair|Hem/.test(b.name))
 console.log(path,skin.skeleton.bones.length,joints.length)
 assert.equal(joints.length,12)
 for(const clip of g.animations){
  for(const bone of joints)assert.ok(clip.tracks.some(t=>t.name===bone.name+'.quaternion'),clip.name+' '+bone.name)
 }
 // Hold the bind pose fixed to measure the response to external motion
 // independently of the changing attachment points in a run cycle.
 const root=new THREE.Group()
 root.add(model)
 for(const fps of [20,30,60,144,240]){
  const layer=Wraith.inertia(skin.skeleton),dt=1/fps
  root.position.set(0,0,0)
  let peak=0,prevSample,rolling=0,turnLimit=0
  for(let i=0;i<fps*6;i++){
   const t=i/fps
   layer.restore()
   if(prevSample) for(let j=0;j<joints.length;j++)assert.ok(prevSample[j].equals(joints[j].quaternion))
   const base=joints.map(b=>b.quaternion.clone())
   root.position.z=Math.min(t,1)*2.5
   root.rotation.y=3+Math.max(0,Math.min(1,t-2))*1.2
   if(root.rotation.y>Math.PI)root.rotation.y-=2*Math.PI
   if(t>=3.5)root.position.x=Math.min(1,t-3.5)*2.9
   if(t>=4.2)root.position.z+=6
   layer.apply(root,dt,t*1000)
   const delta=Math.max(...joints.map((b,j)=>b.quaternion.clone().normalize().angleTo(base[j].clone().normalize())))
   assert.ok(Number.isFinite(delta)&&delta<.50)
   if(t<1)peak=Math.max(peak,delta)
   if(t>2&&t<3)turnLimit=Math.max(turnLimit,delta)
   if(t>=4.2&&t<4.2+dt*.999)assert.ok(delta<1e-6,'jump with stale offset')
   if(Math.abs(t-4.4)<dt*.51){
    layer.reset()
    assert.ok(joints.every((b,j)=>b.quaternion.equals(base[j])))
   }
   if(t>5.94)assert.ok(delta<.0001,'did not settle')
   if(t>=.70&&t<.9)rolling=Math.max(rolling,delta)
   prevSample=base
  }
  layer.reset()
  console.log(fps,'max rotation (radians)',peak.toFixed(4),'steady',rolling.toFixed(4),'turn',turnLimit.toFixed(4))
  assert.ok(peak>.06&&rolling>.05&&turnLimit>.01)
  tested.push([peak,rolling,turnLimit])
 }
 for(let j=0;j<3;j++)assert.ok(Math.max(...tested.map(v=>v[j]))-Math.min(...tested.map(v=>v[j]))<.003)
 console.log('fps stability, turn, translation, teleport, restore, settling and hidden reset passed')

 // Test the actual deformed vertices, with a fixed group transform, both in
 // the directed shot and after the mansion library replaces body tracks.
 root.position.set(0,0,0)
 root.rotation.set(0,0,0)
 const load=THREE.GLTFLoader.prototype.loadAsync
 try{
  THREE.GLTFLoader.prototype.loadAsync=url=>parse(read(url))
  await PresenceMotion.bind(g)
 }finally{THREE.GLTFLoader.prototype.loadAsync=load}
 assert.ok(g.animations.some(c=>c.name==='Stalk'))
 const hunt=g.animations.find(c=>c.name==='HuntRun')
 const fingers=hunt.tracks.filter(t=>/Hand\w+\d\.quaternion$/.test(t.name))
 assert.equal(fingers.length,20)
 assert.ok(fingers.every(t=>t.times[t.times.length-1]<=hunt.duration+.00001))
 const meshes=[]
 model.traverse(o=>{if(o.isSkinnedMesh&&/hair|rag/i.test(o.name))meshes.push(o)})
 assert.equal(meshes.length,2)
 const samples=meshes.map(m=>Array.from({length:Math.ceil(m.geometry.attributes.position.count/23)},
   (_,i)=>({index:23*i,base:new THREE.Vector3()})))
 const vertex=(m,i,v)=>m.boneTransform(i,v.fromBufferAttribute(m.geometry.attributes.position,i))
 const probe=new THREE.Vector3(),mixer=new THREE.AnimationMixer(model)
 for(const name of ['FoyerLeftPeek','HuntRun','Stalk']){
  const clip=g.animations.find(c=>c.name===name)
  const action=mixer.clipAction(clip).reset().play()
  const peaks=[0,0],layer=Wraith.inertia(skin.skeleton)
  for(let i=0;i<Math.ceil(60*clip.duration);i++){
   layer.restore()
   mixer.setTime(i/60)
   root.updateMatrixWorld(true)
   meshes.forEach((m,j)=>{for(const s of samples[j])vertex(m,s.index,s.base)})
   layer.apply(root,1/60,i*1000/60)
   root.updateMatrixWorld(true)
   meshes.forEach((m,j)=>{
    for(const s of samples[j]){
     const d=s.base.distanceTo(vertex(m,s.index,probe))
     assert.ok(Number.isFinite(d)&&d<.30)
     peaks[j]=Math.max(peaks[j],d)
    }
   })
  }
  console.log(name,meshes.map((m,j)=>m.name+' '+(100*peaks[j]).toFixed(1)+'cm').join(', '))
  assert.ok(peaks.every(d=>d>.01),name+' should move the actual hair and garment surfaces')
  layer.reset()
  action.stop()
 }
}
run().catch(err=>{console.error(err);process.exitCode=1})
