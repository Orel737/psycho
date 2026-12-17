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
          vec3 p=skinPoint*6.5;
          vec3 grain=w.x*texture2D(dermis,p.zy).rgb+w.y*texture2D(dermis,p.xz).rgb+w.z*texture2D(dermis,p.xy).rgb;
          float pores=grain.g-.52;
          float flush=exp(-pow(abs(skinPoint.y-.635)*65.,2.));
          vec3 dermal=pow(grain,vec3(2.2))*vec3(.85,1.04,1.24);
          dermal*=vec3(1.,1.-.13*flush,1.-.08*flush);
          diffuseColor.rgb=mix(base,mix(base,dermal,.52)*(.91+.67*pores),skin);`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,clamp(.59-.48*pores,.46,.78),skin);`)
        .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
          metalnessFactor*=1.-skin;`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          vec3 relief=dFdx(pores)*normalize(dx)+dFdy(pores)*normalize(dy);
          normal=normalize(normal-skin*.42*relief);`);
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
      s={edits,original:mesh.material,skin:surface(mesh.material)};
      states.set(mesh,s);
    }
    if(s.house===house)return;
    s.house=house;
    mesh.material=house?s.skin:s.original;
    for(const e of s.edits){
      bones[e.i].position.copy(house?e.local:e.old);
      boneInverses[e.i].copy(house?e.inverse:e.bind);
    }
  }
  return {fit};
})();
