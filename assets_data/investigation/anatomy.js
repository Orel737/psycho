'use strict';
// Corrections for fp_hands_rigged.glb only. Keep the source and its sleeve atlas intact.
const FieldSkin=(()=>{
  const states=new WeakMap();
  let texture;
  function surface(original){
    if(!texture){
      texture=new THREE.TextureLoader().load('assets_data/investigation/skin4k.webp');
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
      texture.anisotropy=4;
    }
    const mat=original.clone();
    mat.onBeforeCompile=shader=>{
      shader.uniforms.dermis={value:texture};
      // Project in the bind pose so the grain follows the hand as the fingers flex.
      const vary='varying vec3 skinPoint, skinAxis;\n';
      shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nskinPoint=position;skinAxis=normal;');
      shader.fragmentShader=vary+'uniform sampler2D dermis;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`#include <map_fragment>
          vec3 base=diffuseColor.rgb;
          float skin=smoothstep(.511,.534,skinPoint.y)*smoothstep(.012,.065,base.r-base.g);
          vec3 w=pow(abs(skinAxis),vec3(4.));
          w/=max(.001,w.x+w.y+w.z);
          vec3 p=skinPoint*4.7;
          vec2 tip=(skinPoint.yz-vec2(.640,-.026))*vec2(126.,143.);
          float nailEdge=length(tip*tip);
          float thumb=1.-smoothstep(-.082,-.077,skinPoint.x);
          float nail=thumb*(1.-smoothstep(.78,1.,nailEdge));
          float rim=thumb*(1.-smoothstep(.05,.26,abs(nailEdge-1.)));
          float crease=exp(-pow(abs(skinPoint.y-.615)*600.,2.))*thumb;
          vec3 grain=w.x*texture2D(dermis,p.zy).rgb+w.y*texture2D(dermis,p.xz).rgb+w.z*texture2D(dermis,p.xy).rgb;
          float pores=grain.g-.52;
          float flush=exp(-pow(abs(skinPoint.y-.635)*65.,2.));
          vec3 dermal=pow(grain,vec3(2.2))*vec3(.85,1.04,1.24);
          dermal*=vec3(1.,1.-.13*flush,1.-.08*flush);
          vec3 tone=mix(base,dermal,.52)*(.88+.95*pores);
          tone*=1.-.19*rim-.09*crease;
          vec3 plate=mix(vec3(.61,.31,.237),vec3(.79,.61,.48),smoothstep(.66,.82,tip.x));
          diffuseColor.rgb=mix(base,mix(tone,plate,.73*nail),skin);`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,clamp(.59-.48*pores-.23*nail,.31,.78),skin);`)
        .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
          metalnessFactor*=1.-skin;`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          vec3 relief=dFdx(pores)*normalize(dx)+dFdy(pores)*normalize(dy);
          normal=normalize(normal-skin*(1.-nail)*.78*relief);`);
    };
    return mat;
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
      s={edits,original:mesh.material,skin:surface(mesh.material),raw:mesh.geometry,refined:refine(mesh.geometry,bones,side)};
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
  return {fit};
})();
