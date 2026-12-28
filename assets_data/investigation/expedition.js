'use strict';
// Mansion equipment. Mesh coordinates are metres except where explicitly in the scan's local space.
function createExpedition(api){
  const {scene,models,worldState:w,local:l,match,preferences:prefs,$,audio,showToast:toast}=api;
  const pi=Math.PI,v=(...args)=>new THREE.Vector3(...args);
  const url='assets_data/investigation/expedition/';
  const sizes={car:4.88,bike:2.31,cell:.143,box:.66,medicine:.52,generator:.94,detector:1.19,mask:.37};
  const heights={angel:2.29,rack:1,window:1,portrait:.99,woman:1.73,tree:5.8,camera:1.78,skeleton:1.72};
  for(const key of Object.keys({...sizes,...heights})){
    models.ASSET_MANIFEST['ex_'+key]={url:url+key+'.glb',targetMax:sizes[key],targetHeight:heights[key],
      anchor:['window','portrait','detector','mask'].includes(key)?'center':'bottom'};
  }
  const pick={avatar:prefs.get('avatar')==='woman'?'woman':'man',ride:prefs.get('ride')==='bike'?'bike':'car',coat:prefs.get('coat')==='on'?'on':'off'};
  function menu(){
    for(const key of Object.keys(pick)){
      const choices=document.querySelectorAll('#expedition [data-'+key+']');
      const draw=()=>choices.forEach(b=>b.setAttribute('aria-pressed',String(pick[key]===b.dataset[key])));
      for(const button of choices)button.onclick=()=>{
        pick[key]=button.dataset[key];prefs.set(key,pick[key]);draw();
      };
      draw();
    }
  }
  function pose(rig,held,swing){
    if(!rig.female)return;
    const b=rig.bones;
    b[2].rotation.set(held?-.34:swing,0,-.035);
    b[3].rotation.set(held?-1.08:-.15,0,0);
    b[4].rotation.set(-swing,0,.035);
    b[5].rotation.set(-.17,0,0);
  }
  const grip=(rig,point)=>rig.female?point.set(-.006,-.292,.046):point.set(-.167,0,0);
  function racks(root){
    for(let i=0;i<3;i++)models.attach(root,'ex_rack',{pos:[-2.379,.066,9.7975+1.55*i],rotY:pi/2,scaleVec:[1.735,1.997,2.73]});
  }
  let tripodParts;
  function tripod(group,pivot,led){
    models.loadAsset('ex_camera').then(proto=>{
      if(!proto||!group.parent)return;
      if(!tripodParts){
        const src=proto.getObjectByProperty('isMesh',true),g=src.geometry;
        const pos=g.attributes.position,ind=g.index.array,faces=[[],[]];
        // Split at the rotating collar, not the bounding-box centre (one leg projects forward).
        for(let i=0;i<ind.length;i+=3){
          const a=ind[i],b=ind[i+1],c=ind[i+2];
          const y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3;
          faces[Number(y>.055)].push(a,b,c);
        }
        tripodParts=faces.map((indices,k)=>{
          const geo=g.clone();
          geo.setIndex(indices);
          geo.translate(.137,.95,0).scale(.94,.94,.94).rotateY(pi).translate(0,k?-1.38:0,0);
          return new THREE.Mesh(geo,src.material);
        });
      }
      group.children.forEach(o=>{if(o!==pivot)o.visible=false;});
      pivot.children.forEach(o=>{o.visible=o===led;});
      led.position.set(.095,.063,.265);
      tripodParts.forEach((o,k)=>{
        const piece=o.clone();piece.userData={...group.userData};piece.receiveShadow=true;
        (k?pivot:group).add(piece);
      });
    });
  }
  function detector(view){
    const group=new THREE.Group();
    // Coil points down and away from the grip. On the shelf the shaft lies flat across the bay.
    models.attach(group,'ex_detector',{rotY:view?pi+.46:0,rotX:view?.825:.58,pos:view?[-.082,-.017,-.177]:[0,0,0],scale:view?.77:1,
      persistAcrossReset:view,castShadow:false,onAttach:inst=>{
        if(!view)return;
        // Pivot the lower shaft at the control housing. Leave the cuff and display fixed.
        const mesh=inst.getObjectByProperty('isMesh',true);
        if(!mesh)return;
        const g=mesh.geometry=mesh.geometry.clone(),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
          const y=p.getY(i)-.011,z=p.getZ(i)+.068;
          if(y>=0||z<-.035)continue;
          const a=.62*THREE.MathUtils.smoothstep(-y,0,.061);
          p.setY(i,.011+y*Math.cos(a)-z*Math.sin(a));
          p.setZ(i,-.068+y*Math.sin(a)+z*Math.cos(a));
        }
        g.computeVertexNormals();g.computeBoundingSphere();
      }});
    return group;
  }
  const display=document.createElement('div');
  display.id='survey-reading';display.hidden=true;
  display.innerHTML='<span></span><i><b></b></i>';
  $('hud').appendChild(display);
  function meter(text,value){
    display.hidden=false;
    if(display.firstChild.textContent!==text)display.firstChild.textContent=text;
    display.lastChild.firstChild.style.width=Math.round(value*100)+'%';
  }
  const establishing=new THREE.PerspectiveCamera(48,1,.05,65);
  let quest,objects,spot,caseId,timer=0,pulse=0,vehicle,arrival=0,turn=0,watch=0,lights=[];
  function reset(){
    api.impala.reset();
    display.hidden=true;
    quest={portrait:false,box:false,cell:false,powered:false,dug:false,locket:false};
    objects={};spot=vehicle=null;caseId=null;lights=[];timer=pulse=arrival=turn=watch=0;
  }
  reset();
  const pack=()=>({...quest});
  function register(o,action){
    Object.assign(o.userData,{interactType:'survey',action});objects[action]=o;return o;
  }
  // Cut the one-piece scan at the lid seam. Interpolate normals and UVs at each crossing.
  // Both halves share the original material. Cache the converted geometry between contracts.
  let chestParts;
  function splitChest(inst){
    const src=inst.getObjectByProperty('isMesh',true);
    const g=src.geometry,idx=g.index.array,{position,normal,uv}=g.attributes;
    const seam=.048;
    const values=i=>[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i),uv.getX(i),uv.getY(i)];
    const half=sign=>{
      const p=[],n=[],t=[];
      for(let i=0;i<idx.length;i+=3){
        const face=[values(idx[i]),values(idx[i+1]),values(idx[i+2])],ring=[];
        for(let j=0;j<3;j++){
          const a=face[j],b=face[(j+1)%3],da=a[1]-seam,db=b[1]-seam;
          if(sign*da>=0)ring.push(a);
          if(da*db<0)ring.push(a.map((x,k)=>x+(b[k]-x)*da/(da-db)));
        }
        for(let j=2;j<ring.length;j++)for(const point of [ring[0],ring[j-1],ring[j]]){
          p.push(point[0],point[1],point[2]);n.push(point[3],point[4],point[5]);t.push(point[6],point[7]);
        }
      }
      const part=new THREE.BufferGeometry();
      part.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      part.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
      part.setAttribute('uv',new THREE.Float32BufferAttribute(t,2));
      return part;
    };
    if(!chestParts)chestParts=[half(-1),half(1)];
    src.geometry=chestParts[0];
    const lid=new THREE.Group();lid.name='hinge';
    lid.position.set(0,seam,-.222);src.add(lid);
    const top=new THREE.Mesh(chestParts[1],src.material);
    top.position.copy(lid.position).negate();lid.add(top);
    const lining=new THREE.MeshStandardMaterial({color:0x34261b,roughness:.93});
    const panel=(parent,x,y,z,width,height,depth)=>{
      const part=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),lining);
      part.position.set(x,y,z);parent.add(part);
    };
    panel(lid,0,.007,.222,.916,.012,.445);
    panel(src,0,-.082,0,.91,.015,.444);
    for(const s of [-1,1]){
      panel(src,.45*s,-.015,0,.034,.124,.455);
      panel(src,0,-.015,.216*s,.902,.124,.025);
    }
    src.material=src.material.clone();src.material.side=THREE.DoubleSide;
  }
  function object(key,x,y,z,yaw=0,action){
    const o=new THREE.Group();o.name='expedition_'+key;o.position.set(x,y,z);o.rotation.y=yaw;
    scene.add(o);if(action)register(o,action);
    if(key==='car'){
      api.impala.mount(o,()=>models.attach(o,'ex_car',{castShadow:false,onAttach:inst=>{inst.name='bodywork';}}));
      return o;
    }
    models.attach(o,'ex_'+key,{castShadow:false,onAttach:inst=>{
      if(key==='car'||key==='bike')inst.name='bodywork';
      if(key==='box')splitChest(inst);
      if(['car','bike','tree','angel','mask'].includes(key))inst.traverse(part=>{
        if(!part.isMesh)return;
        const m=part.material=part.material.clone();
        m.emissiveMap=m.map;m.emissive.setHex(key==='tree'?0x536780:0x919ea9);
        m.emissiveIntensity=key==='angel'?.065:key==='mask'?.68:.38;
        if(key==='angel')MansionSurfaces.statue(m);
        if(key==='car'||key==='bike'){m.metalness=.34;m.roughness=.48;}
      });
    }});return o;
  }
  function solid(x,z,width,depth){
    w.colliders.push({minX:x-width/2,maxX:x+width/2,minZ:z-depth/2,maxZ:z+depth/2,
      minY:-.3,maxY:2.75,active:true,kind:'prop'});
  }
  function lamp(parent,x,y,z,c,power,r){
    const o=new THREE.PointLight(c,power,r,2);o.position.set(x,y,z);parent.add(o);return o;
  }
  function transport(id){
    const car=id==='car',x=5.65,z=9.75;
    vehicle=object(id,x,.006,z,-pi/2,'leave');
    solid(x,z,car?2.08:.91,car?5.46:2.31);
    // Diffuse light from the open yard catches the roof and engine, even once the headlights go dark.
    lamp(scene,4.37,2.85,9.32,0xbfd6eb,2.5,5.6);
    const flare=api.makeCanvasTex(128,128,c=>{
      const glow=c.createRadialGradient(64,64,0,64,64,64);
      for(const [offset,color] of [[0,'#fffdea'],[.066,'#fffbe2'],[.105,'#fff7dce9'],[.16,'#ffefbc75'],[.41,'#ffefbc22'],[1,'#ffefbc00']])
        glow.addColorStop(offset,color);
      c.fillStyle=glow;c.fillRect(0,0,128,128);
    });
    const mat=new THREE.SpriteMaterial({map:flare,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    for(const offset of car?[-.771,.771]:[0]){
      const head=new THREE.Sprite(mat);
      head.scale.setScalar(car?1.27:1.1);
      head.position.set(car?-2.42:-.77,car?.702:.87,offset);
      head.raycast=()=>{};
      vehicle.add(head);lights.push(head);
    }
    lights.push(lamp(vehicle,car?-2.65:-1.15,.76,0,0xffdca6,1.9,5.4));
    arrival=api.rehearsal||matchMedia('(prefers-reduced-motion: reduce)').matches?0:2.15;
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(car?5.89:2.78,car?2.86:1.19),new THREE.MeshBasicMaterial({
      transparent:true,depthWrite:false,map:api.makeCanvasTex(128,128,ctx=>{
        const shade=ctx.createRadialGradient(64,64,8,64,64,64);
        shade.addColorStop(0,'#010203e8');shade.addColorStop(.7,'#010203b0');shade.addColorStop(1,'#01020300');
        ctx.fillStyle=shade;ctx.fillRect(0,0,128,128);
      })
    }));
    shadow.rotation.x=-pi/2;shadow.position.y=.006;vehicle.add(shadow);
  }
  // The camera moves around the already parked vehicle. Movement or looking around cuts directly to play.
  function establishingShot(){
    if(!arrival||!vehicle?.getObjectByName('bodywork')||!caseId)return null;
    const portrait=api.camera.aspect<1;
    const t=arrival/2.15;
    establishing.aspect=api.camera.aspect;establishing.fov=portrait?62:44;
    establishing.updateProjectionMatrix();
    establishing.position.set(8.67+t*.92,1.31+t*.32,portrait?3.95:5.95);
    establishing.lookAt(portrait?5.56:4.6,.81,9.68);
    return establishing;
  }
  function pendant(variation=0){
    const o=new THREE.Group(),brass=new THREE.MeshStandardMaterial({color:0xcda463,metalness:.48,roughness:.42});
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.051,.006,10,36),brass);
    const loop=new THREE.Mesh(new THREE.TorusGeometry(.011,.003,8,20),brass);loop.position.y=.062;
    const face=new THREE.Mesh(new THREE.CircleGeometry(.05,36),new THREE.MeshBasicMaterial({map:api.makeCanvasTex(128,128,c=>{
      c.fillStyle='#5a4531';c.fillRect(0,0,128,128);c.fillStyle='#e3cb90';c.font='italic 50px Georgia';c.textAlign='center';
      c.fillText(match.ghostName.split(' ').map(a=>a[0]).join(''),64,80);
    })}));
    const yaw=.38+variation*.45;
    o.add(rim,loop,face);
    // Rest locket directly atop the skeleton's exposed ribcage across all variations
    o.position.set(spot.x-Math.sin(yaw)*.34,.185,spot.z-Math.cos(yaw)*.34);
    o.rotation.x=-pi/2;o.scale.setScalar(1.12);
    scene.add(o);register(o,'locket');o.visible=false;
    lamp(o,0,0,.28,0xffc998,.62,1.65);
  }
  function makeSoilMaterial(){
    const tex=api.makeCanvasTex(256,256,c=>{
      c.fillStyle='#2a2019';c.fillRect(0,0,256,256);
      for(let i=0;i<1600;i++){
        const x=Math.random()*256,y=Math.random()*256,r=1+Math.random()*4.5;
        const v=22+Math.floor(Math.random()*36);
        c.fillStyle=`rgba(${v+10},${v+2},${v-4},${.25+Math.random()*.45})`;
        c.beginPath();c.arc(x,y,r,0,pi*2);c.fill();
      }
      for(let i=0;i<180;i++){
        const x=Math.random()*256,y=Math.random()*256,r=.8+Math.random()*2.2;
        c.fillStyle=`rgba(95,84,72,${.18+Math.random()*.28})`;
        c.beginPath();c.arc(x,y,r,0,pi*2);c.fill();
      }
    });
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(2,2);
    return new THREE.MeshStandardMaterial({map:tex,roughness:.98,metalness:.0});
  }
  function buriedGrave(variation){
    const g=new THREE.Group();
    g.position.copy(spot);
    g.rotation.y=.38+variation*.45;
    const dirt=makeSoilMaterial();
    // Main shallow soil bed covering the edges of the buried grave (kept low so the skeleton emerges clearly!)
    const bedGeo=new THREE.SphereGeometry(1,20,12);
    const bp=bedGeo.attributes.position;
    for(let i=0;i<bp.count;i++){
      const x=bp.getX(i),y=bp.getY(i),z=bp.getZ(i);
      const lump=.9+.18*Math.sin(x*5.2+z*4.7)*Math.cos(z*6.1);
      // Dip slightly along the spine center so ribs, skull, pelvis & limbs break through damp earth
      const trough=Math.abs(x)<.42&&Math.abs(z)<.92?.38:1.0;
      bp.setXYZ(i,x*.66*lump,Math.max(-.02,y*.068*lump*trough),z*1.12*lump);
    }
    bedGeo.computeVertexNormals();
    const bed=new THREE.Mesh(bedGeo,dirt);bed.position.y=-.006;bed.receiveShadow=true;g.add(bed);
    // Low peripheral soil clods tucked around the edges & lower shins (do NOT bury skull or ribcage!)
    for(const [mx,my,mz,sx,sy,sz] of [
      [-.36,.012,-.52,.22,.058,.24],
      [.34,.014,-.22,.23,.062,.25],
      [-.32,.012,.22,.24,.060,.26],
      [.31,.013,.56,.22,.056,.24],
      [-.18,.010,.78,.20,.048,.22],
      [.02,.008,-.88,.24,.052,.18]
    ]){
      const m=new THREE.Mesh(new THREE.DodecahedronGeometry(1,1),dirt);
      m.position.set(mx,my,mz);m.scale.set(sx,sy,sz);
      m.rotation.set(mx*2,mz*3,my*5);m.receiveShadow=true;m.castShadow=false;g.add(m);
    }
    // Buried human skeleton lying flat on its back with skull, ribs, pelvis & limbs clearly emerging above soil
    // (skeleton.glb local thickness is +-0.118m; y=0.072 puts ribs top at ~+0.19m while back rests in soil at -0.046m!)
    models.attach(g,'ex_skeleton',{pos:[0,.072,.86],rotX:-pi/2,castShadow:false,receiveShadow:true});
    // Slightly dim bone sheen so it blends organically into damp earth at night
    scene.add(g);
    g.visible=false;
    return g;
  }
  function begin(cfg){
    const file=cfg.caseFile||api.field.offer;
    caseId=file.uid;const variation=Number(file.num)%3;
    transport(cfg.ride==='bike'?'bike':cfg.ride==='car'?'car':pick.ride);
    api.cargo.mount(vehicle.name==='expedition_car'?'car':'bike');
    const portrait=w.glbProps.find(o=>o.userData.asset==='ex_portrait');
    if(portrait)register(portrait,'portrait');
    object('box',5.82,.028,-13.055,-.08,'box');
    solid(5.82,-13.055,.65,.34);
    object('cell',5.98,.098,-13.012,.08,'cell').visible=false;
    const fragment=new THREE.Mesh(new THREE.PlaneGeometry(.19,.126),new THREE.MeshBasicMaterial({
      map:new THREE.TextureLoader().load('assets_data/investigation/case'+file.story+'.webp'),color:0xcab79e}));
    fragment.position.set(-.081,.078,.024);fragment.rotation.set(-pi/2,0,-.21);
    fragment.visible=false;fragment.name='fragment';objects.box.add(fragment);
    const angel=object('angel',-2.3,-.04,-16.74,-2.16,'angel');solid(-2.3,-16.74,.82,.74);
    lamp(angel,.3,2.14,1.36,0xa7c5fb,.78,4);
    lamp(scene,-6.26,3.67,-18.29,0x93b2d7,1.46,6.2);
    for(const [x,z,scale,yaw] of [[-6.34,-19.38,1,.32],[10.85,-14.93,.84,1.7],[-12.11,-9.62,1.09,-.7]]){
      object('tree',x,-.13,z,yaw).scale.setScalar(scale);solid(x,z,.64*scale,.64*scale);
    }
    spot=v(...[[-5.12,0,-18.35],[-7.76,0,-18.79],[-5.21,0,-20.95]][variation]);
    objects.grave=buriedGrave(variation);
    pendant(variation);
    const soil=new THREE.Mesh(new THREE.CircleGeometry(.48,24),makeSoilMaterial());
    soil.rotation.x=-pi/2;soil.position.copy(spot);soil.position.y=.012;soil.scale.x=1.28;
    scene.add(soil);register(soil,'dig');soil.visible=false;
    // Never block the investigation behind the order of exploration.
    if(!api.rehearsal)toast('В мастерской остался ящик. Зацепки — в журнале дела.');
  }
  function journal(){
    if(!caseId)return '';
    const notes=[quest.portrait?'Надпись на портрете «Она стояла спиной к дому. Ищи по её взгляду».':'На портрете в гостиной видна надпись.',
      quest.box?'На обрывке фотографии — ангел и сухое дерево за домом.':'В мастерской под окном остался ржавый ящик.',
      quest.locket?'Инициалы медальона со скелета совпали с подписью на фотографии. Личность установлена.':
      quest.dug?'В разрытой земле показался скелет. На костях блестит медальон.':quest.powered?'Проверьте землю у сухого дерева за ангелом. Частые щелчки означают, что цель близко.':
      quest.cell?'Включите металлоискатель из багажника, чтобы вставить ячейку.':'Металлоискатель в багажнике разряжен. Поищите ячейку в мастерской.'];
    return '<h3>Медальон · задний двор</h3>'+notes.map(n=>'<p class="ink">'+n+'</p>').join('');
  }
  const label=k=>({portrait:'Прочесть надпись',box:!quest.box?'Открыть ящик':quest.cell?'Осмотреть фотографию':'Взять энергоячейку',cell:'Взять энергоячейку',
    heal:'Аптечка',angel:'Осмотреть ангела',dig:'Раскопать землю',locket:'Подобрать медальон',leave:'Завершить выезд'})[k];
  function equip(sl){
    sl.active=quest.powered;
    if(!quest.powered)toast(quest.cell?'Включите металлоискатель':'Нет питания. Найдите ячейку в мастерской.');
  }
  function power(sl){
    if(!quest.cell){toast('Нет питания. Проверьте ящик в мастерской.');return;}
    if(!quest.powered)api.emitAction({t:'survey',action:'power'});
    else {sl.active=!sl.active;audio.click();api.rebuildViewmodel();}
  }
  function near(player,k){
    const point=objects[k]?.position;
    return point&&Math.abs((player.y||0)+1-point.y)<2.13&&Math.hypot(player.x-point.x,player.z-point.z)<3.08&&
      !api.isSegmentBlocked(player.x,player.z,point.x,point.z,'sight',player.y||0);
  }
  function advance(action,player,next){
    const q=next.survey;
    if(!caseId||!player.alive||!q)return false;
    if(action==='power'){
      if(!q.cell||q.powered||player.toolId!=='detector')return false;
      q.powered=true;return true;
    }
    if(!['portrait','box','cell','dig','locket'].includes(action)||!near(player,action))return false;
    if(action==='dig'){
      const hasSpade=player.toolId==='spade'||(l.belt&&l.belt.some(s=>s.toolId==='spade'));
      if(!hasSpade){toast('Нужна лопата! Заберите её из кучи земли около дома.');return false;}
      if(q.dug||!q.powered||player.toolId!=='detector'||Math.hypot(player.x-spot.x,player.z-spot.z)>1.98)return false;
      q.dug=true;
    }else{
      if(q[action]||action==='cell'&&!q.box||action==='locket'&&!q.dug)return false;
      q[action]=true;
      if(action==='locket')next.checks.name=next.checks.relic=true;
    }
    return true;
  }
  const messages={portrait:'«Она стояла спиной к дому. Ищи по её взгляду».',box:'На снимке ангел и сухое дерево. Возьмите ячейку из ящика.',
    cell:'Энергоячейка в сумке. Включите металлоискатель.',powered:'Ячейка установлена. Ищите за особняком.',
    dug:'В земле показался скелет — на костях блестит медальон.',locket:'Инициалы совпали с подписью на снимке.'};
  function sync(state){
    if(!caseId||!state)return false;
    const changes=Object.keys(quest).filter(k=>state[k]&&!quest[k]);
    if(!changes.length)return false;
    for(const k of changes)quest[k]=true;
    objects.box.getObjectByName('fragment').visible=quest.box;
    objects.cell.visible=quest.box&&!quest.cell;
    if(objects.grave)objects.grave.visible=quest.dug;
    objects.locket.visible=quest.dug&&!quest.locket;
    if(quest.dug)objects.dig.userData.action='locket';
    if(changes.includes('powered')){
      for(const slot of l.belt)if(slot.toolId==='detector')slot.active=true;
      api.rebuildViewmodel();
    }
    if(changes.includes('locket')){turn=1;watch=8;}
    if(changes.length===1)toast(messages[changes[0]]);
    return true;
  }
  function interact(action){
    if(!caseId||match.ended||!l.alive)return;
    api.reach();audio.click();
    if(action==='leave'){api.depart();return;}
    if(action==='heal'){
      if(!api.haunt.treatment())toast('Перевязка не требуется');
      return;
    }
    if(action==='angel'){toast(quest.locket&&!turn?'Теперь ангел смотрит на дом.':'Вдоль линии её взгляда земля просела.');return;}
    if(action==='box'&&quest.box&&!quest.cell)action='cell';
    if(quest[action]){toast(action==='box'?'На снимке статуя у сухого дерева за особняком.':messages[action]);return;}
    api.emitAction({t:'survey',action});
  }
  function scan(dt){
    const slot=api.getActiveSlot();
    objects.dig.visible=quest.dug&&!quest.locket;
    if(slot?.toolId!=='detector'||quest.dug||!l.alive||l.cctvOpen||api.paused())return;
    if(!quest.powered||!slot.active){
      meter(!quest.cell?'Нужна ячейка · мастерская':!quest.powered?'Включите прибор · вставить ячейку':'Прибор выключен',0);
      return;
    }
    const dist=Math.hypot(l.x-spot.x,l.z-spot.z);
    const outdoor=l.z<-13.65;
    const signal=outdoor?api.clamp(1-(dist-.92)/8.7,0,1):0;
    const close=outdoor&&dist<1.8;
    objects.dig.visible=close;
    meter(close?'Сигнал под ногами · смотрите вниз':signal?'Сигнал   '+Math.round(signal*100)+' %':'Поиск · задний двор',signal);
    pulse-=dt;
    if(signal&&pulse<=0){
      if(audio.samples.has('uiClick'))audio.emfBeep(2+Math.round(signal*3));
      else audio.click();
      pulse=.104+.97*(1-signal)**1.55;
    }
  }
  function tick(dt){
    display.hidden=true;
    if(!caseId||match.ended)return;
    timer+=dt;
    if(quest.box){
      const hinge=objects.box.getObjectByName('hinge');
      if(hinge)hinge.rotation.x=Math.max(-1.68,hinge.rotation.x-dt*2.81);
    }
    if(api.getActiveSlot()?.toolId==='detector'){
      const hand=api.hands();
      hand.position.z-=.148;hand.position.x+=.019;
    }
    if(arrival>0){
      if(Math.hypot(l.x,l.z-11.2)>.06||Math.abs(l.yaw)+Math.abs(l.pitch)>.09||l.crouch||api.paused()||l.cctvOpen)arrival=0;
      else if(vehicle.getObjectByName('bodywork')||timer>1)arrival=Math.max(0,arrival-dt);
    }
    for(const light of lights)light.visible=arrival>.49;
    for(const item of w.vanRackItems)item.mesh.visible=w.vanSupply[item.toolId]!==0;
    scan(dt);
    if(turn){
      const dir=objects.angel.position.clone().sub(api.camera.position).normalize();
      if(dir.dot(api.camera.getWorldDirection(v()))<-.08){
        objects.angel.rotation.y=.1;turn=0;
      }
    }
    if(watch){
      watch=Math.max(0,watch-dt);
      if(!objects.watcher){
        const pane=w.glassPanes.find(g=>g.id.startsWith('F2_Ext_North')&&!g.broken);
        if(pane){
          const o=object('mask',pane.pos.x,pane.pos.y+.11,pane.pos.z+.24,pi);
          objects.watcher=o;
          lamp(o,0,.04,.29,0xb6d8ea,.45,.87);
        }
      }
      if(objects.watcher)objects.watcher.visible=!!watch&&!match.ghostVisible&&!match.huntActive&&!api.scares.active;
    }
  }
  function finish(){
    display.hidden=true;caseId=null;
    api.impala.finish();
    if(!vehicle||!l.alive)return;
    for(const light of lights)light.visible=true;
    const car=vehicle;
    const start=performance.now();
    function depart(now){
      if(car!==vehicle||!car.parent)return;
      const t=Math.min(1,(now-start)/1900);car.position.z=9.75-5*t*t;
      if(t<1)requestAnimationFrame(depart);
    }
    requestAnimationFrame(depart);
  }
  const targets=()=>!caseId?[]:Object.values(objects).filter(o=>!api.impala.isVehicle(o)&&o.visible&&o.userData.action&&Math.abs(l.floorY-o.position.y)<2.15&&
    Math.hypot(o.position.x-l.x,o.position.z-l.z)<(o===vehicle?5.5:3.7)&&
    (o.userData.action!=='dig'||!quest.dug)&&!api.isSegmentBlocked(l.x,l.z,o.position.x,o.position.z,'sight',l.floorY));
  return {get avatar(){return pick.avatar;},get ride(){return pick.ride;},get coat(){return pick.coat==='on';},menu,pose,grip,racks,tripod,detector,
    begin,reset,finish,establishingShot,targets,interact,advance,label,pack,sync,equip,power,tick,journal};
}
