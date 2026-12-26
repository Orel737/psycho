// Optional compressed variants built by tools/bake_prop_ktx2.cjs.
(() => {
  const props = new Set(['workshopStool', 'timelessPendulumClock', 'rustyPorcelainSink']);
  window.propKTX2Loader = (arch, key) => {
    if (!props.has(key)) return null;
    const ktx = arch.ktx2Loader, gltf = arch.gltfLoader;
    const formats = ktx?.workerConfig;
    if (!formats || !Object.values(formats).some(Boolean) || gltf.ktx2Loader !== ktx ||
        typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') return null;

    return { load(url, onLoad, onProgress, onError) {
      if (!ktx.transcoderPending) ktx.setTranscoderPath('./assets_data/lib/basis/').setWorkerLimit(2);
      // Worker bootstrap errors need not reach the r143 loader's error callback.
      let settled = false;
      const original = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        gltf.load(url, onLoad, onProgress, onError);
      };
      const timeout = setTimeout(original, 15000);
      gltf.load(url.replace(/\.glb(?=$|\?)/, '.ktx2.glb'), asset => {
        if (settled) return;
        // r143 can return a scene with null maps when a texture fails.
        const mat = asset.scene.getObjectByProperty('isMesh', true)?.material;
        if (!mat?.map?.isCompressedTexture || !mat.normalMap?.isCompressedTexture ||
            !mat.roughnessMap?.isCompressedTexture) return original();
        settled = true;
        clearTimeout(timeout);
        onLoad(asset);
      }, onProgress, original);
    } };
  };
})();
