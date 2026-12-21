'use strict';

// These panels and the western chimney belong to mansion_v2_shell.glb.
// Load only when an instance is attached, and share the finishes between investigations.
const MansionSurfaces=(()=>{
  const textures=new Map(),materials=new Map();
  function texture(name){
    if(!textures.has(name)){
      const url='assets_data/materials/'+name+'.jpg';
      const request=new THREE.TextureLoader().loadAsync(url).then(map=>{
        map.name=name;
        map.encoding=THREE.sRGBEncoding;
        map.wrapS=map.wrapT=THREE.RepeatWrapping;
        map.anisotropy=4;
        return map;
      }).catch(error=>{console.warn('Missing mansion finish',url,error);return null;});
      textures.set(name,request);
    }
    return textures.get(name);
  }
  function finish(name,color,roughness,bumpScale){
    if(!materials.has(name))materials.set(name,texture(name).then(map=>{
      if(!map)return null;
      const mat=new THREE.MeshStandardMaterial({name,map,color,roughness,bumpMap:map,bumpScale});
      if(name==='scratched-glass'){
        // The light scuffs scatter more light than the clear parts. A box pane
        // needs just its front faces, otherwise its opacity is applied twice.
        Object.assign(mat,{transparent:true,alphaMap:map,opacity:.76,depthWrite:false});
      }
      return mat;
    }));
    return materials.get(name);
  }

  // Room walls share meshes with the facade and adjacent rooms. Clip a thin
  // single-sided finish to each solid panel, preserving the actual openings.
  function walls(shell,room){
    const kitchen=room.id==='kitchen',batches=new Map();
    shell.traverse(panel=>{
      if(!panel.isMesh||!/^F1_(Ext_(North|West|East)|Int_(RearBand|KitUtil|UtilWork))_(p\d+|end|lin\d+|sill\d+)$/.test(panel.name))return;
      const box=new THREE.Box3().setFromObject(panel);
      const alongX=/_(North|RearBand)_/.test(panel.name);
      const axis=alongX?'x':'z',depth=alongX?'z':'x';
      const [left,right,near,far]=alongX?[room.minX,room.maxX,room.minZ,room.maxZ]:[room.minZ,room.maxZ,room.minX,room.maxX];
      const mid=(box.min[depth]+box.max[depth])/2;
      const sign=Math.abs(mid-near)<.01?1:Math.abs(mid-far)<.01?-1:0;
      const a=Math.max(left,box.min[axis]),b=Math.min(right,box.max[axis]);
      if(!sign||b-a<.001)return;
      // The exposed ends of the workshop have more spalling around the door and window.
      const name=kitchen?'kitchen-tile':alongX?'plaster':'plaster-broken';
      if(!batches.has(name))batches.set(name,{xyz:[],uv:[],index:[]});
      const {xyz,uv,index}=batches.get(name),start=xyz.length/3;
      const d=(sign>0?box.max[depth]:box.min[depth])+sign*(kitchen ? .007 : .003);
      const dir=alongX?sign:-sign,[u0,u1]=dir>0?[a,b]:[b,a];
      // Continuous metre-based UVs keep grout aligned across the lintels and sills.
      const period=kitchen?2:3.3,origin=alongX?-8.9:-13.4;
      for(const [u,y] of [[u0,box.min.y],[u1,box.min.y],[u1,box.max.y],[u0,box.max.y]]){
        xyz.push(alongX?u:d,y,alongX?d:u);
        uv.push(dir*(u-origin)/period,y/period);
      }
      index.push(start,start+1,start+2,start,start+2,start+3);
    });
    for(const [name,{xyz,uv,index}] of batches){
      const material=kitchen?finish(name,0x96928b,.43,.0022):finish(name,0x605d55,.89,.004);
      material.then(mat=>{
        if(!mat)return;
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        geo.setIndex(index);geo.computeVertexNormals();
        const lining=new THREE.Mesh(geo,mat);
        lining.name=kitchen?name:'workshop-'+name;
        lining.receiveShadow=true;
        shell.add(lining);
      });
    }
  }

  function house(shell,rooms){
    shell.updateWorldMatrix(true,true);
    for(const room of rooms)if(room.id==='kitchen'||room.id==='workshop')walls(shell,room);

    const stack=shell.getObjectByName('West_Chimney');
    if(stack)finish('brick',0xc8bbb1,.87,.006).then(mat=>{
      if(!mat)return;
      // A continuous strip around the 4.8 m perimeter gives 8 cm brick courses.
      const geo=stack.geometry=stack.geometry.clone();
      geo.computeBoundingBox();
      const {min,max}=geo.boundingBox,{position,normal,uv}=geo.attributes;
      const w=max.x-min.x,d=max.z-min.z,period=2*(w+d)/3;
      for(let i=0;i<uv.count;i++){
        const x=position.getX(i)-min.x,z=position.getZ(i)-min.z;
        if(Math.abs(normal.getY(i))>.5)continue;
        const u=normal.getZ(i)>.5 ? x :
                normal.getX(i)>.5 ? w+d-z :
                normal.getZ(i)<-.5 ? 2*w+d-x : 2*w+d+z;
        uv.setXY(i,u/period,(position.getY(i)-min.y)/period);
      }
      stack.material=mat;
    });

    finish('scratched-glass',0x91afc1,.32,.0006).then(mat=>{
      if(!mat)return;
      const panes=[
        'F1_Ext_South_glass0','F1_Ext_South_glass3','F1_Ext_West_glass1','F1_Ext_East_glass2','F1_Ext_North_glass0',
        'F2_Ext_South_glass2','F2_Ext_West_glass0','F2_Ext_West_glass2','F2_Ext_North_glass1','F2_Ext_East_glass0'
      ];
      for(const [i,name] of panes.entries()){
        const pane=shell.getObjectByName(name);
        if(!pane)continue;
        const geo=pane.geometry=pane.geometry.clone(),{position,uv}=geo.attributes;
        // Project both sides of each XY box alike, varying the cut between windows.
        const du=(i%2?-1:1)/1.52,dv=(i%3?-1:1)/1.52;
        for(let j=0;j<uv.count;j++)uv.setXY(j,.5+position.getX(j)*du,.5+position.getY(j)*dv);
        pane.material=mat;
      }
    });
  }

  function statue(mat){
    texture('limestone').then(map=>{
      if(!map)return;
      // Keep the sculpt's normal map and baked contact shadows in the folds.
      mat.map=map;
      mat.color.setHex(0x797974);
      mat.roughness=.98;mat.metalness=0;
      mat.emissiveIntensity=.036;
      if(mat.emissiveMap)mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n diffuseColor.rgb *= mix(vec3(0.74), emissiveColor.rgb, 0.68);');
      };
      mat.needsUpdate=true;
    });
  }
  return {house,statue};
})();
