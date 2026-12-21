// Run with Node 22.12+ using node tools/check_drive_physics.cjs
'use strict'
const assert = require('node:assert/strict')
const { vehicle, route, START, FORK, STOP, pits, roadHeight, poolLevel, pitRadius } = require('../assets_data/investigation/expedition/impala-1967/handling.js')
for(const [d,x,w,l,depth] of pits){
  if(depth>=0)continue
  const level=poolLevel([d,x,w,l,depth])
  if(!Number.isFinite(level))continue
  assert(roadHeight(d,route(d)+x)<level,'puddle must cover the floor at '+d)
}
const [P, R, N, D] = [0, 1, 2, 3]

function controls(fps) {
  const run = (s, seconds, gas, brake, axis = 0, gear = D) => {
    for (let i = 0; i < fps * seconds; i++) s.drive(1 / fps, gas, brake, axis, gear)
  }
  const car = vehicle()
  run(car, 1, 1, 0, 0, P)
  run(car, 1, 1, 0, 0, N)
  assert.equal(car.d, START, 'P and N must not drive the wheels')
  run(car, 2, 1, 0)
  assert(car.speed > 5 && car.d < START - 5 && car.pitch > 0, 'accelerate and lift the nose')
  const speed = car.speed
  run(car, .5, 0, 0)
  assert(car.speed < speed && car.speed > speed * .8, 'coast with the throttle released')
  run(car, .5, 0, 1)
  assert(car.speed < speed * .5 && car.pitch < 0 && car.brake === 1, 'brake and dip the nose')
  run(car, 2, 0, 1)
  assert(car.speed === 0, 'braking must not engage reverse')
  const stopped = car.d
  run(car, 1, 1, 0, 0, R)
  assert(car.speed < -1 && car.d > stopped + 1, 'reverse')
  run(car, 1, 0, 1, 0, R)
  assert(car.speed === 0, 'stop in reverse')

  for (const axis of [-1, 1]) {
    const s = vehicle()
    s.assist = false
    run(s, 2, 1, 0)
    const yaw = s.yaw
    run(s, .5, 1, 0, axis)
    assert(s.steer * axis > .4 && (s.yaw - yaw) * axis > .1, 'turn in the requested direction')
    assert(s.roll * axis < 0, 'body rolls out of the turn')
    run(s, .5, 0, 0)
    assert(Math.abs(s.steer) < .05, 'steering returns to centre')
  }
}

// Hold W without steering from the highway to the camera handoff at STOP.
function assistedRun(fps) {
  const s = vehicle(), dt = 1 / fps
  let splashes=0
  let frames = 0, peak = 0, deviation = 0, travel = 0, lift = 0
  let asphalt = 0, gravel = 0, forkFrame = 0, maxBrake = 0
  assert.equal(s.assist, true)
  while (s.d > STOP && frames < 60 * fps) {
    const { d, speed, gas, brake } = s
    s.drive(dt, 1, 0, 0, D)
    for(const hit of s.sprays){
      assert(pits.some(p=>poolLevel(p)===hit.y && pitRadius(p,hit.z,hit.x-route(hit.z))<.85),
        'spray should originate inside a wet pothole')
      assert(hit.depth>.005 && Math.abs(hit.speed)>1.4)
      splashes++
    }
    const at = `${fps} fps, ${s.d.toFixed(2)} m from camp`
    assert(s.d < d && speed - s.speed < 6 * dt, `stall or impact at ${at}`)
    assert(!s.shoulder, `false shoulder warning at ${at}`)
    assert(s.gas * s.brake === 0, `simultaneous automatic throttle and brake at ${at}`)
    if (frames) assert(Math.max(Math.abs(s.gas - gas), Math.abs(s.brake - brake)) < 3 * dt,
      `abrupt pedal change at ${at}`)
    frames++
    peak = Math.max(peak, s.speed)
    maxBrake = Math.max(maxBrake, s.brake)
    deviation = Math.max(deviation, Math.abs(s.x - route(s.d)))
    travel = Math.max(travel, Math.max(...s.contacts) - Math.min(...s.contacts))
    lift = Math.max(lift, Math.abs(s.lift))
    if (s.d > FORK) {
      asphalt += s.shock
      forkFrame = frames
    } else {
      assert(s.speed <= 16, `too fast on gravel at ${at}`)
      gravel += s.shock
    }
  }
  assert(splashes>12,'expected multiple tyre splashes on the way to camp')
  assert(s.d <= STOP && deviation < 1.25, 'reach the handoff while following the road')
  assert(peak > 20 && maxBrake > .1, 'reach highway speed and brake before the exit')
  assert(s.contacts.length === 4 && travel > .05 && lift > .01, 'suspension follows uneven ground')
  assert(gravel / (frames - forkFrame) > 2 * asphalt / forkFrame, 'rougher ride on gravel')
  console.log(`${fps} fps   ${(frames / fps).toFixed(3)} s   max deviation ${deviation.toFixed(3)} m`)
  return frames / fps
}

const times = [20, 30, 60, 90, 120, 144, 240].map(fps => {
  controls(fps)
  return assistedRun(fps)
})
assert(Math.max(...times) - Math.min(...times) < .1, 'route time varies with frame rate')
console.log('PASSED Impala driving physics')
