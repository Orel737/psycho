'use strict';
// Assets 22.12 — Interactive horror props, direct-on-parchment ghost writing,
// gramophone Santa Lucia haunt, music box scare, bathroom faucet valves + stream,
// closet peeking eye, gilded frame camera-zoom jumpscare, perimeter fence,
// wooden stair railings replacement, and ambient flying/perching ravens.
function createAssets2212(api) {
  const { THREE, scene, camera, local, match, worldState, audio, showToast,
          ModularArchLoader, isSegmentBlocked, getRoomAt } = api;

  const state = {
    gramophones: [],
    musicBoxes: [],
    faucets: [],
    gildedFrames: [],
    ravens: [],
    waterDrops: [],
    closetEye: null,
    frameScare: null,
    parchBaseImg: null,
    parchLoading: false,
    parchCallbacks: [],
    parchTexCache: { blank: null, written: null },
    gramoAudio: null,
    musicBoxAudio: null,
    faucetAudio: null,
    faucetCountOn: 0
  };

  function reset() {
    stopGramophoneAudio();
    stopMusicBoxAudio();
    stopFaucetAudio();
    state.gramophones = [];
    state.musicBoxes = [];
    state.faucets = [];
    state.gildedFrames = [];
    state.ravens = [];
    state.waterDrops = [];
    state.closetEye = null;
    state.frameScare = null;
    state.faucetCountOn = 0;
  }

  // ---------------------------------------------------------------------------
  // #1 ancient_parchment.glb — Direct-on-parchment CanvasTexture ghost writing
  // Zero floating white card: runes & bloody text are stamped straight into the
  // parchment's own baked top-down albedo UV map!
  // ---------------------------------------------------------------------------
  function buildParchmentCanvasTex(img, written) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    if (img) ctx.drawImage(img, 0, 0, 512, 512);
    else {
      ctx.fillStyle = '#c8b392';
      ctx.fillRect(0, 0, 512, 512);
    }
    if (written) {
      // Dark iron-gall / dried-blood ink embedded directly into the fibers
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      // Occult rune ring on left half of the crinkled sheet
      ctx.strokeStyle = 'rgba(72, 8, 8, 0.90)';
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(178, 256, 72, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(178, 256, 58, 0, Math.PI * 2); ctx.stroke();
      // Jagged pentagram / binding sigil
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(178, 190); ctx.lineTo(138, 308); ctx.lineTo(234, 232);
      ctx.lineTo(122, 232); ctx.lineTo(218, 308); ctx.closePath(); ctx.stroke();
      // Tiny scratched runes around outer circle
      ctx.font = 'bold 18px Georgia, serif';
      ctx.fillStyle = 'rgba(58, 5, 5, 0.88)';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const runes = ['ᚠ', 'ᚦ', 'ᚱ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᚾ', 'ᛇ'];
      runes.forEach((r, i) => {
        const a = (i / runes.length) * Math.PI * 2;
        ctx.fillText(r, 178 + Math.cos(a) * 86, 256 + Math.sin(a) * 86);
      });
      // Scrawled frantic handwriting on right side (following crease/wrinkle area!)
      ctx.textAlign = 'left';
      ctx.rotate(-0.045);
      ctx.fillStyle = 'rgba(48, 4, 4, 0.92)';
      ctx.font = 'italic bold 34px Georgia, serif';
      ctx.fillText('УХОДИ', 268, 185);
      ctx.font = 'italic bold 26px Georgia, serif';
      ctx.fillText('НЕ СПАСЁШЬСЯ', 252, 258, 200);
      ctx.font = 'italic bold 28px Georgia, serif';
      ctx.fillText('МЫ ЗДЕСЬ...', 262, 330, 195);
      // Ink splatters & smear drips
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = `rgba(60,6,6,${0.25 + Math.random() * 0.45})`;
        ctx.beginPath();
        ctx.arc(105 + Math.random() * 320, 120 + Math.random() * 270, 0.8 + Math.random() * 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.flipY = false; // glTF UV convention!
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function applyParchmentTexture(mesh, written) {
    if (!mesh) return;
    mesh.userData._parchWritten = !!written;
    const paint = () => {
      if (!state.parchTexCache.blank) state.parchTexCache.blank = buildParchmentCanvasTex(state.parchBaseImg, false);
      if (!state.parchTexCache.written) state.parchTexCache.written = buildParchmentCanvasTex(state.parchBaseImg, true);
      const tex = mesh.userData._parchWritten ? state.parchTexCache.written : state.parchTexCache.blank;
      mesh.traverse(ch => {
        if (!ch.isMesh) return;
        const m = ch.material = ch.material.clone();
        m.map = tex;
        m.roughness = 0.90;
        m.metalness = 0.0;
        m.side = THREE.DoubleSide;
        if (mesh.userData._parchWritten) {
          m.emissiveMap = tex;
          m.emissive.setHex(0x4a1a16);
          m.emissiveIntensity = 0.14;
        }
        m.needsUpdate = true;
      });
    };
    if (state.parchBaseImg) { paint(); return; }
    state.parchCallbacks.push(paint);
    if (!state.parchLoading) {
      state.parchLoading = true;
      const im = new Image();
      im.onload = () => {
        state.parchBaseImg = im;
        state.parchTexCache.blank = null;
        state.parchTexCache.written = null;
        const cbs = state.parchCallbacks.splice(0);
        cbs.forEach(fn => fn());
      };
      im.onerror = () => {
        state.parchLoading = false;
        const cbs = state.parchCallbacks.splice(0);
        cbs.forEach(fn => fn());
      };
      im.src = './assets_data/decor/parchment_albedo.jpg';
    }
  }

  // ---------------------------------------------------------------------------
  // Helper: create vintage grooved vinyl record texture ("SANTA LUCIA")
  // ---------------------------------------------------------------------------
  function makeVinylTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0e0e11'; ctx.fillRect(0, 0, 256, 256);
    for (let r = 46; r < 126; r += 2) {
      ctx.strokeStyle = r % 6 === 0 ? 'rgba(130,130,145,0.28)' : 'rgba(42,42,48,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke();
    }
    // Red & gold vintage center label
    ctx.fillStyle = '#6c1818';
    ctx.beginPath(); ctx.arc(128, 128, 42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d4af64'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(128, 128, 37, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f2deb0'; ctx.font = 'bold 9px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('SANTA LUCIA', 128, 108);
    ctx.font = '7px Georgia, serif'; ctx.fillText('1927 · 78 RPM', 128, 150);
    // Spindle hole
    ctx.fillStyle = '#050506';
    ctx.beginPath(); ctx.arc(128, 128, 5, 0, Math.PI * 2); ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  // ---------------------------------------------------------------------------
  // Audio Helpers — Web Audio Gramophone (Santa Lucia -> static + reverb + voice),
  // Music Box lullaby + sting, and Bathroom running water!
  // ---------------------------------------------------------------------------
  function stopGramophoneAudio() {
    if (!state.gramoAudio) return;
    try { state.gramoAudio.stop(); } catch (_) {}
    state.gramoAudio = null;
  }
  function stopMusicBoxAudio() {
    if (!state.musicBoxAudio) return;
    try { state.musicBoxAudio.stop(); } catch (_) {}
    state.musicBoxAudio = null;
  }
  function stopFaucetAudio() {
    if (!state.faucetAudio) return;
    try { state.faucetAudio.stop(); } catch (_) {}
    state.faucetAudio = null;
  }

  function makeNoiseBuffer(ctx, secs = 3.0) {
    const len = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.55 + last * 1.4;
    }
    return buf;
  }

  function startGramophoneAudio(pos, onPhase, onEnd) {
    stopGramophoneAudio();
    audio.init();
    const ctx = audio.ctx;
    if (!ctx) return;
    const master = audio.createSpatialEmitter ? audio.createSpatialEmitter(pos, { refDist: 1.5, maxDist: 18, reverb: 0.72, cleanupMs: 26000 }) : ctx.destination;
    const now = ctx.currentTime;
    const horn = ctx.createBiquadFilter();
    horn.type = 'bandpass'; horn.frequency.setValueAtTime(1180, now); horn.Q.setValueAtTime(1.65, now);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(2800, now);
    horn.connect(lp); lp.connect(master);

    const alive = { stopped: false, nodes: [], timers: [] };
    // Vinyl crackle & hiss
    const crackle = ctx.createBufferSource();
    crackle.buffer = makeNoiseBuffer(ctx, 4.0);
    crackle.loop = true;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.055, now);
    cg.gain.exponentialRampToValueAtTime(0.24, now + 11.0);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 19.5);
    const chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 1850;
    crackle.connect(chp); chp.connect(cg); cg.connect(master);
    crackle.start(now); alive.nodes.push(crackle);

    // Santa Lucia inspired slow waltz melody (notes in Hz, duration in beats ~0.46s)
    // E4 E4 A4 | A4 G4 F#4 | G4 F#4 E4 | F#4 E4 D#4 | E4 -> then slows & warps dissonantly!
    const melody = [
      [329.6, 1], [329.6, 1], [440.0, 2], [440.0, 1], [392.0, 1], [370.0, 1],
      [392.0, 2], [370.0, 1], [329.6, 2], [293.7, 1], [329.6, 3],
      [329.6, 1], [329.6, 1], [493.9, 2], [440.0, 1], [392.0, 1], [370.0, 1],
      [349.2, 2], [329.6, 1], [293.7, 2], [261.6, 1], [246.9, 3],
      // Distorted haunted descent into interference!
      [277.2, 1.4], [246.9, 1.6], [207.7, 2.2], [185.0, 3.0]
    ];
    let t = now + 0.12;
    melody.forEach(([freq, beats], idx) => {
      const decay = idx > 14;
      const warp = decay ? Math.max(0.58, 1 - (idx - 14) * 0.042) : (1 + Math.sin(idx * 1.1) * 0.008);
      const dur = beats * (decay ? 0.56 : 0.42);
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth'; osc2.type = 'triangle';
      const f0 = freq * warp;
      osc.frequency.setValueAtTime(f0, t);
      osc2.frequency.setValueAtTime(f0 * 2.005, t);
      if (decay) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(55, f0 * 0.72), t + dur);
        osc2.frequency.exponentialRampToValueAtTime(Math.max(110, f0 * 1.38), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(decay ? 0.13 : 0.16, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur + (decay ? 0.35 : 0.04));
      osc.connect(g); osc2.connect(g); g.connect(horn);
      osc.start(t); osc2.start(t);
      osc.stop(t + dur + 0.4); osc2.stop(t + dur + 0.4);
      alive.nodes.push(osc, osc2);
      t += dur;
    });

    // Morph horn filter into dark haunted cave & trigger ghostly whisper/voice + static interference!
    horn.frequency.setValueAtTime(1180, now + 7.5);
    horn.frequency.exponentialRampToValueAtTime(410, now + 15.5);
    lp.frequency.setValueAtTime(2800, now + 7.5);
    lp.frequency.exponentialRampToValueAtTime(980, now + 16.0);

    alive.timers.push(setTimeout(() => {
      if (alive.stopped) return;
      onPhase?.('distort');
      // Radio interference sweep + ghostly voice sample in heavy mansion reverb
      if (audio.playSample) {
        audio.playSample('womanCry', { sliceDur: 3.4, vol: 0.72, pitch: 0.62, fadeIn: 0.25, fadeOut: 0.7, dest: master });
        audio.playSample('breathEcho', { delay: 1.4, sliceDur: 2.6, vol: 0.58, pitch: 0.74, dest: master });
      }
      const stat = ctx.createBufferSource();
      stat.buffer = makeNoiseBuffer(ctx, 4.5);
      const sg = ctx.createGain();
      const sNow = ctx.currentTime;
      sg.gain.setValueAtTime(0.001, sNow);
      sg.gain.linearRampToValueAtTime(0.22, sNow + 0.8);
      sg.gain.exponentialRampToValueAtTime(0.001, sNow + 4.4);
      const sbp = ctx.createBiquadFilter();
      sbp.type = 'bandpass'; sbp.Q.value = 2.8;
      sbp.frequency.setValueAtTime(2100, sNow);
      sbp.frequency.exponentialRampToValueAtTime(460, sNow + 3.8);
      stat.connect(sbp); sbp.connect(sg); sg.connect(master);
      stat.start(sNow); alive.nodes.push(stat);
    }, 9200));

    alive.timers.push(setTimeout(() => {
      if (alive.stopped) return;
      stopGramophoneAudio();
      onEnd?.();
    }, 17800));

    alive.stop = () => {
      alive.stopped = true;
      alive.timers.forEach(clearTimeout);
      alive.nodes.forEach(n => { try { n.stop(); } catch (_) {} });
    };
    state.gramoAudio = alive;
  }

  function startMusicBoxAudio(pos, onEnd) {
    stopMusicBoxAudio();
    audio.init();
    const ctx = audio.ctx;
    if (!ctx) return;
    const master = audio.createSpatialEmitter ? audio.createSpatialEmitter(pos, { refDist: 1.4, maxDist: 18, reverb: 0.85, cleanupMs: 14000 }) : ctx.destination;
    const now = ctx.currentTime;
    const alive = { stopped: false, nodes: [], timers: [] };
    // Eerie minor lullaby tine sequence (detuning progressively!)
    const notes = [
      659.3, 784.0, 987.8, 784.0, 622.3, 740.0, 987.8, 740.0,
      659.3, 784.0, 1046.5, 987.8, 880.0, 784.0, 659.3, 622.3
    ];
    notes.forEach((f, i) => {
      const t = now + 0.08 + i * (0.34 + i * 0.012);
      const det = i > 7 ? 1 - (i - 7) * 0.014 : 1.0;
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine'; over.type = 'triangle';
      osc.frequency.setValueAtTime(f * det, t);
      over.frequency.setValueAtTime(f * det * 3.01, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);
      osc.connect(g);
      const og = ctx.createGain(); og.gain.value = 0.032;
      over.connect(og); og.connect(g);
      g.connect(master);
      osc.start(t); over.start(t);
      osc.stop(t + 1.2); over.stop(t + 1.2);
      alive.nodes.push(osc, over);
    });
    alive.timers.push(setTimeout(() => {
      if (alive.stopped) return;
      stopMusicBoxAudio();
      onEnd?.();
    }, 7600));
    alive.stop = () => {
      alive.stopped = true;
      alive.timers.forEach(clearTimeout);
      alive.nodes.forEach(n => { try { n.stop(); } catch (_) {} });
    };
    state.musicBoxAudio = alive;
  }

  function updateFaucetAudio(pos) {
    if (state.faucetCountOn <= 0) { stopFaucetAudio(); return; }
    if (state.faucetAudio) return;
    audio.init();
    const ctx = audio.ctx;
    if (!ctx) return;
    const master = audio.createSpatialEmitter ? audio.createSpatialEmitter(pos, { refDist: 1.0, maxDist: 12, reverb: 0.65, cleanupMs: 0 }) : ctx.destination;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, 3.0);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1480; bp.Q.value = 0.72;
    const g = ctx.createGain(); g.gain.value = 0.19;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start();
    state.faucetAudio = { stop: () => { try { src.stop(); } catch (_) {} } };
  }

  // ---------------------------------------------------------------------------
  // Register interactive world objects (#2, #4, #11, #21, #20, #22, #15)
  // ---------------------------------------------------------------------------
  function placeGramophone(x, y, z, yaw) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z); grp.rotation.y = yaw;
    scene.add(grp);
    const rec = { id: 'gramo_' + state.gramophones.length, grp, vinyl: null, playing: false, speed: 0, phase: 'idle', timer: 0 };
    grp.userData = { interactType: 'gramophone', propId: rec.id };
    ModularArchLoader.attach(grp, 'antiqueGramophone', {
      scale: 1.0, castShadow: false, receiveShadow: true,
      onAttach: inst => {
        inst.traverse(ch => { ch.userData = { interactType: 'gramophone', propId: rec.id }; });
        // Mount spinning vinyl record disc directly atop the platter
        const bb = new THREE.Box3().setFromObject(inst);
        const h = bb.max.y - bb.min.y;
        const w = bb.max.x - bb.min.x;
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(w * 0.255, w * 0.255, 0.005, 32),
          new THREE.MeshStandardMaterial({ map: makeVinylTexture(), roughness: 0.36, metalness: 0.22 })
        );
        // Platter sits at ~31% height from base (z=-0.191 vs [-0.5..0.5] in Blender)
        disc.position.set(0.014 * w, h * 0.312, -0.052 * w);
        disc.userData = { interactType: 'gramophone', propId: rec.id };
        grp.add(disc);
        rec.vinyl = disc;
      }
    });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.65, 0.46), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 0.32; hit.userData = { interactType: 'gramophone', propId: rec.id };
    grp.add(hit);
    state.gramophones.push(rec);
    return rec;
  }

  function placeMusicBox(x, y, z, yaw) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z); grp.rotation.y = yaw;
    scene.add(grp);
    const rec = { id: 'mbox_' + state.musicBoxes.length, grp, playing: false, light: null, mesh: null };
    grp.userData = { interactType: 'musicBox', propId: rec.id };
    const glow = new THREE.PointLight(0xffb47a, 0, 2.2, 2);
    glow.position.set(0, 0.14, 0); grp.add(glow); rec.light = glow;
    ModularArchLoader.attach(grp, 'antiqueMusicBox', {
      scale: 1.0, castShadow: false, receiveShadow: true,
      onAttach: inst => {
        rec.mesh = inst;
        inst.traverse(ch => { ch.userData = { interactType: 'musicBox', propId: rec.id }; });
      }
    });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 0.11; hit.userData = { interactType: 'musicBox', propId: rec.id };
    grp.add(hit);
    state.musicBoxes.push(rec);
    return rec;
  }

  function placeBathroomFaucet(x, y, z, yaw) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z); grp.rotation.y = yaw;
    scene.add(grp);
    const rec = { id: 'faucet_' + state.faucets.length, grp, on: false, valveL: null, valveR: null, stream: null, streamMat: null, spoutLocal: new THREE.Vector3(0, 0.02, 0.13) };
    grp.userData = { interactType: 'faucet', propId: rec.id };
    ModularArchLoader.attach(grp, 'mysteryModel22', {
      scale: 1.0, castShadow: false, receiveShadow: true,
      onAttach: inst => {
        inst.traverse(ch => {
          ch.userData = { interactType: 'faucet', propId: rec.id };
          if (ch.name === 'Valve_L') rec.valveL = ch;
          if (ch.name === 'Valve_R') rec.valveR = ch;
        });
        // The stream starts at the lip in tap-local space, even on the rotated upstairs sink.
        const basinY = y > 3 ? 3.978 : .757;
        rec.spoutLocal.set(0, .018, .151);
        const streamH = y + rec.spoutLocal.y - basinY;
        // Aquatiq 16-frame animated water flipbook (aq_Stream-downward-1 + aq_Splash-circular-1)
        const tl = new THREE.TextureLoader();
        const mkAtlasTex = (url) => {
          const tx = tl.load(url);
          tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
          tx.repeat.set(0.25, 0.25);
          tx.offset.set(0, 0.75);
          return tx;
        };
        const aqMask = mkAtlasTex('./assets_data/vfx/aquatiq_stream_mask.png');
        const aqNorm = mkAtlasTex('./assets_data/vfx/aquatiq_stream_norm.png');
        const aqSplash = mkAtlasTex('./assets_data/vfx/aquatiq_splash_mask.png');
        const sm = new THREE.MeshStandardMaterial({
          color: 0xc2ebff, alphaMap: aqMask, normalMap: aqNorm,
          normalScale: new THREE.Vector2(0.85, 0.85),
          emissive: 0x1b4560, emissiveIntensity: 0.32,
          transparent: true, opacity: 0.78, roughness: 0.08, metalness: 0.12,
          depthWrite: false, side: THREE.DoubleSide
        });
        const strm = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0145, streamH, 12, 6, true), sm);
        strm.position.copy(rec.spoutLocal);
        strm.position.y -= streamH * .5;
        strm.visible = false;
        strm.userData = { interactType: 'faucet', propId: rec.id };
        grp.add(strm);
        // Circular animated splash disc inside the sink basin right under the stream!
        const spMat = new THREE.MeshBasicMaterial({
          color: 0xdaf4ff, alphaMap: aqSplash, transparent: true, opacity: 0.62,
          depthWrite: false, blending: THREE.AdditiveBlending
        });
        const splash = new THREE.Mesh(new THREE.CircleGeometry(0.068, 16), spMat);
        splash.rotation.x = -Math.PI / 2;
        splash.position.set(rec.spoutLocal.x, rec.spoutLocal.y - streamH + 0.004, rec.spoutLocal.z);
        splash.visible = false;
        grp.add(splash);
        rec.stream = strm; rec.streamMat = sm;
        rec.splash = splash; rec.splashMat = spMat;
        rec.aqTex = { mask: aqMask, norm: aqNorm, splash: aqSplash };
      }
    });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.34), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.set(0, 0.10, 0.08); hit.userData = { interactType: 'faucet', propId: rec.id };
    grp.add(hit);
    state.faucets.push(rec);
    return rec;
  }

  function placeGildedFrame(x, y, z, yaw) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z); grp.rotation.y = yaw;
    scene.add(grp);
    // Ghost face plane tucked inside hollow gilded frame opening (fades in & lunges out!)
    const faceTex = api.makeCanvasTex ? api.makeCanvasTex(256, 256, c => {
      const gr = c.createRadialGradient(128, 122, 16, 128, 128, 124);
      gr.addColorStop(0, 'rgba(225,235,248,0.95)');
      gr.addColorStop(0.55, 'rgba(130,145,168,0.68)');
      gr.addColorStop(1, 'rgba(8,10,14,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
      // Hollow eye sockets
      c.fillStyle = 'rgba(5,7,10,0.98)';
      c.beginPath(); c.ellipse(90, 106, 21, 25, -0.1, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(166, 106, 21, 25, 0.1, 0, Math.PI * 2); c.fill();
      // Cold pinpoint pupils
      c.fillStyle = 'rgba(170,225,255,0.92)';
      c.beginPath(); c.arc(90, 106, 4.5, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(166, 106, 4.5, 0, Math.PI * 2); c.fill();
      // Screaming hollow mouth
      c.fillStyle = 'rgba(6,5,8,0.98)';
      c.beginPath(); c.ellipse(128, 178, 24, 38, 0, 0, Math.PI * 2); c.fill();
    }) : null;
    const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.56), faceMat);
    faceMesh.position.set(0, 0, 0.012);
    grp.add(faceMesh);
    const faceLight = new THREE.PointLight(0x9ac8ff, 0, 3.0, 2);
    faceLight.position.set(0, 0.05, 0.35);
    grp.add(faceLight);

    const rec = { id: 'frame_' + state.gildedFrames.length, grp, faceMesh, faceMat, faceLight, used: false };
    grp.userData = { interactType: 'gildedFrame', propId: rec.id };
    ModularArchLoader.attach(grp, 'weatheredGildedFrame', {
      scale: 1.0, castShadow: false, receiveShadow: true,
      onAttach: inst => { inst.traverse(ch => { ch.userData = { interactType: 'gildedFrame', propId: rec.id }; }); }
    });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.96, 0.16), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.userData = { interactType: 'gildedFrame', propId: rec.id };
    grp.add(hit);
    state.gildedFrames.push(rec);
    return rec;
  }

  // ---------------------------------------------------------------------------
  // #16 timeworn_gate.glb — Full property perimeter fence with road entrance gap
  // ---------------------------------------------------------------------------
  function buildPerimeterFence(addCol) {
    const segLen = 2.28; // matches targetMax=2.35 with slight weathered overlap
    const addSeg = (x, z, yaw) => {
      ModularArchLoader.placeGLB('timewornGate', x, -0.02, z, yaw, false, null, { castShadow: false, receiveShadow: true });
      const hw = Math.abs(Math.cos(yaw)) * 1.15 + Math.abs(Math.sin(yaw)) * 0.14;
      const hd = Math.abs(Math.sin(yaw)) * 1.15 + Math.abs(Math.cos(yaw)) * 0.14;
      addCol(x - hw, x + hw, z - hd, z + hd, -0.25, 2.2, 'prop');
    };
    const minX = -16.8, maxX = 16.8, minZ = -24.2, maxZ = 14.8;
    // Back (north) edge
    for (let x = minX + segLen / 2; x <= maxX; x += segLen) addSeg(x, minZ, 0);
    // Left (west) and Right (east) edges
    for (let z = minZ + segLen / 2; z <= maxZ; z += segLen) {
      addSeg(minX, z, Math.PI / 2);
      addSeg(maxX, z, Math.PI / 2);
    }
    // Front (south) edge with wide entrance opening around Van/Impala/road (-4.2 .. +8.4)
    for (let x = minX + segLen / 2; x < -4.2; x += segLen) addSeg(x, maxZ, 0);
    for (let x = 8.4 + segLen / 2; x <= maxX; x += segLen) addSeg(x, maxZ, 0);
  }

  // ---------------------------------------------------------------------------
  // #25 wooden_stair_railing.glb — Replace blocky staircase rails in mansion shell
  // ---------------------------------------------------------------------------
  function replaceStairRailings(shell) {
    const toHide = ['Stairs_Main_rail_L', 'Stairs_Main_rail_R', 'F2_Rail_MainFront', 'F2_Rail_MainL', 'F2_Rail_MainR', 'Stairs_Service_rail_L', 'Stairs_Service_rail_R'];
    toHide.forEach(name => {
      const o = shell.getObjectByName(name);
      if (o) o.visible = false;
    });
    const addRailRun = (x1, y1, z1, x2, y2, z2) => {
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
      const horiz = Math.hypot(dx, dz);
      const len = Math.hypot(horiz, dy);
      if (len < 0.25) return;
      const yaw = Math.atan2(-dz, dx); // glTF railing extends along local X axis!
      const slope = Math.atan2(dy, horiz);
      const g = new THREE.Group();
      g.position.set((x1 + x2) / 2, (y1 + y2) / 2 - 0.34, (z1 + z2) / 2);
      g.rotation.order = 'YXZ';
      g.rotation.y = yaw;
      g.rotation.z = slope;
      scene.add(g);
      // Tile wooden_stair_railing sections (base length ~1.70m, height ~0.60m)
      const count = Math.max(1, Math.round(len / 1.55));
      const pieceLen = len / count;
      for (let i = 0; i < count; i++) {
        const px = -len / 2 + pieceLen * (i + 0.5);
        ModularArchLoader.attach(g, 'woodenStairRailing', {
          pos: [px, 0, 0],
          scaleVec: [pieceLen / 1.70, 1.38, 1.15],
          castShadow: false, receiveShadow: true
        });
      }
    };
    // Main staircase sloped railings (exact shell bounds converted Blender Z-up -> Three.js Y-up)
    addRailRun(-1.16, 0.88, -2.38, -1.16, 4.17, -5.52);
    addRailRun(1.16, 0.88, -2.38, 1.16, 4.17, -5.52);
    // 2F Main balcony horizontal railings
    addRailRun(-1.25, 3.85, -2.35, 1.25, 3.85, -2.35);
    addRailRun(-1.25, 3.85, -2.32, -1.25, 3.85, -5.57);
    addRailRun(1.25, 3.85, -2.32, 1.25, 3.85, -5.57);
    // Service staircase (re-positioned by fitServiceStair: x = 0.58 ± 0.61, z = -10.04 .. -12.57)
    addRailRun(-0.03, 0.88, -10.04, -0.03, 4.17, -12.57);
    addRailRun(1.19, 0.88, -10.04, 1.19, 4.17, -12.57);
  }

  // ---------------------------------------------------------------------------
  // #24 Ambient flying & perching ravens (loads raven_animated.glb if built!)
  // ---------------------------------------------------------------------------
  function spawnRavens() {
    const perches = [
      new THREE.Vector3(-1.4, 2.86, 10.6),   // Field tent roof
      new THREE.Vector3(2.45, 2.58, 2.35),   // Mansion front porch roof/column
      new THREE.Vector3(5.65, 1.38, 9.75),   // Impala 1967 roof
      new THREE.Vector3(-6.05, 1.05, -18.35), // Backyard gravestone / fence
      new THREE.Vector3(8.5, 6.25, -3.5)     // High roof eave
    ];
    const loader = new THREE.GLTFLoader();
    loader.load('./assets_data/nature/raven_animated_game.glb', gltf => {
      for (let i = 0; i < 3; i++) {
        const clone = (THREE.SkeletonUtils && THREE.SkeletonUtils.clone) ? THREE.SkeletonUtils.clone(gltf.scene) : gltf.scene.clone(true);
        const start = perches[i % perches.length];
        clone.position.copy(start);
        clone.scale.setScalar(1.0);
        scene.add(clone);
        const mixer = new THREE.AnimationMixer(clone);
        const flyClip = gltf.animations.find(a => /fly/i.test(a.name));
        const idleClip = gltf.animations.find(a => /idle|perch/i.test(a.name));
        const aFly = flyClip ? mixer.clipAction(flyClip) : null;
        const aIdle = idleClip ? mixer.clipAction(idleClip) : null;
        if (aIdle) aIdle.play();
        state.ravens.push({
          root: clone, mixer, aFly, aIdle,
          mode: 'perch',
          perchIdx: i % perches.length,
          timer: 4 + i * 3.5,
          from: start.clone(),
          to: start.clone(),
          flightT: 0, flightDur: 3.2,
          perches
        });
      }
    }, undefined, () => {
      // Fallback: static perched raven if animated GLB not yet generated
      ModularArchLoader.placeGLB('ravenStatue', 2.45, 1.35, 0.65, -2.4, false);
    });
  }

  // ---------------------------------------------------------------------------
  // #6 blue_eye_macro.glb — Closet hiding peeking eye scare
  // ---------------------------------------------------------------------------
  function ensureClosetEye() {
    if (state.closetEye) return state.closetEye;
    const grp = new THREE.Group();
    grp.visible = false;
    scene.add(grp);
    const eyeGlow = new THREE.PointLight(0x88b8ff, 0.25, 1.6, 2);
    eyeGlow.position.set(0, 0, 0.14); grp.add(eyeGlow);
    // Upper/lower dark eyelids that blink open/closed!
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x161213, roughness: 0.9 });
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.05), lidMat);
    const lidBot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.05), lidMat);
    lidTop.position.set(0, 0.075, 0.055); lidBot.position.set(0, -0.075, 0.055);
    grp.add(lidTop, lidBot);
    const rec = { grp, eyeModel: null, lidTop, lidBot, light: eyeGlow, active: false, phase: 'idle', timer: 0, closet: null, cooldown: 5.5, blinkT: 0 };
    ModularArchLoader.attach(grp, 'blueEyeMacro', {
      scale: 1.0, castShadow: false, receiveShadow: false,
      onAttach: inst => {
        rec.eyeModel = inst;
        inst.traverse(ch => {
          if (!ch.isMesh) return;
          const m = ch.material = ch.material.clone();
          m.emissiveMap = m.map; m.emissive.setHex(0x6d9cd8); m.emissiveIntensity = 0.28;
        });
      }
    });
    state.closetEye = rec;
    return rec;
  }

  // ---------------------------------------------------------------------------
  // Interaction API hooks
  // ---------------------------------------------------------------------------
  function getExtraInteractTargets() {
    const out = [];
    state.gramophones.forEach(r => out.push(r.grp));
    state.musicBoxes.forEach(r => out.push(r.grp));
    state.faucets.forEach(r => out.push(r.grp));
    state.gildedFrames.forEach(r => out.push(r.grp));
    return out;
  }

  function label(u) {
    if (u.interactType === 'gramophone') {
      const r = state.gramophones.find(x => x.id === u.propId);
      return r && r.playing ? '[E] Остановить граммофон' : '[E] Запустить граммофон';
    }
    if (u.interactType === 'musicBox') {
      const r = state.musicBoxes.find(x => x.id === u.propId);
      return r && r.playing ? '[E] Закрыть шкатулку' : '[E] Завести музыкальную шкатулку';
    }
    if (u.interactType === 'faucet') {
      const r = state.faucets.find(x => x.id === u.propId);
      return r && r.on ? '[E] Перекрыть кран' : '[E] Открыть кран';
    }
    if (u.interactType === 'gildedFrame') {
      return '[E] Заглянуть в позолоченную раму';
    }
    return null;
  }

  function applyNetEvent(ev) {
    if (ev.t === 'gramophoneUpdate') {
      const r = state.gramophones.find(x => x.id === ev.propId);
      if (!r) return;
      if (!ev.playing) {
        r.playing = false; r.phase = 'idle'; stopGramophoneAudio();
        showToast('Граммофон остановлен.');
      } else {
        state.gramophones.forEach(g => { g.playing = false; g.phase = 'idle'; });
        r.playing = true; r.phase = 'play';
        audio.click();
        showToast('🎵 Заиграла старая пластинка «Santa Lucia»...');
        startGramophoneAudio(r.grp.position,
          phase => {
            r.phase = phase;
            if (phase === 'distort') {
              local.sanity = Math.max(0, (local.sanity || 100) - 7);
              local.camShake = Math.max(local.camShake, 0.25);
              showToast('...пластинка зажевала плёнку! Из трубы доносится шёпот!', true);
            }
          },
          () => { r.playing = false; r.phase = 'idle'; }
        );
      }
      return;
    }
    if (ev.t === 'musicBoxUpdate') {
      const r = state.musicBoxes.find(x => x.id === ev.propId);
      if (!r) return;
      if (!ev.playing) {
        r.playing = false; stopMusicBoxAudio();
        showToast('Шкатулка захлопнулась.');
      } else {
        r.playing = true; audio.click();
        showToast('🎶 Мелодия музыкальной шкатулки эхом отдаётся по дому...');
        startMusicBoxAudio(r.grp.position, () => {
          r.playing = false;
          const rm = getRoomAt(r.grp.position.x, r.grp.position.z, r.grp.position.y > 2.2 ? 3.25 : 0);
          const rl = rm && worldState.roomLights.get(rm.id);
          if (rl) rl.flickerTimer = Math.max(rl.flickerTimer || 0, 2.8);
          local.sanity = Math.max(0, (local.sanity || 100) - 10);
          local.camShake = Math.max(local.camShake, 0.52);
          local.flashStutterTimer = Math.max(local.flashStutterTimer, 1.4);
          if (audio.playSample) audio.playSample('childLaugh', { vol: 0.72, pitch: 0.74, sliceDur: 2.0 });
          else audio.ghostEvent('laugh', r.grp.position);
          if (api.triggerScreamerImpact) {
            api.triggerScreamerImpact(r.grp.position, { mode: 'peek', lookDur: 0.22, shake: 0.45, fov: 9, roll: 0.06, stutter: 1.0 });
          }
          showToast('Шкатулка резко замолчала — кто-то засмеялся рядом!', true);
        });
      }
      return;
    }
    if (ev.t === 'faucetUpdate') {
      const r = state.faucets.find(x => x.id === ev.propId);
      if (!r) return;
      const next = !!ev.on;
      if (r.on !== next) {
        r.on = next;
        state.faucetCountOn += r.on ? 1 : -1;
        if (state.faucetCountOn < 0) state.faucetCountOn = 0;
        if (r.stream) r.stream.visible = r.on;
        if (r.splash) r.splash.visible = r.on;
        audio.click();
        updateFaucetAudio(r.grp.position);
        showToast(r.on ? '💧 Вентили повернулись — из крана потекла вода.' : 'Кран перекрыт.');
      }
    }
  }

  function interact(u) {
    if (u.interactType === 'gramophone') {
      const r = state.gramophones.find(x => x.id === u.propId);
      if (!r) return true;
      const ev = { t: 'gramophoneUpdate', propId: r.id, playing: !r.playing };
      if (api.emitAction) api.emitAction({ t: 'toggleGramophone', propId: r.id, playing: !r.playing });
      else applyNetEvent(ev);
      return true;
    }
    if (u.interactType === 'musicBox') {
      const r = state.musicBoxes.find(x => x.id === u.propId);
      if (!r) return true;
      const ev = { t: 'musicBoxUpdate', propId: r.id, playing: !r.playing };
      if (api.emitAction) api.emitAction({ t: 'toggleMusicBox', propId: r.id, playing: !r.playing });
      else applyNetEvent(ev);
      return true;
    }
    if (u.interactType === 'faucet') {
      const r = state.faucets.find(x => x.id === u.propId);
      if (!r) return true;
      const ev = { t: 'faucetUpdate', propId: r.id, on: !r.on };
      if (api.emitAction) api.emitAction({ t: 'toggleFaucet', propId: r.id, on: !r.on });
      else applyNetEvent(ev);
      return true;
    }
    if (u.interactType === 'gildedFrame') {
      const r = state.gildedFrames.find(x => x.id === u.propId);
      if (!r || state.frameScare) return true;
      // Save player camera angle and lock into cinematic dolly-zoom straight onto empty frame!
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(r.grp.quaternion);
      const startPos = camera.position.clone();
      const targetPos = r.grp.position.clone().addScaledVector(fwd, 0.92);
      state.frameScare = { rec: r, t: 0, startPos, targetPos, startYaw: local.yaw, startPitch: local.pitch, screamed: false };
      audio.init();
      if (audio.playSample) audio.playSample('tensionDrone', { vol: 0.46, sliceDur: 3.1, pitch: 0.85, fadeIn: 0.15, fadeOut: 0.4 });
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Per-frame animation tick
  // ---------------------------------------------------------------------------
  function tick(dt, now) {
    const t = now * 0.001;
    // 1) Gramophones spinning vinyl records
    for (const g of state.gramophones) {
      const target = g.playing ? (g.phase === 'distort' ? 0.85 + Math.sin(t * 7.5) * 0.45 : 2.95) : 0;
      g.speed += (target - g.speed) * Math.min(1, dt * 4.2);
      if (g.vinyl && g.speed > 0.01) {
        g.vinyl.rotation.y += g.speed * dt;
        g.vinyl.position.y += g.phase === 'distort' ? Math.sin(t * 28) * 0.0003 : 0;
      }
    }
    // 2) Music boxes pulsing warm glow
    for (const m of state.musicBoxes) {
      if (m.light) m.light.intensity = m.playing ? 0.55 + Math.sin(t * 10.5) * 0.25 : 0;
      if (m.mesh && m.playing) m.mesh.rotation.y = Math.sin(t * 36) * 0.014;
    }
    // 3) Bathroom faucets valve rotation + falling water shimmer & droplets
    for (const f of state.faucets) {
      const rotSpeed = f.on ? 3.2 : 0;
      if (f.valveL && f.on) f.valveL.rotation.z += rotSpeed * dt;
      if (f.valveR && f.on) f.valveR.rotation.z -= rotSpeed * dt;
      if (f.stream && f.on) {
        const wob = 0.94 + Math.sin(t * 34) * 0.08;
        f.stream.scale.set(wob, 1, wob);
        f.streamMat.opacity = 0.72 + Math.sin(t * 24) * 0.10;
        if (f.aqTex) {
          const fr = Math.floor(t * 22) % 16;
          const ox = (fr % 4) * 0.25;
          const oy = 0.75 - Math.floor(fr / 4) * 0.25;
          f.aqTex.mask.offset.set(ox, oy);
          f.aqTex.norm.offset.set(ox, oy);
          f.aqTex.splash.offset.set(ox, oy);
        }
        if (f.splash) {
          f.splash.visible = true;
          f.splash.rotation.z = t * 1.4;
        }
      } else if (f.splash) {
        f.splash.visible = false;
      }
    }
    // 4) #21 Gilded frame cinematic camera zoom -> ghost face emerge -> violent lunge!
    if (state.frameScare) {
      const fs = state.frameScare;
      fs.t += dt;
      const r = fs.rec;
      if (fs.t < 1.25) {
        // Smooth dolly zoom straight onto the empty frame opening
        const k = fs.t / 1.25;
        const e = k * k * (3 - 2 * k);
        camera.position.lerpVectors(fs.startPos, fs.targetPos, e);
        camera.lookAt(r.grp.position);
        r.faceMat.opacity = 0;
        r.faceMesh.position.set(0, 0, 0.01);
        r.faceMesh.scale.setScalar(0.85);
        r.faceLight.intensity = e * 0.4;
      } else if (fs.t < 2.45) {
        // Ghost face slowly fades in inside the hollow frame
        const k = (fs.t - 1.25) / 1.2;
        camera.position.copy(fs.targetPos);
        camera.lookAt(r.grp.position);
        r.faceMat.opacity = k * 0.92;
        r.faceMesh.position.set(0, 0, 0.01 + k * 0.14);
        r.faceMesh.scale.setScalar(0.85 + k * 0.35);
        r.faceLight.intensity = 0.4 + k * 1.1;
      } else if (fs.t < 2.95) {
        // Violent lunge straight at the player's camera!
        if (!fs.screamed) {
          fs.screamed = true;
          audio.ghostEvent('scream', r.grp.position);
          local.sanity = Math.max(0, (local.sanity || 100) - 14);
          local.flashStutterTimer = Math.max(local.flashStutterTimer, 1.5);
        }
        const k = (fs.t - 2.45) / 0.5;
        r.faceMat.opacity = 1.0 - Math.max(0, (k - 0.55) / 0.45);
        r.faceMesh.position.set(0, 0, 0.15 + k * 0.85);
        r.faceMesh.scale.setScalar(1.2 + k * 1.65);
        camera.position.copy(fs.targetPos).add(new THREE.Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06, 0));
        camera.lookAt(r.grp.position);
      } else {
        // Cleanly return control back to the player
        r.faceMat.opacity = 0; r.faceMesh.position.set(0, 0, 0.012); r.faceMesh.scale.setScalar(1); r.faceLight.intensity = 0;
        local.yaw = fs.startYaw; local.pitch = fs.startPitch;
        state.frameScare = null;
        showToast('Рама снова пуста... пульс зашкаливает!', true);
      }
    }
    // 5) #6 Blue eye macro peeking through cracked closet door when player hides!
    const inCloset = worldState.closets.find(cl => {
      const b = cl.bounds;
      return Math.abs((b.yBase || 0) - local.floorY) < 1.35 &&
        local.x >= b.minX && local.x <= b.maxX && local.z >= b.minZ && local.z <= b.maxZ && !cl.door.open;
    });
    const eye = ensureClosetEye();
    if (inCloset && local.alive && !match.ended) {
      if (!eye.active) {
        eye.cooldown -= dt;
        if (eye.cooldown <= 0) {
          eye.active = true; eye.timer = 0; eye.closet = inCloset; eye.cooldown = 14 + Math.random() * 12;
          // Crack closet door slightly ajar and position eye just outside the slit!
          inCloset.door.targetAngle = 0.22;
          inCloset.door.creep = true;
          audio.doorCreak(0.45, inCloset.door.pos);
          const b = inCloset.bounds;
          const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
          const d = inCloset.door;
          let ex = d.pos.x, ez = d.pos.z, ey = (b.yBase || 0) + 1.48;
          if (d.axis === 'z') ex = cx + (d.pos.z > cz ? 0.14 : -0.14), ez = d.pos.z + (d.pos.z > cz ? 0.14 : -0.14);
          else ez = cz + (d.pos.x > cx ? 0.14 : -0.14), ex = d.pos.x + (d.pos.x > cx ? 0.14 : -0.14);
          eye.grp.position.set(ex, ey, ez);
          eye.grp.visible = true;
        }
      } else {
        eye.timer += dt;
        eye.grp.lookAt(camera.position);
        // Blink eyelids open -> stare -> blink -> vanish!
        const openAmt = eye.timer < 0.7 ? eye.timer / 0.7 : (eye.timer > 4.6 ? Math.max(0, 1 - (eye.timer - 4.6) / 0.5) : (Math.sin(eye.timer * 4.2) > 0.94 ? 0.15 : 1.0));
        eye.lidTop.position.y = 0.042 + openAmt * 0.072;
        eye.lidBot.position.y = -0.042 - openAmt * 0.072;
        if (eye.timer > 5.2) {
          eye.active = false; eye.grp.visible = false;
          if (eye.closet && !eye.closet.door.open) eye.closet.door.targetAngle = 0;
        }
      }
    } else if (eye.active) {
      eye.active = false; eye.grp.visible = false;
      if (eye.closet && !eye.closet.door.open) eye.closet.door.targetAngle = 0;
    } else {
      eye.cooldown = Math.min(eye.cooldown, 6.0);
    }

    // 6) #24 Animated flying & perching ravens
    for (const rv of state.ravens) {
      rv.mixer.update(dt);
      if (rv.mode === 'perch') {
        rv.timer -= dt;
        const playerDist = Math.hypot(local.x - rv.root.position.x, local.z - rv.root.position.z);
        if (rv.timer <= 0 || playerDist < 4.2) {
          // Pick a different perch to fly to!
          let nextIdx = (rv.perchIdx + 1 + Math.floor(Math.random() * (rv.perches.length - 1))) % rv.perches.length;
          rv.from.copy(rv.root.position);
          rv.to.copy(rv.perches[nextIdx]);
          rv.perchIdx = nextIdx;
          rv.flightT = 0;
          rv.flightDur = 2.6 + rv.from.distanceTo(rv.to) * 0.16;
          rv.mode = 'fly';
          if (rv.aIdle) rv.aIdle.fadeOut(0.18);
          if (rv.aFly) { rv.aFly.reset().fadeIn(0.18).play(); }
        }
      } else {
        rv.flightT += dt / rv.flightDur;
        if (rv.flightT >= 1) {
          rv.root.position.copy(rv.to);
          rv.mode = 'perch';
          rv.timer = 7.0 + Math.random() * 9.0;
          if (rv.aFly) rv.aFly.fadeOut(0.2);
          if (rv.aIdle) { rv.aIdle.reset().fadeIn(0.2).play(); }
        } else {
          const u = rv.flightT;
          const prev = rv.root.position.clone();
          rv.root.position.lerpVectors(rv.from, rv.to, u);
          rv.root.position.y += Math.sin(u * Math.PI) * 3.8; // soaring arc!
          const dir = rv.root.position.clone().sub(prev);
          if (dir.lengthSq() > 1e-6) rv.root.lookAt(rv.root.position.clone().add(dir));
        }
      }
    }
  }

  return {
    reset, applyParchmentTexture,
    placeGramophone, placeMusicBox, placeBathroomFaucet, placeGildedFrame,
    buildPerimeterFence, replaceStairRailings, spawnRavens,
    getExtraInteractTargets, label, interact, applyNetEvent, tick,
    isAnyMusicBoxPlaying: () => state.musicBoxes.some(m => !!m.playing),
    get lockingCamera() { return !!state.frameScare; }
  };
}
