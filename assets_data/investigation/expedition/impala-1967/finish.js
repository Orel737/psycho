// Local reflection lighting. Never replace the mansion's scene.environment.
// Object-space microbeads. Coordinates remain attached to the moving glass.
// Reflections roll over the bead normals as the eye or the mirror moves.
function rainFilm(shader,glass){
  const channel='varying vec3 wetLocal;\n';
  shader.vertexShader=channel+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nwetLocal=position;');
  shader.fragmentShader=channel+shader.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>',`
    #include <clearcoat_normal_fragment_maps>
    // Both glass faces and the hood may share a material with a curved edge.
    vec3 wetAxis=abs(normalize(cross(dFdx(wetLocal),dFdy(wetLocal))));
    vec2 pane=wetAxis.x>wetAxis.z?wetLocal.zy:wetLocal.xy;
    vec2 wetGrid= ${glass?'pane*vec2(43.,36.)':'wetLocal.xz*49.'};
    vec2 wetCell=floor(wetGrid);
    vec3 seed=fract(wetCell.xyx*vec3(.1031,.1030,.0973));
    seed+=dot(seed,seed.yzx+33.33);
    vec3 rnd=fract((seed.xxy+seed.yzz)*seed.zyx);
    vec2 wetUV=fract(wetGrid)-.18-.64*rnd.xy;
    float rad=.036+.106*rnd.z*rnd.z;
    vec2 delta=wetUV/rad;
    float dist2=dot(delta,delta);
    float fill=(1.-smoothstep(.46,1.,dist2))*smoothstep(.32,.53,rnd.z);
    float amount=fill*(1.-smoothstep(1.25,3.8,length(vViewPosition)));
    ${glass?'':'amount*=smoothstep(.61,.94,wetAxis.y);'}
    vec3 shift=vec3(dot(delta,dFdx(wetGrid)),dot(delta,dFdy(wetGrid)),0.);
    normal=normalize(normal+amount*shift*5.4);
    #ifdef USE_CLEARCOAT
      clearcoatNormal=normalize(clearcoatNormal+amount*shift*5.4);
    #endif
    roughnessFactor=mix(roughnessFactor,.067,amount);
  `).replace('#include <output_fragment>',`
    float glint=amount*pow(max(.0,1.-length(delta-vec2(-.29,.32))),3.);
    outgoingLight+=vec3(.41,.51,.64)*glint;
    ${glass?'diffuseColor.a+=.30*amount;':''}
    #include <output_fragment>
  `);
}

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
      if(renderer.capabilities.isWebGL2 && ['Glass','01_Obsidian'].includes(m.name)){
        rainFilm(shader,m.name==='Glass');
      }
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
