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
  const vary='varying vec3 fieldPoint, fieldAxis;\n';
  const detail=`
    vec3 fieldSample(sampler2D tex,vec3 p,vec3 w){
      return w.x*texture2D(tex,p.zy).rgb + w.y*texture2D(tex,p.xz).rgb + w.z*texture2D(tex,p.xy).rgb;
    }
    #ifndef FIELD_OUTFIT
      uniform sampler2D dermis, scar;
      #ifdef FIELD_HAND
        uniform float rightHand;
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
      float nail=0.;
      #ifdef FIELD_HAND
        skin=smoothstep(.511,.534,fieldPoint.y)*smoothstep(.012,.065,base.r-base.g);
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
        vec2 tip=(fieldPoint.yz-vec2(.640,-.026))*vec2(126.,143.);
        float nailEdge=length(tip*tip);
        float thumb=rightHand*(1.-smoothstep(-.082,-.077,fieldPoint.x));
        nail=thumb*(1.-smoothstep(.78,1.,nailEdge));
        float rim=thumb*(1.-smoothstep(.05,.26,abs(nailEdge-1.)));
        float crease=exp(-pow(abs(fieldPoint.y-.615)*600.,2.))*thumb;
        float flush=exp(-pow(abs(fieldPoint.y-.635)*65.,2.));
        tone*=vec3(1.,1.-.13*flush,1.-.08*flush)*(1.-.19*rim-.09*crease);
        vec3 plate=mix(vec3(.61,.31,.237),vec3(.79,.61,.48),smoothstep(.66,.82,tip.x));
        tone=mix(tone,plate,.73*nail);
      #endif
      diffuseColor.rgb=mix(base,tone,skin);
      finishRoughness=clamp(.59-.48*pores-.23*nail,.31,.78);
      coverage=skin;
      relief=skin*(1.-nail)*pores;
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
      float fold=clamp(.63+.37*base.g/shade,.55,1.6);
      diffuseColor.rgb=mix(diffuseColor.rgb,fibre*fold,.75*amount);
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
      if(part==='HAND')maps.rightHand={value:side==='R'?1:0};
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
      shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nfieldPoint=position;fieldAxis=normal;');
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
            (vec3(.084,.091,.109)*(.31+.69*coolKey) + vec3(.086,.12,.16)*edge);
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
      s={edits,original:mesh.material,skin:surface(mesh.material,'HAND',side),raw:mesh.geometry,refined:refine(mesh.geometry,bones,side)};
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
