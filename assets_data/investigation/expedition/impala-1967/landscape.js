import {route,highway,blend} from './handling.js?v=ride4';

// A periodic cloud field. Build the octaves once, then drift two layers of
// it at different speeds. The other channels randomize the stars and maria.
function night(T,group,rnd){
  const n=256, bytes=new Uint8Array(n*n*4),field=new Float32Array(n*n);
  for(let size=8,weight=118;size<=n;size*=2,weight*=.57){
    const tile=Float32Array.from({length:size*size},()=>rnd()-.5);
    for(let j=0;j<n;j++){
      const v=j*size/n, a=(v|0)*size, b=(a+size)%tile.length, fy=blend(v%1,0,1);
      for(let i=0;i<n;i++){
        const u=i*size/n, x=u|0, y=(x+1)%size, fx=blend(u%1,0,1);
        field[n*j+i]+=weight*((tile[a+x]*(1-fx)+tile[a+y]*fx)*(1-fy)
                              +(tile[b+x]*(1-fx)+tile[b+y]*fx)*fy);
      }
    }
  }
  for(let i=0;i<field.length;i++){
    bytes[4*i]=128+field[i];bytes[4*i+1]=256*rnd();bytes[4*i+2]=256*rnd();bytes[4*i+3]=255;
  }
  const noise=new T.DataTexture(bytes,n,n);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=noise.minFilter=T.LinearFilter;noise.needsUpdate=true;
  const uniforms={haze:{value:new T.Color(0x293b4a)},time:{value:0},noiseMap:{value:noise}};
  const mat=new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 sky;
      void main(){
        sky=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 sky;
      uniform float time;
      uniform sampler2D noiseMap;
      uniform vec3 haze;
      void main(){
        vec3 dir=normalize(sky);
        float h=max(0.,dir.y);
        vec3 axis=normalize(vec3(.007,.165,-1.));
        vec2 moon=vec2(dir.x-axis.x,dir.y-axis.y)/.034;
        float r=length(dir-axis)/.034;
        float glow=1./(1.+.19*r*r);
        vec3 light=vec3(.60,.78,1.);
        vec3 col=mix(vec3(.060,.122,.215),vec3(.007,.016,.049),smoothstep(.04,.75,h));
        col+=light*(.31*glow+.098/(1.+.011*r*r));

        vec2 p=dir.xz/(.24+h);
        vec2 a=p*.35+vec2(time*.0023,.62);
        float veil=texture2D(noiseMap,a).r;
        float wisp=texture2D(noiseMap,p*.69+vec2(.26-time*.0014,.22)).r;
        float cover=smoothstep(.32,.61,veil*.63+wisp*.37-.085*glow);

        vec2 grid=dir.xz*183./(1.+h);
        vec2 star=texture2D(noiseMap,(floor(grid)+.5)/256.).gb;
        float d=length(fract(grid)-(.17+.66*fract(star*17.)));
        col+=vec3(.66,.79,.94)*smoothstep(.944,1.,star.x)*(1.-smoothstep(.04,.24,d))*(1.-cover);
        if(r<1.04){
          float sea=texture2D(noiseMap,.089*moon+vec2(.18,.37)).r;
          float rock=texture2D(noiseMap,.4*moon).r;
          float lit=.81+.18*sqrt(max(0.,1.-r*r))+.24*(rock-.5)-.24*smoothstep(.47,.76,sea);
          col=mix(col,vec3(.96,1.,1.04)*lit,1.-smoothstep(.94,1.03,r));
        }
        float edge=max(.0,veil-texture2D(noiseMap,a+vec2(.009,.005)).r);
        vec3 cloud=vec3(.022,.046,.080)+light*(edge*.91+.085*wisp+glow*.46);
        col=mix(col,cloud,cover*.86);
        gl_FragColor=vec4(mix(haze,col,smoothstep(.003,.115,h)),1.);
      }`
  });
  mat.addEventListener('dispose',()=>noise.dispose());
  const dome=new T.Mesh(new T.SphereGeometry(1,24,16),mat);
  dome.name='Moon and storm clouds';dome.frustumCulled=false;dome.renderOrder=900;
  group.add(dome);
  return dt=>{
    uniforms.time.value+=dt;
    if(group.parent?.fog)uniforms.haze.value.copy(group.parent.fog.color);
  };
}

// Branches, bark, grass seed heads and the deep forest share one mip chain.
// The distant silhouettes use the same boughs as the trees by the roadside.
function atlas(T,rnd){
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  canvas.width=canvas.height=1024;
  const twig=document.createElement('canvas'),t=twig.getContext('2d');
  twig.width=512;twig.height=256;
  function line(ctx,x,y,u,v,w,color){
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();
    ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  t.lineCap='round';
  line(t,5,112,487,115,6,'#201b18');
  for(let i=0;i<125;i++){
    const f=rnd(),x=15+444*f,y=113+10*rnd(),k=i%2?1:-1;
    const dx=25+rnd()*58*(1-f),dy=k*(.45+.55*rnd())*(22+65*Math.sin(f*3.3));
    const color=['#0c191d','#122525','#0b171b','#1b302f','#122329'][i%5];
    line(t,x,y,x+dx,y+dy,4,color);
    for(let j=0;j<47;j++){
      const s=rnd(),a=x+dx*s,b=y+dy*s;
      line(t,a,b,a+3+18*rnd(),b+k*(rnd()-.31)*32,1+2.7*rnd(),j%9?color:'#36504a');
    }
  }
  c.drawImage(twig,512,0);
  c.fillStyle='#172024';c.fillRect(251,35,11,727);
  for(let i=0;i<153;i++){
    const f=1-i/154,k=i%2?1:-1;
    c.save();c.translate(256,14+550*f);c.scale(k,1);
    c.rotate((rnd()-.45)*.38+f*.29);
    const size=(.54+.46*rnd())*(15+218*f**.74);
    c.drawImage(twig,-2,-size*.23,size,.56*size);c.restore();
  }
  c.fillStyle='#292725';c.fillRect(0,768,512,256);
  for(let i=0;i<5600;i++){
    const x=512*rnd(),y=768+256*rnd();
    line(c,x,y,x+rnd()*4-2,y+rnd()*52,1+rnd()*7,rnd()<.62?'#0c121758':'#755f482a');
  }
  for(let i=0;i<225;i++){
    const x=759+213*(rnd()-.5),y=756;
    const lean=(x-759)*.94+70*(rnd()-.5),h=(.19+.81*rnd())*(436-Math.abs(lean)*1.2);
    const tip=x+lean,Y=y-h;
    c.beginPath();c.moveTo(x-3,y);
    c.quadraticCurveTo(x+lean*.3,y-h*.78,tip,Y);
    c.quadraticCurveTo(x+lean*.3+5,y-h*.77,x+4,y);
    c.fillStyle=['#54622d','#344424','#88904e','#74703d','#4a583b'][i%5];c.fill();
    if(i%9===0)line(c,tip,Y,tip-lean*.06,Y+18,3,'#ba985d');
  }
  c.fillStyle='#fff';c.fillRect(600,830,340,120);
  return new T.CanvasTexture(canvas);
}

function shapes(T,rnd){
  let pos=[],uv=[],color=[],index=[];
  function point(x,y,z,u,v,shade){
    pos.push(x,y,z);uv.push(u/1024,1-v/1024);
    color.push(shade,shade,shade);
  }
  function quad(){
    const a=pos.length/3-4;
    index.push(a,a+1,a+2,a+2,a+1,a+3);
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(color,3));
    g.setIndex(index);g.computeVertexNormals();
    pos=[];uv=[];color=[];index=[];return g;
  }
  const {PI,sin,cos}=Math;
  function pine(sparse){
    const sides=7;
    for(let j=0;j<sides;j++){
      for(const [y,r] of [[0,.016],[.22,.011],[1.002,.0015]]){
        for(const k of [j,j+1]){
          const a=k*2*PI/sides;
          point(sin(a)*r,y,cos(a)*r,15+68*k,1009-216*y,.39+.38*(.5+.5*cos(a)));
        }
        if(y)quad();
      }
    }
    const count=sparse?46:69;
    for(let i=0;i<count;i++){
      const f=i/count,a=i*2.4+rnd()*.69;
      const h=.99-(sparse?.62:.84)*f+(.5-rnd())*.033;
      const len=(.019+.18*f**.74)*(.66+.48*rnd()),s=sin(a),c=cos(a);
      const rise=len*(.26-.57*Math.sqrt(f)+.25*(rnd()-.5));
      const light=.59+.65*rnd()+.15*(1-f);
      // Two angled sprays per limb give the crown depth from below as
      // well as from the side. The tapered trunk stays visible in the gaps.
      for(const pitch of [.28,1.36]){
        for(const r of [0,1])for(const k of [-1,1]){
          const w=k*len*(.22+.09*r);
          point(r*len*s+w*c*cos(pitch),h+rise*r+w*sin(pitch),r*len*c-w*s*cos(pitch),
            515+506*r,116-k*113,light*(r?1:.49));
        }
        quad();
      }
    }
    return finish();
  }
  const fir=pine(false),scots=pine(true);
  function cluster(grass){
    for(let j=0;j<(grass?3:2);j++){
      const a=j*PI/(grass?3:2),w=grass?.8:.32;
      for(const r of [0,1])for(const k of [-1,1])
        point(k*w*cos(a),r,k*w*sin(a),(grass?768:256)+k*251,
          (grass?761:764)-r*(grass?494:760),r?1:.41);
      quad();
    }
    return finish();
  }
  const far=cluster(false),tuft=cluster(true);
  // Projecting blades break up the profile when looking along a grass card.
  for(let j=0;j<23;j++){
    const a=rnd()*PI*2,r=rnd()*.29,w=.012+rnd()*.026;
    const x=r*cos(a),z=r*sin(a),h=.54+.66*rnd()-r;
    const i=pos.length/3;
    for(const k of [-1,1])point(x+k*w*sin(a),0,z-k*w*cos(a),700,900,.18);
    point(1.7*x,.59*h,1.7*z,700,900,.75);
    point(1.7*x+w*sin(a),.59*h,1.7*z-w*cos(a),700,900,.77);
    point(2.69*x,h,2.69*z,700,900,1);
    index.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
  }
  return {fir,scots,far,tuft,blades:finish()};
}

export function landscape(T,group){
  let state=190817;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  const sky=night(T,group,rnd),map=atlas(T,rnd),geo=shapes(T,rnd);
  const common={map,vertexColors:true,side:T.DoubleSide,alphaTest:.34};
  const trees=new T.MeshBasicMaterial(common);
  // Ground mist thins above the road. Keep the crown silhouettes dark
  // against the clouds even when the bases have disappeared into haze.
  trees.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <fog_vertex>',`
      #include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth *= 1.-.43*smoothstep(2.,16.,position.y*instanceMatrix[1][1]);
      #endif`);
  };
  const grass=new T.MeshLambertMaterial({...common,color:0x3e493d,emissive:0x030604,alphaTest:.32});
  const dummy=new T.Object3D(),plants={fir:[],scots:[],far:[],tuft:[],blades:[]};
  const signs=[443,223,97];
  function plant(kind,x,d,w,h,tint){
    const verge=kind==='tuft'||kind==='blades';
    // Leave room for the whole sign and the sight line on its approach.
    if(!verge&&x>route(d))for(const sign of signs){
      if(d>sign-5&&d<sign+26)x=Math.max(x,route(d)+(sign===97?10.6:11.4)*(1-.64*blend(d,sign,sign+26)));
    }
    dummy.position.set(x,verge?-.166:-.21,d+9.75);
    dummy.rotation.set(0,rnd()*Math.PI*2,(rnd()-.5)*.074,'YXZ');
    dummy.scale.set(w,h,w);dummy.updateMatrix();
    plants[kind].push({x,d,m:dummy.matrix.clone(),tint});
  }
  function clear(d,x,padding){
    if(d>99&&Math.abs(x-highway(d))<5.04+padding)return false;
    if(d<213&&Math.abs(x-route(d))<3+padding)return false;
    if(d<29&&x>-1&&x<14)return false;
    return true;
  }
  for(const paved of [true,false]){
    const axis=paved?highway:route,start=paved?105:16,end=paved?528:209;
    for(const k of [-1,1]){
      for(let d=start;d<end;d+=1.8+rnd()*2.8){
        const x=axis(d)+k*((paved?7.65:k>0?6.7:5.35)+rnd()*4.7);
        if(!clear(d,x,2.2))continue;
        if(k>0&&signs.some(sign=>Math.abs(d-sign)<4.2))continue;
        const tall=rnd()<.41;
        const h=(tall?10:5.4)+rnd()*8;
        plant(tall?'scots':'fir',x,d,h*(.75+.46*rnd()),h,
          new T.Color(0xb9dbdc).multiplyScalar(.68+.55*rnd()));
        if(rnd()<.42)plant('fir',x+.69,d+1.37,2.8+rnd()*2,1.36+2.4*rnd(),new T.Color(0xcee7af));
      }
      for(let d=start;d<end;d+=.38+.63*rnd()){
        const x=axis(d)+k*(10+rnd()*27);
        if(!clear(d,x,4.5))continue;
        const h=5+rnd()*14;
        plant('far',x,d,h*(.65+.5*rnd()),h,new T.Color(0xc7dfed).multiplyScalar(.5+.47*rnd()));
      }
      for(let d=start;d<end;d+=.19+rnd()*.29){
        const edge=(paved?5.22:3.12)+rnd()**2*3.94;
        const x=axis(d)+k*edge;
        if(!clear(d,x,0))continue;
        const patch=.5+.5*Math.sin(.57*d+3*k+Math.sin(d*.12));
        const h=.32+(.13+.63*patch)*rnd();
        plant('tuft',x,d,.44+.63*rnd(),h,new T.Color(0xf3f0d7).multiplyScalar(.63+.68*rnd()));
        if(rnd()<.47)plant('blades',x,d,.48+.42*rnd(),h*1.14,new T.Color(rnd()<.72?0x77823e:0x917344));
      }
    }
  }
  // Mixed patches of shade grass under the pines, out past the ditch.
  for(const paved of [true,false])for(const k of [-1,1]){
    const axis=paved?highway:route;
    for(let d=paved?105:17;d<(paved?527:207);d+=.43+rnd()*.72){
      const x=axis(d)+k*((paved?6.1:4.2)+9*rnd()**2);
      if(!clear(d,x,1))continue;
      for(let j=0;j<3;j++)plant('tuft',x+k*rnd(),d+rnd(),.9+rnd(),.43+rnd()*.73,
        new T.Color(0x719188).multiplyScalar(.67+.5*rnd()));
    }
  }
  // Three r143 has no per-instance frustum culling. Refresh a compact
  // window every few metres, retaining the 58 m view in the mirrors.
  const ranges={fir:120,scots:120,far:120,tuft:56,blades:28};
  const batches=Object.entries(plants).map(([kind,items])=>{
    const verge=kind==='blades'||kind==='tuft';
    const mesh=new T.InstancedMesh(geo[kind],verge?grass:trees,items.length);
    mesh.name='Roadside '+kind;
    mesh.frustumCulled=false;group.add(mesh);
    return {mesh,items,radius:ranges[kind]};
  });
  let last=Infinity;
  return function update(dt,d,camera,speed){
    sky(dt);
    if(Math.abs(d-last)<4)return;
    last=d;
    for(const {mesh,items,radius} of batches){
      let i=0;
      for(const p of items){
        const dz=p.d-d,dx=p.x-camera.position.x;
        if(dz>64||dz*dz+dx*dx>radius*radius)continue;
        mesh.setMatrixAt(i,p.m);mesh.setColorAt(i,p.tint);i++;
      }
      mesh.count=i;mesh.visible=i>0;
      if(i)for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
        attr.updateRange.count=i*attr.itemSize;
        attr.needsUpdate=true;
      }
    }
  };
}
