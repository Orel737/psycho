// Run with three@0.143.0 on NODE_PATH. No WebGL context, network or audio device required.
'use strict'
const assert = require('node:assert/strict')
const vm = require('node:vm')
const {readFileSync} = require('node:fs')
const source = ['motion','horror_director'].map(name=>
  readFileSync(require.resolve('../assets_data/investigation/'+name+'.js'), 'utf8')).join('\n')
const THREE = {...require('three'), GLTFLoader: class {
  load(url, done) {
    assert.equal(url,'./assets_data/characters/wraith_ashen.glb?v=5')
    const scene=new THREE.Group()
    const skin=new THREE.SkinnedMesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial())
    const anchor=new THREE.Bone(), hair=new THREE.Bone(),hem=new THREE.Bone()
    hair.name='mixamorigHairFrontL1'
    hem.name='mixamorigHemBackR'
    anchor.name='mixamorigHead'
    anchor.add(hair,hem)
    skin.add(anchor)
    skin.bind(new THREE.Skeleton([anchor,hair,hem]))
    scene.add(skin)
    for(const name of ['jaw','teeth']) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial())
      mesh.name=name
      mesh.morphTargetDictionary={Scream:0,JawArc:1}
      mesh.morphTargetInfluences=[0,0]
      scene.add(mesh)
    }
    done({scene, animations:['FoyerLeftPeek','KnockBurstIn'].map(n=>new THREE.AnimationClip(n,5,[]))})
  }
}}

function fixture(fps, foyer=false) {
  const window = {}
  vm.runInNewContext(source,{THREE,window,document:{getElementById:()=>null}})
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72,16/9)
  const local = {alive:true, floorY:0, pitch:0, sanity:100, x:foyer?-1.2:0, z:foyer?-2.35:-8}
  const door = {open:true, angle:1.32, collider:{active:false}, axis:foyer?'x':'z',
    pos:foyer?new THREE.Vector3(-2.6,1.2,-2.5):new THREE.Vector3(0,1.2,-10)}
  const banishLight = new THREE.PointLight(0xffffff,0)
  scene.add(banishLight)
  const match = {started:true}, sounds = [], flags = {}, taps = []
  let elapsed=0
  const dir = window.createHorrorDirector({
    THREE,scene,camera,local,match,worldState:{doors:[door],banishLight},
    getRoomAt:()=>({inside:true}), isSegmentBlocked:()=>flags.wall, canStandAt:()=>!flags.obstacle,
    suspended:()=>flags.pause, scareVolume:()=>flags.mute?0:1,
    audio:{playSample:(name,opts)=>{
      if(name==='talonTick')taps.push({time:elapsed,opts})
      sounds.push(name)
    }}
  })
  const look = (yaw,seconds) => {
    local.yaw=yaw
    for(let i=0;i<Math.round(fps*seconds);i++){
      if(dir.activeKind==='foyerLeftPeek')elapsed+=1/fps
      dir.tick(1/fps)
    }
    return dir.activeKind
  }
  const clear = () => {
    assert.equal(dir.activeKind,null)
    assert.ok(!window.__GHOST_ARBITER)
    assert.deepEqual(scene.children,[banishLight])
  }
  if (!foyer) look(Math.PI,16.3)
  return {look,clear,dir,scene,flags,local,door,match,sounds,taps}
}

for (const fps of [20,60,144]) {
  const a = fixture(fps)
  const turn = () => {a.look(0,.5); a.look(Math.PI,.7); return a.look(0,.1)}
  assert.equal(turn(),'thresholdReturn')
  assert.deepEqual(a.sounds,['ghostSteps'])
  assert.equal(a.scene.children.filter(c=>c.isPointLight).length,1)
  a.look(0,1.5)
  a.clear()
  assert.equal(a.local.sanity,100)
  assert.equal(a.sounds.filter(s=>s==='scareHit').length,1)
  a.look(Math.PI,32)
  assert.equal(turn(),null,'one return per visit')
  a.dir.resetPeek()
  a.look(Math.PI,16.3)
  a.flags.mute=true
  const prev=a.sounds.length
  assert.equal(turn(),'thresholdReturn')
  a.look(0,.4)
  a.match.huntActive=true
  a.look(0,.1)
  a.clear()
  assert.equal(a.sounds.length,prev)

  for(const reason of ['ignored','no focus','brief turn','wall','obstacle','closed','hunt','pause','floor']) {
    const b = fixture(fps)
    b.look(0,reason==='no focus'?.15:.5)
    b.look(Math.PI,reason==='ignored'?5:reason==='brief turn'?.2:.7)
    b.flags[reason]=true
    if(reason==='closed') b.door.open=false
    if(reason==='hunt') b.match.huntActive=true
    if(reason==='floor') b.local.floorY=3.25
    assert.equal(b.look(0,.45),null,reason)
    assert.ok(!b.sounds.includes('scareHit'),reason)
    b.clear()
  }

  // The original global scare forced a locked or off-screen door open.
  // Both opening gestures and walking away must remain the player's choice.
  for(const test of ['open','ignore','front','closet','lock','wall','turn','blocked','shut again']){
    const b=fixture(fps), d=b.door
    Object.assign(d,{open:false,angle:0,targetAngle:0,isFront:test==='front',isCloset:test==='closet',locked:test==='lock'})
    d.collider.active=true
    b.flags.wall=test==='wall'
    b.look(0,1.6)
    assert.equal(d.targetAngle,0)
    if(['front','closet','lock','wall'].includes(test)){
      assert.equal(b.sounds.length,0,test)
      continue
    }
    assert.deepEqual(b.sounds,['doorKnock','doorKnock'])
    if(test==='ignore') b.look(Math.PI,5)
    d.open=true
    d.collider.active=false
    d.targetAngle=1.48
    d.angle=.62
    assert.equal(b.look(0,.22),null)
    d.angle=1.3
    b.flags.obstacle=test==='blocked'
    const kind=b.look(0,.16)
    if(test==='ignore'||test==='blocked'){
      assert.equal(kind,null,test)
      continue
    }
    assert.equal(kind,'doorKnockSlam')
    const ghost=b.scene.getObjectByName('HorrorDirGhost')
    assert.equal(ghost.visible,false,'a beat of empty space before the hit')
    if(test==='shut again') d.open=false
    b.look(test==='turn'?Math.PI:0,.25)
    assert.equal(b.sounds.includes('scareHit'),test==='open',test)
    if(test==='open')assert.equal(ghost.visible,true)
    b.look(0,1.4)
    b.clear()
  }

  const f=fixture(fps,true)
  assert.equal(f.look(Math.PI/2,.8),null,'railing obscures the doorway')
  f.local.x=-1.35
  assert.equal(f.look(Math.PI/2,.8),'foyerLeftPeek')
  const panels=['mixamorigHairFrontL1','mixamorigHemBackR'].map(n=>f.scene.getObjectByName(n))
  const mouth=['jaw','teeth'].map(n=>f.scene.getObjectByName(n).morphTargetInfluences)
  for(const shape of mouth) assert.equal(shape[0],0)
  // Start the measurement at the sound cue. The look above already
  // advances part of the clip, by a different amount at each frame rate.
  for(let i=0;i<4*fps&&!f.sounds.includes('ghostScream');i++) f.look(Math.PI/2,1/fps)
  assert.ok(f.sounds.includes('ghostScream'))
  f.look(Math.PI/2,.1)
  for (const p of panels)assert.ok(p.quaternion.angleTo(new THREE.Quaternion())>.01,'inertia on lunge')
  for(const shape of mouth) assert.equal(shape[0],1)
  f.look(Math.PI/2,.75)
  assert.ok(mouth[0][0]>0 && mouth[0][0]<1)
  for(const [open,arc] of mouth)assert.equal(arc,4*open*(1-open))
  assert.equal(mouth[0][0],mouth[1][0])
  f.look(Math.PI/2,1.5)
  for (const p of panels)assert.ok(p.quaternion.equals(new THREE.Quaternion()),'inertia cleared')
  for(const shape of mouth) assert.equal(shape[0],0)
  f.clear()
  assert.equal(f.dir.focusAtDoor(),null)
  assert.equal(f.taps.length,8)
  for(const [i,frame] of [10,12,14,17,76,78,81,84].entries()){
    const {time,opts}=f.taps[i]
    assert.ok(time+1e-6>=(frame-1)/24 && time<(frame-1)/24+1/fps+1e-6)
    assert.ok(opts.useStart && opts.fadeIn<=.002)
    if(i>=4)assert.ok(opts.vol<f.taps[i-4].opts.vol)
  }
  const taps=Array(4).fill('talonTick')
  assert.deepEqual(f.sounds,['nailScrape',...taps,'deathBreath','ghostGrowl',...taps,'ghostScream','scareHit','doorCreak'])
  console.log(fps+' Hz: foyer, second look, cancellation, sound, cooldown and cleanup passed')
}
