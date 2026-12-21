'use strict';
// Local metre coordinates. X points east, Z towards the front porch.
// Keep the stairs, navigation and plans on the same footprint.
const Cellar=(()=>{
  const y=-3.25, ceiling=-.25;
  const stair={x:-7.92,half:.70,top:-11.75,foot:-7.93,steps:17};
  const rooms=[
    ['wash','Прачечная',-8.8,-3.1,-12.9,-5.15, -5.55,-8.42, -7.05,-5.29],
    ['furnace','Котельная',-8.8,-3.1,-5.15,-.85, -5.6,-3.42, -4.94,-5.01],
    ['cold','Холодная кладовая',-3.1,5.6,-12.9,-7.65, .45,-10.15, -2.96,-9.32],
    ['cellar','Старый погреб',-3.1,5.6,-7.65,-.85, 1.55,-4.55, .12,-7.51]
  ].map(([id,name,minX,maxX,minZ,maxZ,lx,lz,sx,sz])=>({
    id,name,floor:-1,minX,maxX,minZ,maxZ,inside:true,
    lightPos:[lx,ceiling-.09,lz],switchPos:[sx,y+1.35,sz]
  }));
  // Axis of the partition normal, wall, limits, doorway centre, handing.
  const partitions=[
    ['z',-5.15,-8.8,-3.1,-5.9,1],['x',-3.1,-12.9,-5.15,-10.23,1],
    ['z',-7.65,-3.1,5.6,1.1,-1],['x',-3.1,-5.15,-.85,-3.04,-1]
  ];
  const closets=[[-4.16,-12.06,'pz'],[4.74,-1.86,'nx']];
  function register(map,graph){
    map.rooms.push(...rooms);
    const node=(id,x,z,roomId,h=y)=>{graph.nodes[id]={x,z,roomId,y:h,isPortal:true};};
    node('scullery',-3.87,-12,'kitchen',0);
    node('stair_turn',-6.87,-12,'kitchen',0);
    node('cellar_top',stair.x,-12.25,'kitchen',0);
    node('cellar_mid',stair.x,(stair.top+stair.foot)/2,'wash',y/2);
    node('cellar_bottom',stair.x,-7.52,'wash');
    node('wash',-5.9,-6.67,'wash');
    node('wash_door',-5.9,-5.15,'wash');
    node('furnace',-5.9,-3.04,'furnace');
    node('fire_door',-3.1,-3.04,'cellar');
    node('cellar',1.1,-3.04,'cellar');
    node('cold_door',1.1,-7.65,'cold');
    node('cold',1.1,-10.23,'cold');
    node('store_door',-3.1,-10.23,'wash');
    node('wash_turn',-5.9,-10.23,'wash');
    const route=['kitchen','scullery','stair_turn','cellar_top','cellar_mid','cellar_bottom','wash',
      'wash_door','furnace','fire_door','cellar','cold_door','cold','store_door','wash_turn','wash'];
    for(let i=1;i<route.length;i++)graph.edges.push([route[i-1],route[i]]);
  }
  function height(x,z,base){
    if(base>=2.15)return null;
    if(Math.abs(x-stair.x)<=stair.half&&z>=stair.top&&z<=stair.foot&&(z< -9.1||base< -1.6))
      return y*(z-stair.top)/(stair.foot-stair.top);
    if(base< -1.6&&x>=-8.8&&x<=5.6&&z>=-12.9&&z<=-.85)return y;
    return null;
  }

  // Cut a stairwell through the actual tile, turf and backup surfaces.
  // Work in the original local coordinates, preserving all authored UVs.
  function cut(mesh){
    if(!mesh)return;
    mesh.updateWorldMatrix(true,false);
    const g=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
    const layout=Object.entries(g.attributes),values=layout.map(()=>[]);
    const pos=new THREE.Vector3(),v=[];
    for(let i=0;i<g.attributes.position.count;i++){
      pos.fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld);
      const a=[pos.x,pos.z];
      for(const [,attr] of layout)for(let j=0;j<attr.itemSize;j++)a.push(attr.array[i*attr.itemSize+j]);
      v.push(a);
    }
    function emit(poly){
      for(let i=2;i<poly.length;i++)for(const vertex of [poly[0],poly[i-1],poly[i]]){
        let k=2;
        layout.forEach(([,attr],l)=>{for(let j=0;j<attr.itemSize;j++)values[l].push(vertex[k++]);});
      }
    }
    for(let i=0;i<v.length;i+=3){
      let poly=v.slice(i,i+3);
      for(const [axis,edge,dir] of [[0,stair.x-stair.half,1],[0,stair.x+stair.half,-1],
          [1,stair.top,1],[1,-9.21,-1]]){
        const keep=[],inside=[];
        for(let k=0;k<poly.length;k++){
          const a=poly[k],b=poly[(k+1)%poly.length],da=(a[axis]-edge)*dir,db=(b[axis]-edge)*dir;
          (da>=0?inside:keep).push(a);
          if((da>=0)!==(db>=0)){
            const t=da/(da-db),p=a.map((a,j)=>a+(b[j]-a)*t);
            inside.push(p);keep.push(p);
          }
        }
        emit(keep);poly=inside;
      }
    }
    mesh.geometry=new THREE.BufferGeometry();
    layout.forEach(([key,a],i)=>mesh.geometry.setAttribute(key,new THREE.Float32BufferAttribute(values[i],a.itemSize)));
    mesh.geometry.computeBoundingSphere();
  }

  function build({scene,addWallCol,createDoor,createCloset,MATS}){
    const T=THREE,root=new T.Group();
    root.name='Cellar | 1926';scene.add(root);
    const batches=new Map();
    let seed=824;
    function random(){seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296;}
    const loader=new T.TextureLoader();
    function finish(name,scale,bump,roughness=.87,metalness=0){
      const map=loader.load('assets_data/materials/'+name+'.jpg');
      map.encoding=T.sRGBEncoding;map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
      map.repeat.set(scale,scale);
      return new T.MeshStandardMaterial({name:'Cellar / '+name,map,bumpMap:map,bumpScale:bump,roughness,metalness});
    }
    const stone=finish('plaster-broken',.52,.014),lime=finish('plaster',.36,.006),
      brick=finish('brick',.52,.011),steel=finish('worn-steel',.76,.004,.53,.42),
      wood=MATS.trimWood.clone(),plain=new T.MeshStandardMaterial({roughness:.74}),
      enamel=new T.MeshStandardMaterial({roughness:.25,metalness:.24});
    wood.color.setHex(0xb99873);
    const V=(x,h,z)=>new T.Vector3(x,h,z),unit=new T.BoxGeometry(),up=V(0,1,0);
    function part(mat,tint,x,h,z,w,b,d,rot=0,geo=unit){
      if(!batches.has(mat))batches.set(mat,{p:[],n:[],u:[],c:[],idx:[]});
      const {p,n,u,c,idx}=batches.get(mat),base=p.length/3,A=geo.attributes;
      const q=typeof rot==='number'?new T.Quaternion().setFromAxisAngle(up,rot):rot;
      const scale=V(w,b,d),pt=V(),normal=V(),col=new T.Color(tint);
      for(let i=0;i<A.position.count;i++){
        pt.fromBufferAttribute(A.position,i).multiply(scale).applyQuaternion(q);
        normal.fromBufferAttribute(A.normal,i).divide(scale).normalize().applyQuaternion(q);
        p.push(x+pt.x,h+pt.y,z+pt.z);n.push(normal.x,normal.y,normal.z);
        const shade=(.67+.33*Math.min(1,Math.max(0,(h+pt.y-y)*1.4)))*(normal.y<-.7?.67:1);
        c.push(col.r*shade,col.g*shade,col.b*shade);
        if(geo!==unit)u.push(A.uv.getX(i)*w*3,A.uv.getY(i)*b);
        else if(Math.abs(normal.y)>.7)u.push(x+pt.x,-z-pt.z);
        else u.push(Math.abs(normal.z)>.7?x+pt.x:z+pt.z,h+pt.y);
      }
      for(const j of geo.index.array)idx.push(base+j);
    }
    const pipe=new T.CylinderGeometry(.5,.5,1,16);
    function bar(mat,col,a,b,width,depth=0){
      const v=b.clone().sub(a),m=a.clone().lerp(b,.5),length=v.length();
      part(mat,col,m.x,m.y,m.z,width,length,depth||width,
        new T.Quaternion().setFromUnitVectors(up,v.normalize()),depth?unit:pipe);
    }
    const beam=(...a)=>part(wood,0xd6b99a,...a);
    const fitting=(...a)=>part(steel,0x918b80,...a);
    const outline=(x,z,w,d,h=2.6)=>addWallCol(x-w/2,x+w/2,z-d/2,z+d/2,y-.1,y+h);
    function wall(axis,f,a,b,mat,col,base=y,top=ceiling,depth=.19){
      const mid=(a+b)/2,len=b-a,h=(base+top)/2;
      const [x,z,w,d]=axis==='z'?[mid,f,len,depth]:[f,mid,depth,len];
      part(mat,col,x,h,z,w,top-base,d);
      if(base===y)outline(x,z,w,d,top-y);
    }
    // Foundation courses with individual projecting stones and recessed joints.
    for(const [axis,f,a,b,sign] of [['z',-12.9,-8.8,5.6,1],['z',-.85,-8.8,5.6,-1],
      ['x',-8.8,-12.9,-.85,1],['x',5.6,-12.9,-.85,-1]]){
      wall(axis,f,a,b,stone,0x705f52);
      for(let r=0;r<10;r++){
        for(let i=a;i<b-.01;){
          let j=Math.min(b,i+.36+random()*.64);
          if(b-j<.22)j=b;
          const d=f+sign*(.096+random()*.015),mid=(i+j)/2;
          const color=new T.Color([0x887967,0x786d5f,0x92816b,0x837c70][r%4]).multiplyScalar(.79+random()*.42);
          const len=j-i-.015;
          part(lime,color,axis==='z'?mid:d,y+.15+r*.30,axis==='z'?d:mid,axis==='z'?len:.046,.284,axis==='z'?.046:len);
          i=j;
        }
      }
    }
    for(const [axis,f,a,b,d,hand] of partitions){
      const mat=f===-7.65?lime:brick,col=mat===lime?0x889783:0xb39c8c;
      wall(axis,f,a,d-.59,mat,col);wall(axis,f,d+.59,b,mat,col);
      wall(axis,f,d-.59,d+.59,mat,col,y+2.23);
      createDoor(axis,f,d-.59,d+.59,false,false,null,y).swing=hand;
    }
    for(const [x,z,facing] of closets)createCloset(x,z,facing,y,1.08);
    part(stone,0x948b7b,-1.6,y-.08,-6.875,14.4,.16,12.05);
    // The underside of the kitchen slab stays open over the first twelve steps.
    const a=stair.x-stair.half,b=stair.x+stair.half;
    function slab(x0,x1,z0,z1){beam((x0+x1)/2,ceiling+.045,(z0+z1)/2,x1-x0,.09,z1-z0);}
    slab(-8.8,a,-12.9,-.85);slab(b,5.6,-12.9,-.85);slab(a,b,-12.9,stair.top);slab(a,b,-9.21,-.85);
    for(let z=-12.53;z<-.9;z+=.68){
      const start=z< -9.03&&z>stair.top-.13?b:-8.71;
      beam((start+5.54)/2,-.35,z,5.54-start,.2,.11);
    }
    const run=(stair.foot-stair.top)/stair.steps,rise=-y/stair.steps;
    for(let i=0;i<stair.steps;i++){
      const z=stair.top+i*run,h=-rise*(i+1);
      beam(stair.x,h-.026,z+run/2,1.39,.052,run+.018);
      beam(stair.x,h+rise/2,z+.018,1.38,rise,.035);
      part(plain,0x937251,stair.x,h-.018,z+run-.006,1.36,.036,.02);
    }
    for(const edge of [a,b]){
      addWallCol(edge-.045,edge+.045,stair.top,-9.19,-.25,1.1);
      addWallCol(edge-.045,edge+.045,stair.top,stair.foot,y-.1,-.15);
      bar(wood,0xceaa81,V(edge,-.16,stair.top),V(edge,y-.16,stair.foot),.095,.23);
      bar(wood,0xfbe2ba,V(edge,.87,stair.top),V(edge,y+.87,stair.foot),.079,.074);
      for(let i=0;i<=stair.steps;i++){
        const z=stair.top+run*i,w=i%stair.steps===0?.096:.036;
        beam(edge,-rise*i+.37,z,w,1,w);
        if(i<11)beam(edge,.47,z,w,.95,w);
      }
      beam(edge,.985,(stair.top-9.19)/2,.095,.078,-9.19-stair.top);
      for(const z of [stair.top,-9.19])beam(edge,.43,z,.126,1.2,.126);
    }
    // Keep the lower floor from walking through the back of the stair.
    beam(stair.x,-1.64,stair.top-.04,1.4,3.2,.08);
    addWallCol(a,b,stair.top-.08,stair.top,y,-1.4);
    for(const edge of [a,b])wall('x',edge,stair.top,-9.2,wood,0xc6ab87,-.25,.025,.09);

    // Furnace and flue under the living-room hearth, with forged banding,
    // a loading hatch, ash grille, risers and a brass cut-off wheel.
    const bx=-7.74,bz=-3.86;
    const iron=0x60574d,brass=0xc49259;
    outline(bx,bz,1.55,1.63);
    part(brick,0xb18b76,bx,y+.145,bz,1.54,.29,1.6);
    part(steel,iron,bx,y+1.06,bz,1.26,1.62,1.26,0,pipe);
    part(steel,iron,bx,y+1.91,bz,1.27,.55,1.27,0,new T.CylinderGeometry(.22,.5,1,20));
    for(const h of [.32,.82,1.65,1.71]){
      part(steel,0xada293,bx,y+h,bz,1.31,.054,1.31,0,pipe);
    }
    bar(steel,iron,V(bx,y+1.99,bz),V(bx,-.20,bz),.4);
    fitting(bx+.59,y+1.16,bz,.14,.66,.79);
    part(plain,0x241d18,bx+.67,y+1.16,bz,.04,.54,.69);
    for(let i=0;i<6;i++)fitting(bx+.7,y+.54,bz-.25+i*.1,.06,.22,.041);
    for(const s of [-1,1]){
      fitting(bx+.71,y+1.16+s*.18,bz+.35,.09,.1,.18);
      const z=bz+.47*s;
      bar(steel,brass,V(bx,y+1.6,z),V(bx,-.53,z),.095);
      bar(steel,brass,V(bx,-.53,z),V(-3.3,-.53,z),.095);
      for(let i=0;i<5;i++)bar(steel,iron,V(bx+.8*i,-.53,z),V(bx+.8*i+.06,-.53,z),.141);
    }
    part(enamel,0x903e22,bx+.78,y+1.2,bz-.19,1,1,1,Math.PI/2,new T.TorusGeometry(.13,.018,6,20));
    for(let i=0;i<3;i++){
      const dz=.13*Math.cos(i*2.094),dh=.13*Math.sin(i*2.094);
      bar(steel,brass,V(bx+.78,y+1.2,bz-.19),V(bx+.78,y+1.2+dh,bz-.19+dz),.025);
    }
    // Laundry sink with twin taps, supply pipes and a floor drain.
    outline(-3.65,-7.4,.93,2);
    for(const z of [-7.98,-6.86]){
      for(const x of [-4.01,-3.47])fitting(x,y+.36,z,.06,.72,.06);
      bar(steel,brass,V(-3.31,y+.08,z),V(-3.31,y+1.27,z),.039);
      bar(steel,brass,V(-3.31,y+1.27,z),V(-3.69,y+1.27,z),.042);
      fitting(-3.69,y+1.2,z,.043,.15,.043);
    }
    for(const x of [-4.08,-3.36])part(lime,0xc0baac,x,y+.82,-7.4,.08,.39,1.96);
    for(const z of [-8.34,-7.4,-6.46])part(lime,0xbab29f,-3.72,y+.82,z,.72,.39,.08);
    part(stone,0x817c6d,-3.72,y+.65,-7.4,.72,.06,1.88);
    part(plain,0x25201e,-4.84,y+.003,-7.6,.32,.008,.32);
    for(let j=0;j<7;j++)fitting(-4.98+.047*j,y+.01,-7.6,.026,.018,.33);
    // Preserve shelves, stoneware, bottle glass, and timber fruit crates.
    function shelf(x,z,len){
      outline(x,z,len,.56);
      for(const dx of [-len/2,0,len/2])for(const dz of [-.24,.24])beam(x+dx,y+1.13,z+dz,.08,2.26,.08);
      for(let i=0;i<5;i++){
        const h=y+.23+i*.477;
        beam(x,h,z,len,.054,.5);
        for(let j=-len*.5+.22;j<len*.5-.18;j+=.23){
          if(random()<.36||Math.abs(j)<.14)continue;
          const scale=.73+random()*.54,u=x+j,v=z+.17*(random()-.5);
          const col=[0x654430,0x475535,0xb29867,0x394e48,0x843d2a][Math.floor(random()*5)];
          part(enamel,col,u,h+.03+.115*scale,v,.157,.23*scale,.157,0,pipe);
          part(steel,brass,u,h+.045+.23*scale,v,.142,.032,.142,0,pipe);
          if(random()<.66)part(lime,0xe9d5ae,u,h+.038+.105*scale,v,.159,.074,.159,0,pipe);
        }
      }
    }
    shelf(-.41,-12.38,4.24);shelf(3.63,-12.38,2.86);shelf(-.78,-1.37,3.6);
    function crate(x,z,levels){
      outline(x,z,.93,.71,levels*.57);
      for(let l=0;l<levels;l++){
        const h=y+l*.57;
        for(const s of [-1,1]){
          for(let i=0;i<4;i++){
            beam(x,h+.084+i*.134,z+s*.33,.91,.116,.036);
            beam(x+s*.43,h+.084+i*.134,z,.036,.116,.63);
          }
          for(const t of [-1,1])beam(x+t*.379,h+.282,z+s*.268,.067,.565,.067);
        }
        beam(x,h+.024,z,.85,.048,.66);
      }
    }
    crate(4.57,-8.43,2);crate(3.49,-8.42,1);crate(-2.21,-6.81,2);crate(-2.21,-5.97,1);
    crate(4.68,-6.57,3);crate(3.75,-6.56,1);crate(-4.08,-1.54,1);
    for(const [x,z] of [[3.29,-4.96],[-1.59,-4.96],[3.29,-9.49]]){
      outline(x,z,.24,.24);
      beam(x,y+1.44,z,.22,2.88,.22);
      for(const h of [.22,2.43,2.55])fitting(x,y+h,z,.238,.068,.238);
      part(stone,0x7c7966,x,y+.1,z,.36,.2,.36);
      for(const s of [-1,1])bar(wood,0xbe9772,V(x,-1.1,z),V(x+s*.68,-.47,z),.13,.13);
      beam(x,-.48,z,1.9,.16,.23);
    }
    for(const mat of batches.keys()){
      const {p,n,u,c,idx}=batches.get(mat);
      mat.vertexColors=true;
      const geo=new T.BufferGeometry();
      for(const [name,v,size] of [['position',p,3],['normal',n,3],['uv',u,2],['color',c,3]])
        geo.setAttribute(name,new T.Float32BufferAttribute(v,size));
      geo.setIndex(idx);geo.setAttribute('uv2',geo.attributes.uv);
      const mesh=new T.Mesh(geo,mat);mesh.castShadow=mesh.receiveShadow=true;
      root.add(mesh);
    }
  }
  return {rooms,stair,partitions,closets,ceiling,register,height,cut,build};
})();
