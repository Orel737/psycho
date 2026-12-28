// Exterior millwork fitted to the game shell. Local +Z always faces outdoors.
// The GLB remains authoritative for the openings, breakable glass, room walls
// and the deck height used by the player controller.
const Farmhouse=(()=>{
  'use strict';
  // The door swings and the chair can be pushed. Light their current
  // world positions, never the reverse face from inside the dark entry.
  const lightLevel={get value(){return window.__PORCH_LANTERNS?.circuit.value??0;}};
  function porchFinish(root,door=false){
    const local=new Map();
    root.traverse(mesh=>{
      const src=mesh.material;
      if(!mesh.isMesh||!src?.isMeshStandardMaterial)return;
      if(!local.has(src)){
        const m=src.clone();
        m.customProgramCacheKey=()=>door?'entry-oak':'veranda-seat';
        m.onBeforeCompile=s=>{
          s.uniforms.entryWatts=lightLevel;
          s.vertexShader='varying vec3 entryPoint;\n'+s.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nentryPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
          s.fragmentShader='varying vec3 entryPoint; uniform float entryWatts;\n'+s.fragmentShader.replace('#include <output_fragment>',`
            vec3 lamp=vec3(-1.32,1.92,.39)-entryPoint;
            vec3 n=inverseTransformDirection(normal,viewMatrix);
            float side=${door?'smoothstep(-.01,.031,entryPoint.z)*smoothstep(.01,.45,n.z)':'smoothstep(.24,.65,entryPoint.z)'};
            float b=dot(lamp,lamp);
            float bounce=.3+.7*max(dot(n,normalize(lamp)),0.);
            vec3 oakLight=vec3(.17,.218,.29)*(.72+.28*n.y)
              +entryWatts*vec3(2.52,1.34,.63)*bounce/(.61+1.31*b);
            outgoingLight+=side*oakLight*${door?'(diffuseColor.rgb*2.28+.079*sqrt(max(diffuseColor.rgb,vec3(.0))))':'diffuseColor.rgb*1.'};
            #include <output_fragment>
          `);
        };
        local.set(src,m);
      }
      mesh.material=local.get(src);
    });
  }
  function exterior(shell,hasPower=()=>true){
    // The entry light has a dim pilot glow during an outage. Only local
    // materials receive this spill, with no extra scene-wide point light.
    const power=()=>hasPower()?1:.57;
    const circuit={value:power()};
    const T=THREE;
    const rails=[],parts=[],batches=new Map(),tints=new Map();
    let seed=1876;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const byName=n=>shell.getObjectByName(n);
    const group=new T.Group();
    group.name='Farmhouse | exterior';
    shell.updateWorldMatrix(true,true);
    shell.traverse(o=>{
      if(!o.isMesh)return;
      if(/^(Main_Roof|Front_CrossGable|Porch_(Col_|Header|Sloped_Roof)|Ext_BeltBand_)/.test(o.name))o.visible=false;
      const match=/^F([12])_Ext_(North|South|West|East)_(p\d+|end|lin\d+|sill\d+|glass\d+)$/.exec(o.name);
      if(match)parts.push({level:+match[1],side:match[2],window:match[3].startsWith('glass'),
        bounds:new T.Box3().setFromObject(o)});
    });
    const paint=byName('F1_Ext_South_p0').material.map;
    const timber=byName('Porch_Deck').material.map;
    const stone=byName('Porch_Step_0').material.map;
    // Cool reflected sky on exterior surfaces only. The room and flashlight
    // shaders remain untouched. Colors carry the occlusion under the eaves.
    function coat(mat,kind){
      mat.customProgramCacheKey=()=> 'farmhouse-night-'+kind;
      mat.onBeforeCompile=s=>{
        s.uniforms.porchPower=circuit;
        s.vertexShader='varying vec3 vFacade;\n'+s.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n vFacade=position;');
        s.fragmentShader='varying vec3 vFacade;\n uniform float porchPower;\n'+s.fragmentShader.replace(
          '#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          // The surviving coach lantern casts an amber pool on the siding.
          // Keep its influence local, with no extra dynamic lights indoors.
          vec3 delta=vFacade-vec3(-1.32,1.92,.39);
          float d2=dot(delta,delta);
          float pool=porchPower*(1.-smoothstep(.29,7.34,d2))/(1.+d2*2.89);
          // A thin shadow below the hood, with warm light passing between
          // the iron bars. Keep the moving bulb's edge soft on the boards.
          float eaves=1.-smoothstep(.34,.93,delta.y);
          pool*=.53+.47*eaves;
          float patio=smoothstep(-.02,.12,vFacade.z)*(1.-smoothstep(2.76,3.87,vFacade.y));
          float openSky=.68+.32*smoothstep(.45,2.68,vFacade.z);
          openSky=max(openSky,smoothstep(2.75,4.7,vFacade.y));
          totalEmissiveRadiance+=diffuseColor.rgb*(openSky*vec3(.178,.236,.318)+pool*vec3(3.09,1.55,.57));
          totalEmissiveRadiance+=patio*diffuseColor.rgb*vec3(.148,.174,.221);
          ${kind==='siding'?`
            // Broken paint catches a grazing highlight. The darker timber
            // beneath remains matte and absorbs most of the lamp light.
            float paint=smoothstep(.084,.37,diffuseColor.r);
            float grooves=clamp(2.9*(dFdx(diffuseColor.r)-dFdy(diffuseColor.r)),-.145,.149);
            float board=1.-smoothstep(.0,.016,mod(vFacade.y,.156));
            float lap=1.-smoothstep(.132,.157,mod(vFacade.y,.156));
            float relief=clamp(.93+.17*paint+grooves+.085*board-.34*(1.-lap),.54,1.31);
            totalEmissiveRadiance*=mix(1.,relief,patio*(1.-smoothstep(4.,11.,length(vViewPosition))));
          `:''}
          ${kind==='metal'?`
            // Only the milky glass in the left-hand frame is self-lit.
            if(d2<.035 && diffuseColor.r>.46)
              totalEmissiveRadiance+=porchPower*vec3(6.8,3.3,.94);
          `:''}
          ${kind==='deck'||kind==='step'?`
            if(vFacade.y<.251 && vFacade.z>.0){
              vec3 V=normalize(cameraPosition-vFacade);
              vec3 H=normalize(V-normalize(delta));
              float grain=smoothstep(.004,.089,diffuseColor.r);
              float damp=.42+.58*grain;
              float sky=pow(1.-max(0.,V.y),3.)*damp;
              float amber=pow(max(.0,H.y),19.)*.74+.095;
              amber*=porchPower*damp/(1.+d2*.26);
              float edge=smoothstep(1.12,2.57,vFacade.z);
              // Wind wets the outer planks more than the ones under the roof.
              float plank=fract((2.537-vFacade.z)*6.25);
              float bevel=smoothstep(.0,.045,plank)*(1.-smoothstep(.93,1.,plank));
              float patina=clamp((diffuseColor.r-.011)*12.,.045,.83);
              float wetPatch=smoothstep(.06,.81,patina+.22*sin(3.1*vFacade.x+4.*vFacade.z));
              float gloss=(.21+.79*wetPatch)*(.5+.5*edge);
              vec3 sheen=vec3(.172,.266,.361)*sky*gloss+vec3(.56,.27,.087)*amber*(.39+.61*wetPatch);
              // Trace the reflection to the open rail plane. Broken patches
              // of sky move with the eye, grain and water stay on the wood.
              if(edge>0. && V.y>0. && vFacade.z<2.56){
                float wet=edge*(.35+.65*smoothstep(.13,.61,patina+.14*sin(plank*13.+vFacade.x)));
                float ray=max(0.,2.35-vFacade.z)/max(.04,-V.z);
                vec2 hit=vFacade.xy+vec2(-V.x,V.y)*ray+vec2(.039,.025)*(patina-.4);
                float post=abs(mod(abs(hit.x)-.055,3.46)-1.73);
                float gate=smoothstep(1.64,1.83,abs(hit.x));
                float stile=abs(fract((hit.x-.045)*6.1)-.5);
                float gaps=smoothstep(.095,.182,post);
                float rail=1.-smoothstep(.028,.086,abs(hit.y-1.15));
                float pickets=(1.-smoothstep(1.04,1.14,hit.y))*(1.-smoothstep(.10,.28,stile));
                gaps*=1.-gate*max(rail,pickets)*.88;
                float fresnel=pow(1.-clamp(V.y,.0,1.),2.);
                float opening=1.-smoothstep(2.49,2.83,hit.y);
                float fleck=.036+.18*opening*gaps;
                sheen+=vec3(.56,.762,.99)*wet*fresnel*fleck;
                diffuseColor.rgb*=1.-.34*wet;
              }
              vec3 boards=diffuseColor.rgb*vec3(.53,.45,.43)+vec3(.012,.008,.007)*patina;
              float contact=1.-smoothstep(.0,.47,abs(vFacade.z-.24));
              totalEmissiveRadiance+=(sheen+boards)*(.42+.58*bevel)*(1.-.52*contact);
              totalEmissiveRadiance+=vec3(.034,.042,.052)*gloss*(1.-smoothstep(.0,.042,plank));
              ${kind==='step'?`
                float moss=smoothstep(.42,1.4,abs(vFacade.x))*(1.-smoothstep(.055,.35,diffuseColor.r));
                diffuseColor.rgb*=mix(vec3(.73,.72,.65),vec3(.26,.46,.185),moss);
                totalEmissiveRadiance*=mix(1.,.40,moss);
              `:''}
            }
          `:''}
        `);
      };
    }
    function batch(name,map,roughness=.86,kind='solid'){
      const mat=new T.MeshStandardMaterial({map,name,roughness,vertexColors:true});
      coat(mat,kind);
      const b={mat,xyz:[],uv:[],rgb:[],idx:[]};
      batches.set(name,b);
      return b;
    }
    const wood=batch('Faded poplar',paint,.78,'siding');
    const oak=batch('Veranda boards',timber,.39,'deck');
    oak.mat.bumpMap=timber;oak.mat.bumpScale=.003;
    const masonry=batch('Rubble plinth',stone);
    const metal=batch('Flashing and trim',null,.57,'metal');
    const slate=batch('Weathered slate',slateTexture(rand),.78);
    const cream=0xe2dac4,shadow=0x292b27,trim=0x263835,green=0x192726,iron=0x12191c,edge=0x515c59;
    let X=0,Z=0,dx=1,dz=0;
    function frame(x,z,ux=1,uz=0){X=x;Z=z;dx=ux;dz=uz;}
    function face(b,col,pts,uv,f=1){
      const n=b.xyz.length/3;
      if(!tints.has(col))tints.set(col,new T.Color(col));
      const c=tints.get(col);
      for(const [x,y,z] of pts){
        b.xyz.push(X+dx*x-dz*z,y,Z+dz*x+dx*z);
        b.rgb.push(c.r*f,c.g*f,c.b*f);
      }
      b.uv.push(...uv);
      b.idx.push(n,n+1,n+2);
      if(pts.length===4)b.idx.push(n,n+2,n+3);
    }
    function rect(w,h,u=0,v=0){return [u,v,u+w,v,u+w,v+h,u,v+h];}
    // Rotated cross sections in the elevation plane for rake boards and braces.
    function beam(b,c,x0,y0,x1,y1,z,h,d,f=1){
      const w=Math.hypot(x1-x0,y1-y0),sx=(y1-y0)*h/(2*w),sy=(x0-x1)*h/(2*w);
      const q=[[x0+sx,y0+sy],[x1+sx,y1+sy],[x1-sx,y1-sy],[x0-sx,y0-sy]];
      const front=q.map(([x,y])=>[x,y,z+d/2]),back=q.map(([x,y])=>[x,y,z-d/2]);
      const u=rand(),v=(Math.floor(rand()*12)+.14)/12;
      face(b,c,front,rect(w/2,Math.min(h/2,.057),u,v),f);
      face(b,c,[back[1],back[0],back[3],back[2]],rect(w/2,Math.min(h/2,.057),u,v),f*.78);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face(b,c,[back[i],back[j],front[j],front[i]],rect((i%2?h:w)/2,d/2,u,v),f*[.45,.75,.93,.74][i]);
      }
    }
    function box(b,c,x,y,z,w,h,d,f=1){
      if(w>h)beam(b,c,x-w/2,y,x+w/2,y,z,h,d,f);
      else beam(b,c,x,y-h/2,x,y+h/2,z,w,d,f);
    }
    function panel(b,c,l,r,bottom,top,z,f=1){
      face(b,c,[[l,bottom,z],[r,bottom,z],[r,top,z],[l,top,z]],rect((r-l)/2,(top-bottom)/2,l*.5,bottom*.5),f);
    }
    // Siding is clipped at individual heads and jambs, but each row and
    // its weathering run continuously across all fragments of a wall.
    function clapboards(l,r,low,high,peak=0,slope=0){
      const pitch=.156;
      for(let row=Math.floor(low/pitch);row<Math.ceil(high/pitch);row++){
        const y0=Math.max(low,row*pitch),y1=Math.min(high,(row+1)*pitch);
        if(y1-y0<1e-5)continue;
        const w=slope?(high-y0)/slope:Infinity,t=slope?(high-y1)/slope:Infinity;
        const a=Math.max(l,peak-w),b=Math.min(r,peak+w),c=Math.min(r,peak+t),d=Math.max(l,peak-t);
        const v=(row%12)/12-.5*pitch*row,u=(Math.sin(row*271.4)+1)*.5;
        const soffit=low<3.1?3.1:6.05;
        const shade=(.83+.048*Math.cos(row*28.9))*(slope?.76:Math.min(1,.55+.64*(soffit-y0)));
        face(wood,0xe3decb,[[a,y0,.019],[b,y0,.019],[c,y1,.004],[d,y1,.004]],
          [u+a/2,y0*.5+v,u+b/2,y0*.5+v,u+c/2,y1*.5+v,u+d/2,y1*.5+v],shade);
        face(metal,0x605c50,[[a,y0,0],[b,y0,0],[b,y0,.019],[a,y0,.019]],rect(1,1),.43);
      }
    }
    function plinth(l,r){
      panel(masonry,0x292620,l,r,0,.495,.023);
      for(let j=0;j<3;j++){
        for(let x=l;x<r-.04;){
          let end=Math.min(r,x+.22+rand()*.43);
          if(end>r-.12)end=r;
          box(masonry,rand()<.37?0xa99a82:0x9c9a8c,(x+end)/2,.082+j*.16,.048,end-x-.012,.143+rand()*.01,.052+rand()*.048,.7+rand()*.3);
          x=end;
        }
      }
      box(wood,trim,(l+r)/2,.518,.055,r-l,.077,.126);
    }
    function windowTrim(x,y,w,h,shutters){
      const head=y+h/2,foot=y-h/2;
      for(const s of [-1,1]){
        box(wood,cream,x+s*(w/2+.085),y,.046,.135,h+.1,.092);
        if(!shutters||(dz===1&&Math.abs(x+s*(w/2+.405)+5.5)<1.06))continue;
        const u=x+s*(w/2+.405);
        box(wood,green,u,y,.055,.464,h+.08,.07);
        for(const v of [-1,1])box(wood,trim,u+v*.196,y,.103,.056,h+.08,.05);
        for(const v of [-1,0,1])box(wood,trim,u,y+v*h*.49,.102,.351,.083,.05);
        for(const v of [-1,1])for(let i=0;i<7;i++){
          const sy=y+v*h*.245+(i-3)*(h*.5-.1)/7;
          face(wood,trim,[[u-.168,sy-.035,.119],[u+.168,sy-.035,.119],
            [u+.168,sy+.033,.091],[u-.168,sy+.033,.091]],rect(.19,.03,.25*rand(),.75*rand()),.8+.23*rand());
        }
        for(const v of [-1,1])box(metal,iron,u-s*.183,y+v*h*.36,.135,.089,.044,.025);
      }
      box(wood,cream,x,head+.074,.06,w+.322,.135,.126);
      box(wood,trim,x,head+.16,.072,w+.42,.056,.17);
      box(wood,cream,x,foot-.054,.072,w+.37,.077,.18);
      box(wood,trim,x,foot-.117,.051,w+.255,.058,.123);
    }
    // u is measured in metres along each elevation, +v is world up.
    for(const {bounds:{min,max},side,level,window:glazed} of parts){
      const [ux,uz]=({South:[1,0],West:[0,1],North:[-1,0],East:[0,-1]})[side];
      const x=(min.x+max.x)/2,z=(min.z+max.z)/2;
      const u=ux*x+uz*z,half=((max.x-min.x)*Math.abs(ux)+(max.z-min.z)*Math.abs(uz))*.5;
      frame(uz?x-uz*.1:0,ux?z+ux*.1:0,ux,uz);
      if(glazed){
        windowTrim(u,(min.y+max.y)/2,half*2,max.y-min.y,level===2||side!=='South');
      }else{
        const base=level===1?.52:3.25;
        clapboards(u-half,u+half,Math.max(min.y,base),max.y);
        if(level===1&&min.y<.1)plinth(u-half,u+half);
      }
    }
    for(const side of [-1,1]){
      frame(9.1*side,0,0,-side);
      for(const [a,b,y,h] of [[-13.58,0,1.56,3.12],[-13.58,-1.2,4.65,2.8]]){
        for(const z of [a+.072,b-.072])box(wood,cream,-side*z,y,.04,.15,h,.09);
        if(y>3)box(wood,trim,-side*(a+b)/2,3.175,.012,b-a,.201,.125);
      }
      frame(0,side===1?.10:-13.60,side);
      for(const x of [-9.005,9.005])box(wood,cream,x,1.55,.038,.19,3.1,.095);
      if(side===1)frame(0,-1.20);
      for(const x of [-9.005,9.005])box(wood,cream,x,4.65,.038,.19,2.8,.095);
      box(wood,trim,0,3.174,.03,18.22,.20,.1);
    }

    // A double pitch with eaves, rake moulding and a raised ridge. The main
    // roof runs E/W. The smaller pitches die into it in three valleys.
    function roof(x,base,half,rise,back,front){
      for(const s of [-1,1]){
        const ax=x+Math.min(s,0)*half,bx=x+Math.max(s,0)*half;
        const ay=s>0?base+rise:base,by=s>0?base:base+rise;
        const points=[[ax,ay,front],[bx,by,front],[bx,by,back],[ax,ay,back]];
        const uv=points.flatMap(([u,y,z])=>[z/3.4,y*Math.hypot(half,rise)/rise/3.5]);
        face(slate,0xced3d5,points,uv,s<0?.79:1);
        face(oak,shadow,points.map(([u,y,z])=>[u,y-.09,z]).reverse(),uv,.56);
        for(const z of [front,back]){
          beam(wood,cream,ax,ay-.14,bx,by-.14,z,.22,.15);
          beam(metal,iron,ax,ay-.005,bx,by-.005,z,.08,.18);
          beam(wood,trim,ax,ay-.23,bx,by-.23,z,.052,.17);
        }
        box(wood,cream,x+s*half,base-.139,(back+front)/2,.175,.249,front-back+.08);
        box(metal,iron,x+s*(half+.072),base-.049,(back+front)/2,.115,.116,front-back+.12);
      }
      box(metal,iron,x,base+rise+.005,(back+front)/2,.19,.103,front-back+.17);
    }
    function attic(x,y,w,h,vent){
      box(wood,trim,x,y,.027,w+.27,h+.27,.104);
      box(metal,0x100f11,x,y,.097,w+.073,h+.075,.037);
      if(!vent){
        // A dark, glazed attic sash. No solid pane is added to a live window.
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
          panel(metal,j===1?0x1b2831:j===0?0x10191a:0x0c1215,
            x+(i-.46)*w/3,x+(i+.46)*w/3,y+(j-.46)*h/3,y+(j+.46)*h/3,.121,.6+rand()*.4);
        for(const s of [-1,1]){
          box(wood,cream,x+s*w/6,y,.14,.035,h,.051);
          box(wood,cream,x,y+s*h/6,.14,w,.035,.051);
        }
      }else{
        for(let v=y-h/2+.048;v<y+h/2;v+=.081)
          box(wood,green,x,v,.138,w,.043,.09);
      }
      for(const s of [-1,1]){
        box(wood,cream,x+s*(w/2+.03),y,.142,.066,h+.04,.081);
        box(wood,cream,x,y+s*(h/2+.038),.155,w+.174,.081,.116);
      }
      box(wood,trim,x,y+h/2+.099,.145,w+.31,.055,.2);
    }
    function gable(x,half,rise,depth,side=false){
      const y=6.03,slope=rise/half,peak=6.055+rise;
      clapboards(x-half,x+half,y,peak,x,slope);
      box(wood,cream,x,y,.041,half*2,.145,.162);
      box(wood,trim,x,y-.11,.028,half*2,.076,.15);
      for(const s of [-1,1]){
        beam(wood,cream,x,peak-.15,x+s*(half-.14),y-.012,.08,.183,.154);
        for(let i=1;i<half/.56;i++){
          const u=i*.54;
          box(wood,trim,x+s*u,peak-u*slope-.167,depth/2,.094,.125,depth);
        }
      }
      if(side){
        for(const s of [-1,1])attic(x+s*.585,7.29,.80,1.38,false);
        attic(x,8.98,.46,.54,true);
      }else{
        const small=half<3;
        attic(x,small?6.94:7.26,small?.63:1,small?.83:1.41,small);
        if(!small){
          for(const s of [-1,1]){
            beam(wood,trim,x+s*1.13,6.15,x+s*1.13,7.94,.088,.09,.132);
            beam(wood,trim,x+s*1.13,6.72,x+s*1.68,6.15,.088,.08,.132);
          }
        }
      }
    }
    frame(0,-7.4,0,-1);
    roof(0,6.17,6.76,4.19,-9.59,9.59);
    for(const s of [-1,1]){
      frame(9.1*s,-7.4,0,-s);
      gable(0,6.76,4.19,.5,true);
      frame(0,s>0?-1.2:-13.6,s);
      box(wood,cream,0,5.981,.089,18.27,.18,.205);
    }
    frame(0,-1.18);
    roof(5.18,6.17,3.93,3.91,-6.22,.98);
    gable(5.18,3.93,3.91,.98);
    roof(-6.22,6.17,2.52,2.58,-4.74,.77);
    gable(-6.22,2.52,2.58,.77);
    frame(0,-13.62,-1);
    roof(-.3,6.17,3.46,3.53,-5.97,.73);
    gable(-.3,3.46,3.53,.73);
    // Rear entrance hood, set above the swing and the cellar stair landing.
    roof(.20,2.47,1.24,.64,-.12,1.08);
    for(const s of [-1,1]){
      box(wood,trim,.20+s*.686,1.126,.034,.146,2.252,.118);
      box(wood,cream,.20+s*.961,2.311,.457,.135,.146,1.14);
      frame(-.20+s*.961,-13.6,0,-1);
      beam(wood,trim,0,1.72,.88,2.287,0,.119,.122);
      frame(0,-13.62,-1);
    }
    box(wood,cream,.20,2.28,.044,1.62,.172,.173);

    frame(0,0);
    // Tin porch roof flashed all the way to the recessed upper storey.
    const low=3.03,high=3.817,lip=2.82,back=-1.217;
    const pitch=(high-low)/(lip-back);
    for(let i=0;i<35;i++){
      frame(0,0);
      const a=-9.31+i*.532,b=a+.532;
      const q=[[a,low,lip],[b,low,lip],[b,high,back],[a,high,back]];
      face(metal,0x3c4b50,q,rect(.18,1,rand(),0),.6+.36*rand());
      face(wood,0x978c74,q.map(([x,y,z])=>[x,y-.101,z]).reverse(),rect(.24,2,rand(),0),.58);
      frame(a,0,0,1);
      beam(metal,iron,back,high,lip,low,0,.06,.036);
      if(i%2===0)beam(wood,trim,back,high-.18,lip-.13,low-.18,0,.17,.106);
    }
    frame(0,0);
    box(wood,cream,0,2.868,2.365,18.31,.264,.28);
    box(wood,trim,0,2.79,2.369,18.41,.121,.335);
    box(wood,cream,0,2.942,2.756,18.66,.184,.18);
    box(metal,iron,0,3.018,2.829,18.68,.107,.156);
    box(metal,iron,0,3.833,-1.128,18.50,.142,.102);
    for(const s of [-1,1]){
      frame(s*9.26,0,0,1);
      beam(wood,cream,back,high-.098,lip,low-.098,0,.205,.131);
      frame(0,0);
      // Upper-storey setback returns at the two ends of the gallery.
      face(oak,trim,[[s*9.049,3.082,s>0?.081:back],[s*9.049,3.082,s>0?back:.081],
        [s*9.049,low+pitch*(lip-(s>0?back:.081))-.07,s>0?back:.081],
        [s*9.049,low+pitch*(lip-(s>0?.081:back))-.07,s>0?.081:back]],rect(.8,.26));
      for(const z of [2.433,-13.68]){
        const x=s*(z>0?8.924:8.77),top=z>0?2.998:6.16;
        box(metal,iron,x,top/2,z,.097,top,.10);
        for(let i=.38;i<top;i+=1.32)box(metal,edge,x,i,z,.124,.045,.124);
      }
    }
    // Trim, corner scroll brackets, spindle apron and broad open central steps.
    const posts=[-8.7,-5.2,-1.8,1.8,5.2,8.7];
    for(const x of posts){
      box(wood,cream,x,1.514,2.35,.188,2.551,.188);
      for(const [y,w,h,c] of [[.30,.312,.121,trim],[.662,.261,.604,cream],
        [.969,.297,.087,trim],[1.052,.237,.075,cream],[2.228,.232,.078,trim],
        [2.563,.252,.182,cream],[2.672,.333,.077,trim],[2.731,.421,.063,cream]])
        box(wood,c,x,y,2.35,w,h,w);
      for(const s of [-1,1]){
        if(x*s>8)continue;
        const u=x+s*.11;
        beam(wood,trim,u,2.151,u+s*.611,2.736,2.35,.082,.11);
        for(let i=1;i<6;i++){
          const t=i*.096;
          box(wood,cream,u+s*t,2.447+.48*t,2.35,.039,.574-.96*t,.066);
        }
      }
    }
    // Non-repetitive Decal Gen corner wear & weathered peeling-edge strips on all 6 porch pillars (castShadow=false!)
    {
      const dtl = new T.TextureLoader();
      const cRgba = dtl.load('./assets_data/vfx/decal_gen_corner_rgba.png');
      const cNorm = dtl.load('./assets_data/vfx/decal_gen_corner_norm.png');
      cRgba.wrapS = cRgba.wrapT = cNorm.wrapS = cNorm.wrapT = T.RepeatWrapping;
      for (const px of posts) {
        // Unique material variation per pillar corner so NO two pillars look identical!
        for (const [sx, sz, rotY] of [[-1, 1, 0], [1, 1, 0], [-1, -1, Math.PI], [1, -1, Math.PI]]) {
          const wearH = 0.62 + rand() * 1.48;
          const wearY = 0.72 + wearH * 0.5 + rand() * (1.80 - wearH * 0.6);
          const wStrip = 0.042 + rand() * 0.026;
          const cCol = cRgba.clone(); cCol.needsUpdate = true;
          const cNm  = cNorm.clone(); cNm.needsUpdate = true;
          const offX = rand();
          const repX = 0.55 + rand() * 0.85;
          cCol.offset.set(offX, 0.80); cCol.repeat.set(repX, 0.16);
          cNm.offset.set(offX, 0.80);  cNm.repeat.set(repX, 0.16);
          const pMat = new T.MeshStandardMaterial({
            map: cCol, normalMap: cNm, normalScale: new T.Vector2(1.4, 1.4),
            color: new T.Color().setRGB(0.28 + rand() * 0.14, 0.25 + rand() * 0.12, 0.22 + rand() * 0.10),
            roughness: 0.90, transparent: true, opacity: 0.52 + rand() * 0.30,
            depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
          });
          // Wrap front/back & outer side faces right over the vertical post edge
          const f1 = new T.Mesh(new T.PlaneGeometry(wStrip, wearH), pMat);
          f1.position.set(px + sx * (0.094 - wStrip * 0.35), Math.min(2.42, wearY), 2.35 + sz * 0.0965);
          f1.rotation.y = rotY; f1.rotation.z = (rand() > 0.5 ? Math.PI : 0);
          f1.castShadow = false; f1.receiveShadow = true; f1.name = 'DecalGen_PorchPillar';
          group.add(f1);
          const f2 = new T.Mesh(new T.PlaneGeometry(wStrip, wearH * (0.65 + rand() * 0.35)), pMat);
          f2.position.set(px + sx * 0.0965, Math.min(2.42, wearY + (rand() - 0.5) * 0.18), 2.35 + sz * (0.094 - wStrip * 0.35));
          f2.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
          f2.castShadow = false; f2.receiveShadow = true; f2.name = 'DecalGen_PorchPillar';
          group.add(f2);
        }
        // Subtle chipped weathering band around pillar plinth corners (varied per pillar!)
        const bMat = new T.MeshStandardMaterial({
          map: cRgba, normalMap: cNorm, normalScale: new T.Vector2(1.3, 1.3),
          color: new T.Color().setRGB(0.24 + rand() * 0.10, 0.23 + rand() * 0.09, 0.19 + rand() * 0.09),
          roughness: 0.92, transparent: true, opacity: 0.48 + rand() * 0.24,
          depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
        });
        for (const [sx, ry] of [[-1, -Math.PI / 2], [1, Math.PI / 2]]) {
          const pm = new T.Mesh(new T.PlaneGeometry(0.262, 0.14 + rand() * 0.16), bMat);
          pm.position.set(px + sx * 0.133, 0.44 + rand() * 0.32, 2.35);
          pm.rotation.y = ry; pm.castShadow = false; pm.name = 'DecalGen_PorchPlinth';
          group.add(pm);
        }
      }
    }
    for(let j=1;j<posts.length;j++){
      if(j===3)continue;
      const l=posts[j-1]+.102,r=posts[j]-.102,x=(l+r)*.5;
      box(wood,trim,x,.382,2.35,r-l,.096,.11);
      box(wood,trim,x,1.112,2.35,r-l,.11,.141);
      box(wood,cream,x,1.187,2.35,r-l,.054,.19);
      for(let i=1;i<18;i++){
        const u=l+(r-l)*i/18;
        box(wood,cream,u,.74,2.35,.058,.655,.065,.86+rand()*.14);
        box(wood,cream,u,.779,2.35,.096,.173,.087);
      }
      rails.push({minX:l,maxX:r,minZ:2.26,maxZ:2.44});
    }
    // Dark extrados and shell moulding at the main door, clear of the leaf.
    for(const s of [-1,1]){
      box(wood,trim,s*.934,1.285,.17,.19,2.09,.144);
      box(wood,cream,s*.933,1.321,.248,.077,2.024,.037);
      box(wood,cream,s*.932,.421,.188,.23,.32,.174);
      box(wood,cream,s*.932,2.278,.186,.254,.113,.179);
    }
    box(wood,trim,0,2.41,.171,2.233,.21,.186);
    box(wood,cream,0,2.544,.213,2.338,.067,.223);
    // Real vintage_hanging_lantern.glb porch fixtures replacing old boxy coach placeholders!
    // Left lantern flickers dramatically on first approach to the house; right lantern is dim/failing.
    const porchLanternState = {
      triggered: false,
      flickerTimer: 0,
      lamps: [],
      circuit,
      update(dt, now, playerX, playerZ) {
        const basePwr = power();
        const distPorch = Math.hypot(playerX, playerZ - 2.4);
        if (!this.triggered && distPorch < 14.5 && playerZ < 17.0 && playerZ > -1.0) {
          this.triggered = true;
          this.flickerTimer = 4.6;
        }
        let fMul = 1.0;
        if (this.flickerTimer > 0) {
          this.flickerTimer = Math.max(0, this.flickerTimer - dt);
          const s = Math.sin(now * 0.041) * Math.sin(now * 0.0173) + Math.sin(now * 0.089) * 0.55;
          fMul = s > 0.15 ? 1.15 : (s < -0.25 ? 0.04 : 0.36);
        } else {
          // Subtle haunted buzz dips once every few seconds
          const w = Math.sin(now * 0.0023) * Math.sin(now * 0.0137);
          fMul = w < -0.86 ? 0.25 : 0.92 + 0.08 * Math.sin(now * 0.007);
        }
        circuit.value = basePwr * (.43 + .57 * fMul);
        // Zero-bleed wall occlusion: non-shadow PointLights must NOT shine through solid walls into dark interior rooms!
        const insideHouse = (playerZ < -0.12 && Math.abs(playerX) < 9.15);
        const insideMul = insideHouse ? 0.0 : 1.0;
        for (let i = 0; i < this.lamps.length; i++) {
          const lm = this.lamps[i];
          const phaseMul = i === 0 ? fMul : (this.flickerTimer > 0 ? Math.max(0.03, 1.15 - fMul * 0.9) : 0.14 * fMul);
          const glow = i === 0 ? circuit.value : .22 * basePwr * phaseMul;
          lm.bulbMat.emissiveIntensity = 5.4 * glow;
          lm.halo.material.opacity = Math.min(1, glow * 1.28);
          if (lm.light) lm.light.intensity = (i === 0 ? 1.06 : .62) * glow * insideMul;
          if (lm.pivot) lm.pivot.rotation.z = Math.sin(now * 0.0012 + i * 1.9) * 0.032;
        }
      }
    };
    window.__PORCH_LANTERNS = porchLanternState;
    const falloff = document.createElement('canvas');
    falloff.width = falloff.height = 64;
    const ctx = falloff.getContext('2d');
    const gradient = ctx.createRadialGradient(32,32,0,32,32,32);
    for (const [radius,alpha] of [[0,1],[.08,.93],[.18,.49],[.38,.13],[1,0]])
      gradient.addColorStop(radius, 'rgba(255,255,255,' + alpha + ')');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,64,64);
    const glowMap = new T.CanvasTexture(falloff);
    for (const x of [-1.32, 1.32]) {
      // Short wrought-iron wall mounting arm + hook ring
      box(metal, iron, x, 2.26, 0.155, 0.11, 0.16, 0.06);
      box(metal, trim, x, 2.31, 0.275, 0.042, 0.042, 0.26);
      box(metal, iron, x, 2.27, 0.39, 0.036, 0.08, 0.036);
      const pivot = new T.Group();
      pivot.name = x < 0 ? 'PorchLantern_Left' : 'PorchLantern_Right';
      pivot.position.set(x, 2.24, 0.39);
      group.add(pivot);
      const bulbMat = new T.MeshStandardMaterial({
        color: x < 0 ? 0xffe2a8 : 0x8f7a5a,
        emissive: new T.Color(x < 0 ? 0xffb357 : 0x8a5828),
        emissiveIntensity: x < 0 ? 1.1 : 0.25,
        roughness: 0.25,
        transparent: true,
        opacity: 0.92
      });
      const bulb = new T.Mesh(new T.SphereGeometry(0.034, 10, 8), bulbMat);
      bulb.position.set(0, -0.34, 0);
      pivot.add(bulb);
      let lLight = null;
      if (x < 0) {
        lLight = new T.PointLight(0xffb868, 0.55, 2.60, 2.6);
        lLight.position.set(0, -0.34, 0.34);
        lLight.castShadow = false;
        pivot.add(lLight);
      } else {
        lLight = new T.PointLight(0xff9b45, 0.16, 1.75, 2.8);
        lLight.position.set(0, -0.34, 0.34);
        lLight.castShadow = false;
        pivot.add(lLight);
      }
      const halo = new T.Sprite(new T.SpriteMaterial({
        map:glowMap, color:0xffb459, transparent:true, blending:T.AdditiveBlending,
        depthWrite:false, opacity:0
      }));
      halo.position.set(0,-.33,.082);
      halo.scale.set(.54,.68,1);
      halo.renderOrder=2;
      pivot.add(halo);
      porchLanternState.lamps.push({ pivot, bulbMat, halo, light: lLight });
      if (T.GLTFLoader) {
        new T.GLTFLoader().load('./assets_data/decor/vintage_hanging_lantern.glb?v=1', gltf => {
          const lm = gltf.scene;
          lm.scale.setScalar(0.92);
          // Bottom sits at y=0, ring top sits at y=0.56 -> shift down by 0.52 so ring hangs right on bracket hook!
          lm.position.set(0, -0.52, 0);
          lm.traverse(ch => {
            if (ch.isMesh) {
              ch.castShadow = false;
              ch.receiveShadow = true;
              if (ch.material) ch.material.side = T.DoubleSide;
            }
          });
          pivot.add(lm);
        });
      }
    }
    box(wood,cream,0,.154,2.554,18.202,.142,.042);
    for(let i=0;i<16;i++){
      const z=2.537-i*.16;
      const u=rand(),v=rand();
      face(oak,0xa69b88,[[-9.1,.245,z],[9.1,.245,z],[9.1,.245,z-.155],[-9.1,.245,z-.155]],
        [u,v,u,v+5,u+.048,v+5,u+.048,v],.69+.25*rand());
    }
    // Complete the west masonry stack down to grade and give it a crown.
    // The original stack was centered directly over the living-room glass.
    // Align it with the hearth partition in the solid bay between both floors'
    // west windows. The original brick UVs stay in the stack's local space.
    const stack=byName('West_Chimney');
    stack.position.z-=3;
    shell.traverse(o=>{if(o.isMesh && o.name && o.name.includes('West_Chimney_EdgeDecal')){o.position.z-=3;o.castShadow=false;}});
    frame(0,-3);
    box(masonry,0x89725e,-9.5,.303,-2.5,.971,.62,1.56);
    box(masonry,0x827464,-9.50,.606,-2.50,1.055,.15,1.624);
    rails.push({minX:-9.99,maxX:-9.09,minZ:-6.29,maxZ:-4.71});
    const cap=byName('West_Chimney_Cap');
    if(cap)cap.visible=false;
    box(masonry,0x7d7266,-9.5,9.674,-2.5,1.034,.109,1.62);
    box(masonry,0x928a7a,-9.5,9.83,-2.5,1.173,.142,1.711);
    for(const z of [-2.881,-2.173]){
      box(masonry,0x7e4533,-9.5,10.075,z,.427,.474,.424);
      box(masonry,0x90503b,-9.5,10.291,z,.515,.118,.518);
      box(metal,shadow,-9.5,10.353,z,.324,.018,.324);
    }

    // Give Porch_Step_0/1/2 the EXACT same material object as Yard_Walkway_Concrete
    // (no coat() sky/amber shift -> mathematically identical concrete color & roughness!)
    const walkMesh=byName('Yard_Walkway_Concrete');
    const sharedStoneMat=walkMesh ? walkMesh.material : byName('Porch_Step_0').material;
    for(let i=0;i<3;i++){
      const tread=byName('Porch_Step_'+i);
      if(tread) tread.material=sharedStoneMat;
    }
    // Keep Decal Gen chipped-edge strips subtle & dark-neutral with castShadow=false (no jagged seam shadows under flashlight!)
    shell.traverse(o=>{
      if(o.isMesh && o.name && o.name.startsWith('DecalGen_StepEdge_') && o.material){
        const dm=o.material.clone();
        dm.color.setRGB(.26,.26,.26);
        dm.roughness=.88;
        dm.transparent=true;
        dm.opacity=.40;
        dm.depthWrite=false;
        dm.polygonOffset=true;
        dm.polygonOffsetFactor=-2;
        o.material=dm;
        o.castShadow=false;
        o.receiveShadow=true;
      }
    });
    // The upstairs glass stays neutral. Only haunt.js lights the apparition.
    for(const {mat,xyz,uv,rgb,idx} of batches.values()){
      const geo=new T.BufferGeometry();
      for(const [name,a,n] of [['position',xyz,3],['uv',uv,2],['color',rgb,3]])
        geo.setAttribute(name,new T.Float32BufferAttribute(a,n));
      geo.setIndex(idx);geo.computeVertexNormals();
      const mesh=new T.Mesh(geo,mat);
      mesh.onBeforeRender=()=>{ if (!window.__PORCH_LANTERNS) circuit.value=power(); };
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.name=mat.name;
      group.add(mesh);
    }
    // Window raindrop overlays removed per user request (restores original dark glass without blue glow).
    shell.add(group);
    return rails;
  }

  // A repeatable hand-laid slate swatch with staggered joints and water marks.
  function slateTexture(rand){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
    const g=canvas.getContext('2d');
    g.fillStyle='#10171b';g.fillRect(0,0,512,512);
    for(let j=0;j<16;j++){
      for(let i=0;i<10;i++){
        const x=i*51.2+25.6*(j%2),y=32*j,t=55+rand()*40;
        const h=g.createLinearGradient(0,y,0,y+32);
        h.addColorStop(0,'rgb('+(t*.44)+','+(t*.49)+','+(t*.52)+')');
        h.addColorStop(.25,'rgb('+t+','+(t+6)+','+(t+10)+')');
        h.addColorStop(1,'rgb('+(t+12)+','+(t+16)+','+(t+23)+')');
        for(const u of [x,x-512]){
          if(u<-52)continue;
          g.fillStyle=h;g.fillRect(u,y,50,30.7);
          for(let k=0;k<23;k++){
            g.fillStyle=rand()>.4?'#13171620':'#bbc2b21d';
            g.fillRect(u+rand()*46,y+rand()*6,rand()*3,rand()*24);
          }
        }
      }
    }
    const tex=new THREE.CanvasTexture(canvas);
    tex.encoding=THREE.sRGBEncoding;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;
    return tex;
  }
  return {exterior,porchFinish};
})();
