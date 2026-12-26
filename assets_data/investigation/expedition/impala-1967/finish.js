// Local reflection lighting. Never replace the mansion's scene.environment.
// Object-space microbeads. Coordinates remain attached to the moving glass.
// Reflections roll over the bead normals as the eye or the mirror moves.
function rainFilm(shader,glass,travel){
  shader.uniforms.impalaRain67=travel;
  const channel='varying vec3 wetLocal;\n';
  shader.vertexShader=channel+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nwetLocal=position;');
  shader.fragmentShader=channel+`
    uniform vec3 impalaRain67;
    vec3 beadSeed67(vec2 cell){
      vec3 seed=fract(cell.xyx*vec3(.1031,.1030,.0973));
      seed+=dot(seed,seed.yzx+33.33);
      return fract((seed.xxy+seed.yzz)*seed.zyx);
    }
  `+shader.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>',`
    #include <clearcoat_normal_fragment_maps>
    // Both glass faces and the hood may share a material with a curved edge.
    vec3 wetX=dFdx(wetLocal),wetY=dFdy(wetLocal);
    vec3 wetAxis=abs(normalize(cross(wetX,wetY)));
    bool sidePane=wetAxis.x>wetAxis.z;
    vec2 pane=sidePane?wetLocal.zy:wetLocal.xy;
    vec2 wetGrid= ${glass?'pane*vec2(43.,36.)':'wetLocal.xz*49.'};
    vec3 rnd=beadSeed67(floor(wetGrid));
    vec2 wetUV=fract(wetGrid)-.18-.64*rnd.xy;
    float rad=.036+.106*rnd.z*rnd.z;
    vec2 delta=wetUV/rad;
    float dist2=dot(delta,delta);
    float fill=(1.-smoothstep(.46,1.,dist2))*smoothstep(.32,.53,rnd.z);
    float wetDistance=length(vViewPosition);
    float amount=fill*(1.-smoothstep(1.25,3.8,wetDistance));
    ${glass?'':'amount*=smoothstep(.61,.94,wetAxis.y);'}
    vec3 shift=vec3(dot(delta,dFdx(wetGrid)),dot(delta,dFdy(wetGrid)),0.);
    vec3 wetBend=amount*shift*5.4;
    float wetTrail=0.,wetSpark=0.;
    // Drift along each panel in metres. The export is Y-up with +Z at the
    // nose. Air carries beads up the windshield and aft over the roof.
    if(wetDistance<7.){
      bool flatPanel=${glass?'false':'wetAxis.y>.72'};
      vec2 film=flatPanel?wetLocal.xz:pane;
      vec2 filmX=flatPanel?wetX.xz:(sidePane?wetX.zy:wetX.xy);
      vec2 filmY=flatPanel?wetY.xz:(sidePane?wetY.zy:wetY.xy);
      float pixel=max(.0001,sqrt(max(dot(filmX,filmX),dot(filmY,filmY))));
      float wind=impalaRain67.y;
      float pull=flatPanel?(wetLocal.z>0.?-.32:.32):1.;
      float drag=${glass?'sidePane?.25:(wetLocal.z>0.?-1.68:.38)':'flatPanel?2.6:.32'};
      if(sidePane&&!flatPanel)film.x-=wind*.51*film.y;
      float drift=pull*impalaRain67.x+drag*impalaRain67.z;
      float rate=pull+drag*wind;
      // Each lane has a steady speed. Heads and wakes fit inside one
      // moving cell, so evaluating neighbouring cells isn't necessary.
      float lane=floor(film.x*19.);
      float pace=.21+.33*beadSeed67(vec2(lane,7.5)).x;
      vec2 grid67=vec2(film.x*19.,film.y*4.6+pace*drift);
      vec3 noise67=beadSeed67(floor(grid67)+vec2(11.3,29.7));
      vec2 bead=(fract(grid67)-vec2(.19+.62*noise67.x,.5))/vec2(19.,4.6);
      bead.x+=.0018*sin(87.*film.y+11.*noise67.y);
      float radius=.0016+.0022*noise67.y;
      float coverage=smoothstep(.28,.54,noise67.z)*(1.-smoothstep(2.,7.,wetDistance))
                    *(1.-smoothstep(1.6,4.,pixel/radius));
      float feather=clamp(pixel*.46,.00017,.0017);
      vec2 cap=bead*vec2(1.,.74);
      float head=1.-smoothstep(radius-feather,radius+feather,length(cap));
      float tail=bead.y*sign(rate);
      float along=clamp(tail/(.036+.058*noise67.x),0.,1.);
      float width=radius*(.52-.44*along);
      float wake=(1.-smoothstep(width-feather,width+feather,abs(bead.x)))*
          smoothstep(0.,radius,tail)*(1.-smoothstep(.36,1.,along))*smoothstep(.0,.42,abs(rate));
      wake*=1.-head;
      wetTrail=coverage*(head+.54*wake);
      vec2 slope=cap/radius*head;
      slope.x+=.46*wake*clamp(bead.x/width,-1.,1.);
      wetBend+=.63*coverage*vec3(dot(slope,filmX),dot(slope,filmY),0.)/pixel;
      vec2 glintUV=cap/radius+vec2(.34,-.37);
      wetSpark=coverage*(.62*head*max(0.,1.-5.*dot(glintUV,glintUV))+.042*wake);
    }
    ${glass?'':'if(!gl_FrontFacing || (wetAxis.y>.72 && inverseTransformDirection(normal,viewMatrix).y<0.)){amount=0.;wetTrail=0.;wetSpark=0.;wetBend=vec3(0.);}'}
    normal=normalize(normal+wetBend);
    #ifdef USE_CLEARCOAT
      clearcoatNormal=normalize(clearcoatNormal+wetBend);
    #endif
    roughnessFactor=mix(roughnessFactor,.067,max(amount,wetTrail));
  `).replace('#include <output_fragment>',`
    float glint=amount*pow(max(.0,1.-length(delta-vec2(-.29,.32))),3.);
    outgoingLight+=vec3(.41,.51,.64)*(glint+wetSpark);
    ${glass?'':`
    // At chase distance individual drops are subpixel. Keep a sparse, filtered
    // highlight per patch, anchored to the paint rather than the screen.
    vec2 cluster=wetLocal.xz*9.5;
    vec3 drop=beadSeed67(floor(cluster));
    vec2 center=fract(cluster)-.23-.54*drop.xy;
    float footprint=clamp(length(fwidth(cluster))*.44,.08,.48);
    float sparkle=(1.-smoothstep(.015,footprint,length(center)))*smoothstep(.66,.96,drop.z);
    float roof=smoothstep(.68,.95,inverseTransformDirection(normal,viewMatrix).y);
    float coat=roof*smoothstep(2.5,5.,wetDistance)*(1.-smoothstep(10.,15.,wetDistance));
    outgoingLight+=coat*(vec3(.011,.015,.020)+vec3(.37,.41,.46)*sparkle);
    `}
    ${glass?'diffuseColor.a=min(1.,diffuseColor.a+.30*amount+.34*wetTrail);':''}
    #include <output_fragment>
  `);
}

// Cinematic.glb batches by material within each moving part. Isolate the
// upholstery and pendant from the doors, key, radio and floor mats.
function fitTrim(THREE,renderer,model,probe){
  const jobs=new Map(), tread={value:null}, coverage={value:0};
  function assign(file,m,apply){
    if(!jobs.has(file))jobs.set(file,new Map());
    jobs.get(file).set(m,apply);
  }
  function pigment(m,tex,r,g,b){
    m.map=m.emissiveMap=tex;
    m.color.setRGB(r,g,b);
    m.emissive.copy(m.color);
  }
  // Project once in part space, before the visors fold or the wheels turn.
  function project(mesh,plane){
    const {position:p,uv}=mesh.geometry.attributes;
    for(let i=0;i<p.count;i++)uv.setXY(i,...plane(p.getX(i),p.getY(i),p.getZ(i)));
    uv.needsUpdate=true;
  }
  model.traverse(o=>{
    let m=o.material;
    if(!m?.isMeshStandardMaterial)return;
    const owner=o.parent.name;
    if(owner==='Suspension' && m.name==='11_Saddle'){
      m=o.material=m.clone();
      // Keep the bench's sewn UVs, normal, piping and roughness.
      assign('black-leather.jpg',m,tex=>pigment(m,tex,.46,.48,.51));
    }else if(owner==='Suspension' && m.name==='12_Caramel'){
      m=o.material=m.clone();
      // Both visors have constant UVs in the export. Follow their incline.
      project(o,(x,y,z)=>[x*3.6,.5+3.6*(.89*(y-.915)+.46*(z-.502))]);
      assign('grey-leather.jpg',m,tex=>pigment(m,tex,.63,.65,.68));
    }else if(owner==='Pendant' && ['Interior | oxidised bronze','Mats | bound vinyl'].includes(m.name)){
      m=o.material=m.clone();
      const face=m.name==='Mats | bound vinyl';
      project(o,(x,y,z)=>[.5+19*x,.5+19*(y+.178)+8*(z+.022)]);
      assign('silver.jpg',m,tex=>{
        // Blackened recess under the brighter compass rose and rolled bezel.
        if(face)pigment(m,tex,.15,.16,.18);
        else pigment(m,tex,.64,.69,.77);
        m.metalness=face?.77:.91;m.roughness=face?.43:.27;
        m.bumpMap=tex;m.bumpScale=.000009;
      });
    }else if(m.name==='02_Brightwork' || m.name==='Wheel | Machined alloy'){
      const rim=m.name==='Wheel | Machined alloy';
      project(o,rim ? (x,y,z)=>[2.2*z,2.2*y] : (x,y,z)=>[1.3*(x+.83*z),1.3*(y-.51*z)]);
      // The JPGs contain broad highlights. Use them as linear surface data
      // so the actual reflection still comes from the moving view and PMREM.
      assign(rim?'scratched-chrome.jpg':'chrome.jpg',m,tex=>{
        m.roughnessMap=m.bumpMap=tex;
        m.roughness=rim?.25:.27;
        m.bumpScale=rim?.000055:.00009;
      });
    }else if(m.name==='Wheel | Vulcanised sidewall'){
      // The original U circles the axle, V runs across the section. Sample
      // one of the two tracks and feather into the embossed sidewall.
      m.onBeforeCompile=shader=>{
        shader.uniforms.tread67=tread;
        shader.uniforms.coverage67=coverage;
        shader.fragmentShader='uniform sampler2D tread67;\nuniform float coverage67;\n'+
          shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float across67=vUv.y-.5;
            float crown67=coverage67*(1.-smoothstep(.176,.244,abs(across67)));
            vec2 track67=vec2(clamp(.25+1.02*across67,.008,.492),.5+5.*vUv.x);
            vec3 block67=texture2D(tread67,track67).rgb;
            diffuseColor.rgb=mix(diffuseColor.rgb,block67*.30,crown67);
          `);
      };
      assign('tread.jpg',m,tex=>{tread.value=tex;coverage.value=.94;});
    }
  });
  // Leave GLB materials visible during the asynchronous loads. seat.reset
  // releases all standard texture slots. Only the tread is a custom uniform.
  let disposed=false;
  probe.addEventListener('dispose',()=>{disposed=true;tread.value?.dispose();});
  const loader=new THREE.TextureLoader().setPath('assets_data/materials/');
  for(const [file,materials] of jobs){
    loader.load(file,tex=>{
      if(disposed){tex.dispose();return;}
      tex.name=file;
      tex.wrapS=tex.wrapT=THREE.MirroredRepeatWrapping;
      tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      if(!file.endsWith('chrome.jpg'))tex.encoding=THREE.sRGBEncoding;
      for(const [m,apply] of materials){apply(tex);m.needsUpdate=true;}
    },undefined,()=>console.warn('Impala texture unavailable',file));
  }
}

export function finishCar(THREE,renderer,model) {
  const travel={value:new THREE.Vector3()};
  const studio=new THREE.Scene(), sky=new THREE.Color(.065,.092,.138);
  studio.background=sky;
  // A static forest skyline occludes the sky near the horizon. Prefilter it
  // once into the existing car probe; no extra scene render on driving frames.
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=256;
  const ctx=canvas.getContext('2d'),skyline=ctx.createLinearGradient(0,0,0,256);
  skyline.addColorStop(0,'#a9c5e6');skyline.addColorStop(.62,'#506683');skyline.addColorStop(1,'#070a0e');
  ctx.fillStyle=skyline;ctx.fillRect(0,0,1024,256);
  let seed=1967;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  for(let k=0;k<2;k++){
    ctx.fillStyle=k?'#050b0f':'#192938';
    for(let x=0;x<1024;x+=6+rnd()*17){
      const top=32+42*Math.cos(x*.01227)+rnd()*83+k*37;
      for(const cx of [x,x<512?x+1024:x-1024]){
        ctx.fillRect(cx-1,top,2,256-top);
        for(let j=0;j<22;j++){
          const r=2+8*rnd()+j*.14;
          ctx.beginPath();ctx.arc(cx+(rnd()-.5)*(5+j*1.1),top+j*3,r,0,Math.PI*2);ctx.fill();
        }
      }
    }
  }
  const treeMap=new THREE.CanvasTexture(canvas);
  const horizon=new THREE.Mesh(new THREE.CylinderGeometry(8,8,10,64,1,true),
    new THREE.MeshBasicMaterial({map:treeMap,side:THREE.BackSide,toneMapped:false}));
  horizon.position.y=2;studio.add(horizon);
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
  card(0,4,0,12,10,.48,.64,.86);
  card(2.4,3.7,-3,3,.86,.67,.80,1.12);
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
    baker.dispose();panel.dispose();horizon.geometry.dispose();treeMap.dispose();
    studio.children.forEach(o=>o.material.dispose());
  }
  fitTrim(THREE,renderer,model,probe);
  const seen=new Set();
  model.traverse(o=>{
    const m=o.material;
    if(!m?.isMeshStandardMaterial||seen.has(m))return;
    seen.add(m);
    m.envMap=probe.texture;
    m.envMapIntensity=.45;
    if(m.name==='01_Obsidian'){
      m.envMapIntensity=1.32;
      if(m.isMeshPhysicalMaterial)m.clearcoatRoughness=.31;
      // Green channel of the wear texture stores the road-film gradient.
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n'+
          'diffuseColor.rgb+=vec3(.042,.033,.022)*smoothstep(.235,.44,roughnessFactor);');
      };
    }else if(m.name==='02_Brightwork'){
      m.roughness=.24;m.envMapIntensity=.32;
      // Long, wet chrome strips should not bloom over the neighbouring red lenses.
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
          'outgoingLight=outgoingLight/(1.+.89*max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));\n#include <output_fragment>');
      };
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
    m.customProgramCacheKey=()=>setup.toString()+'-67-runoff';
    m.onBeforeCompile=shader=>{
      setup(shader);
      if(renderer.capabilities.isWebGL2 && ['Glass','01_Obsidian'].includes(m.name)){
        rainFilm(shader,m.name==='Glass',travel);
      }
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',
        '#ifdef TONE_MAPPING\n'+
        'outgoingLight=mix(pow(max(outgoingLight,vec3(0.)),vec3(.69))*.82,outgoingLight,smoothstep(.16,.44,outgoingLight));\n'+
        '#endif\n#include <output_fragment>');
    };
    if(m.map)m.map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    m.needsUpdate=true;
  });
  // One uniform for all wet materials, including newly compiled mirror
  // passes. Integrate air travel separately so braking never resets a bead.
  probe.update=(dt,speed=0)=>{
    const v=travel.value,step=Math.min(.1,Math.max(0,dt));
    v.x+=step;
    v.y+=(Math.min(1,Math.abs(speed)/23)-v.y)*(1-Math.exp(-step*2.8));
    v.z+=v.y*step;
  };
  return probe;
}
