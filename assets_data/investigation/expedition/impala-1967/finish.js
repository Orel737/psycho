// Local reflection lighting. Never replace the mansion's scene.environment.
// Rasterize the route tree transforms once. Each texel spans ~0.5 m and
// stores a crown's upper and lower bounds, branch density, and trunk.
// A car moving around a bend can see off-screen trees over either shoulder.
function standTexture(T,trees){
  const width=256,height=1024,rows=new Uint8Array(width*height*4);
  let seed=1967;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const tree of trees){
    const m=tree.m.elements,h=m[5],r=.396*Math.hypot(m[0],m[2]);
    if(h<1.5||r<.35)continue;
    const x=m[12]+80,z=m[14],base=m[13],bottom=h*(.24+.19*rand());
    const minX=Math.max(0,Math.floor(2*(x-r))),maxX=Math.min(width,Math.ceil(2*(x+r)));
    const minZ=Math.max(0,Math.floor((z-r)*height/560)),maxZ=Math.min(height,Math.ceil((z+r)*height/560));
    for(let j=minZ;j<maxZ;j++)for(let i=minX;i<maxX;i++){
      const dx=(i+.5)*.5-x,dz=(j+.5)*560/height-z,dist2=dx*dx+dz*dz;
      const q=1.-dist2/(r*r)+.31*(rand()-.5);
      if(q<=0)continue;
      const k=4*(j*width+i),shape=Math.sqrt(q);
      const top=Math.min(255,Math.round((base+h*(.55+.43*shape+.08*rand()))*10));
      const low=Math.min(top,Math.max(0,Math.round((base+bottom+h*.17*(1.-shape))*10)));
      rows[k+1]=rows[k]?Math.min(rows[k+1],low):low;
      rows[k]=Math.max(rows[k],top);
      rows[k+2]=Math.min(255,rows[k+2]+(.48+.51*rand())*shape*255);
      if(dist2<.107)rows[k+3]=255;
    }
  }
  const field=new T.DataTexture(rows,width,height);
  field.name='Impala | roadside canopy heights';
  field.minFilter=field.magFilter=T.LinearFilter;
  field.needsUpdate=true;
  return field;
}

function surroundings(T,fallback){
  const u={
    forest67:{value:fallback},weather67:{value:fallback},skyTime67:{value:0},flash67:{value:0},
    useRoute67:{value:0},lights67:{value:Array.from({length:3},()=>new T.Vector4())}
  };
  let group=null,sky=null;
  const release=()=>{
    if(u.forest67.value!==fallback)u.forest67.value.dispose();
    u.forest67.value=u.weather67.value=fallback;
    u.useRoute67.value=0;group=sky=null;
  };
  function follow(pool){
    const root=pool?.parent||null;
    if(root!==group){
      release();
      group=root;
      const trees=root?.userData.roadTrees;
      sky=root?.getObjectByName('Moon and storm clouds')?.material.uniforms;
      if(trees&&sky?.noiseMap){
        u.forest67.value=standTexture(T,trees);
        u.weather67.value=sky.noiseMap.value;
        u.useRoute67.value=1;
      }
    }
    if(!u.useRoute67.value)return;
    u.skyTime67.value=sky.time.value;
    u.flash67.value=sky.lightning.value;
    const lamps=pool.userData.lenses||[];
    let nearest=0;
    for(let i=1;i<lamps.length;i++){
      if(Math.abs(lamps[i].head.z-pool.position.z)<Math.abs(lamps[nearest].head.z-pool.position.z))nearest=i;
    }
    for(let i=0;i<3;i++){
      const head=lamps[nearest+i-1]?.head,v=u.lights67.value[i];
      if(head)v.copy(head).setW(1);
      else v.w=0;
    }
  }
  return {u,follow,release};
}

// Trace the reflected view through the local tree volumes in world space.
// Only the exterior paint and glass run this pass. No cubemap redraws.
const roadReflection=`
  uniform sampler2D forest67, weather67;
  uniform float skyTime67,useRoute67,flash67;
  uniform vec4 lights67[3];
  vec3 routeSpecular67(vec3 origin,vec3 ray){
    float skyVis=1.;
    float cloudY=max(.0,ray.y);
    vec2 cv=ray.xz*(.52/(.29+cloudY))+vec2(.0023*skyTime67,.62);
    float cloud=texture2D(weather67,cv).r;
    float veil=smoothstep(.26,.74,cloud);
    for(int j=0;j<12;j++){
      float i=float(j);
      float d=2.2+i*(1.12+.145*i);
      vec3 p=origin+ray*d;
      vec2 uv=(p.xz+vec2(80.,0.))/vec2(128.,560.);
      vec4 stand=texture2D(forest67,uv);
      vec2 bound=stand.rg*25.5;
      float crown=smoothstep(-.41,.34,p.y-bound.y)*stand.b;
      float along=smoothstep(-.12,.8,bound.x-p.y);
      float shade=max(crown,.95*stand.a)*along;
      skyVis*=1.-shade*(1.-smoothstep(18.,36.,d));
    }
    vec3 skyTint=mix(vec3(.167,.21,.249),vec3(.057,.087,.118),veil);
    skyTint+=vec3(.84,.91,1.)*flash67*(.30+.41*veil);
    vec3 reflected=mix(vec3(.009,.017,.023),skyTint,skyVis);
    vec3 moon=normalize(vec3(-.042,.138,-1.));
    float angular=1.-clamp(dot(ray,moon),0.,1.);
    reflected+=vec3(.82,.895,1.)*(.75*exp(-590.*angular)+.28*exp(-78.*angular))
      *skyVis*(1.-.44*veil);
    for(int j=0;j<3;j++){
      vec4 lens=lights67[j];
      vec3 v=lens.xyz-origin;
      float rr=max(.01,dot(v,v));
      float miss=1.-clamp(dot(v,ray)*inversesqrt(rr),0.,1.);
      float glow=.21*exp(-42.*miss)+1.4*exp(-530.*miss);
      reflected+=vec3(1.,.763,.501)*lens.w*glow*skyVis/(1.+.0019*rr);
    }
    return reflected;
  }
`;

// Object-space microbeads. Coordinates remain attached to the moving glass.
// Reflections roll over the bead normals as the eye or the mirror moves.
function rainFilm(shader,glass,travel,beads,lamp,canopy,road){
  Object.assign(shader.uniforms,road.u);
  if(!glass)shader.uniforms.lamp67=lamp;
  shader.uniforms.canopy67=canopy;
  if(glass)shader.uniforms.beadRelief67=beads;
  shader.uniforms.impalaRain67=travel;
  const channel='varying vec3 wetLocal, panelAcross67;\n';
  shader.vertexShader=channel+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nwetLocal=position;panelAcross67=normalize(modelMatrix[0].xyz);');
  shader.fragmentShader=channel+`
    ${roadReflection}
    uniform vec3 impalaRain67;
    uniform sampler2D canopy67;
    ${glass?'uniform sampler2D beadRelief67;':'uniform vec4 lamp67;'}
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
    ${glass?`
    // The baked cap normals and heights come from the same 32 cm swatch.
    // The swept arc clears the centre and leaves a meniscus near its edge.
    vec2 sheet=pane*vec2(1.,sidePane?1.07:1.39);
    vec2 patch67=sheet*3.125+vec2(.18*sheet.y,.11*sheet.x);
    vec3 cap67=texture2D(beadRelief67,patch67).rgb;
    vec2 relief67=(cap67.rg*255.-128.)/127.;
    float windshield=step(.18,wetLocal.z);
    vec2 blade=vec2(min(abs(pane.x-.25),abs(pane.x+.45)),(pane.y-.595)*1.39);
    float arc=length(blade)-.426;
    float wiped=windshield*(1.-smoothstep(-.008,.018,arc));
    float ridge=windshield*(1.-smoothstep(.001,.006,abs(arc)));
    float close67=1.-smoothstep(1.1,2.65,wetDistance);
    float wet67=smoothstep(.02,.36,cap67.b)*close67*(1.-.58*wiped);
    wet67*=sidePane?.62:1.;
    wetBend=wet67*vec3(relief67.x,relief67.y,0.)*.78;
    wetSpark=wet67*(.128*smoothstep(.08,.59,-relief67.y)
      +1.29*exp(-14.*dot(relief67-vec2(.27,.48),relief67-vec2(.27,.48))));
    wetSpark+=.099*ridge*close67;
    amount=wet67*.93+ridge*.09*close67;
    `:''}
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
      wetSpark+=coverage*(.62*head*max(0.,1.-5.*dot(glintUV,glintUV))+.042*wake);
    }
    ${glass?'':'if(!gl_FrontFacing || (wetAxis.y>.72 && inverseTransformDirection(normal,viewMatrix).y<0.)){amount=0.;wetTrail=0.;wetSpark=0.;wetBend=vec3(0.);}'}
    normal=normalize(normal+wetBend);
    #ifdef USE_CLEARCOAT
      clearcoatNormal=normalize(clearcoatNormal+wetBend);
    #endif
    roughnessFactor=mix(roughnessFactor,.067,max(amount,wetTrail));
  `).replace('#include <output_fragment>',`
    float glint=${glass?'0.':'amount*pow(max(.0,1.-length(delta-vec2(-.29,.32))),3.)'};
    outgoingLight+=vec3(.41,.51,.64)*(glint+wetSpark);
    ${glass?`
    // The rear pane is the only glass beyond the rear bench in part space.
    // Carry the moving skyline over the curved glass from outside the car.
    if(wetLocal.z< -1.04 && wetDistance>2.6){
      vec3 eye67=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      vec3 paneNormal67=inverseTransformDirection(normal,viewMatrix);
      vec3 ray67=reflect(-eye67,normalize(paneNormal67+.076*wetLocal.x*panelAcross67));
      vec3 hit67=cameraPosition-eye67*wetDistance+ray67*11.;
      vec2 skyline67=vec2(hit67.z*.018+hit67.x*.043,hit67.y*.055);
      float sky67=smoothstep(.047,.58,texture2D(canopy67,skyline67).b);
      float high67=smoothstep(.67,.95,wetLocal.y);
      float fade67=smoothstep(2.6,4.,wetDistance);
      outgoingLight=mix(outgoingLight,outgoingLight*.47+
        vec3(.022,.04,.056)*sky67*(.5+.8*high67),fade67);
      diffuseColor.a+=fade67*.054*sky67;
      if(useRoute67>.5){
        vec3 local67=routeSpecular67(cameraPosition-eye67*wetDistance,ray67);
        outgoingLight=mix(outgoingLight,.31*outgoingLight+.83*local67,fade67);
        diffuseColor.a+=fade67*.16;
      }
    }`:`
    // At chase distance individual drops are subpixel. Keep a sparse, filtered
    // highlight per patch, anchored to the paint rather than the screen.
    vec2 cluster=mat2(.94,.34,-.34,.94)*wetLocal.xz*18.5;
    vec3 drop=beadSeed67(floor(cluster));
    vec2 center=fract(cluster)-.13-.74*drop.xy;
    float footprint=clamp(length(fwidth(cluster))*.29,.065,.29);
    float sparkle=(1.-smoothstep(.005,footprint,length(center)))*smoothstep(.49,.98,drop.z);
    vec3 surface67=inverseTransformDirection(normal,viewMatrix);
    float roof=smoothstep(.68,.95,surface67.y);
    float coat=roof*smoothstep(2.5,5.,wetDistance)*(1.-smoothstep(10.,15.,wetDistance));
    // Keep the prefiltered base while the water film resolves the skyline.
    vec3 eye67=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
    vec3 origin67=cameraPosition-eye67*wetDistance;
    vec3 ray67=reflect(-eye67,normalize(surface67+panelAcross67*(wetLocal.x*.092*roof)));
    float reach67=4.6/sqrt(.008+ray67.x*ray67.x);
    vec3 hit67=origin67+reach67*ray67;
    vec2 crownUV=vec2(hit67.z*.018+hit67.x*.043,hit67.y*.062);
    float canopyLight=smoothstep(.045,.62,texture2D(canopy67,crownUV).b);
    float sky67=mix(canopyLight,1.,smoothstep(.89,1.23,crownUV.y));
    outgoingLight*=1.-coat*.48*(1.-sky67);
    // The rounded roof has a broad wet highlight. On the flatter boot lid
    // the crown reflects a narrower band just below the rear window.
    float band=exp(-pow(abs(wetLocal.z+.32)*3.4,2.0))*smoothstep(.016,.54,.76-abs(wetLocal.x));
    // The light pool is below its pole. Reconstruct the bulb and use
    // its half-vector so the highlight travels from hood to roof to boot.
    vec3 toLens=(viewMatrix*vec4(lamp67.xyz+vec3(0.,1.02,0.),1.)).xyz+vViewPosition;
    vec3 halfRay=normalize(normalize(toLens)+normalize(vViewPosition));
    float spec=clamp(dot(normal,halfRay),0.,1.);
    float reflection=(.28*pow(spec,39.)+.95*pow(spec,253.))/(1.+dot(toLens,toLens)*.012);
    outgoingLight+=coat*lamp67.w*vec3(1.,.828,.604)*reflection*(.84+.57*sparkle);
    outgoingLight+=coat*(vec3(.012,.021,.035)*sky67+vec3(.142,.155,.17)*sparkle+
      vec3(.019,.028,.042)*band*sky67);
    if(useRoute67>.5 && wetDistance>2.55 && wetDistance<16. && ray67.y>-.08){
      vec3 local67=routeSpecular67(origin67,ray67);
      float fresnel67=pow(1.-clamp(dot(eye67,surface67),0.,1.),3.);
      float sheen67=(.18+.48*fresnel67+.13*roof)*smoothstep(-.08,.11,ray67.y);
      vec3 film67=local67*sheen67*(1.+1.7*sparkle);
      float strength67=smoothstep(2.55,4.6,wetDistance)*(1.-smoothstep(13.,16.,wetDistance));
      outgoingLight=mix(outgoingLight,outgoingLight*(.76-.39*roof)+film67,strength67);
    }
    `}
    ${glass?'diffuseColor.a=min(1.,diffuseColor.a+.54*amount+.35*wetTrail);':''}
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
    if((o.name==='Trunk'||owner==='Trunk'||owner==='Suspension') && m.name==='01_Obsidian'){
      // The donor's pressed ridge projects almost 5 cm above the boot.
      // Continue the lid's profile onto the fixed return below its shut line,
      // otherwise the last 8 cm stand up like a fin on the rear panel.
      const {position:p,normal:n}=o.geometry.attributes;
      const fixed=owner==='Suspension';
      const v=new THREE.Vector3();
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)+(fixed?1.638:0);
        if(Math.abs(x)>.095 || (fixed && (z>-.86||z<-.947)))continue;
        const return67=Math.max(0,-z-.862);
        const plane=(fixed?.633:0)-.003+.121*z-.038*z*z-7.2*return67*return67;
        if(y<=plane-.008)continue;
        if(y>plane)p.setY(i,plane+(y-plane)*.115);
        if(n.getY(i)>.03 || y>plane+.005){
          v.set(x*.61,1,-.121+.076*z-14.4*return67).normalize();
          n.setXYZ(i,v.x,v.y,v.z);
        }
      }
      p.needsUpdate=n.needsUpdate=true;
    }else if(owner==='Suspension' && (m.name==='09_Carpet'||m.name==='08_Rubber')){
      // The boot liner has a level top edge, but the lid slopes down.
      // Follow the underside at the rear, including the seal at the lip.
      const p=o.geometry.attributes.position;
      for(let i=0;i<p.count;i++){
        const x=Math.abs(p.getX(i)),z=p.getZ(i);
        if(z>-2.12||x<.656||x>.732)continue;
        const limit=.518+.177*(z+2.25);
        if(p.getY(i)>limit)p.setY(i,limit);
      }
      p.needsUpdate=true;
    }else if(owner==='Suspension' && m.name==='11_Saddle'){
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
  const travel={value:new THREE.Vector3()},lamp={value:new THREE.Vector4(0,0,0,0)};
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
          const branch=(rnd()-.5)*(4+j*1.8);
          const y=top+j*3;
          ctx.beginPath();ctx.moveTo(cx,y);ctx.lineTo(cx+branch,y-2);
          ctx.lineTo(cx+branch*.3,y+4);ctx.fill();
          for(let leaf=0;leaf<4;leaf++){
            const r=1.+rnd()*(1.35+j*.12);
            ctx.beginPath();ctx.arc(cx+branch*rnd(),y-1+4*rnd(),r,0,Math.PI*2);ctx.fill();
          }
        }
      }
    }
  }
  const treeMap=new THREE.CanvasTexture(canvas);
  treeMap.wrapS=THREE.RepeatWrapping;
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
  // Overcast light, the warm porch and two long sources for the pillars.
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
    baker.dispose();panel.dispose();horizon.geometry.dispose();
    if(!probe)treeMap.dispose();
    studio.children.forEach(o=>o.material.dispose());
  }
  const canopy={value:treeMap};
  const road=surroundings(THREE,treeMap);
  probe.addEventListener('dispose',road.release);
  probe.addEventListener('dispose',()=>treeMap.dispose());
  fitTrim(THREE,renderer,model,probe);
  const beads={value:null};
  if(renderer.capabilities.isWebGL2){
    const tex=new THREE.TextureLoader().load(new URL('./terrain/glass-beads.png',import.meta.url).href);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.anisotropy=2;
    beads.value=tex;
    probe.addEventListener('dispose',()=>tex.dispose());
  }
  const tailLight={value:0};
  let tailMesh;
  const seen=new Set();
  model.traverse(o=>{
    const m=o.material;
    if(!m?.isMeshStandardMaterial||seen.has(m))return;
    if(m.name==='Tail | striated ruby lens')tailMesh=o;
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
    }else if(m.name==='Letters'||m.name==='Plate | midnight ink'){
      // The streetlight sits just above the trunk at the fork. Keep the
      // cream enamel from blooming across the much smaller stamped letters.
      const ink=m.name==='Plate | midnight ink';
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying float plateMask;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nplateMask=step(2.55,abs(position.z));');
        shader.fragmentShader='varying float plateMask;\n'+shader.fragmentShader.replace('#include <output_fragment>',`
          outgoingLight=outgoingLight/(1.+plateMask*${ink?'11.':'2.3'}*max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));
          #include <output_fragment>
        `);
      };
      m.defines={...m.defines,PLATE_INK:ink?1:0};
    }else if(m.name==='04_Dash'){
      m.roughness=.53;
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
          vec3 N67=inverseTransformDirection(normal,viewMatrix);
          float skyFill67=smoothstep(.18,.96,N67.y);
          float rim67=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
          outgoingLight+=skyFill67*(vec3(.009,.013,.018)+vec3(.032,.037,.04)*rim67);
          #include <output_fragment>
        `);
      };
    }else if(m.name==='02_Brightwork'){
      m.roughness=.211;m.envMapIntensity=.45;
      // Roll the skyline over the pressed radius of the bumper. Its centre
      // is one flat quad in the export, even along the long polished lip.
      m.onBeforeCompile=shader=>{
        shader.uniforms.tailLight67=tailLight;
        shader.vertexShader='varying vec3 trim67;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\ntrim67=position;');
        shader.fragmentShader='varying vec3 trim67; uniform float tailLight67;\n'+
          shader.fragmentShader.replace('#include <output_fragment>',`
            outgoingLight=outgoingLight/(1.+.89*max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));
            if(trim67.z< -2.55 && trim67.y<.23){
              vec3 view67=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
              float corner67=smoothstep(.84,.986,abs(trim67.x));
              float lip67=trim67.y-.173-.032*view67.y+.012*corner67;
              float seam67=exp(-abs(lip67)*102.);
              float white67=.33+.69*corner67+.58*exp(-abs(trim67.x)*4.);
              float sky67=smoothstep(-.012,.002,lip67)*(1.-smoothstep(.009,.055,lip67));
              vec3 chrome67=vec3(.55,.69,.85)*sky67*.24+seam67*white67*vec3(1.,.94,.86);
              float side67=abs(abs(trim67.x)-.57);
              chrome67+=tailLight67*vec3(.72,.021,.005)*smoothstep(.178,.229,trim67.y)*(1.-smoothstep(.08,.33,side67));
              outgoingLight=outgoingLight*mix(.36,.87,sky67)+chrome67;
            }else if(trim67.z< -1.04 && trim67.y>.66){
              outgoingLight+=vec3(.06,.085,.115)*max(.12,normal.y+.32);
            }
            #include <output_fragment>
          `);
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
        rainFilm(shader,m.name==='Glass',travel,beads,lamp,canopy,road);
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
  probe.update=(dt,speed=0,pool=null)=>{
    if(renderer.capabilities.isWebGL2)road.follow(pool);
    if(tailMesh)tailLight.value=Math.min(1.,.31*tailMesh.material.emissiveIntensity);
    if(pool)lamp.value.copy(pool.position).setW(.1*pool.intensity);
    else lamp.value.w=0;
    const v=travel.value,step=Math.min(.1,Math.max(0,dt));
    v.x+=step;
    v.y+=(Math.min(1,Math.abs(speed)/23)-v.y)*(1-Math.exp(-step*2.8));
    v.z+=v.y*step;
  };
  return probe;
}
