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

  // Each field describes the upper finish, its tint and an optional dado.
  // The principal rooms share oak trim. Service rooms, baths and bedrooms
  // use simpler painted plaster or paper instead of the reception panelling.
  const hall=['limewash',0x969473,'oak'];
  const bath=['limewash',0xc7c6ac,'mint'];
  const roomsByFinish={
    foyer:hall,hall,passage:hall,upper_hall:hall,
    living:['damask',0xc5beb0,'oak'],
    dining:['limewash',0xb69977,'oak'],
    study:['limewash',0x4a6259,'oak'],
    bathroom:bath,master_bath:bath,
    utility:['limewash',0x827d69],
    kitchen:['kitchen-tile',0x96928b],
    workshop:['workshop-plaster',0x605d55],
    master_bed:['linen',0xc39489],
    walkin_closet:['limewash',0x977f70],
    guest_bed:['limewash',0x7c8583],
    kids_room:['limewash',0x839da1],
    archive:['limewash',0x937052,'oak'],
    attic:['boards',0xa49a8b]
  };
  // Tiling periods in metres. Reuse the GLB maps and the player's finish
  // textures. GLTFLoader uses a top-left origin, TextureLoader bottom-left.
  const wallMaps={
    limewash:['Ceiling_Plaster_Cracked',3.96],
    damask:['Wallpaper_Damask_Aged',2.52],
    linen:['Wallpaper_Damask_Beige',3.24],
    nursery:['Wallpaper_Kids_Clean',2.8],
    boards:['Floor_Worn_Planks',2.65],
    oak:['Wall_Wood_Wainscoting',1.92],
    mint:['Tile_Cracked_Mint',1.6],
    trim:['Wood_DarkOak_Trim',1.47],
    'kitchen-tile':['Tile_Cracked_Mint',2,'kitchen-tile'],
    'workshop-plaster':['Ceiling_Plaster_Cracked',3.3,'plaster'],
    'workshop-plaster-broken':['Ceiling_Plaster_Peeling',3.3,'plaster-broken']
  };

  // Recessed timber returns behind the separate scanned sash. The panes in
  // the GLB use local XY, including the two side elevations rotated about Y.
  function windowTrim(pane,{xyz,uv,indices,colors}){
    pane.geometry.computeBoundingBox();
    const {x:w,y:h}=pane.geometry.boundingBox.max;
    const sign=/_Ext_(North|West)_/.test(pane.name)?1:-1;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const profile=[[-.001,.014],[-.001,.113],[.008,.121],[.049,.121],[.058,.115],[.058,.103]];
    for(let i=0;i<4;i++){
      const start=xyz.length/3;
      for(const [rim,z] of profile){
        for(const [x,y] of [corners[i],corners[(i+1)%4]]){
          const p=new THREE.Vector3(x*(w+rim),y*(h+rim),sign*z).applyMatrix4(pane.matrixWorld);
          xyz.push(p.x,p.y,p.z);
          uv.push((i%2?y*h:x*w)/1.47,z+rim+i*.2);
          colors.push(.96,.83,.72);
        }
        const j=xyz.length/3-2;
        if(j>start){
          if(sign>0)indices.push(j-2,j,j-1,j-1,j,j+1);
          else indices.push(j-2,j-1,j,j-1,j+1,j);
        }
      }
    }
  }

  // The shell's local axes are in world metres. Map its five receiver planes
  // to the light atlas baked by tools/bake_dining.py. No extra geometry pass.
  let bounceAtlas,tableWood;
  function receiver(mesh,state,floor=false){
    if(!bounceAtlas)bounceAtlas=new THREE.TextureLoader().load('assets_data/investigation/dining-light.png');
    const geo=mesh.geometry,p=geo.attributes.position;
    const coords=new Float32Array(p.count*2);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const west=x< -8.8,east=x> -2.8;
      const side=!floor&&(west||east)&&Math.abs(geo.attributes.normal.getX(i))>.5;
      const u=side?6.55-z-5.1:x+9.05;
      const v=floor?.05-z-5.1:y+(side?(west?.05:3.25):(z< -7?7.35:4.15));
      coords[i*2]=u/10.6;coords[i*2+1]=v/10.6;
    }
    geo.setAttribute('bakedUV',new THREE.BufferAttribute(coords,2));
    const candle={value:0};
    mesh.onBeforeRender=()=>{
      const source=state?.candles?.find(c=>c.isCandelabra);
      candle.value=source?.lit?source.light.intensity:0;
    };
    mesh.material.onBeforeCompile=s=>{
      s.uniforms.uNightBake={value:bounceAtlas};
      s.uniforms.uFire=candle;
      s.vertexShader='attribute vec2 bakedUV; varying vec2 vBake;\n'+s.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n vBake=bakedUV;');
      s.fragmentShader='varying vec2 vBake; uniform sampler2D uNightBake; uniform float uFire;\n'+s.fragmentShader.replace(
        '#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          vec3 baked=texture2D(uNightBake,vBake).rgb;
          diffuseColor.rgb*=mix(.53,1.,baked.b);
          totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.056,.108,.197)*baked.r*baked.r
            + vec3(.145,.061,.021)*baked.g*baked.g*uFire);
        `);
    };
  }

  function walls(shell,rooms,state){
    const sources=new Map(),batches=new Map(),panels=[];
    shell.traverse(obj=>{
      if(!obj.isMesh)return;
      if(/^F[12]_Ext_\w+_glass\d+$/.test(obj.name))windowTrim(obj,batch('trim'));
      if(obj.material?.map)sources.set(obj.material.name,obj.material.map);
      // The export has an extra pair of nursery jambs and several two-sided
      // dado boxes that would protrude through the new room-specific finishes.
      if(/^F2_Kids_AccentW_|^F1_Int_\w+_ws(\d+|end)$/.test(obj.name)){
        obj.visible=false;
        obj.raycast=()=>{};
      }
      if(/^F[12]_(Int|Ext)_\w+_(p\d+|end|sill\d+|lin\d+)$/.test(obj.name))panels.push(obj);
    });
    const oak=shell.getObjectByName('F1_Ext_South_jT2')?.material;
    function batch(id){
      if(!batches.has(id))batches.set(id,{xyz:[],uv:[],colors:[],indices:[]});
      return batches.get(id);
    }

    // Clip both sides independently. A long, uninterrupted exterior panel can
    // adjoin several rooms, including rooms with different window or door trim.
    for(const panel of panels){
      const alongX=Math.abs(panel.matrixWorld.elements[0])>.5;
      const axis=alongX?'x':'z',depth=alongX?'z':'x';
      const box=new THREE.Box3().setFromObject(panel),mid=(box.min[depth]+box.max[depth])*.5;
      const floor=Number(panel.name[1])-1,base=floor?3.25:0,height=floor?2.8:3.1;
      // Keep a solid core for shadows and raycasts. Tiny end faces in door
      // reveals should read as timber even next to the archive's dividing wall.
      if(oak&&panel.name.includes('_Int_'))panel.material=oak;
      for(const room of rooms){
        if(room.floor!==floor||!roomsByFinish[room.id])continue;
        const [left,right,near,far]=alongX?[room.minX,room.maxX,room.minZ,room.maxZ]:[room.minZ,room.maxZ,room.minX,room.maxX];
        const sign=Math.abs(mid-near)<.01?1:Math.abs(mid-far)<.01?-1:0;
        const a=Math.max(left,box.min[axis]),b=Math.min(right,box.max[axis]);
        if(!sign||b-a<.001)continue;
        const wall=sign>0?box.max[depth]:box.min[depth],dir=alongX?sign:-sign;
        const bottom=Math.max(0,box.min.y-base),top=Math.min(height,box.max.y-base);
        let [field,paint,dado]=roomsByFinish[room.id];
        // The toy paper is one feature wall, facing into the nursery only.
        if(room.id==='kids_room'&&alongX&&sign===1){field='nursery';paint=0xc5b897;}
        if(room.id==='dining'&&alongX&&sign===1){field='linen';paint=0xcbb198;}
        if(room.id==='workshop'&&!alongX)field='workshop-plaster-broken';

        // Construct the bevels and their two shadow lines in the same batch
        // as the rails. The displacement (d) is measured from the wall face.
        function strip(id,tint,y0,y1,d0=.004,d1=d0,shade0=1,shade1=shade0){
          const lo=Math.max(bottom,y0),hi=Math.min(top,y1);
          if(hi-lo<.0001)return;
          const {xyz,uv,colors,indices}=batch(room.id==='dining'?'dining/'+id:id);
          const [,period,custom]=wallMaps[id],c=new THREE.Color(tint);
          const cut=[a,left+.31,right-.31,b].filter(u=>u>=a&&u<=b);
          if(dir<0)cut.reverse();
          for(let j=0;j<cut.length;j++){
            const u=cut[j],s=xyz.length/3;
            const corner=.68+.32*Math.min(1,Math.min(right-u,u-left)/.31);
            for(const y of [lo,hi]){
              const t=(y-y0)/(y1-y0);
              const d=wall+sign*(d0+(d1-d0)*t),shade=corner*(shade0+(shade1-shade0)*t);
              xyz.push(alongX?u:d,y+base,alongX?d:u);
              // UVs span piers, lintels and sills without restarting at each box.
              const v=id==='oak' ? .034+(.79-y)*.83:1-y/period;
              const origin=custom?(alongX?-8.9:-13.4):left;
              // Shift the aged plaster between walls. The offsets stay
              // constant across all panels belonging to the same wall.
              const shift=(id==='linen'||id==='limewash')?mid*.37+floor*.13:0;
              uv.push(dir*(u-origin)/period+shift,custom?1-v:v);
              colors.push(c.r*shade,c.g*shade,c.b*shade);
            }
            if(j)indices.push(s-2,s,s+1,s-2,s+1,s-1);
          }
        }
        const line=dado==='mint'?1.4:dado ? .79 : .14;
        const end=height-.074;
        strip(field,paint,line,line+.085,.004,.004,.64,1);
        strip(field,paint,line+.085,end-.15);
        strip(field,paint,end-.15,end,.004,.004,1,.63);
        if(dado){
          strip(dado,dado==='mint'?0xbdbfb5:0xddc4ae,.14,line,.008,.008,.79,1);
          strip('trim',0x967862,line-.043,line-.024,.008,.015);
          strip('trim',0xead7bf,line-.024,line-.006,.015);
          strip('trim',0xe5d7bc,line-.006,line,.015,.004);
        }
        strip('trim',0xb89e8b,0,.117,.013,.013,.53,1);
        strip('trim',0xe3c8a3,.117,.14,.013,dado ? .008 : .004);
        strip('trim',0xcbb199,end,end+.017,.004,.02);
        strip('trim',0xe3d0b8,end+.017,height,.02,.039);
      }
    }
    // One mesh per finish for the whole building. No changes to the shared
    // shell prototype, glass, doors, floor, exterior siding or collision mesh.
    for(const [key,{xyz,uv,colors,indices}] of batches){
      const diningRoom=key.startsWith('dining/'),id=diningRoom?key.slice(7):key;
      const [name,,custom]=wallMaps[id],map=sources.get('Mat_'+name);
      const tile=id==='mint'||id==='kitchen-tile';
      const material=new THREE.MeshStandardMaterial({name:id,vertexColors:true,map,bumpMap:map,
        roughness:tile ? .43 : id==='trim' ? .65 : .89,bumpScale:tile ? .0022 : .004});
      if(custom)texture(custom).then(tex=>{
        if(tex){material.map=material.bumpMap=tex;material.needsUpdate=true;}
      });
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geo.setIndex(indices);geo.computeVertexNormals();
      const lining=new THREE.Mesh(geo,material);
      lining.name=custom?id:'Interior | '+id;
      lining.receiveShadow=true;
      if(diningRoom)receiver(lining,state);
      shell.add(lining);
    }
  }

  function house(shell,rooms,state){
    shell.updateWorldMatrix(true,true);
    walls(shell,rooms,state);
    const diningFloor=shell.getObjectByName('F1_Floor_Dining');
    if(diningFloor){
      diningFloor.geometry=diningFloor.geometry.clone();
      diningFloor.material=diningFloor.material.clone();
      diningFloor.material.roughness=.43;
      receiver(diningFloor,state,true);
    }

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
        if(name==='F1_Ext_West_glass1'){
          pane.material=mat.clone();
          pane.material.emissive.setRGB(.022,.051,.113);
          pane.material.emissiveMap=mat.map;
        }else pane.material=mat;
      }
    });
  }

  // The table has its own finish. The brass holder stays put, but the dishes
  // can be thrown, so contact shadows follow their actual resting positions.
  function dining(top,source,props){
    if(!tableWood){
      tableWood=new THREE.TextureLoader().load('assets_data/textures/floors/worn_wood_planks.jpg');
      tableWood.wrapS=tableWood.wrapT=THREE.RepeatWrapping;
      tableWood.encoding=THREE.sRGBEncoding;
      tableWood.anisotropy=4;
      tableWood.repeat.set(.72,.61);
    }
    const mat=top.material=new THREE.MeshStandardMaterial({map:tableWood,bumpMap:tableWood,bumpScale:.002,
      color:0xb8846a,roughness:.42,name:'Dining | waxed oak'});
    const contacts=props.map((p,i)=>new THREE.Vector4(0,0,i<2?.142:.046,0));
    const fire={value:0};
    top.onBeforeRender=()=>{
      fire.value=source.lit?source.light.intensity:0;
      props.forEach((p,i)=>{
        const pos=p.mesh.position,v=contacts[i];
        v.x=pos.x-top.position.x;v.y=pos.z-top.position.z;
        v.w=p.mesh.visible?Math.max(0,1-Math.abs(pos.y-.77)*7):0;
      });
    };
    mat.onBeforeCompile=s=>{
      s.uniforms.uDishes={value:contacts};
      s.uniforms.uCandle=fire;
      s.vertexShader='varying vec2 vOak;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vOak=position.xz;');
      s.fragmentShader='varying vec2 vOak; uniform float uCandle; uniform vec4 uDishes[4];\n'+s.fragmentShader.replace(
        '#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          float contact=.45+.55*smoothstep(.058,.135,length(vOak));
          for(int j=0;j<4;j++){
            vec4 dish=uDishes[j];
            contact*=1.-.64*dish.w*(1.-smoothstep(dish.z*.67,dish.z+.053,length(vOak-dish.xy)));
          }
          float pool=uCandle/(1.+2.1*dot(vOak,vOak));
          diffuseColor.rgb*=contact;
          vec3 oak=pow(max(diffuseColor.rgb,vec3(.001)),vec3(.60));
          totalEmissiveRadiance+=pool*(oak*vec3(.86,.58,.35)
            +contact*vec3(.045,.024,.015));
        `).replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor+=.15-.23*smoothstep(.025,.28,diffuseColor.r);
        `);
    };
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
  return {house,statue,dining};
})();
