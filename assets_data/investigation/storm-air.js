// Outdoor scattering in the existing half-resolution depth pass.
// RGB is premultiplied in-scatter. Alpha is how much of the scene it replaces.
const StormAir=(()=>{
  let uniforms, yardFog, original;
  function field(){
    const n=128, f=new Float32Array(n*n);
    let seed=3511;
    for(let cells=4,gain=1;cells<=64;cells*=2,gain*=.53){
      const t=Float32Array.from({length:cells*cells},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5);
      const s=x=>x*x*(3-2*x);
      for(let y=0;y<n;y++){
        const v=y*cells/n,a=(v|0)*cells,b=(a+cells)%t.length,h=s(v%1);
        for(let x=0;x<n;x++){
          const u=x*cells/n,l=u|0,r=(l+1)%cells,w=s(u%1);
          f[y*n+x]+=gain*((t[a+l]*(1-w)+t[a+r]*w)*(1-h)+(t[b+l]*(1-w)+t[b+r]*w)*h);
        }
      }
    }
    const bytes=new Uint8Array(n*n*4);
    f.forEach((v,i)=>bytes[4*i]=Math.max(0,Math.min(255,128+174*v)));
    const tex=new THREE.DataTexture(bytes,n,n);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.minFilter=tex.magFilter=THREE.LinearFilter;
    tex.needsUpdate=true;
    return tex;
  }
  function init(){
    return uniforms??={
      uAirMode:{value:0},uAltitude:{value:0},uArrival:{value:0},uAirNoise:{value:field()},uCarPose:{value:new THREE.Vector4()},
      uAirLamps:{value:Array.from({length:3},()=>new THREE.Vector4())},uBeam:{value:0}
    };
  }
  function prepare(scene,camera,impala,mansion,vol){
    const trip=impala.travelling&&impala.journey,p=camera.position,fog=scene.fog;
    const yard=mansion&&!trip&&(Math.abs(p.x)>9.25||p.z>0||p.z<-13.85);
    if(yardFog&&!yard){
      yardFog.color.copy(original.color);yardFog.density=original.density;yardFog=null;
    }
    if(yard&&fog&&fog!==yardFog){yardFog=fog;original=fog.clone();}
    const arrival=trip?1-THREE.MathUtils.smoothstep(trip.state.d,18,57):yard?1:0;
    if(fog&&yard){fog.color.setRGB(.059,.085,.117);fog.density=vol?.023:.041;}
    if(fog&&trip){
      fog.color.setRGB(.067+.032*arrival,.091+.031*arrival,.127+.041*arrival);
      fog.density=(vol?.011:.019)+.011*arrival;
    }
    if(!uniforms)return;
    const u=uniforms;
    u.uAltitude.value=trip?trip.state.elevation:0;
    u.uArrival.value=arrival;
    u.uAirMode.value=trip?1:yard?2:0;
    if(!vol||(!trip&&!yard))return;
    const lamps=u.uAirLamps.value;
    for(const l of lamps)l.w=0;
    if(trip){
      const s=trip.state;
      u.uCarPose.value.set(s.x,9.75+s.d,-Math.sin(s.yaw),-Math.cos(s.yaw));
      u.uBeam.value=impala.value('Headlights')||0;
      let n=0;
      for(let i=trip.lamps.length-1;i>=0&&n<lamps.length;i--){
        const {head,along}=trip.lamps[i],d=s.d-along;
        if(d< -8||d>100)continue;
        lamps[n++].set(head.x,head.y,head.z,THREE.MathUtils.smoothstep(d,-8,-2)*(1-THREE.MathUtils.smoothstep(d,63,100)));
      }
    }else{
      lamps[0].set(-1.32,1.92,.39,window.__PORCH_LANTERNS?.circuit.value||0);
    }
  }
  const glsl=`
    uniform float uAirMode, uBeam, uArrival, uAltitude;
    uniform vec4 uCarPose, uAirLamps[3];
    uniform sampler2D uAirNoise;
    vec4 rainAir(vec3 ray,float hit,float jitter){
      if(uAirMode<.5)return vec4(0.);
      bool road=uAirMode<1.5;
      float start=road?5.5:2.;
      float len=max(0.,min(56.,hit)-start)/12.;
      vec3 light=vec3(0.);
      float tr=1.;
      if(len>0.)for(int i=0;i<12;i++){
        float d=start+(float(i)+jitter)*len;
        vec3 p=uCamPos+d*ray;
        vec2 st=(p.xz-vec2(.55,.18)*uTime)*.025+p.y*vec2(.051,-.031);
        float w=texture2D(uAirNoise,st).r*.74+texture2D(uAirNoise,st*2.8+vec2(0.,uTime*.017)).r*.26;
        float y=p.y-uAltitude;
        float layer=1.-smoothstep(.65,4.8,y+2.2*(w-.55));
        float mist=smoothstep(.21,.74,w)*layer;
        float density=(.007+.009*w+.038*mist)*smoothstep(start,start+14.,d)
          *(1.-.82*smoothstep(3.,12.,y));
        vec3 tint=mix(vec3(.114,.153,.194),vec3(.175,.22,.271),uArrival)*(road?1.:.78)*(.82+.53*mist);
        if(road&&uBeam>.01){
          vec2 offset=p.xz-uCarPose.xy;
          float z=dot(offset,uCarPose.zw)-2.15;
          float crossTrack=abs(dot(offset,vec2(-uCarPose.w,uCarPose.z)));
          float radius=.34+.193*max(z,0.);
          vec2 beam=vec2((crossTrack-.67)/radius,(y-.63+.015*z)/(.23+.37*radius));
          float shaft=exp(-dot(beam,beam))*smoothstep(0.,1.5,z)*(1.-smoothstep(6.,32.,z));
          tint+=vec3(1.,.79,.52)*shaft*uBeam*(.40+.65*w);
        }
        float a=1.-exp(-density*len);
        light+=tr*a*tint;
        tr*=1.-a;
      }
      for(int i=0;i<3;i++){
        vec4 lamp=uAirLamps[i];
        if(lamp.w<.001)continue;
        vec3 delta=lamp.xyz-uCamPos;
        float t=dot(ray,delta);
        if(t<0.||t>hit+5.)continue;
        vec3 q=ray*min(t,hit)-delta;
        float down=max(-q.y,0.);
        float spread=.16+.58*down*down;
        float cone=exp(-dot(q.xz,q.xz)/spread)*smoothstep(-.14,.56,-q.y)*(1.-smoothstep(1.,7.6,down));
        float r2=dot(q,q);
        float aura=.47/(1.+r2*3.)+.056*exp(-.17*r2);
        float glow=road?(.16*cone+aura):.56/(1.+r2*39.);
        light+=vec3(1.,.69,.406)*glow*lamp.w*smoothstep(t-2.6,t+.35,hit)*exp(-.012*t);
      }
      return vec4(light,1.-tr);
    }
  `;
  return {uniforms:init,glsl,prepare,get active(){return !!uniforms?.uAirMode.value;}};
})();
