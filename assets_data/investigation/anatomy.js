'use strict';
// Mansion and Impala only. All projections use the rest pose, before skinning.
const FieldSkin=(()=>{
  const states=new WeakMap(), textures=new Map(), outfits=new WeakMap();
  function sample(name,size=1024){
    if(textures.has(name))return textures.get(name);
    const map=new THREE.TextureLoader().load('assets_data/materials/'+name+'.jpg',tex=>{
      // Share a bounded GPU copy across the two hand rigs, mirrors and teammates.
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.drawImage(tex.image,0,0,size,size);
      tex.image=canvas;
      tex.needsUpdate=true;
    });
    map.name=name;
    map.encoding=THREE.sRGBEncoding;
    map.anisotropy=4;
    // Mirroring would reverse the twill at each tile boundary.
    if(name!=='skin-scar')map.wrapS=map.wrapT=name==='denim'?THREE.RepeatWrapping:THREE.MirroredRepeatWrapping;
    textures.set(name,map);
    return map;
  }
  const vary='varying vec3 fieldPoint, fieldAxis;\n#ifdef FIELD_HAND\nvarying vec4 digitUV; varying vec2 jointUV;\n#endif\n';
  const detail=`
    vec3 fieldSample(sampler2D tex,vec3 p,vec3 w){
      return w.x*texture2D(tex,p.zy).rgb + w.y*texture2D(tex,p.xz).rgb + w.z*texture2D(tex,p.xy).rgb;
    }
    #ifndef FIELD_OUTFIT
      uniform sampler2D dermis, scar;
      #ifdef FIELD_HAND
        uniform float rightHand;
        uniform sampler2D cuffSurface;
      #endif
    #endif
    #if defined(FIELD_OUTFIT) || defined(FIELD_WOMAN)
      uniform sampler2D denim;
    #endif
    #ifdef FIELD_OUTFIT
      uniform sampler2D knit, bootLeather;
    #endif
  `;
  const albedo=`
    vec3 base=diffuseColor.rgb;
    vec3 w=pow(abs(fieldAxis),vec3(4.));
    w/=max(.001,w.x+w.y+w.z);
    float relief=0., coverage=0., finishRoughness=0.;
    #ifndef FIELD_OUTFIT
      // Each rig has its own palm plane. A single projection on the back
      // of the right hand keeps the three scars off palms, sleeves and fingers.
      float skin,back;
      vec2 patchUV;
      float nail=0.,fold=0.,cuticle=0.,bump=0.;
      #ifdef FIELD_HAND
        skin=smoothstep(.012,.065,base.r-base.g);
        patchUV=(fieldPoint.xy-vec2(-.013,.582))/vec2(.096,.103)+.5;
        back=rightHand*smoothstep(.18,.65,fieldAxis.z)*smoothstep(.0,.019,fieldPoint.z);
      #elif defined(FIELD_WOMAN)
        skin=smoothstep(.125,.16,abs(fieldPoint.x))*smoothstep(.035,.12,base.r-base.g)
             *(1.-smoothstep(.115,.152,fieldPoint.y));
        patchUV=(vec2(-fieldPoint.z,-fieldPoint.y)+vec2(.066,.004))/vec2(.064,.095)+.5;
        back=step(fieldPoint.x,0.)*smoothstep(.2,.7,-fieldAxis.x);
      #else
        skin=smoothstep(.16,.32,abs(fieldPoint.x));
        patchUV=vec2(-fieldPoint.z-.078,dot(fieldPoint.xy-vec2(-.659,1.179),vec2(-.84,-.54)))
                /vec2(.085,.102)+.5;
        back=step(fieldPoint.x,0.)*smoothstep(.22,.73,dot(fieldAxis.xy,vec2(-.54,.84)));
      #endif
      vec3 grain=fieldSample(dermis,fieldPoint*7.6,w);
      vec2 edges=abs(patchUV-.5);
      back*=1.-smoothstep(.39,.5,max(edges.x,edges.y));
      // The two photographs have the same underlying skin. Transfer the
      // difference to preserve pore continuity and avoid a rectangular decal.
      vec3 clean=texture2D(dermis,patchUV).rgb;
      vec3 marked=texture2D(scar,patchUV).rgb;
      grain+=1.45*back*(marked-clean)*step(.01,marked.r);
      skin*=step(.01,clean.r);
      float pores=grain.g-.404;
      vec3 tone=base*clamp(grain*vec3(1.52,2.47,3.53),vec3(.48),vec3(1.85));
      #ifdef FIELD_HAND
        vec2 tip=digitUV.xy;
        float nailEdge=length(tip*tip);
        float valid=smoothstep(.46,.88,digitUV.z);
        nail=valid*(1.-smoothstep(.8,1.03,nailEdge));
        cuticle=valid*(1.-smoothstep(.04,.33,abs(nailEdge-1.)));
        // Paired transverse skin folds move with the bent phalanges.
        float line=jointUV.x+1.32*(1.-jointUV.y)+.46*pores;
        float crease=max(0.,abs(line)-.25);
        fold=jointUV.y*(exp(-1.5*crease*crease)+.66*exp(-1.8*(line-2.2)*(line-2.2))+
          .45*exp(-2.*(line+1.7)*(line+1.7)));
        bump=digitUV.w;
        // Fine skin lines follow each joint. Darker along the sides of
        // the finger, with a narrow warm highlight at the nail fold.
        float fine=sin(line*4.7+pores*4.9)*sin(line*.77+1.);
        tone*=1.+jointUV.y*(.078*fine-.089)+.112*bump;
        tone*=clamp(1.+pores*.87,.72,1.24);
        // Short, sparse hairs on the back of the hand, locked to the
        // bind pose. Filter strands out once the projected width is tiny.
        vec2 hairUV=fieldPoint.xy*vec2(278.,171.);
        float width=max(.029,length(fwidth(hairUV))*.52);
        vec2 local=fract(hairUV)-.5;
        vec3 h=fract(floor(hairUV).xyx*vec3(.1117,.1137,.1263));
        h+=dot(h,h.yzx+19.19);
        vec2 rnd=fract((h.xy+h.yz)*h.zy);
        float shaft=local.x+(rnd.x-.5)*(.54+.88*local.y)+.44*local.y*local.y;
        float fibre=(1.-smoothstep(0.,width,abs(shaft)))*(1.-smoothstep(.12,.45,abs(local.y)));
        float dorsum=smoothstep(.11,.68,fieldAxis.z)*(1.-smoothstep(.56,.606,fieldPoint.y));
        float strand=fibre*dorsum*step(.35,rnd.y)*(.036/width);
        tone*=1.-.64*strand;
        float flush=clamp(.67*bump+.45*jointUV.y+.66*valid,0.,1.);
        tone*=vec3(1.+.07*flush,1.-.18*flush,1.-.11*flush)*(1.-.28*cuticle-.27*fold);
        vec3 plate=mix(vec3(.63,.325,.251),vec3(.82,.643,.516),smoothstep(.68,.82,tip.x));
        plate+=.06*(1.-smoothstep(.12,.46,length(tip+vec2(.62,0.))));
        tone=mix(tone,plate,.79*nail);
      #endif
      diffuseColor.rgb=mix(base,tone,skin);
      finishRoughness=clamp(.59-.48*pores-.23*nail,.31,.78);
      coverage=skin;
      relief=skin*((1.-nail)*pores-.12*fold-.073*cuticle+.085*bump);
      #ifdef FIELD_HAND
        // Pebbled leather stays attached to the forearm, including when
        // steering. Original seams and folds remain in the source albedo.
        vec2 sleeveUV=fieldPoint.xy*5.9+vec2(fieldPoint.z*3.7,0.);
        float hide=sqrt(texture2D(cuffSurface,sleeveUV).g);
        float cuff=(1.-skin)*step(.005,hide);
        float pebble=clamp((hide-.18)*1.72,-.25,.29)*cuff;
        diffuseColor.rgb*=1.+pebble;
        finishRoughness=mix(finishRoughness,.53-.44*pebble,cuff);
        coverage=max(coverage,cuff*.83);
        relief+=pebble*.84;
      #endif
    #endif
    #if defined(FIELD_OUTFIT) || defined(FIELD_WOMAN)
      // Keep the GLB's folds, seams, normal and roughness maps. Both
      // outfits use a single atlas with separate bind-space measurements.
      vec3 fibre=fieldSample(denim,fieldPoint*3.65+vec3(.327,.438,.15),w);
      float amount,leather=0.;
      #ifdef FIELD_OUTFIT
        float shirt=smoothstep(.917,.951,fieldPoint.y);
        leather=1.-smoothstep(.191,.215,fieldPoint.y);
        fibre=mix(fibre,fieldSample(knit,fieldPoint*3.9,w),shirt);
        fibre=mix(fibre,fieldSample(bootLeather,fieldPoint*5.1,w),leather);
        amount=smoothstep(.018,.033,fieldPoint.y);
        float shade=mix(mix(.006,.002,shirt),.009,leather);
      #else
        amount=smoothstep(-.859,-.825,fieldPoint.y)*(1.-smoothstep(.112,.164,fieldPoint.y));
        amount*=1.-smoothstep(.037,.085,base.g);
        float shade=.016;
      #endif
      amount*=1.-smoothstep(.078,.17,base.g);
      amount*=step(.00001,fibre.g);
      float weaveShade=clamp(.63+.37*base.g/shade,.55,1.6);
      diffuseColor.rgb=mix(diffuseColor.rgb,fibre*weaveShade,.75*amount);
      float thread=sqrt(max(0.,fibre.g))-.14;
      finishRoughness=mix(finishRoughness,mix(.86,.48,leather)-.33*thread,amount);
      coverage=max(coverage,amount*.72);
      relief+=thread*amount;
    #endif
  `;
  function surface(original,part,side){
    const mat=original.clone();
    const maps={};
    if(part!=='OUTFIT'){
      maps.dermis={value:sample('skin')};
      maps.scar={value:sample('skin-scar')};
      if(part==='HAND'){
        maps.rightHand={value:side==='R'?1:0};
        maps.cuffSurface={value:sample('black-leather',512)};
      }
    }
    if(part==='OUTFIT'||part==='WOMAN')maps.denim={value:sample('denim')};
    if(part==='OUTFIT'){
      maps.knit={value:sample('knit')};
      maps.bootLeather={value:sample('black-leather',512)};
    }
    mat.defines={...mat.defines,['FIELD_'+part]:1};
    if(part==='HAND' && original.userData.firstPerson)mat.defines.FIELD_HELD=1;
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,maps);
      shader.vertexShader=vary+'#ifdef FIELD_HAND\nattribute vec4 padCoord;attribute vec2 flexLine;\n#endif\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nfieldPoint=position;fieldAxis=normal;\n#ifdef FIELD_HAND\ndigitUV=padCoord;jointUV=flexLine;\n#endif');
      shader.fragmentShader=vary+detail+shader.fragmentShader
        .replace('#include <map_fragment>','#include <map_fragment>\n'+albedo)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,finishRoughness,coverage);`)
        .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
          metalnessFactor*=1.-coverage;`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          normal=normalize(normal-.78*(dFdx(relief)*normalize(dx)+dFdy(relief)*normalize(dy)));`);
      if(part==='HAND' && mat.defines.FIELD_HELD)
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
          float coolKey=max(0.,dot(normal,vec3(-.58,.73,.36)));
          float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
          outgoingLight+=sqrt(max(diffuseColor.rgb,vec3(.001)))*
            (vec3(.123,.133,.162)*(.35+.65*coolKey) + vec3(.119,.158,.201)*edge);
          #include <output_fragment>
        `);
      if(part==='HAND' && !mat.defines.FIELD_HELD)
        shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
          // Keep the gauge lamp out of the highlights on the knuckles.
          // Preserve the shadows wrapping the digits behind the steering rim.
          float key67=max(0.,dot(normal,vec3(-.25,.84,.47)));
          vec3 warmed=outgoingLight*vec3(.78,.632,.56);
          warmed=warmed/(1.+.53*max(warmed.r,max(warmed.g,warmed.b)));
          warmed*=.52+.57*key67;
          warmed+=vec3(.059,.052,.048)*nail;
          warmed*=1.-.19*fold-.14*cuticle;
          float wristSkin=smoothstep(.007,.047,base.r-base.g);
          // Fingertips curl behind the rim in the shadow of the palm.
          float inside=smoothstep(.605,.69,fieldPoint.y)*(1.-smoothstep(-.74,.14,fieldAxis.z));
          warmed*=1.-.39*inside;
          outgoingLight=mix(outgoingLight,warmed,max(skin,wristSkin));
          #include <output_fragment>
        `);
      // The dashboard fill uses the hand's albedo as its emissive map.
      if(part==='HAND'&&mat.emissiveMap===mat.map&&mat.map)
        shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
          'totalEmissiveRadiance*=diffuseColor.rgb;');
    };
    return mat;
  }
  function dress(avatar,female){
    avatar.traverse(o=>{
      if(!o.isSkinnedMesh)return;
      const src=o.material;
      const part=female?'WOMAN':src.name==='Hunter_Outfit_Mat'?'OUTFIT':src.name==='Std_Skin_Arm'?'ARM':null;
      if(!part)return;
      if(!outfits.has(src))outfits.set(src,surface(src,part));
      o.material=outfits.get(src);
    });
  }
  // Measured joint centres, in millimetres. The two meshes are asymmetric.
  const anchors={
    R:{index:[[-23,635,14],[-21,669,6],[-21,693,-7]],middle:[[8,637,5],[8,668,-11],[8,689,-33]],
       ring:[[33,638,-16],[34,657,-38],[33,670,-58]],pinky:[[54,630,-43],[55,638,-58],[54,645,-72]],
       thumb:[[-44,579,-9],[-65,614,-17]]},
    L:{index:[[23,635,9],[21,669,-6],[20,693,-18]],middle:[[-9,637,5],[-11,668,-10],[-14,689,-32]],
       ring:[[-38,638,-14],[-42,657,-32],[-45,670,-52]],pinky:[[-62,630,-31],[-68,638,-45],[-70,646,-57]],
       thumb:[[44,579,-12],[55,614,-28]]}
  };
  // One smooth subdivision of the source mesh. Interpolate skin influences by
  // bone id, since adjacent vertices rarely store the same joint in slot zero.
  function refine(source,bones,side){
    source=source.clone();
    // The two short digits point partly back into the palm. Their original
    // height-only weights split the tips across three joints when flexed.
    const {position,skinIndex,skinWeight}=source.attributes;
    const ids=name=>bones.findIndex(b=>b.name===name+side);
    const p=new THREE.Vector3(),wrist=ids('wrist');
    // Several rows along the radial edge of each index finger were bound
    // to the thumb. A rolled grip pulled these vertices out into spikes.
    // Repair in the bind pose before subdividing, including the UV seams.
    const thumbBase=ids('thumb1'),thumbEnd=ids('thumb2');
    const indexBase=ids('index1'),indexTip=ids('index2');
    const smooth=THREE.MathUtils.smoothstep;
    for(let i=0;i<position.count;i++){
      let affected=false;
      for(let j=4*i;j<4*i+4;j++){
        const b=skinIndex.array[j];
        if((b===thumbBase||b===thumbEnd)&&skinWeight.array[j]>0)affected=true;
      }
      if(!affected)continue;
      const x=position.getX(i)*(side==='L'?1000:-1000);
      const y=1000*position.getY(i),z=1000*position.getZ(i);
      const digit=side==='L'?z<-26&&x>33:x>49;
      const keep=THREE.MathUtils.lerp(smooth(x,21,54)*(1-smooth(z,0,30)),+digit,smooth(y,591,610));
      if(keep>=1)continue;
      const proximal=x>7?smooth(y,623,647):0,distal=smooth(y,660,678)*proximal;
      const weight=new Map();
      const add=(b,w)=>weight.set(b,(weight.get(b)||0)+w);
      for(let j=4*i;j<4*i+4;j++){
        const b=skinIndex.array[j],w=skinWeight.array[j];
        if(b!==thumbBase&&b!==thumbEnd){add(b,w);continue;}
        const moved=w*(1-keep);
        add(b,w*keep);add(wrist,moved*(1-proximal));
        add(indexBase,moved*(proximal-distal));add(indexTip,moved*distal);
      }
      const ranked=[...weight].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const total=ranked.reduce((sum,w)=>sum+w[1],0);
      for(let j=0;j<4;j++){
        skinIndex.array[4*i+j]=ranked[j]?.[0]||0;
        skinWeight.array[4*i+j]=(ranked[j]?.[1]||0)/total;
      }
    }
    for(const digit of ['ring','pinky']){
      const chain=anchors[side][digit].map(a=>new THREE.Vector3(...a));
      const axis=chain[2].clone().sub(chain[0]).normalize();
      const joint=chain.map(c=>axis.dot(c)),joints=[wrist,...chain.map((_,i)=>ids(digit+(i+1)))];
      for(let i=0;i<position.count;i++){
        const j=i*4;
        let max=0;
        for(let k=1;k<4;k++)if(skinWeight.array[j+k]>skinWeight.array[j+max])max=k;
        const b=skinIndex.array[j+max];
        if(!joints.slice(1).includes(b))continue;
        p.fromBufferAttribute(position,i).multiplyScalar(1000);
        const u=p.dot(axis),k=u<(joint[0]+joint[1])/2?0:u<(joint[1]+joint[2])/2?1:2;
        const radius=digit==='ring'?11:7;
        const t=THREE.MathUtils.smoothstep(u,joint[k]-radius,joint[k]+radius);
        skinIndex.setXYZW(i,joints[k],joints[k+1],0,0);
        skinWeight.setXYZW(i,1-t,t,0,0);
      }
    }
    const a=source.attributes,tri=source.index.array,edges=new Map();
    const attrs=['position','normal','uv','skinIndex','skinWeight'];
    const data=Object.fromEntries(attrs.map(key=>[key,Array.from(a[key].array)]));
    const u=new THREE.Vector3(),v=new THREE.Vector3(),nu=new THREE.Vector3(),nv=new THREE.Vector3();
    const out=[],sum=new Map();
    function midpoint(i,j){
      const key=Math.min(i,j)*a.position.count+Math.max(i,j);
      if(edges.has(key))return edges.get(key);
      const index=data.position.length/3;
      edges.set(key,index);
      u.fromBufferAttribute(a.position,i);v.fromBufferAttribute(a.position,j);
      nu.fromBufferAttribute(a.normal,i);nv.fromBufferAttribute(a.normal,j);
      const delta=v.sub(u);
      const a0=delta.dot(nu),a1=delta.dot(nv);
      u.addScaledVector(delta,.5);
      if(u.y>.523&&nu.dot(nv)>-.2){
        // Cubic edge midpoint using the tangents at both ends.
        u.addScaledVector(nu,-.125*a0).addScaledVector(nv,.125*a1);
      }
      data.position.push(u.x,u.y,u.z);
      nu.add(nv).normalize();data.normal.push(nu.x,nu.y,nu.z);
      data.uv.push((a.uv.getX(i)+a.uv.getX(j))*.5,(a.uv.getY(i)+a.uv.getY(j))*.5);
      sum.clear();
      for(const k of [i,j])for(let t=4*k;t<4*k+4;t++){
        const bone=a.skinIndex.array[t];
        sum.set(bone,(sum.get(bone)||0)+a.skinWeight.array[t]);
      }
      const pairs=[...sum].sort((x,y)=>y[1]-x[1]).slice(0,4);
      const total=pairs.reduce((acc,e)=>acc+e[1],0);
      for(let k=0;k<4;k++){
        data.skinIndex.push(pairs[k]?.[0]||0);data.skinWeight.push((pairs[k]?.[1]||0)/total);
      }
      return index;
    }
    for(let t=0;t<tri.length;t+=3){
      const i=tri[t],j=tri[t+1],k=tri[t+2];
      const x=midpoint(i,j),y=midpoint(j,k),z=midpoint(k,i);
      out.push(i,x,z,x,j,y,z,y,k,x,y,z);
    }
    const result=new THREE.BufferGeometry();
    for(const key of attrs){
      const Attribute=key==='skinIndex'?THREE.Uint16BufferAttribute:THREE.Float32BufferAttribute;
      result.setAttribute(key,new Attribute(data[key],a[key].itemSize));
    }
    result.setIndex(out);
    return result;
  }
  // Positions and skinning axes measured in each GLB's bind pose, in mm.
  // Left and right hands have different distal phalanges and nail angles.
  const nailBeds={
    R:[
      [[-84.3,640,-27.8],[-.995,0,.10],[-.03,.95,-.31],[-83,615,-20]],
      [[-23.5,713,-14.6],[.06,.68,.73],[-.09,.73,-.67],[-21,677,17]],
      [[2,707.5,-52],[.05,.92,.38],[-.15,.38,-.91],[8,680,-3]],
      [[27.5,684,-68],[.11,.96,.27],[-.14,.28,-.95],[34,668,-33]],
      [[51,652.7,-75],[-.03,.97,.24],[-.03,.24,-.97],[54,646,-55]]],
    L:[
      [[72.6,640.1,-56.7],[.98,0,-.20],[-.06,.95,-.30],[74,616,-47]],
      [[16.6,713.5,-25.2],[.02,.69,.72],[-.09,.72,-.69],[21,678,7]],
      [[-16.9,707.5,-52.7],[.02,.92,.39],[-.08,.39,-.92],[-12,679,-3]],
      [[-47.4,684.1,-60.9],[-.12,.96,.25],[-.16,.23,-.96],[-44,669,-27]],
      [[-72.5,653,-59.5],[-.09,.98,.2],[-.25,.17,-.95],[-69,646,-41]]]
  };
  // Pack the nearest nail and joint in vertex attributes once. No per-frame
  // bone lookups, extra textures, detached meshes or additional draw calls.
  function sculpt(g,side){
    const v=a=>new THREE.Vector3(...a);
    const knuckles=(side==='R'?[[-20,638,29],[10,640,18],[38,640,-7],[61,633,-38]]:
      [[20,637,17],[-12,639,15],[-44,641,-3],[-71,634,-23]]).map(v);
    const folds=[[0,.95,-.31],[0,.89,-.46],[0,.71,-.70],[0,.49,-.87],[0,.29,-.96]];
    const widths=[[8.3,6.9],[7.7,5.9],[7.8,6.1],[6.6,5.35],[5.45,4.55]];
    const beds=nailBeds[side].map(([c,n,t,j],i)=>({
      c:v(c),n:v(n).normalize(),t:v(t).normalize(),w:v(t).cross(v(n)).normalize(),
      j:v(j),dir:v(folds[i]).normalize(),a:widths[i][0],b:widths[i][1]}));
    const {position,normal}=g.attributes;
    const pad=new Float32Array(position.count*4),line=new Float32Array(position.count*2);
    const p=new THREE.Vector3(),axis=p.clone(),d=p.clone();
    const smooth=(lo,hi,x)=>THREE.MathUtils.smoothstep(x,lo,hi);
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).multiplyScalar(1000);
      if(p.y<524)continue;
      axis.fromBufferAttribute(normal,i).normalize();
      let rise=0,nearest=1e6,joint=1e6;
      for(const k of knuckles){
        d.subVectors(p,k);
        const span=d.lengthSq();
        rise+=Math.exp(-span/114);
        if(d.y<0&&d.y>-78){
          const dx=d.x-k.x*d.y*.004;
          rise+=.29*Math.exp(-dx*dx/28-d.z*d.z/530)*smooth(-78,-30,d.y)*smooth(0,20,-d.y);
        }
      }
      for(const bed of beds){
        const dist=p.distanceToSquared(bed.c);
        if(dist<nearest){
          nearest=dist;
          d.subVectors(p,bed.c);
          pad[i*4]=d.dot(bed.t)/bed.a;
          pad[i*4+1]=d.dot(bed.w)/bed.b;
          pad[i*4+2]=smooth(.08,.56,axis.dot(bed.n))*(1-smooth(4,7,Math.abs(d.dot(bed.n))))*(1-smooth(125,210,dist));
        }
        const dd=p.distanceToSquared(bed.j);
        if(dd<joint){
          joint=dd;line[2*i]=d.subVectors(p,bed.j).dot(bed.dir);
          line[2*i+1]=1-smooth(37,158,dd);
        }
      }
      pad[i*4+3]=rise;
      const cap=Math.max(0,1-pad[4*i]**2-pad[4*i+1]**2)*pad[4*i+2];
      p.addScaledVector(axis,1.28*rise+.38*cap).multiplyScalar(.001);
      position.setXYZ(i,p.x,p.y,p.z);
    }
    g.setAttribute('padCoord',new THREE.BufferAttribute(pad,4));
    g.setAttribute('flexLine',new THREE.BufferAttribute(line,2));
    return g;
  }
  function fit(mesh,house,side){
    if(!mesh)return;
    const {bones,boneInverses}=mesh.skeleton;
    let s=states.get(mesh);
    if(!s){
      if(!house)return;
      const edits=[];
      for(const [digit,points] of Object.entries(anchors[side])){
        let parent=new THREE.Vector3(0,.53,0);
        points.forEach((pt,k)=>{
          const i=bones.findIndex(b=>b.name===digit+(k+1)+side);
          const pos=new THREE.Vector3(...pt).multiplyScalar(.001);
          if(i>=0)edits.push({i,old:bones[i].position.clone(),bind:boneInverses[i].clone(),
            local:pos.clone().sub(parent),inverse:new THREE.Matrix4().makeTranslation(-pos.x,-pos.y,-pos.z)});
          parent=pos;
        });
      }
      s={edits,original:mesh.material,skin:surface(mesh.material,'HAND',side),raw:mesh.geometry,refined:sculpt(refine(mesh.geometry,bones,side),side)};
      states.set(mesh,s);
    }
    if(s.house===house)return;
    s.house=house;
    mesh.material=house?s.skin:s.original;
    mesh.geometry=house?s.refined:s.raw;
    for(const e of s.edits){
      bones[e.i].position.copy(house?e.local:e.old);
      boneInverses[e.i].copy(house?e.inverse:e.bind);
    }
  }
  return {fit,dress};
})();
