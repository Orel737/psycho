// Unified Free Graphics & Physics Upgrades for "Призрак" (three@0.143.0)
// Items covered: #3 CSM, #6 three-mesh-bvh, #7 ?perf=1 HUD, #9 Rapier, #11 SpringBone
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  const PERF_ENABLED = params.get('perf') === '1';

  const state = {
    THREE: null,
    scene: null,
    renderer: null,
    camera: null,
    ultraPipeline: null,
    local: null,
    worldState: null,
    getRoomAt: null,
    bvhActive: false,
    csmUniforms: { uTime: { value: 0 }, uRain: { value: 1.0 } },
    rapier: null,
    rapierWorld: null,
    rapierReady: false,
    rapierLoading: false,
    rapierAccum: 0,
    staticBodies: [],
    syncedColliderCount: 0,
    rigidBodies: [], // { mesh, body, collider, halfExtents, yOffset, pushable, radius, floorY, vx, vz, lastSoundAt, prevSpeed }
    prevPlayerX: null,
    prevPlayerZ: null,
    audioCtx: null,
    chairAudioReady: false,
    lightProbe: null,
    probeTargetSH: null,
    probeCurrentSH: null,
    probeLastRoom: '',
    springManager: null,
    springCount: 0,
    perfEl: null,
    perfFrames: 0,
    perfAccMs: 0,
    perfLast: performance.now(),
    perfFps: 0,
    perfFrameMs: 0,
    quality: 'ultra',
    csmMaterials: 0,
  };

  // --- ITEM 6: three-mesh-bvh global raycaster acceleration ---
  function initBVH(THREE) {
    if (state.bvhActive || !window.MeshBVHLib) return false;
    try {
      const lib = window.MeshBVHLib;
      if (lib.computeBoundsTree && lib.disposeBoundsTree && lib.acceleratedRaycast) {
        THREE.BufferGeometry.prototype.computeBoundsTree = lib.computeBoundsTree;
        THREE.BufferGeometry.prototype.disposeBoundsTree = lib.disposeBoundsTree;
        THREE.Mesh.prototype.raycast = lib.acceleratedRaycast;
        state.bvhActive = true;
        return true;
      }
    } catch (e) {
      console.warn('BVH init:', e);
    }
    return false;
  }

  function buildBVHForObject(root, minTris = 600) {
    if (!state.bvhActive || !root || !root.traverse) return 0;
    let built = 0;
    root.traverse(obj => {
      if (!obj.isMesh || !obj.geometry || obj.geometry.boundsTree) return;
      if (obj.isInstancedMesh || obj.isSkinnedMesh) return;
      const g = obj.geometry;
      const pos = g.attributes && g.attributes.position;
      if (!pos) return;
      const tris = g.index ? g.index.count / 3 : pos.count / 3;
      if (tris >= minTris && typeof g.computeBoundsTree === 'function') {
        try {
          g.computeBoundsTree({ lazyGeneration: true });
          built++;
        } catch (_) {}
      }
    });
    return built;
  }

  // --- ITEM 3: three-custom-shader-material (CSM) helpers ---
  function getCSMConstructor() {
    if (!window.CSM) return null;
    return window.CSM.default || window.CSM.CustomShaderMaterial || window.CSM;
  }

  function createWetPuddleMaterial(THREE, baseProps = {}) {
    const CSMClass = getCSMConstructor();
    const uTime = state.csmUniforms.uTime;
    const uRain = state.csmUniforms.uRain;
    if (typeof CSMClass === 'function') {
      try {
        const mat = new CSMClass({
          baseMaterial: THREE.MeshPhysicalMaterial,
          color: baseProps.color != null ? baseProps.color : 0x10161d,
          roughness: baseProps.roughness != null ? baseProps.roughness : 0.08,
          metalness: baseProps.metalness != null ? baseProps.metalness : 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          transparent: baseProps.transparent != null ? baseProps.transparent : true,
          opacity: baseProps.opacity != null ? baseProps.opacity : 0.52,
          depthWrite: false,
          uniforms: {
            uRainTime: uTime,
            uRainStrength: uRain,
          },
          vertexShader: /* glsl */ `
            varying vec3 vCsmWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vCsmWorldPos = wp.xyz;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uRainTime;
            uniform float uRainStrength;
            varying vec3 vCsmWorldPos;
            float csmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            void main() {
              vec2 cell = floor(vCsmWorldPos.xz * 2.2);
              vec2 f = fract(vCsmWorldPos.xz * 2.2) - 0.5;
              float phase = fract(uRainTime * 0.85 + csmHash(cell));
              float d = length(f);
              float ring = smoothstep(0.06, 0.0, abs(d - phase * 0.44)) * (1.0 - phase) * uRainStrength;
              float dampNoise = 0.72 + 0.28 * sin(vCsmWorldPos.x * 1.3 + sin(vCsmWorldPos.z * 0.7));
              csm_Roughness = clamp(0.05 + (1.0 - dampNoise) * 0.14 - ring * 0.04, 0.02, 0.26);
              csm_DiffuseColor.rgb += vec3(0.14, 0.18, 0.24) * ring * 0.45;
              csm_DiffuseColor.a *= clamp(0.65 + ring * 0.35, 0.0, 0.92);
            }
          `,
        });
        state.csmMaterials++;
        return mat;
      } catch (e) {
        console.warn('CSM wet puddle fallback:', e);
      }
    }
    return new THREE.MeshStandardMaterial({
      color: baseProps.color != null ? baseProps.color : 0x10161d,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
  }

  function applyFoliageWindCSM(THREE, sourceMat, strength = 0.045) {
    const CSMClass = getCSMConstructor();
    if (typeof CSMClass !== 'function' || !sourceMat) return sourceMat;
    try {
      const mat = new CSMClass({
        baseMaterial: THREE.MeshStandardMaterial,
        map: sourceMat.map || null,
        normalMap: sourceMat.normalMap || null,
        roughnessMap: sourceMat.roughnessMap || null,
        color: sourceMat.color ? sourceMat.color.clone() : new THREE.Color(0xffffff),
        roughness: sourceMat.roughness != null ? sourceMat.roughness : 0.9,
        metalness: sourceMat.metalness != null ? sourceMat.metalness : 0.0,
        alphaTest: sourceMat.alphaTest || 0,
        side: sourceMat.side,
        uniforms: {
          uWindTime: state.csmUniforms.uTime,
          uWindAmp: { value: strength },
        },
        vertexShader: /* glsl */ `
          uniform float uWindTime;
          uniform float uWindAmp;
          void main() {
            float swayMask = clamp(position.y, 0.0, 2.5);
            float w = sin(uWindTime * 1.9 + position.x * 2.1 + position.z * 1.7) * uWindAmp * swayMask;
            csm_Position.x += w;
            csm_Position.z += w * 0.6;
          }
        `,
      });
      state.csmMaterials++;
      return mat;
    } catch (e) {
      return sourceMat;
    }
  }

  function applyDampWallCSM(THREE, sourceMat) {
    const CSMClass = getCSMConstructor();
    if (typeof CSMClass !== 'function' || !sourceMat) return sourceMat;
    try {
      const mat = new CSMClass({
        baseMaterial: THREE.MeshStandardMaterial,
        map: sourceMat.map || null,
        normalMap: sourceMat.normalMap || null,
        roughnessMap: sourceMat.roughnessMap || null,
        color: sourceMat.color ? sourceMat.color.clone() : new THREE.Color(0xffffff),
        roughness: sourceMat.roughness != null ? sourceMat.roughness : 0.88,
        metalness: sourceMat.metalness != null ? sourceMat.metalness : 0.0,
        side: sourceMat.side,
        vertexShader: /* glsl */ `
          varying float vWallWorldY;
          void main() {
            vWallWorldY = (modelMatrix * vec4(position, 1.0)).y;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vWallWorldY;
          void main() {
            float wetBase = 1.0 - smoothstep(0.0, 1.35, vWallWorldY);
            csm_DiffuseColor.rgb *= mix(1.0, 0.68, wetBase);
            csm_Roughness = mix(csm_Roughness, 0.24, wetBase * 0.85);
          }
        `,
      });
      state.csmMaterials++;
      return mat;
    } catch (e) {
      return sourceMat;
    }
  }

  function applyQuality(q) { state.quality = q; }

  // --- ITEM 7: Lightweight ?perf=1 diagnostics HUD ---
  function initPerfHUD() {
    if (!PERF_ENABLED || state.perfEl) return;
    const el = document.createElement('div');
    el.id = 'perf-hud';
    el.style.cssText = 'position:fixed;top:10px;left:10px;z-index:99999;padding:8px 11px;border-radius:8px;background:rgba(7,10,16,.84);border:1px solid rgba(122,226,184,.35);color:#dff8ec;font:11px/1.45 ui-monospace,Consolas,monospace;pointer-events:none;white-space:pre;backdrop-filter:blur(6px)';
    el.textContent = 'PERF init...';
    document.body.appendChild(el);
    state.perfEl = el;
    state.renderer.info.autoReset = false;
  }

  function updatePerfHUD(dtMs) {
    if (!state.perfEl || !state.renderer) return;
    state.perfFrames++;
    state.perfAccMs += dtMs;
    const now = performance.now();
    if (now - state.perfLast < 400) return;
    state.perfFps = Math.round((state.perfFrames * 1000) / Math.max(1, now - state.perfLast));
    state.perfFrameMs = (state.perfAccMs / Math.max(1, state.perfFrames)).toFixed(1);
    state.perfFrames = 0;
    state.perfAccMs = 0;
    state.perfLast = now;
    const info = state.renderer.info;
    const heap = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(0) + ' MB' : 'n/a';
    const up = state.ultraPipeline;
    const flags = [
      up && up.usePP ? 'PP' : '',
      up && up.ppN8AO && up.ppN8AO.enabled ? 'N8AO' : '',
      up && up.ppEffects && up.ppEffects.ssr ? 'SSR' : '',
      up && up.ppEffects && up.ppEffects.motionBlur ? 'MB' : '',
      state.csmMaterials ? 'CSM:' + state.csmMaterials : '',
      state.bvhActive ? 'BVH' : '',
      state.rapierReady ? 'Rapier:' + state.rigidBodies.length : '',
      state.springCount ? 'SB:' + state.springCount : '',
    ].filter(Boolean).join(' ');
    state.perfEl.textContent =
      `FPS: ${state.perfFps} (${state.perfFrameMs} ms) | Preset: ${state.quality}\n` +
      `Calls: ${info.render.calls} | Tris: ${info.render.triangles}\n` +
      `Geom: ${info.memory.geometries} | Tex: ${info.memory.textures} | Heap: ${heap}\n` +
      `Stack: ${flags}\n` +
      `Spector.js: Chrome DevTools Extension`;
  }

  // --- Procedural Web Audio wood scrape & impact sound for movable chairs ---
  function playChairSound(kind = 'scrape', intensity = 0.5) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!state.audioCtx) state.audioCtx = new AC();
      const ctx = state.audioCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const vol = Math.min(0.28, Math.max(0.03, intensity * 0.22));
      if (kind === 'thud') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(140 + Math.random() * 45, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
        g.gain.setValueAtTime(vol * 1.1, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.17);
      } else {
        const dur = 0.18 + Math.random() * 0.10;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(340 + Math.random() * 140, now);
        flt.Q.setValueAtTime(3.2, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol * 0.75, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(flt).connect(g).connect(ctx.destination);
        src.start(now);
      }
    } catch (_) {}
  }

  // Sync mansion walls, tables, counters & furniture colliders into Rapier so chairs hit tables/walls!
  function syncStaticColliders(force = false) {
    if (!state.rapierReady || !state.rapierWorld || !state.worldState) return;
    const cols = state.worldState.colliders || [];
    if (!force && cols.length === state.syncedColliderCount) return;
    const R = state.rapier;
    // Remove previous synced static boxes
    for (const sb of state.staticBodies) {
      try { state.rapierWorld.removeRigidBody(sb); } catch (_) {}
    }
    state.staticBodies = [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.active === false) continue;
      if (c.minX == null || c.maxX == null || c.minZ == null || c.maxZ == null) continue;
      const hx = Math.max(0.03, (c.maxX - c.minX) * 0.5);
      const hz = Math.max(0.03, (c.maxZ - c.minZ) * 0.5);
      const minY = c.minY != null ? c.minY : (c.floorY != null ? c.floorY : 0);
      const maxY = c.maxY != null ? c.maxY : (minY + 2.4);
      const hy = Math.max(0.06, (maxY - minY) * 0.5);
      if (hx > 30 || hz > 30) continue; // skip outer boundary planes if huge
      const cx = (c.minX + c.maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      try {
        const rb = state.rapierWorld.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
        state.rapierWorld.createCollider(
          R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.75).setRestitution(0.10),
          rb
        );
        state.staticBodies.push(rb);
      } catch (_) {}
    }
    state.syncedColliderCount = cols.length;
  }

  // --- ITEM 9: Rapier3D Rigid-Body Physics (fixed 1/60s, Sleeping, CCD) ---
  async function initRapier() {
    if (state.rapierReady || state.rapierLoading) return;
    state.rapierLoading = true;
    try {
      const RAPIER = await import('./rapier/rapier.mjs');
      if (RAPIER && typeof RAPIER.init === 'function') {
        await RAPIER.init();
      }
      const gravity = { x: 0.0, y: -9.81, z: 0.0 };
      const world = new RAPIER.World(gravity);
      // Mansion F1 ground plane, F2 floor slab, and Van HQ raised deck
      const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.02, 0));
      world.createCollider(RAPIER.ColliderDesc.cuboid(80, 0.05, 80).setFriction(1.05).setRestitution(0.06), groundBody);
      const f2Body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 3.20, -7.5));
      world.createCollider(RAPIER.ColliderDesc.cuboid(10.0, 0.05, 6.6).setFriction(1.05).setRestitution(0.06), f2Body);
      const vanBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.09, 13.0));
      world.createCollider(RAPIER.ColliderDesc.cuboid(4.2, 0.05, 3.2).setFriction(1.05).setRestitution(0.06), vanBody);
      state.rapier = RAPIER;
      state.rapierWorld = world;
      state.rapierReady = true;
      syncStaticColliders(true);
      // Flush any queued dynamic props
      for (const item of state.rigidBodies) {
        if (!item.body) attachRapierBody(item);
      }
    } catch (e) {
      console.warn('Rapier lazy init skipped:', e);
    } finally {
      state.rapierLoading = false;
    }
  }

  function attachRapierBody(item) {
    if (!state.rapierReady || !item.mesh || item.body) return;
    const R = state.rapier;
    const p = item.mesh.position;
    const q = item.mesh.quaternion;
    const he = item.halfExtents || [0.24, 0.45, 0.24];
    const yOff = item.yOffset != null ? item.yOffset : he[1];
    item.yOffset = yOff;
    const rbDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y + yOff, p.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(item.linearDamping != null ? item.linearDamping : 3.2)
      .setAngularDamping(item.angularDamping != null ? item.angularDamping : 0.85)
      .setCanSleep(true)
      .setCcdEnabled(Boolean(item.ccd));
    const body = state.rapierWorld.createRigidBody(rbDesc);
    // Full 3D rotation unlocked so chairs realistically rock on their legs and tip over!
    const colDesc = R.ColliderDesc.cuboid(he[0], he[1], he[2])
      .setMass(item.mass || 6.2)
      .setRestitution(item.restitution != null ? item.restitution : 0.12)
      .setFriction(0.95);
    const collider = state.rapierWorld.createCollider(colDesc, body);
    if (item.startSleeping) body.sleep();
    item.body = body;
    item.collider = collider;
  }

  function registerDynamicProp(mesh, opts = {}) {
    if (!mesh) return null;
    const existing = state.rigidBodies.find(b => b.mesh === mesh);
    if (existing) return existing;
    const he = opts.halfExtents || [0.24, 0.45, 0.24];
    const item = {
      mesh,
      halfExtents: he,
      yOffset: opts.yOffset != null ? opts.yOffset : he[1],
      floorY: mesh.position.y,
      radius: opts.radius != null ? opts.radius : Math.max(he[0], he[2]) + 0.06,
      pushable: opts.pushable !== false,
      linearDamping: opts.linearDamping != null ? opts.linearDamping : 3.2,
      angularDamping: opts.angularDamping != null ? opts.angularDamping : 0.85,
      mass: opts.mass != null ? opts.mass : 6.2,
      restitution: opts.restitution != null ? opts.restitution : 0.12,
      ccd: opts.ccd !== false,
      startSleeping: opts.startSleeping !== false,
      vx: 0,
      vz: 0,
      prevSpeed: 0,
      lastSoundAt: 0,
      body: null,
      collider: null,
    };
    state.rigidBodies.push(item);
    if (state.rapierReady) attachRapierBody(item);
    return item;
  }

  function pushByPlayer(dt) {
    const loc = state.local;
    if (!loc || state.rigidBodies.length === 0) return;
    if (state.prevPlayerX == null || state.prevPlayerZ == null) {
      state.prevPlayerX = loc.x;
      state.prevPlayerZ = loc.z;
      return;
    }
    const pvx = Math.max(-5.0, Math.min(5.0, (loc.x - state.prevPlayerX) / Math.max(0.008, dt)));
    const pvz = Math.max(-5.0, Math.min(5.0, (loc.z - state.prevPlayerZ) / Math.max(0.008, dt)));
    state.prevPlayerX = loc.x;
    state.prevPlayerZ = loc.z;
    const pSpeed = Math.hypot(pvx, pvz);
    const pRad = 0.34;
    const nowMs = performance.now();

    for (const item of state.rigidBodies) {
      if (!item.pushable || !item.mesh) continue;
      if (Math.abs(item.mesh.position.y - (loc.floorY || 0)) > 1.25) continue;
      const dx = item.mesh.position.x - loc.x;
      const dz = item.mesh.position.z - loc.z;
      const dist = Math.hypot(dx, dz);
      const minD = pRad + item.radius;
      if (dist >= minD || dist < 0.001) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minD - dist;
      // Moving into the chair? Only push when walking toward it (feels heavy, not weightless ice!)
      const approach = (pvx * nx + pvz * nz);
      const effSpeed = Math.max(0.0, approach);
      const pushStrength = Math.min(2.6, effSpeed * 1.15 + overlap * 4.5);
      if (pushStrength < 0.08) continue;

      if (state.rapierReady && item.body) {
        item.body.wakeUp();
        const lv = item.body.linvel();
        const curSpd = Math.hypot(lv.x, lv.z);
        // Apply contact impulse scaled by mass & capped velocity so heavy wood never flies like a balloon
        if (curSpd < 1.85) {
          const j = pushStrength * Math.min(1.0, (1.85 - curSpd)) * item.mass * dt * 10.5;
          // Push near upper backrest -> realistic rocking and tipping over when shoved!
          const t = item.body.translation();
          const hitPoint = { x: t.x - nx * item.halfExtents[0] * 0.65, y: t.y + item.halfExtents[1] * 0.78, z: t.z - nz * item.halfExtents[2] * 0.65 };
          item.body.applyImpulseAtPoint({ x: nx * j, y: -j * 0.03, z: nz * j }, hitPoint, true);
        }
        // Subtle floor friction braking + scrape sound cooldown
        if (nowMs - item.lastSoundAt > 280 && curSpd > 0.14) {
          playChairSound('scrape', Math.min(1, curSpd * 0.8));
          item.lastSoundAt = nowMs;
        }
      } else {
        item.vx += nx * pushStrength * 0.35;
        item.vz += nz * pushStrength * 0.35;
        item.mesh.position.x += nx * overlap * 0.35;
        item.mesh.position.z += nz * overlap * 0.35;
        if (nowMs - item.lastSoundAt > 280) {
          playChairSound('scrape', Math.min(1, pushStrength * 0.4));
          item.lastSoundAt = nowMs;
        }
      }
    }

    // Damp kinematic fallback velocity & play thud on sharp deceleration (hitting table/wall)
    if (state.rapierReady) {
      for (const item of state.rigidBodies) {
        if (!item.body || item.body.isSleeping()) { item.prevSpeed = 0; continue; }
        const lv = item.body.linvel();
        const spd = Math.hypot(lv.x, lv.y, lv.z);
        if (item.prevSpeed - spd > 0.95 && nowMs - item.lastSoundAt > 220) {
          playChairSound('thud', Math.min(1, (item.prevSpeed - spd) * 0.45));
          item.lastSoundAt = nowMs;
        }
        item.prevSpeed = spd;
      }
    } else {
      const damp = Math.max(0, 1 - dt * 7.5);
      for (const item of state.rigidBodies) {
        if (!item.mesh || (Math.abs(item.vx) < 0.01 && Math.abs(item.vz) < 0.01)) continue;
        item.mesh.position.x += item.vx * dt;
        item.mesh.position.z += item.vz * dt;
        item.vx *= damp;
        item.vz *= damp;
      }
    }
  }

  function reset() {
    if (state.rapierReady && state.rapierWorld) {
      for (const item of state.rigidBodies) {
        if (item.body) {
          try { state.rapierWorld.removeRigidBody(item.body); } catch (_) {}
        }
      }
      for (const sb of state.staticBodies) {
        try { state.rapierWorld.removeRigidBody(sb); } catch (_) {}
      }
    }
    state.staticBodies = [];
    state.syncedColliderCount = 0;
    state.rigidBodies = [];
    state.prevPlayerX = null;
    state.prevPlayerZ = null;
  }

  // --- ROOM LIGHT PROBE GI (WebGL2 analog of Sponza LightProbeGrid via SH3!) ---
  function initLightProbe(THREE, scene) {
    if (state.lightProbe || typeof THREE.LightProbe !== 'function' || typeof THREE.SphericalHarmonics3 !== 'function') return;
    const lp = new THREE.LightProbe(undefined, 0.95);
    lp.name = 'RoomLightProbeGI';
    lp.userData.keepInScene = true; // Survive resetSceneForMap() across restarts!
    // Initialize 9 SH coefficients (0..8)
    for (let i = 0; i < 9; i++) lp.sh.coefficients[i].set(0, 0, 0);
    scene.add(lp);
    state.lightProbe = lp;
    state.probeTargetSH = new THREE.SphericalHarmonics3();
    state.probeCurrentSH = lp.sh;
  }

  function computeRoomProbeSH(targetSH) {
    const THREE = state.THREE;
    const c = targetSH.coefficients;
    for (let i = 0; i < 9; i++) c[i].set(0, 0, 0);

    const loc = state.local;
    const ws = state.worldState;
    const roomInfo = (loc && typeof state.getRoomAt === 'function')
      ? state.getRoomAt(loc.x, loc.z, loc.floorY || 0)
      : { id: 'yard', inside: false };
    const rid = roomInfo.id || 'yard';
    const breakerOn = !!(ws && ws.breaker && ws.breaker.on);
    const rl = (ws && ws.roomLights && ws.roomLights.get) ? ws.roomLights.get(rid) : null;
    const roomLit = breakerOn && rl && rl.on;

    // Count nearby lit candles for live warm bounce in dark rooms
    let candleGlow = 0;
    if (ws && ws.candles && loc) {
      for (let i = 0; i < ws.candles.length; i++) {
        const cd = ws.candles[i];
        if (!cd || !cd.lit || !cd.pos) continue;
        const d = Math.hypot(cd.pos.x - loc.x, cd.pos.z - loc.z);
        if (d < 6.5) candleGlow += (1 - d / 6.5) * 0.48;
      }
      candleGlow = Math.min(1.0, candleGlow);
    }

    // SH L0 (constant ambient hemisphere), L1.y (top sky/ceiling vs bottom floor bounce), L1.x/z subtle warm side wrap
    if (!roomInfo.inside) {
      // Exterior / yard: cool moonlit blue sky above, damp dark forest/earth below
      c[0].set(0.11, 0.16, 0.24);
      c[1].set(0.06, 0.10, 0.17); // +Y moonlight bounce
      c[2].set(0.01, 0.015, 0.02);
    } else if (roomLit && (rid === 'bath' || rid === 'kitchen')) {
      // Cool fluorescent/tile room bounce
      c[0].set(0.28, 0.32, 0.34);
      c[1].set(0.14, 0.17, 0.19);
      c[3].set(0.02, 0.02, 0.025);
    } else if (roomLit) {
      // Warm tungsten chandelier + aged walnut parquet + golden wallpaper GI bounce
      c[0].set(0.36, 0.26, 0.17);
      c[1].set(0.18, 0.13, 0.08); // warm ceiling down-bounce
      c[2].set(0.05, 0.03, 0.015);
      c[3].set(0.03, 0.018, 0.008);
    } else {
      // Dark unlit room: cool nocturnal window slate + subtle candle amber bounce
      c[0].set(0.06 + candleGlow * 0.28, 0.08 + candleGlow * 0.16, 0.13 + candleGlow * 0.05);
      c[1].set(0.035 + candleGlow * 0.10, 0.05 + candleGlow * 0.05, 0.085 + candleGlow * 0.01);
      c[2].set(candleGlow * 0.04, candleGlow * 0.02, 0.0);
    }
    // Keep a reference on THREE for debugging
    if (THREE && state.lightProbe) state.lightProbe.userData.room = rid;
  }

  function updateLightProbe(dt) {
    if (!state.lightProbe || !state.probeTargetSH) return;
    if (state.scene && !state.lightProbe.parent) state.scene.add(state.lightProbe);
    computeRoomProbeSH(state.probeTargetSH);
    const k = Math.min(1, dt * 3.5);
    const cur = state.probeCurrentSH.coefficients;
    const tgt = state.probeTargetSH.coefficients;
    for (let i = 0; i < 9; i++) {
      cur[i].lerp(tgt[i], k);
    }
  }

  function impulsePoltergeist(origin, radius = 4.2, force = 3.2) {
    if (!state.rapierReady || !origin) return 0;
    let hit = 0;
    for (const item of state.rigidBodies) {
      if (!item.body || !item.mesh) continue;
      const dx = item.mesh.position.x - origin.x;
      const dy = (item.mesh.position.y - origin.y) + 0.35;
      const dz = item.mesh.position.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius || dist < 0.001) continue;
      const k = (1 - dist / radius) * force;
      item.body.wakeUp();
      item.body.applyImpulse({ x: (dx / dist) * k, y: Math.abs(k) * 0.85, z: (dz / dist) * k }, true);
      item.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * k, y: (Math.random() - 0.5) * k, z: (Math.random() - 0.5) * k }, true);
      hit++;
    }
    return hit;
  }

  // --- ITEM 11: @pixiv/three-vrm-springbone (lightweight secondary motion) ---
  function initSpringBoneManager() {
    if (state.springManager || !window.VRMSpringBone) return false;
    const Manager = window.VRMSpringBone.VRMSpringBoneManager;
    if (typeof Manager !== 'function') return false;
    try {
      state.springManager = new Manager();
      return true;
    } catch (e) {
      console.warn('SpringBone manager init:', e);
      return false;
    }
  }

  function registerSpringJoint(bone, opts = {}) {
    if (!bone || !state.springManager || !window.VRMSpringBone) return false;
    const Joint = window.VRMSpringBone.VRMSpringBoneJoint;
    if (typeof Joint !== 'function') return false;
    try {
      const settings = {
        stiffness: opts.stiffness != null ? opts.stiffness : 0.75,
        dragForce: opts.dragForce != null ? opts.dragForce : 0.42,
        gravityPower: opts.gravityPower != null ? opts.gravityPower : 0.15,
        gravityDir: opts.gravityDir || new state.THREE.Vector3(0, -1, 0),
        hitRadius: opts.hitRadius != null ? opts.hitRadius : 0.04,
      };
      const child = bone.children && bone.children.length ? bone.children[0] : null;
      const joint = new Joint(bone, child, settings);
      state.springManager.addJoint(joint);
      state.springCount++;
      return true;
    } catch (_) {
      return false;
    }
  }

  function attachSpringBonesByPattern(rootObj, pattern = /skirt|robe|hem|cape|cloth|curtain|flap|tassel|pendulum|chain|ribbon|hair/i, opts = {}) {
    if (!rootObj || !state.springManager) return 0;
    let added = 0;
    rootObj.traverse(o => {
      if ((o.isBone || o.type === 'Bone') && pattern.test(o.name || '')) {
        if (registerSpringJoint(o, opts)) added++;
      }
    });
    if (added > 0 && typeof state.springManager.setInitState === 'function') {
      try { state.springManager.setInitState(); } catch (_) {}
    }
    return added;
  }

  // --- Lifecycle ---
  function init(ctx) {
    state.THREE = ctx.THREE;
    state.scene = ctx.scene;
    state.renderer = ctx.renderer;
    state.camera = ctx.camera;
    state.ultraPipeline = ctx.ultraPipeline || null;
    state.local = ctx.local || null;
    state.worldState = ctx.worldState || null;
    state.getRoomAt = ctx.getRoomAt || null;
    initBVH(ctx.THREE);
    initLightProbe(ctx.THREE, ctx.scene);
    initSpringBoneManager();
    initPerfHUD();
    // Defer Rapier WASM load until after first frames so startup stays instant
    setTimeout(() => { initRapier(); }, 1200);
  }

  function tick(dt, now) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    state.csmUniforms.uTime.value = (now || performance.now()) * 0.001;

    // Player bump-push for chairs & stools (works instantly, backed by Rapier once loaded!)
    pushByPlayer(clampedDt);

    // Smooth per-room LightProbe SH3 bounce GI (WebGL2 analog of Sponza LightProbeGrid)
    updateLightProbe(clampedDt);

    // Step Rapier at fixed 1/60s timestep & sync newly loaded mansion/table colliders
    if (state.rapierReady && state.rapierWorld) {
      syncStaticColliders(false);
    }
    if (state.rapierReady && state.rapierWorld && state.rigidBodies.length > 0) {
      state.rapierAccum = Math.min(0.1, state.rapierAccum + clampedDt);
      const STEP = 1 / 60;
      let steps = 0;
      while (state.rapierAccum >= STEP && steps < 4) {
        state.rapierWorld.step();
        state.rapierAccum -= STEP;
        steps++;
      }
      for (const item of state.rigidBodies) {
        if (!item.body || !item.mesh || item.body.isSleeping()) continue;
        const t = item.body.translation();
        const r = item.body.rotation();
        // Sync full 3D position + tilted quaternion cleanly (offset along rotated local up vector so feet stay on floor even when tipped!)
        const q = item.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        const upX = 2 * (q.x * q.y - q.w * q.z);
        const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
        const upZ = 2 * (q.y * q.z + q.w * q.x);
        item.mesh.position.set(
          t.x - upX * item.yOffset,
          Math.max(item.floorY, t.y - upY * item.yOffset),
          t.z - upZ * item.yOffset
        );
      }
    }

    // Update lightweight secondary spring bones
    if (state.springManager && state.springCount > 0) {
      try { state.springManager.update(clampedDt); } catch (_) {}
    }


  }

  window.GraphicsUpgrades = {
    init,
    tick,
    reset,
    applyQuality,
    buildBVHForObject,
    createWetPuddleMaterial,
    applyFoliageWindCSM,
    applyDampWallCSM,
    updatePerfHUD,
    initRapier,
    registerDynamicProp,
    impulsePoltergeist,
    registerSpringJoint,
    attachSpringBonesByPattern,
    get status() {
      return {
        bvh: state.bvhActive,
        csm: state.csmMaterials,
        reflectors: 0,
        lightProbe: !!state.lightProbe,
        probeRoom: state.lightProbe ? state.lightProbe.userData.room : null,
        rapier: state.rapierReady,
        staticColliders: state.staticBodies.length,
        rigidBodies: state.rigidBodies.length,
        springBones: state.springCount,
        perf: PERF_ENABLED,
      };
    },
  };
})();
