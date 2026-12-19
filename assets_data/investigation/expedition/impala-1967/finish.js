// Local reflection lighting. Never replace the mansion's scene.environment.
export function finishCar(THREE,renderer,model) {
  const studio=new THREE.Scene(), sky=new THREE.Color(.065,.092,.138);
  studio.background=sky;
  const panel=new THREE.PlaneGeometry(1,1);
  function card(x,y,z,w,h,r,g,b){
    const plane=new THREE.Mesh(panel,new THREE.MeshBasicMaterial({
      side:THREE.DoubleSide,color:new THREE.Color(r,g,b),toneMapped:false
    }));
    plane.position.set(x,y,z);plane.scale.set(w,h,1);plane.lookAt(0,0,0);
    studio.add(plane);
  }
  // Broad overcast light, the warm entrance to the tent and a pair of
  // fluorescent strips. Long sources reveal the curvature of the pillars.
  card(0,4,0,14,13,.35,.51,.75);
  card(2.4,2.7,-3,6,1.8,.29,.38,.48);
  card(4,1.8,.4,7,.29,3.9,2.38,1.38);
  card(-4,2.3,.8,9,.52,1.45,2.44,3.8);
  card(.7,1.86,4,5,.2,1.3,1.76,2.21);
  card(0,-3,0,18,18,.018,.015,.013);
  card(4,.08,-.6,.85,1.1,.63,.38,.19);
  const baker=new THREE.PMREMGenerator(renderer);
  let probe;
  try{
    probe=baker.fromScene(studio,.018,.1,25);
  }finally{
    baker.dispose();panel.dispose();
    studio.children.forEach(o=>o.material.dispose());
  }
  const seen=new Set();
  model.traverse(o=>{
    const m=o.material;
    if(!m?.isMeshStandardMaterial||seen.has(m))return;
    seen.add(m);
    m.envMap=probe.texture;
    m.envMapIntensity=.45;
    if(m.name==='01_Obsidian'){
      m.envMapIntensity=.83;
      // Green channel of the wear texture stores the road-film gradient.
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n'+
          'diffuseColor.rgb+=vec3(.042,.033,.022)*smoothstep(.235,.44,roughnessFactor);');
      };
    }else if(m.name==='02_Brightwork'){
      m.roughness=.202;m.envMapIntensity=.34;
    }else if(m.name==='Glass'){
      m.envMapIntensity=1.21;
      m.roughness=.055;m.opacity=.12;m.depthWrite=false;
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
          'float edge=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.5);\n'+
          'diffuseColor.a+=.48*edge;\n#include <output_fragment>');
      };
    }else if(m.name.includes('Wheel |'))m.envMapIntensity=.54;
    else if(m.metalness<.24)m.envMapIntensity=.61;
    // In fast mode the legacy canvas displays linear dark values directly.
    // Lift the toe locally, leaving bright gauges, lamps and the world alone.
    const setup=m.onBeforeCompile;
    m.customProgramCacheKey=()=>setup.toString()+'-67';
    m.onBeforeCompile=shader=>{
      setup(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
        '#ifdef TONE_MAPPING\n'+
        'outgoingLight=mix(pow(max(outgoingLight,vec3(0.)),vec3(.69))*.82,outgoingLight,smoothstep(.16,.44,outgoingLight));\n'+
        '#endif\n#include <output_fragment>');
    };
    if(m.map)m.map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    m.needsUpdate=true;
  });
  return probe;
}
