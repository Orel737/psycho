'use strict';
// The ground and a sparse blade layer are persistent. Only a compact ring of
// detailed blades follows the player, including in the CCTV and mirror views.
const MansionGrass=(()=>{
  let patch,updateGrass,woodland;
  // The porch steps share a material with the path. Keep their colour
  // matched, but let the pooled water stop just below the first riser.
  const seconds={get value(){return performance.now()*.001;}};
  const entryLamp={get value(){return window.__PORCH_LANTERNS?.circuit.value??0;}};
  const smooth=(x,a,b)=>{
    const t=Math.min(1,Math.max(0,(x-a)/(b-a)));
    return t*t*(3-2*t);
  };
  function height(x,z){
    const a=Math.abs(x);
    if((a<9.25&&z>-13.62&&z<2.56)||(a<1.45&&z>=2.56&&z<9.82))return 0;
    // Keep the roots of walls and paved steps level. Never bury the
    // parked tyres, or expose the flat upper face of the base GLB.
    const lane=Math.abs(x-5.65),track=Math.abs(Math.abs(x-5.65+.087*Math.sin(.51*z)+.044*Math.cos(z*2.6))-.879);
    const opening=Math.max(smooth(a,1.45,2.36),smooth(z,9.82,10.6));
    const yard=smooth(z,2.56,4.15)*opening;
    const car=smooth(z,6.35,7.05)*(1-smooth(z,12.48,13.4))*(1-smooth(lane,1.04,1.43));
    const noise=.51+.22*Math.sin(x*2.37+z*.77)+.13*Math.cos(z*2.53-.71*x)
      +.09*Math.sin(4.67*x-2.54*z)+.05*Math.sin(7.11*x+6.89*z);
    const edge=Math.max(0,a-19,-z-22);
    const entrance=smooth(z,12.54,14.02)*(1-smooth(lane,2.5,3.27));
    const trough=Math.exp(-((track/.234)**2));
    const bank=Math.exp(-(((track-.39)/.183)**2));
    // Broad grassed spoil banks flank the entrance, interrupted by low
    // footpaths. Build relief above the flat plinth under the courtyard;
    // only descend below it once the plinth has ended at world Z 12.5.
    const rolling=.45+.26*Math.sin(.79*x+.23*z+Math.sin(.58*z))
      +.19*Math.cos(.94*z-.33*x)+.1*Math.cos(1.22*x+.84*z);
    const bankLine=2.64+.21*Math.sin(.82*z)+.19*Math.cos(1.73*z);
    const berm=Math.exp(-(((lane-bankLine)/.82)**2))*smooth(z,6,14.6);
    const wild=smooth(lane,1.56,2.95)*(1-smooth(z,22,30));
    const hummock=wild*(.024+.16*rolling*rolling+.046*noise)
      +berm*(.075+.061*noise)+.014*noise*Math.sin(1.2*z+.6*x);
    const soil=.004+yard*(1-car)*(.048*noise+hummock);
    // A pair of low, broad washouts straddles the gate. Damp humps between
    // them break up the tracks and interrupt the reflection of the lamps.
    const scour=Math.exp(-(((x-5.24)/1.19)**2+((z-16.37)/.78)**2))
      +Math.exp(-(((x-6.72)/.64)**2+((z-19.64)/1.02)**2));
    const crown=Math.exp(-((lane/.57)**2))*(.018+.019*Math.sin(z*1.05));
    const entry=.042*noise+.048*bank-.044*trough+.013*Math.sin(3.61*z+x*1.73)
      -.081*scour+.011*Math.sin(7*x+5*z)*Math.sin(4*x-3*z)
      +crown+.053*berm+.051*wild*rolling;
    // Continue the apron past the fence, feathering below the wooded bank
    // at a different depth for each X. The road itself takes over at Z 21.
    const threshold=20+smooth(lane,2.2,3.04)*(4.1+2.1*Math.sin(1.13*x)+1.02*Math.cos(3.21*x));
    const sink=smooth(z,threshold,threshold+2.2+6*smooth(lane,2.4,3.6));
    return soil*(1-entrance)+entrance*entry-Math.min(.078,edge*.026)*(1-entrance)-.45*sink;
  }
  let drainage;
  let loam;
  // A level water surface in the low parts of the entrance. The sculpted
  // yard, gravel and the temporary route all depth-test against this same
  // sheet. Its edge stays in place when the driver walks to the boot.
  function gateWater(){
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(4.8,7.4),
      new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,fog:true,
        uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          lawnRain:{value:drainage},lawnTime:seconds,lantern:entryLamp},
        vertexShader:`
          #include <fog_pars_vertex>
          varying vec3 at;
          void main(){
            at=(modelMatrix*vec4(position,1.)).xyz;
            vec4 mvPosition=viewMatrix*vec4(at,1.);
            gl_Position=projectionMatrix*mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader:`
          #include <common>
          #include <fog_pars_fragment>
          uniform sampler2D lawnRain;
          uniform float lawnTime,lantern;
          varying vec3 at;
          void main(){
            vec3 eye=normalize(cameraPosition-at);
            vec2 water=at.xz;
            vec2 cell=water*3.75;
            vec3 randomDrop=texture2D(lawnRain,(floor(cell)+.5)/128.).rgb;
            vec2 v=fract(cell)-.5+.23*(randomDrop.xy-.5);
            float age=fract(lawnTime*(.71+.44*randomDrop.z)+randomDrop.y);
            float r=length(v)-age*.36;
            float ring=sin(65.*r)*exp(-21.*abs(r))*(1.-age);
            vec2 flow=texture2D(lawnRain,water*vec2(.034,.148)-vec2(lawnTime*.016,0.)).gb-.5;
            vec2 slope=.036*flow+.48*ring*v;
            vec3 ray=reflect(-eye,normalize(vec3(slope.x,1.,slope.y)));
            vec2 wall=at.xy+ray.xy*at.z/max(.02,-ray.z);
            float manor=step(ray.z,-.02)*(1.-smoothstep(8.9,9.6,abs(wall.x)))
              *(1.-smoothstep(6.2,7.4,wall.y));
            float wet=pow(1.-clamp(eye.y,0.,1.),3.);
            vec3 col=mix(vec3(.041,.036,.031),vec3(.19,.239,.296),.37+.63*wet);
            col*=1.-manor*.76;
            col+=vec3(1.,.63,.27)*lantern*exp(-length((wall-vec2(-1.32,1.92))*vec2(3.2,.91)));
            col+=vec3(.25,.32,.38)*abs(ring);
            float fringe=smoothstep(13.,14.1,at.z)*(1.-smoothstep(19.75,20.44,at.z));
            gl_FragColor=vec4(col,fringe*(.61+.34*wet));
            #include <tonemapping_fragment>
            #include <encodings_fragment>
            #include <fog_fragment>
          }`
      }));
    mesh.name='Flooded wheel channels';
    mesh.position.set(5.65,-.006,16.75);
    mesh.rotation.x=-Math.PI/2;
    mesh.renderOrder=1;mesh.raycast=()=>{};
    return mesh;
  }
  function wetGround(material,stone){
    // One small, repeating field supplies independent terrain heights,
    // gravel and wave slopes. The water advances in metres, not screen UV.
    if(!drainage){
      const n=128,data=new Uint8Array(n*n*4);
      let seed=1187;
      for(let i=0;i<data.length;i++)data[i]=(seed=Math.imul(1664525,seed)+1013904223)>>>24;
      drainage=new THREE.DataTexture(data,n,n);
      drainage.wrapS=drainage.wrapT=THREE.RepeatWrapping;
      drainage.generateMipmaps=true;
      drainage.minFilter=THREE.LinearMipmapLinearFilter;
      drainage.magFilter=THREE.LinearFilter;
      drainage.needsUpdate=true;
    }
    if(!stone&&!loam){
      loam=new THREE.TextureLoader().load('./assets_data/materials/soil.jpg');
      loam.wrapS=loam.wrapT=THREE.MirroredRepeatWrapping;
      loam.encoding=THREE.sRGBEncoding;loam.anisotropy=4;
    }
    material.customProgramCacheKey=()=>stone?'yard-wet-paving':'yard-wet-moss';
    material.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{yardClock:seconds,yardPower:entryLamp,yardFlow:{value:drainage}});
      if(!stone)s.uniforms.yardSoil={value:loam};
      const varying='varying vec3 yardWorld;\n';
      s.vertexShader=varying+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nyardWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader=varying+`
        uniform sampler2D yardFlow;
        uniform float yardClock,yardPower;
        ${stone?'':'uniform sampler2D yardSoil;'}
      `+s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 yard=yardWorld.xz;
        vec4 grit=texture2D(yardFlow,yard*.73)-.5;
        vec4 hollows=texture2D(yardFlow,yard*vec2(.009,.014))-.5;
        float runnels=texture2D(yardFlow,yard*vec2(.083,.049)).r-.5;
        float indent=hollows.r+.39*hollows.g+.27*runnels+.085*grit.r;
        float apron=smoothstep(2.47,3.18,yard.y);
        float exposed=${stone?'apron*smoothstep(.68,.98,dot(inverseTransformDirection(normal,viewMatrix),vec3(0.,1.,0.)))':'1.'};
        float low=${stone?'smoothstep(.028,.040,.062-yardWorld.y)':'1.-smoothstep(1.48,4.9,abs(yard.x))'};
        float basin=${stone?'(.22-.041*abs(yard.y-5.41))':'-.12+.115*low'};
        float pool=exposed*smoothstep(.159,.248,indent+basin)*${stone?'low':'1.'};
        float damp=exposed*smoothstep(-.27,.14,indent+basin);
        ${stone?'':`
        float lane=abs(yard.x-5.65+.087*sin(.51*yard.y)+.044*cos(yard.y*2.6));
        float tread=1.-smoothstep(.11,.35,abs(lane-.879)+.07*runnels);
        float drive=smoothstep(7.9,12.85,yard.y)*(1.-smoothstep(1.81,3.28,lane+.75*hollows.x+.41*runnels));
        vec3 loam=texture2D(yardSoil,vec2(yard.x-5.65,9.75-yard.y)/2.32).rgb;
        float exposedEarth=drive*clamp(.86+.08*tread+.39*hollows.g,0.,1.);
        float wash=smoothstep(.006,.038,-yardWorld.y+.011*indent)*(1.-smoothstep(19.9,21.,yard.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,loam*(.92-.12*tread+.45*grit.b+.39*runnels),exposedEarth);
        float leafMix=(.39+.57*smoothstep(12.,26.,yard.y))*smoothstep(.12,.54,.48+indent);
        diffuseColor.rgb=mix(diffuseColor.rgb,loam*vec3(.49,.56,.46),leafMix*(1.-drive));
        diffuseColor.rgb*=.84+.32*smoothstep(.005,.137,yardWorld.y)+.21*runnels;
        pool=max(pool*.41,drive*wash);
        damp=max(damp,drive*(.23+.18*tread+.51*wash));
        `}
        float wetYard=clamp(.58*pool+.42*damp,0.,1.);
        roughnessFactor=mix(roughnessFactor,.217,wetYard);
        diffuseColor.rgb*=1.-.38*wetYard;
      `).replace('#include <output_fragment>',`
        vec3 yardEye=normalize(cameraPosition-yardWorld);
        float nearYard=1.-smoothstep(15.,27.,distance(cameraPosition,yardWorld));
        ${stone?'':`
        outgoingLight+=exposedEarth*vec3(.044,.041,.037)*(.88+.73*grit.a+.52*runnels)*(1.-.8*pool);
        `}
        if(nearYard>0. && exposed>0. && yardEye.y>0.){
          // Short concentric wavelets. Keep each ring within its cell and
          // taper subpixel waves out before they start to shimmer.
          vec2 cell=yard*2.83;
          vec3 drop=texture2D(yardFlow,(floor(cell)+.5)/128.).rgb;
          float age=fract(yardClock*(.84+.79*drop.z)+drop.y);
          vec2 v=fract(cell)-.5+.32*(drop.xy-.5);
          float r=length(v)-age*.37;
          float wave=sin(65.*r)*exp(-21.*abs(r))*(1.-age)*pool;
          vec2 flow=texture2D(yardFlow,yard*vec2(.047,.291)-yardClock*vec2(.016,.009)).gb-.5;
          vec2 warp=wave*v*.55+.019*flow+grit.gb*(.17-.125*pool);
          vec3 bounce=reflect(-yardEye,normalize(vec3(warp.x,1.,warp.y)));
          // Intersect the reflected ray with the front wall and rail plane.
          // Broken columns and dark eaves interrupt the cool sky reflection.
          float wallRay=yard.y/max(.01,-bounce.z);
          vec2 wallHit=yardWorld.xy+bounce.xy*wallRay;
          float facade=apron*(1.-smoothstep(8.92,9.36,abs(wallHit.x)))*
            (1.-smoothstep(6.54,7.2,wallHit.y))*step(bounce.z,-.01);
          float postX=abs(yard.x+bounce.x*(yard.y-2.35)/max(.01,-bounce.z));
          float rail=1.-smoothstep(.08,.17,abs(mod(postX-.055,3.46)-1.73));
          float fresnel=.19+.81*pow(1.-clamp(yardEye.y,0.,1.),3.);
          float sky=(1.-facade*.72)*(1.-.74*rail*facade);
          vec3 glints=vec3(.105,.157,.221)*sky*fresnel*(.26*damp+.88*pool);
          glints+=vec3(.15,.22,.27)*abs(wave);
          // Project the actual coach lamp onto the wet plane. The broken
          // reflection tracks both the walking camera and the circuit.
          vec3 source=vec3(-1.32,1.92,.39)-yardWorld;
          float powered=apron*yardPower*(1.-smoothstep(6.,10.,length(source)));
          vec2 miss=mix(source.xz,cameraPosition.xz-yard,source.y/(source.y+max(.01,cameraPosition.y-yardWorld.y)));
          miss+=warp*3.65;
          vec2 blur=miss/vec2(.18,.66);
          float streak=1./(1.+dot(blur,blur));
          glints+=vec3(1.,.51,.195)*powered*(streak*streak*(.13+.88*pool)+.068*damp*streak);
          vec3 bounceLight=vec3(.072,.085,.106)+powered*vec3(.64,.39,.191)/(1.+.32*dot(source,source));
          float fleck=clamp(.88+.9*grit.a+.42*runnels,.15,1.48);
          outgoingLight+=nearYard*exposed*(glints*fleck+${stone?'1.':'1.28'}*bounceLight*diffuseColor.rgb);
        }
        #include <output_fragment>
      `);
    };
  }
  function paving(shell){
    const walk=shell.getObjectByName('Yard_Walkway_Concrete');
    if(!walk?.material?.isMeshStandardMaterial)return;
    const local=walk.material.clone();
    wetGround(local,true);
    walk.material=local;
    for(let i=0;i<3;i++){
      const step=shell.getObjectByName('Porch_Step_'+i);
      if(step)step.material=local;
    }
  }
  const caches=[[-5.12,-18.35],[-7.76,-18.79],[-5.21,-20.95]];
  function clearing(x,z){
    const a=Math.abs(x);
    return (a<9.42&&z> -13.79&&z<2.58)||(a<1.52&&z>=2.58&&z<=9.86)||
      caches.some(([cx,cz])=>(x-cx)**2+(z-cz)**2<.75**2);
  }
  function build(){
    let seed=85431;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const group=new THREE.Group();group.name='Mansion lawn';
    const small=matchMedia('(pointer:coarse)').matches;
    const canvas=document.createElement('canvas');
    const n=canvas.width=canvas.height=small?512:1024;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#39382b';ctx.fillRect(0,0,n,n);
    // Moss, fallen straw and dark soil. Wrap strokes across the edges of the tile.
    const tau=2*Math.PI;
    for(let i=0;i<260;i++){
      const x=rand()*n,y=rand()*n,r=(.012+.122*rand())*n;
      const rgb=rand()<.65?'74,91,46':'32,29,23';
      for(const u of [x,x<n/2?x+n:x-n])for(const v of [y,y<n/2?y+n:y-n]){
        if(u+r<0||u-r>n||v+r<0||v-r>n)continue;
        const grad=ctx.createRadialGradient(u,v,0,u,v,r);
        grad.addColorStop(0,'rgba('+rgb+',.68)');grad.addColorStop(1,'rgba('+rgb+',0)');
        ctx.fillStyle=grad;ctx.fillRect(u-r,v-r,2*r,2*r);
      }
    }
    const palette=['#171c11','#414c2a','#717142','#807452','#292d1a','#b4a36a'];
    ctx.globalAlpha=.45;
    for(let k=0;k<palette.length;k++){
      ctx.strokeStyle=palette[k];ctx.lineWidth=(k===5?.84:1.7)*n/1024;
      for(let j=0;j<(k===5?4:19);j++){
        ctx.beginPath();
        for(let i=0;i<460;i++){
          const x=rand()*n,y=rand()*n,len=n*(.002+.019*rand());
          const a=tau*rand()+Math.sin(x*8/n),dx=len*Math.cos(a),dy=len*Math.sin(a);
          for(let u=0;u<2;u++){
            const xx=x+(u&&x+dx<0?n:u&&x+dx>n?-n:0),yy=y+(u&&y+dy<0?n:u&&y+dy>n?-n:0);
            if(u&&xx===x&&yy===y)break;
            ctx.moveTo(xx,yy);ctx.quadraticCurveTo(xx+.5*dx-.17*dy,yy+.5*dy+.17*dx,xx+dx,yy+dy);
          }
        }
        ctx.stroke();
      }
    }
    const map=new THREE.CanvasTexture(canvas);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.encoding=THREE.sRGBEncoding;map.anisotropy=4;
    const points=[],uv=[],indices=[],xs=[],zs=[];
    // Concentrate samples on the walkable yard and the two wheel cuts.
    for(let x=-23;x<=23;x+=x>=3&&x<8.5?.125:x>=-9&&x<10?.25:.5)xs.push(x);
    for(let z=-25;z<=36;z+=z>=11&&z<21?.125:z>=2.5&&z<28?.25:.5)zs.push(z);
    for(let j=0;j<zs.length;j++)for(let k=0;k<xs.length;k++){
      const x=xs[k],z=zs[j],i=points.length/3,w=xs.length;
      // Avoid coplanar edges along the zero-level GLB courtyard slab.
      points.push(x,height(x,z)||.003,z);uv.push(x/3.7,-z/3.7);
      if(!k||!j||(x>-9&&x<=9&&z>-13.5&&z<=2.5))continue;
      indices.push(i-w-1,i-1,i,i,i-w,i-w-1);
    }
    const base=new THREE.BufferGeometry();
    base.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    base.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    base.setIndex(indices);base.computeVertexNormals();
    const lawn=new THREE.Mesh(base,new THREE.MeshStandardMaterial({map,roughness:1,emissiveMap:map,emissive:0x485163}));
    wetGround(lawn.material,false);
    lawn.name='Moss and straw';lawn.receiveShadow=true;lawn.raycast=()=>{};group.add(lawn);
    const water=gateWater();group.add(water);
    const pos=[],colors=[],faces=[];
    for(let j=0;j<(small?7:12);j++){
      const a=rand()*tau,h=.063+.19*rand(),x=.19*(rand()-.5),z=.19*(rand()-.5);
      const dx=Math.cos(a),dz=Math.sin(a),bend=.023+.115*rand(),w=.006+rand()*.009;
      const k=pos.length/3;
      for(const [t,b,side] of [[0,0,-1],[0,0,1],[.59,.28,-.71],[.59,.28,.71],[1,1,0]]){
        pos.push(x+dx*bend*b-dz*w*side,t*h,z+dz*bend*b+dx*w*side);
        colors.push(.036+.23*t,.052+.29*t,.023+.063*t);
      }
      faces.push(k,k+2,k+1,k+1,k+2,k+3,k+2,k+4,k+3);
    }
    function blades(indices){
      const geom=new THREE.BufferGeometry();
      geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geom.setIndex(indices);geom.computeVertexNormals();
      return geom;
    }
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.94});
    const count=small?4500:11300;
    // Three persistent blades use one triangle each. Match the same tips and
    // anchors in both levels so the silhouettes remain stable when moving.
    const grass=new THREE.InstancedMesh(blades([0,1,4,5,6,9,10,11,14]),mat,count),dummy=new THREE.Object3D();
    grass.name='Bent meadow grass';grass.frustumCulled=false;grass.raycast=()=>{};
    let i=0;
    for(let j=0;i<count*6&&i<count;j++){
      const x=rand()*39-19.5,z=rand()*45.75-22.25;
      if(clearing(x,z))continue;
      if(z>10.9&&Math.abs(x-5.65)<1.84+.39*Math.sin(z))continue;
      const density=.55+.22*Math.sin(x*2+z)*Math.cos(z*1.32)+.2*Math.sin(.9*x-2*z);
      if(rand()>density)continue;
      // Keep the same turf below the parked car. Flatten blades along the two wheel paths.
      const tyre=Math.abs(Math.abs(x-5.65)-.879);
      const pressed=z>6.95?1-.91*Math.exp(-((tyre/.245)**2)):1;
      const cut=Math.min(pressed,x>4.63&&x<6.67&&z>7&&z<12.53?.55:1);
      const apron=1-.82*smooth(z,11.5,14.5)*(1-smooth(Math.abs(x-5.65),1.7,2.61));
      const tufts=1+.76*smooth(Math.abs(x-5.65),1.85,2.64)*smooth(z,4.1,10.6)*density;
      dummy.position.set(x,height(x,z)-.008,z);dummy.rotation.y=rand()*tau;
      dummy.scale.set(1.15+rand(),(.27+rand()*.76*density)*cut*apron*tufts,1.15+rand());
      dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);
      grass.setColorAt(i++,new THREE.Color().setRGB(.38+rand()*.32,.25+.29*density,.38+rand()*.22));
    }
    grass.count=i;group.add(grass);
    // The verge survives dismounting. Concentrate loose stones on the
    // banks and between wheel channels rather than filling the tyre beds.
    const chip=new THREE.IcosahedronGeometry(1,0);
    const stone=chip.attributes.position;
    for(let j=0;j<stone.count;j++){
      const x=stone.getX(j),y=stone.getY(j),z=stone.getZ(j);
      stone.setXYZ(j,x*(.84+.23*z),y+.15*x*z,z*(1+.22*y));
    }
    chip.computeVertexNormals();
    const gravel=new THREE.InstancedMesh(chip,new THREE.MeshStandardMaterial({
      roughness:.48,emissive:0x07090a
    }),small?280:624);
    gravel.name='Driveway gravel';gravel.receiveShadow=true;gravel.raycast=()=>{};
    for(let j=0;j<gravel.count;){
      const edge=rand()<.75,side=rand()<.5?-1:1;
      const x=5.65+side*(edge?1.28+1.02*rand():.55*rand());
      const z=11.7+8.5*rand(),cluster=3+Math.floor(rand()*8);
      for(let k=0;k<cluster&&j<gravel.count;k++){
        const u=x+.34*(rand()-.5),v=z+.77*(rand()-.5);
        const r=(.012+.052*rand()**3)*(edge?1.32:.87);
        dummy.position.set(u,height(u,v)-r*.084,v);
        dummy.rotation.set(.34*(rand()-.5),rand()*tau,.48*(rand()-.5));
        dummy.scale.set(r,.35*r+.22*r*rand(),r*(.63+.62*rand()));
        dummy.updateMatrix();gravel.setMatrixAt(j,dummy.matrix);
        const tone=.055+.232*rand()**2;
        gravel.setColorAt(j++,new THREE.Color().setRGB(tone,tone*(.8+.17*rand()),tone*(.7+.32*rand())));
      }
    }
    group.add(gravel);
    const close=mat.clone();
    close.defines={...mat.defines,NEAR_BLADES:1};
    const detail=new THREE.InstancedMesh(blades(faces.slice(27)),close,i);
    detail.name='Meadow detail';detail.frustumCulled=false;detail.raycast=()=>{};
    detail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const color=new THREE.Color();
    detail.setColorAt(0,color);
    detail.instanceColor.setUsage(THREE.DynamicDrawUsage);
    group.add(detail);
    let lastX=Infinity,lastZ=Infinity;
    updateGrass=(x,z)=>{
      woodland?.update(z,x);
      // During the drive the entire estate is well behind the fog.
      const visible=Math.abs(x)<57 && z<55 && z>-63;
      lawn.visible=grass.visible=gravel.visible=water.visible=visible;
      if(!visible){detail.visible=false;lastX=Infinity;return;}
      if((x-lastX)**2+(z-lastZ)**2<2.25)return;
      lastX=x;lastZ=z;
      const source=grass.instanceMatrix.array;
      let n=0;
      for(let j=0;j<i;j++){
        if((source[16*j+12]-x)**2+(source[16*j+14]-z)**2>14*14)continue;
        grass.getMatrixAt(j,dummy.matrix);detail.setMatrixAt(n,dummy.matrix);
        grass.getColorAt(j,color);detail.setColorAt(n++,color);
      }
      detail.count=n;detail.visible=n>0;
      if(n)for(const attr of [detail.instanceMatrix,detail.instanceColor]){
        attr.updateRange.count=n*attr.itemSize;attr.needsUpdate=true;
      }
    };
    import('./expedition/impala-1967/grove.js?v=night14').then(m=>{
      // One gust field for the crowns and both levels of grass detail.
      for(const material of [mat,close]){
        m.bendGrass(material,true);
        // Suppress subpixel backlit sparks without dimming the lit bank.
        const wind=material.onBeforeCompile;
        material.onBeforeCompile=s=>{
          wind(s);
          s.fragmentShader=s.fragmentShader.replace('#include <output_fragment>',`
            vec3 leafTone=outgoingLight/(1.+outgoingLight*3.3);
            float distanceFade=smoothstep(5.,19.,length(vViewPosition));
            outgoingLight=mix(leafTone,leafTone*vec3(.47,.41,.56),distanceFade);
            #include <output_fragment>
          `);
        };
      }
      woodland=m.estate(THREE,group);
    })
      .catch(err=>console.warn('Mansion woodland',err));
    return group;
  }
  return {paving,height,add(scene){
    if(!patch)patch=build();
    if(patch.parent===scene)return;
    scene.add(patch);
    // Three r143 uploads instance data before a mesh's onBeforeRender.
    // Update on the scene instead, restoring the old hook on map changes.
    const previous=scene.onBeforeRender;
    function before(renderer,world,camera,target){
      previous.call(this,renderer,world,camera,target);
      const p=camera.matrixWorld.elements;
      updateGrass(p[12],p[14]);
    }
    scene.onBeforeRender=before;
    patch.addEventListener('removed',function detach(){
      if(scene.onBeforeRender===before)scene.onBeforeRender=previous;
      patch.removeEventListener('removed',detach);
    });
  }};
})();
