'use strict';
// Shared sky and precipitation for the drive, porch and windows. Both are
// projected by the actual camera (including the rear and side mirrors).
const StormWeather=(()=>{
  function randomField(initial){
    let seed=initial;
    return ()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  }
  const ramp=t=>t*t*(3-2*t);
  const clamp=x=>Math.max(0,Math.min(1,x));
  let weatherField;
  function skyMap(){
    const rnd=randomField(190817);
    const n=256,buffer=new Uint8Array(n*n*4),clouds=new Float32Array(n*n);
    for(let size=8,weight=118;size<=n;size*=2,weight*=.57){
      const tile=Float32Array.from({length:size*size},()=>rnd()-.5);
      for(let j=0;j<n;j++){
        const v=j*size/n, a=(v|0)*size, b=(a+size)%tile.length, fy=ramp(v%1);
        for(let i=0;i<n;i++){
          const u=i*size/n, x=u|0, y=(x+1)%size, fx=ramp(u%1);
          clouds[n*j+i]+=weight*((tile[a+x]*(1-fx)+tile[a+y]*fx)*(1-fy)
                              +(tile[b+x]*(1-fx)+tile[b+y]*fx)*fy);
        }
      }
    }
    // The lunar map shares a texture with the clouds. Build irregular dark
    // volcanic plains, a scattering of impact basins and bright ejecta rims.
    const surface=new Float32Array(n*n);
    for(let i=0;i<clouds.length;i++){
      buffer[4*i]=Math.max(0,Math.min(255,128+clouds[i]));
      buffer[4*i+2]=256*rnd();buffer[4*i+3]=255;
      surface[i]=.74+.003*clouds[i]+.21*(rnd()-.5);
    }
    const rand=randomField(271022);
    const seas=[[.23,.59,.24],[.36,.76,.136],[.58,.71,.104],[.72,.57,.128],
      [.85,.65,.068],[.63,.47,.116],[.33,.42,.085],[.41,.51,.059],[.1,.39,.126]];
    for(const [u,v,r] of seas){
      const R=n*r;
      for(let y=Math.max(0,Math.floor(n*v-R*1.5));y<Math.min(n,n*v+R*1.5);y++){
        for(let x=Math.max(0,Math.floor(n*u-R*1.5));x<Math.min(n,n*u+R*1.5);x++){
          const i=y*n+x,dx=(x-n*u)/R,dy=(y-n*v)/R;
          const w=clouds[(i+8192)%clouds.length]*.006;
          surface[i]*=1-.62*ramp(clamp((1.04-dx*dx-dy*dy+w)*2.3));
        }
      }
    }
    for(let j=0;j<365;j++){
      const r=j===0?8:1.3+rand()**4*7,x0=j===0?112:rand()*n,y0=j===0?54:rand()*n;
      const spread=j===0?64:2*r;
      for(let y=Math.max(0,Math.floor(y0-spread));y<Math.min(n,y0+spread);y++){
        for(let x=Math.max(0,Math.floor(x0-spread));x<Math.min(n,x0+spread);x++){
          const i=y*n+x,a=(x-x0)/r,b=(y-y0)/r,d=Math.sqrt(a*a+b*b);
          const lip=1-clamp(Math.abs(d-1)*3.3),base=clamp(1-d*d);
          surface[i]+=(.21+.26*b)*lip-base*(.21+.36*b);
          if(!j)surface[i]+=.26*clamp(1-d*.12)*Math.abs(Math.cos(12*Math.atan2(a,b)))**8;
        }
      }
    }
    for(let i=0;i<surface.length;i++)buffer[i*4+1]=255*clamp(surface[i]);
    return buffer;
  }

  // The yard is constructed before the drive begins. The road takes
  // over until its group is removed, then the original sky resumes.
  function takeOver(group,background,name){
    const previous=group.parent?.getObjectByName(name);
    if(!previous?.visible)return;
    previous.visible=false;
    function resume(){
      previous.visible=true;
      group.removeEventListener('removed',resume);
    }
    group.addEventListener('removed',resume);
    background.material.addEventListener('dispose',resume);
  }
  function sky(T,group,yard=false){
    const tex=new T.DataTexture(weatherField??=skyMap(),256,256);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
    const uniforms={haze:{value:new T.Color(0x293b4a)},time:{value:0},noiseMap:{value:tex},lightning:{value:0}};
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
        uniform float time,lightning;
        uniform sampler2D noiseMap;
        uniform vec3 haze;
        void main(){
          vec3 dir=normalize(sky);
          float h=max(0.,dir.y);
          vec3 axis=normalize(vec3(-.042,.138,-1.));
          vec2 moon=vec2(dir.x-axis.x,dir.y-axis.y)/.032;
          float r=length(dir-axis)/.032;
          float glow=1./(1.+.127*r*r);
          vec3 light=vec3(.84,.91,1.);
          vec3 col=mix(vec3(.16,.213,.281),vec3(.035,.058,.093),smoothstep(.06,.7,h));
          col+=light*(.166*glow+.115/(1.+.009*r*r));

          // Offset layers slide across one another. A sample toward the
          // moon measures how much of an edge is lit from behind the cloud.
          vec2 p=dir.xz/(.29+h);
          vec2 a=p*.52+vec2(time*.0023,.62);
          vec2 b=p*1.14+vec2(.26+time*.005,.22-time*.0014);
          float wisp=texture2D(noiseMap,b).r;
          a+=.062*(wisp-.5);
          float veil=texture2D(noiseMap,a).r;
          float fleck=texture2D(noiseMap,p*2.46+vec2(.006*time,.51)).r;
          float density=.57*veil+.32*wisp+.11*fleck;
          float cover=smoothstep(.335,.64,density-.245*glow);
          vec2 toward=normalize(axis.xz/(.29+axis.y)-p+vec2(.0001))*.017;
          float rim=clamp((veil-texture2D(noiseMap,a+toward).r)*1.55
            +.48*(wisp-texture2D(noiseMap,b+toward*1.75).r),-.25,.49);
          vec3 cloud=vec3(.058,.088,.125)+light*(.076*(1.-density)+.032*fleck+
            (.074+.36*glow)*smoothstep(-.19,.48,rim)+.29*glow);
          col=mix(col,cloud,cover);
          col+=light*lightning*(.30+.41*cover);

          if(r<1.04){
            float rock=texture2D(noiseMap,.5+.485*moon).g;
            float disk=.79+.21*sqrt(max(0.,1.-r*r));
            vec3 lunar=vec3(1.03,1.025,.985)*disk*(.23+1.31*rock);
            col=mix(col,mix(lunar,cloud,.44*cover),1.-smoothstep(.979,1.018,r));
          }
          gl_FragColor=vec4(mix(haze,col,smoothstep(.002,.115,h)),1.);
        }`
    });
    mat.addEventListener('dispose',()=>tex.dispose());
    const dome=new T.Mesh(new T.SphereGeometry(1,24,16),mat);
    dome.name=yard?'Estate thunderclouds':'Moon and storm clouds';
    dome.frustumCulled=false;dome.renderOrder=yard?899:900;
    group.add(dome);
    if(!yard)takeOver(group,dome,'Estate thunderclouds');
    function tick(dt,flash=0){
      uniforms.time.value+=dt;uniforms.lightning.value=flash;
      const fog=yard?group.fog:group.parent?.fog;
      if(fog)uniforms.haze.value.copy(fog.color);
    }
    tick.release=()=>{dome.removeFromParent();dome.geometry.dispose();mat.dispose();};
    return tick;
  }

  // A single instanced draw. Each drop describes a ballistic segment in
  // world space, with atmospheric fade and a projected, tapered highlight.
  function rain(T,group,yard=false){
    const count=matchMedia('(pointer:coarse)').matches?820:1930;
    const rand=randomField(56123);
    const g=new T.InstancedBufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
    g.setAttribute('shower',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},rand),4));
    g.setIndex([0,1,2,2,1,3]);g.instanceCount=count;
    const u={seconds:{value:0},carPose:{value:new T.Vector4()},lamp:{value:new T.Vector4()},
      lightPower:{value:0},travel:{value:0},carY:{value:0}};
    const mat=new T.ShaderMaterial({
      uniforms:u,transparent:true,side:T.DoubleSide,depthWrite:false,
      blending:T.AdditiveBlending,
      vertexShader:`
        attribute vec4 shower;
        uniform float seconds,travel,lightPower,carY;
        uniform vec4 lamp,carPose;
        varying vec2 mark;
        varying vec3 lighting;
        varying float alpha;
        void main(){
          float seed=shower.w;
          float gust=sin(1.13*seconds+shower.z*3.3);
          vec3 speed=vec3(1.23+.65*gust+.49*seed,-6.2-4.88*seed,.43+.24*gust);
          float y=mod(shower.y*11.+speed.y*seconds,11.);
          vec2 fall=shower.xz*38.+vec2(1.31,.42)*seconds+
            vec2(-.62,-.18)*cos(1.13*seconds+shower.z*3.3);
          vec2 centre=${yard?'vec2(0.)':'cameraPosition.xz'};
          vec2 xz=centre+mod(fall-centre+19.,38.)-19.;
          vec3 p=vec3(xz.x,y,xz.y);
          float dist=distance(p,cameraPosition);
          float visible=smoothstep(.86,2.7,dist)*(1.-smoothstep(12.,18.8,dist));
          float wetLight=0.;
          ${yard?`
            if(abs(p.x)<9.47 && p.z> -14.03 && p.z<2.92)visible=0.;
          `:`
            vec2 delta=p.xz-carPose.xy;
            float z=dot(delta,carPose.zw);
            float side=abs(dot(delta,vec2(-carPose.w,carPose.z)));
            y-=carY;
            if(y<1.52 && side<1.11 && abs(z)<2.89)visible=0.;
            float radial=length(vec2(max(0.,side-.8),1.34*(y-.71)));
            wetLight=lightPower*(1.-smoothstep(.11,.41,radial/max(.25,z-2.2)))
              *smoothstep(2.39,4.,z)*(1.-smoothstep(7.,19.,z));
            speed.xz-=carPose.zw*travel*.42;
          `}
          float halo=lamp.w/(1.+.21*dot(p-lamp.xyz,p-lamp.xyz));
          lighting=vec3(.43,.59,.75)+vec3(1.,.79,.49)*(.74*wetLight+2.74*halo);
          alpha=visible*(.077+.24*seed*seed)*smoothstep(.0,.27,y);
          mark=position.xy;
          vec3 view=(viewMatrix*vec4(p,1.)).xyz;
          vec3 streak=mat3(viewMatrix)*speed*(.010+.019*seed);
          vec2 axis=streak.xy*view.z-view.xy*streak.z;
          vec2 normalXY=vec2(-axis.y,axis.x)*inversesqrt(max(.0001,dot(axis,axis)));
          float width=.002+.00084*dist+.0016*seed;
          view+=streak*(position.y-.5);
          view.xy+=position.x*width*normalXY;
          gl_Position=projectionMatrix*vec4(view,1.);
        }`,
      fragmentShader:`
        varying vec2 mark;
        varying vec3 lighting;
        varying float alpha;
        void main(){
          float k=1.-smoothstep(.0,1.,abs(mark.x));
          float taper=smoothstep(.0,.68,mark.y)*(1.-smoothstep(.72,1.,mark.y));
          float bead=smoothstep(.78,.96,mark.y);
          gl_FragColor=vec4(lighting,alpha*k*(.14+.79*taper+.61*bead));
        }`
    });
    const mesh=new T.Mesh(g,mat);
    mesh.name=yard?'Rain | yard':'Rain | drive';
    mesh.frustumCulled=false;mesh.renderOrder=2;group.add(mesh);
    if(!yard)takeOver(group,mesh,'Rain | yard');
    function tick(dt,speed,car,yaw,headlights,lamp){
      u.seconds.value+=dt;
      if(yard){
        u.lamp.value.set(-1.32,1.92,.39,window.__PORCH_LANTERNS?.circuit?.value||0);
      }else{
        u.travel.value=speed;u.carY.value=car.y;
        u.carPose.value.set(car.x,car.z,-Math.sin(yaw),-Math.cos(yaw));
        u.lightPower.value=headlights;
        u.lamp.value.copy(lamp.position).setW(.1*lamp.intensity);
      }
    }
    tick.release=()=>{mesh.removeFromParent();g.dispose();mat.dispose();};
    return tick;
  }
  return {sky,rain};
})();
