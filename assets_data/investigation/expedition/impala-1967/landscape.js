import {forest} from './grove.js?v=cottage1';
import {route,highway,blend} from './handling.js?v=grove1';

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
        vec3 axis=normalize(vec3(.018,.077,-1.));
        vec2 moon=vec2(dir.x-axis.x,dir.y-axis.y)/.029;
        float r=length(dir-axis)/.029;
        float glow=1./(1.+.19*r*r);
        vec3 light=vec3(.60,.78,1.);
        vec3 col=mix(vec3(.060,.122,.215),vec3(.007,.016,.049),smoothstep(.04,.75,h));
        col+=light*(.29*glow+.088/(1.+.011*r*r));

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
          col=mix(col,vec3(1.40,1.34,1.25)*lit,1.-smoothstep(.94,1.03,r));
        }
        float edge=max(.0,veil-texture2D(noiseMap,a+vec2(.009,.005)).r);
        vec3 cloud=vec3(.022,.046,.080)+light*(edge*.91+.085*wisp+glow*.46);
        col=mix(col,cloud,cover*(.86-.58*glow));
        gl_FragColor=vec4(mix(haze,col,smoothstep(.002,.091,h)),1.);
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

// Small seed heads for the roadside tufts.
function atlas(T,rnd){
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  canvas.width=canvas.height=1024;
  function line(ctx,x,y,u,v,w,color){
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();
    ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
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
  // Small hazel sprays share the unused half of the grass atlas. Use a
  // separate sequence so changes here never re-seed the roadside trees.
  let seed=4312;
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  c.save();c.beginPath();c.rect(4,8,500,744);c.clip();
  for(let j=0;j<36;j++){
    const lean=(r()-.5)*405,h=(360+290*r())*(1-Math.abs(lean)/460);
    const x=253+69*(r()-.5),y=750,shade=.54+r()*.42;
    c.strokeStyle='#574535';c.lineWidth=2+r()*3;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+lean*.7,y-h*.52,x+lean,y-h);c.stroke();
    for(let i=0;i<13;i++){
      const t=.24+.75*i/12;
      const u=x+lean*t*(1.4-.4*t),v=y-h*t;
      const a=(i%2?1:-1)*(.6+.8*r())+lean*.002;
      const dx=(1-t*.65)*(43+r()*87)*Math.sin(a),dy=-Math.abs(dx)*(.3+.35*r());
      line(c,u,v,u+dx,v+dy,1.7,'#554631');
      for(let l=0;l<7;l++){
        const f=(l+1)/7,lum=shade*(.43+.55*t)*(.72+.45*r());
        c.fillStyle='rgb('+Math.round(111*lum)+','+Math.round(141*lum)+','+Math.round(68*lum)+')';
        c.beginPath();c.ellipse(u+dx*f,v+dy*f+(l%2?7:-9),9+r()*8,4+r()*3,a+(l%2?.9:-.2),0,Math.PI*2);c.fill();
      }
    }
  }
  c.restore();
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
  for(let j=0;j<3;j++){
    const a=j*PI/3;
    for(const r of [0,1])for(const k of [-1,1])
      point(k*.8*cos(a),r,k*.8*sin(a),768+k*251,761-r*494,r?1:.41);
    quad();
  }
  const tuft=finish();
  for(let j=0;j<4;j++){
    const a=j*PI/2;
    for(const r of [0,1])for(const k of [-1,1]){
      const spread=.32*r+.045;
      point(k*.62*cos(a)+spread*sin(a),r,k*.62*sin(a)-spread*cos(a),254+k*251,756-r*750,r?1.22:.35);
    }
    quad();
  }
  const shrub=finish();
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
  return {tuft,shrub,blades:finish()};
}

export function landscape(T,group){
  let state=190817;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  const sky=night(T,group,rnd),map=atlas(T,rnd),geo=shapes(T,rnd);
  const common={map,vertexColors:true,side:T.DoubleSide,alphaTest:.34};
  const trees=[];
  const grass=new T.MeshLambertMaterial({...common,color:0x87906a,alphaTest:.32});
  // Backlit leaves scatter part of the headlight beam through thin blades.
  grass.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.13,.18,.22)+
        .13*(gl_FrontFacing?vLightBack:vLightFront));`);
  };
  const dummy=new T.Object3D(),plants={tuft:[],blades:[],shrub:[]};
  const signs=[443,223,97];
  function plant(kind,x,d,w,h,tint){
    const verge=!!plants[kind];
    // Leave room for the whole sign and the sight line on its approach.
    if(!verge&&x>route(d))for(const sign of signs){
      if(d>sign-5&&d<sign+26)x=Math.max(x,route(d)+(sign===97?10.6:11.4)*(1-.64*blend(d,sign,sign+26)));
    }
    if(!verge)w*=kind==='far'?.79:.86;
    // Keep the roots below the uneven grassy bank but let short blades
    // emerge from the raised lip, instead of sinking into the verge.
    const bank=Math.min(Math.abs(x-highway(d))-4.37,Math.abs(x-route(d))-2.76);
    dummy.position.set(x,verge&&bank<2.65?-.07:verge?-.166:-.21,d+9.75);
    dummy.rotation.set(0,rnd()*Math.PI*2,(rnd()-.5)*.074,'YXZ');
    dummy.scale.set(w,h,w);dummy.updateMatrix();
    if(!verge){
      const type=Math.floor(rnd()*6);
      tint.multiply(new T.Color().setRGB(.8+.47*rnd(),.68+.21*rnd(),.61+.29*rnd()));
      trees.push({x,d,m:dummy.matrix.clone(),tint,type,full:kind!=='far'||Math.abs(x-route(d))<13});
      return;
    }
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
        if(rnd()<.69)plant('fir',x+.69,d+1.37,1.6+rnd()*1.4,1.58+2.7*rnd(),new T.Color(0xcee7af));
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
  for(const paved of [true,false])for(const k of [-1,1]){
    const axis=paved?highway:route;
    for(let d=paved?110:20;d<(paved?525:202);d+=1.63+4.4*rnd()){
      if(k>0&&signs.some(sign=>Math.abs(d-sign)<4.1))continue;
      const edge=(paved?5.16:3.36)+2.7*rnd()**2;
      const h=.64+.97*rnd(),x=axis(d)+k*edge;
      if(!clear(d,x,.12))continue;
      plant('shrub',x,d,h*(1+rnd()*.62),h,new T.Color(0xa4bfa2));
      if(rnd()<.67)plant('shrub',x+k*.48,d+.82,h*.82,h*.65,new T.Color(0xc7c397));
    }
  }
  // Three r143 has no per-instance frustum culling. Refresh a compact
  // window every few metres, retaining the 58 m view in the mirrors.
  const grove=forest(T,group,trees);
  const ranges={tuft:56,blades:28,shrub:53};
  const batches=Object.entries(plants).map(([kind,items])=>{
    const mesh=new T.InstancedMesh(geo[kind],grass,items.length);
    mesh.name='Roadside '+kind;
    mesh.frustumCulled=false;group.add(mesh);
    return {mesh,items,radius:ranges[kind]};
  });
  let last=Infinity;
  function update(dt,d,camera,speed){
    sky(dt);grove.update(d,camera.position.x);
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
  }
  update.release=grove.release;
  return update;
}
