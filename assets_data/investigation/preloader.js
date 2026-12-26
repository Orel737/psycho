/* Non-intrusive HTTP cache preloader (zero changes to game logic, VRAM, LOD, or spawning).
 * Downloads 165 runtime assets (~151.5 MB) silently into the browser HTTP cache
 * at low concurrency so subsequent ModularArchLoader / GLTFLoader / TextureLoader calls hit cache instantly.
 */
(() => {
  'use strict';
  if (typeof window === 'undefined' || /[?&]rehearsal=1/.test(location.search)) return;
  const ASSETS = [
  "./assets_data/characters/hunter_black_tpose.glb?v=3",
  "./assets_data/characters/ghost_girl_animated.glb?v=4",
  "./assets_data/mansion_v2_shell.glb?v=chipped3",
  "./assets_data/decor/vintage_portrait_frame.glb?v=1",
  "./assets_data/decor/fluffy_teddy_textured.glb?v=1",
  "./assets_data/decor/vintage_hanging_lantern.glb?v=1",
  "./assets_data/decor/patchwork_bunny.glb?v=2",
  "./assets_data/decor/weathered_traveler_trunk_openable.glb?v=1",
  "./assets_data/decor/forgotten_christmas_soldier_rigged.glb?v=2",
  "./assets_data/decor/ripped_teddy_bear.glb?v=1",
  "./assets_data/decor/patchwork_bear_rigged.glb?v=1",
  "./assets_data/decor/porcelain_soldier_doll_rigged.glb?v=2",
  "./assets_data/decor/firewood_stack.glb?v=2",
  "./assets_data/decor/whispering_cottage.glb?v=2",
  "./assets_data/sfx/impact_crash.ogg",
  "./assets_data/sfx/glass_shatter.ogg",
  "./assets_data/sfx/woman_cry.mp3",
  "./assets_data/sfx/ghost_scream.ogg",
  "./assets_data/sfx/child_cry.mp3",
  "./assets_data/sfx/door_knob.ogg",
  "./assets_data/sfx/ghost_growl.ogg",
  "./assets_data/sfx/child_laugh.mp3",
  "./assets_data/sfx/breaker_boom.mp3",
  "./assets_data/sfx/death_breath.ogg",
  "./assets_data/sfx/door_slam.ogg",
  "./assets_data/sfx/scare_hit.mp3",
  "./assets_data/sfx/light_switch.ogg",
  "./assets_data/sfx/door_knock.ogg",
  "./assets_data/sfx/nail_scrape.ogg",
  "./assets_data/sfx/woman_laugh.mp3",
  "./assets_data/sfx/door_creak.ogg",
  "./assets_data/sfx/stinger_glitch.mp3",
  "./assets_data/sfx/phone_ring.ogg",
  "./assets_data/sfx/woman_moan.mp3",
  "./assets_data/sfx/tension_organ.mp3",
  "./assets_data/sfx/tension_drone.mp3",
  "./assets_data/sfx/breath_echo.ogg",
  "./assets_data/sfx/breath_human.ogg",
  "./assets_data/sfx/gas_lighter.ogg",
  "./assets_data/sfx/ghost_write.ogg",
  "./assets_data/sfx/hallow_wind.ogg",
  "./assets_data/sfx/horror_ambient.ogg",
  "./assets_data/sfx/ice_crash.ogg",
  "./assets_data/sfx/lamp_switch.ogg",
  "./assets_data/sfx/metal_bang.ogg",
  "./assets_data/sfx/rifle_shot_echo.ogg",
  "./assets_data/sfx/shell_casings.ogg",
  "./assets_data/sfx/shot_gun_handling.ogg",
  "./assets_data/sfx/soggy_steps.ogg",
  "./assets_data/sfx/ui_click.ogg",
  "./assets_data/sfx/walk_gravel.ogg",
  "./assets_data/sfx/walking_wood.ogg",
  "./assets_data/sfx/wood_door_open.ogg",
  "./assets_data/vfx/decal_gen_corner_rgba.png",
  "./assets_data/vfx/decal_gen_edge_wear.png",
  "./assets_data/vfx/ghost_smoke_vfx.png",
  "./assets_data/textures/ceilings/plaster_cracked.jpg",
  "./assets_data/textures/ceilings/plaster_peeling_stained.jpg",
  "./assets_data/textures/wallpapers/kids_clean.jpg",
  "./assets_data/textures/walls/wood_wainscoting.jpg",
  "./assets_data/textures/wood/dark_oak_trim.jpg",
  "./assets_data/textures/floors/worn_wood_planks.jpg",
  "./assets_data/textures/tiles/victorian_tile_aged.jpg",
  "./assets_data/textures/tiles/victorian_tile_broken.jpg",
  "./assets_data/textures/wallpapers/damask_beige.jpg",
  "./assets_data/textures/exterior/roof_tiles_moss.jpg",
  "./assets_data/textures/wallpapers/kids_torn.jpg",
  "./assets_data/textures/exterior/clapboard_siding.jpg",
  "./assets_data/textures/exterior/concrete_paving.jpg",
  "./assets_data/vfx/aquatiq_splash_mask.png",
  "./assets_data/textures/tiles/cracked_mint_tile.jpg",
  "./assets_data/vfx/aquatiq_stream_mask.png",
  "./assets_data/textures/wallpapers/damask_aged.jpg",
  "./assets_data/textures/wallpapers/damask_torn.jpg",
  "./assets_data/textures/floors/worn_herringbone_parquet.jpg",
  "./assets_data/vfx/aquatiq_stream_norm.png",
  "./assets_data/vfx/decal_gen_corner_norm.png",
  "./assets_data/decor/wire_utility_pole.glb?v=1",
  "./assets_data/light_switch.glb",
  "./assets_data/decor/aged_socket.glb",
  "./assets_data/salt_jar.glb",
  "./assets_data/faded_id_card.glb",
  "./assets_data/handheld_radio.glb",
  "./assets_data/weathered_hands.glb",
  "./assets_data/porcelain_plate.glb",
  "./assets_data/field_journal.glb",
  "./assets_data/candle_brass.glb",
  "./assets_data/camera_tripod.glb",
  "./assets_data/decor/weathered_skillet.glb",
  "./assets_data/candelabra.glb",
  "./assets_data/plastic_chair.glb",
  "./assets_data/survival_chest.glb",
  "./assets_data/barbed_key.glb",
  "./assets_data/tactical_flashlight.glb",
  "./assets_data/library_shelf.glb",
  "./assets_data/threshold_door.glb",
  "./assets_data/vanity_sink.glb",
  "./assets_data/decor/ancient_parchment.glb",
  "./assets_data/appliances_sanitary/grimy_old_toilet.glb",
  "./assets_data/equipment/salt_pile.glb",
  "./assets_data/fp_hands_rigged.glb?v=8c511f",
  "./assets_data/double_pistol.glb",
  "./assets_data/camcorder.glb",
  "./assets_data/decor/mystery_model_22_game.glb",
  "./assets_data/decor/timeless_pendulum_clock.glb",
  "./assets_data/nature/raven_statue_game.glb",
  "./assets_data/clawfoot_bathtub.glb",
  "./assets_data/decor/timeworn_textile.glb",
  "./assets_data/furniture/wooden_stair_railing_game.glb",
  "./assets_data/furniture/ivory_bedside_table_game.glb",
  "./assets_data/furniture/weathered_workbench.glb",
  "./assets_data/equipment/vintage_scissors_game.glb",
  "./assets_data/nature/wild_grass_clump.glb",
  "./assets_data/furniture/faded_parlor_sofa.glb",
  "./assets_data/equipment/salt_ridge.glb",
  "./assets_data/furniture/broken_wooden_crates_game.glb",
  "./assets_data/equipment/garden_spade_game.glb",
  "./assets_data/decor/weathered_gilded_frame_game.glb",
  "./assets_data/chandelier.glb",
  "./assets_data/gas_stove.glb",
  "./assets_data/equipment/emf_signal_module.glb",
  "./assets_data/decor/forgotten_tomes.glb",
  "./assets_data/decor/tin_flower_pot_game.glb",
  "./assets_data/decor/medieval_painting_game.glb",
  "./assets_data/decor/rusty_speed_limit_sign.glb?v=1",
  "./assets_data/decor/antique_music_box_game.glb",
  "./assets_data/furniture/timeworn_gate_game.glb",
  "./assets_data/decor/forgotten_christmas_soldier.glb?v=1",
  "./assets_data/equipment/silver_flame_game.glb",
  "./assets_data/furniture/rustic_wheelbarrow_game.glb",
  "./assets_data/decor/elongated_skull.glb?v=2",
  "./assets_data/forgotten_mirror.glb",
  "./assets_data/furniture/weathered_solitude.glb",
  "./assets_data/decor/arched_vintage_mirror.glb",
  "./assets_data/decor/antique_gramophone_game.glb",
  "./assets_data/furniture/forgotten_armchair.glb",
  "./assets_data/nature/raven_animated_game.glb",
  "./assets_data/decor/scattered_papers_game.glb",
  "./assets_data/equipment/closed_leather_journal.glb",
  "./assets_data/appliances_sanitary/rusty_porcelain_sink.glb",
  "./assets_data/equipment/weathered_soviet_radio.glb",
  "./assets_data/nature/ashen_bloom_game.glb",
  "./assets_data/equipment/vintage_toggle_switch.glb",
  "./assets_data/furniture/antique_wooden_chest.glb",
  "./assets_data/furniture/industrial_leather_sofa.glb",
  "./assets_data/wraith_ghoul_animated.glb",
  "./assets_data/decor/weathered_sentinel_game.glb",
  "./assets_data/equipment/vintage_lantern.glb",
  "./assets_data/decor/old_medieval_books.glb",
  "./assets_data/nature/forest_bush_dark_game.glb",
  "./assets_data/lighting/antique_wall_sconce.glb",
  "./assets_data/decor/porcelain_soldier_doll.glb?v=1",
  "./assets_data/appliances_sanitary/rusty_retro_refrigerator.glb",
  "./assets_data/decor/cinema_projector_game.glb",
  "./assets_data/decor/blue_eye_macro.glb",
  "./assets_data/decor/vintage_wall_clock.glb",
  "./assets_data/equipment/realistic_arm_ref.glb",
  "./assets_data/wraith_void_animated.glb",
  "./assets_data/nature/lone_tree_game.glb",
  "./assets_data/equipment/rustworn_double_barrel.glb?v=2",
  "./assets_data/lighting/vintage_floor_lamp.glb",
  "./assets_data/decor/rustic_wooden_sign.glb",
  "./assets_data/furniture/vintage_bicycle_game.glb",
  "./assets_data/wraith_bride_animated.glb?v=2",
  "./assets_data/furniture/weathered_wardrobe.glb",
  "./assets_data/appliances_sanitary/rusty_breaker_box.glb?v=2",
  "./assets_data/equipment/tactical_thermal_scanner.glb",
  "./assets_data/equipment/weathered_red_flashlight.glb",
  "./assets_data/furniture/forgotten_hearth.glb",
  "./assets_data/furniture/workshop_stool.glb",
  "./assets_data/furniture/forgotten_rest.glb",
  "./assets_data/decor/faded_frontier_painting.glb",
  "./assets_data/characters/the_ashen_wraith_animated.glb",
  "./assets_data/investigation/weathered-window.glb?v=2",
  "./assets_data/equipment/weathered_chef_knife.glb",
  "./assets_data/decor/forgotten_signals_tv.glb",
  "./assets_data/characters/scary_ghost_animated.glb",
  "./assets_data/characters/asylum_patient_animated.glb",
  "./assets_data/equipment/forged_iron_cross.glb",
  "./assets_data/lighting/dusty_chandelier.glb",
  "./assets_data/characters/the_wailing_shade_animated.glb",
  "./assets_data/decor/frayed_persian_rug.glb",
  "./assets_data/characters/harvest_moon_horror.glb",
  "./assets_data/nature/solitary_evergreen.glb",
  "./assets_data/decor/forgotten_reflection_hq.glb",
  "./assets_data/equipment/crossbow_arrow.glb",
  "./assets_data/equipment/heavy_crossbow.glb",
  "./assets_data/investigation/portrait.webp",
  "./assets_data/investigation/expedition/man.webp",
  "./assets_data/investigation/expedition/woman.webp",
  "./assets_data/decor/parchment_albedo.jpg",
  "./assets_data/investigation/expedition/bike.webp",
  "./assets_data/menu/room.webp",
  "./assets_data/decor/leave_blood_decal.png?v=3",
  "./assets_data/investigation/expedition/impala-1967/impala.png"
];
  const TOTAL = ASSETS.length;
  const TOTAL_MB = 156.9;

  let idx = 0, done = 0, failed = 0, bytes = 0, paused = false, hidden = false, active = 0, finished = false;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  if (saveData) paused = true;

  let pill = null, bar = null, lbl = null, btn = null;
  function mountUI() {
    if (pill || !document.body) return;
    pill = document.createElement('div');
    pill.id = 'asset-preloader-pill';
    pill.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:9990;min-width:236px;max-width:300px;padding:9px 12px;border-radius:10px;background:rgba(12,15,20,0.86);border:1px solid rgba(255,255,255,0.14);color:#e4e9f0;font:12px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(0,0,0,0.45);transition:opacity .25s ease;';
    pill.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">'
      + '<span id="ap-lbl" style="font-weight:600;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></span>'
      + '<div style="display:flex;gap:5px;flex-shrink:0;">'
      + '<button id="ap-btn" type="button" style="border:0;border-radius:5px;padding:2px 7px;background:rgba(255,255,255,0.12);color:#fff;font-size:11px;cursor:pointer;"></button>'
      + '<button id="ap-x" type="button" title="Скрыть" style="border:0;border-radius:5px;padding:2px 6px;background:transparent;color:#9aa6b5;font-size:12px;cursor:pointer;">×</button>'
      + '</div></div>'
      + '<div style="height:4px;border-radius:99px;background:rgba(255,255,255,0.11);overflow:hidden;">'
      + '<div id="ap-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#5ba4cf,#93d5a8);transition:width .18s ease;"></div></div>';
    document.body.appendChild(pill);
    bar = pill.querySelector('#ap-bar');
    lbl = pill.querySelector('#ap-lbl');
    btn = pill.querySelector('#ap-btn');
    btn.onclick = () => { paused = !paused; render(); if (!paused) pump(); };
    pill.querySelector('#ap-x').onclick = () => { hidden = true; pill.style.display = 'none'; };
    render();
  }

  function render() {
    if (!pill || hidden) return;
    const pct = TOTAL ? Math.round((done / TOTAL) * 100) : 100;
    const mb = (bytes / 1048576).toFixed(1);
    if (bar) bar.style.width = pct + '%';
    if (finished) {
      lbl.textContent = failed ? `Кэш готов: ${done - failed}/${TOTAL} (${mb} МБ)` : `Кэш готов: 100% (${mb} МБ)`;
      btn.style.display = 'none';
      setTimeout(() => { if (pill && !hidden) { pill.style.opacity = '0'; setTimeout(() => { if (pill) pill.style.display = 'none'; }, 300); } }, 3500);
    } else if (paused) {
      lbl.textContent = `Кэш на паузе: ${pct}% (${done}/${TOTAL})`;
      btn.textContent = done === 0 && saveData ? 'Загрузить' : 'Продолжить';
    } else {
      lbl.textContent = `Кэш игры: ${pct}% (${done}/${TOTAL}) · ${mb} МБ`;
      btn.textContent = 'Пауза';
    }
  }

  function inGameplay() {
    const lobby = document.getElementById('lobby-overlay') || document.getElementById('main-menu');
    if (!lobby) return false;
    return lobby.classList.contains('hidden') || getComputedStyle(lobby).display === 'none';
  }

  function pump() {
    if (paused || finished) return;
    const limit = inGameplay() ? 1 : (isMobile ? 2 : 4);
    while (active < limit && idx < TOTAL) {
      const url = ASSETS[idx++];
      active++;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 25000) : null;
      fetch(url, { cache: 'force-cache', signal: ctrl ? ctrl.signal : undefined })
        .then(r => {
          if (!r.ok) { failed++; return 0; }
          return r.arrayBuffer().then(buf => buf.byteLength);
        })
        .then(n => { bytes += (n || 0); })
        .catch(() => { failed++; })
        .finally(() => {
          if (timer) clearTimeout(timer);
          active--;
          done++;
          if (done >= TOTAL) finished = true;
          render();
          if (!finished && !paused) pump();
        });
    }
  }

  window.__PRELOADER = {
    get stats() { return { total: TOTAL, done, failed, mb: +(bytes / 1048576).toFixed(2), paused, finished }; },
    pause() { paused = true; render(); },
    resume() { paused = false; render(); pump(); }
  };

  function start() {
    mountUI();
    setTimeout(() => { if (!paused) pump(); }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
