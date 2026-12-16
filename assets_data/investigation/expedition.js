'use strict';
// Mansion equipment. Mesh coordinates are metres except where explicitly in the scan's local space.
function createExpedition(api){
  const {scene,models,worldState:w,local:l,match,preferences:prefs,$,audio,showToast:toast}=api;
  const pi=Math.PI,v=(...args)=>new THREE.Vector3(...args);
  const url='assets_data/investigation/expedition/';
  const sizes={car:4.88,bike:2.31,cell:.143,box:.66,medicine:.52,generator:.94,detector:1.19,mask:.37};
  const heights={angel:2.29,rack:1,window:1,portrait:.99,woman:1.73,tree:5.8,camera:1.78};
  for(const key of Object.keys({...sizes,...heights})){
    models.ASSET_MANIFEST['ex_'+key]={url:url+key+'.glb',targetMax:sizes[key],targetHeight:heights[key],
      anchor:['window','portrait','detector','mask'].includes(key)?'center':'bottom'};
  }
  const pick={avatar:prefs.get('avatar')==='woman'?'woman':'man',ride:prefs.get('ride')==='bike'?'bike':'car'};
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
    models.attach(group,'ex_detector',{rotY:view?pi:0,rotX:view?0:.58,pos:view?[.017,-.183,-.298]:[0,0,0],scale:view?.86:1,
      persistAcrossReset:view,castShadow:false});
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
  let quest,objects,spot,caseId,timer=0,pulse=0,vehicle,arrival=0,turn=0,watch=0,lights=[],treat=0;
  function reset(){
    display.hidden=true;
    quest={portrait:false,box:false,cell:false,powered:false,dug:false,locket:false};
    objects={};spot=vehicle=null;caseId=null;lights=[];timer=pulse=arrival=turn=watch=treat=0;
  }
  reset();
  const pack=()=>({...quest});
  function register(o,action){
    Object.assign(o.userData,{interactType:'survey',action});objects[action]=o;return o;
  }
  function object(key,x,y,z,yaw=0,action){
    const o=new THREE.Group();o.name='expedition_'+key;o.position.set(x,y,z);o.rotation.y=yaw;
    scene.add(o);if(action)register(o,action);
    models.attach(o,'ex_'+key,{castShadow:false});return o;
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
    vehicle=object(id,x,-.04,z,-pi/2,'leave');
    solid(x,z,car?2:.91,car?4.88:2.31);
    // Spill from the camp entrance catches the roof and engine, even once the headlights go dark.
    lamp(scene,4.37,2.85,9.32,0xbfd6eb,2.5,5.6);
    const mat=new THREE.MeshBasicMaterial({color:0xffefc1});
    for(const offset of car?[-.725,.725]:[0]){
      const head=new THREE.Mesh(new THREE.SphereGeometry(car?.084:.074,14,10),mat);
      head.position.set(car?-2.4:-.77,car?.561:.865,offset);
      vehicle.add(head);lights.push(head);
    }
    lights.push(lamp(vehicle,car?-2.65:-1.15,.76,0,0xffdca6,1.9,5.4));
    arrival=api.rehearsal?0:2.4;
    // A short coast into the parking bay, on a clear strip to the right of the entrance.
    if(arrival)vehicle.position.z+=3.6;
  }
  function pendant(){
    const o=new THREE.Group(),brass=new THREE.MeshStandardMaterial({color:0xcda463,metalness:.48,roughness:.42});
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.051,.006,10,36),brass);
    const loop=new THREE.Mesh(new THREE.TorusGeometry(.011,.003,8,20),brass);loop.position.y=.062;
    const face=new THREE.Mesh(new THREE.CircleGeometry(.05,36),new THREE.MeshBasicMaterial({map:api.makeCanvasTex(128,128,c=>{
      c.fillStyle='#5a4531';c.fillRect(0,0,128,128);c.fillStyle='#e3cb90';c.font='italic 50px Georgia';c.textAlign='center';
      c.fillText(match.ghostName.split(' ').map(a=>a[0]).join(''),64,80);
    })}));
    o.add(rim,loop,face);o.position.copy(spot);o.position.y=.042;o.rotation.x=-pi/2;
    scene.add(o);register(o,'locket');o.visible=false;
    lamp(o,0,0,.21,0xffc18b,.34,.86);
  }
  function begin(cfg){
    const file=cfg.caseFile||api.field.offer;
    caseId=file.uid;const variation=Number(file.num)%3;
    transport(cfg.ride==='bike'?'bike':cfg.ride==='car'?'car':pick.ride);
    object('medicine',2.789,1.037,10.04,-pi/2,'heal');
    const portrait=w.glbProps.find(o=>o.userData.asset==='ex_portrait');
    if(portrait)register(portrait,'portrait');
    object('box',5.82,.028,-13.055,-.08,'box');
    solid(5.82,-13.055,.65,.34);
    object('cell',5.98,.242,-12.921,.08,'cell').visible=false;
    const fragment=new THREE.Mesh(new THREE.PlaneGeometry(.19,.126),new THREE.MeshBasicMaterial({
      map:new THREE.TextureLoader().load('assets_data/investigation/case'+file.story+'.webp'),color:0xcab79e}));
    fragment.position.set(-.081,.208,.024);fragment.rotation.set(-1.52,.01,-.21);
    fragment.visible=false;fragment.name='fragment';objects.box.add(fragment);
    const angel=object('angel',-2.3,-.04,-16.74,-2.16,'angel');solid(-2.3,-16.74,.82,.74);
    lamp(angel,.3,2.14,1.36,0xa7c5fb,.78,4);
    lamp(scene,-6.26,3.67,-18.29,0x93b2d7,1.46,6.2);
    for(const [x,z,scale,yaw] of [[-6.34,-19.38,1,.32],[10.85,-14.93,.84,1.7],[-12.11,-9.62,1.09,-.7]]){
      object('tree',x,-.13,z,yaw).scale.setScalar(scale);solid(x,z,.64*scale,.64*scale);
    }
    spot=v(...[[-5.12,0,-18.35],[-7.76,0,-18.79],[-6.18,0,-20.95]][variation]);
    pendant();
    const soil=new THREE.Mesh(new THREE.CircleGeometry(.385,24),new THREE.MeshStandardMaterial({color:0x3e3129,roughness:.98}));
    soil.rotation.x=-pi/2;soil.position.copy(spot);soil.position.y=.012;soil.scale.x=1.21;
    scene.add(soil);register(soil,'dig');soil.visible=false;
    // Never block the investigation behind the order of exploration.
    if(!api.rehearsal)toast('В мастерской остался ящик. Зацепки — в журнале дела.');
  }
  function journal(){
    if(!caseId)return '';
    const notes=[quest.portrait?'Надпись на портрете «Она стояла спиной к дому. Ищи по её взгляду».':'На портрете в гостиной видна надпись.',
      quest.box?'На обрывке фотографии — ангел и сухое дерево за домом.':'В мастерской под окном остался ржавый ящик.',
      quest.locket?'Инициалы медальона совпали с подписью на фотографии. Личность установлена.':
      quest.dug?'В земле что-то блестит. Подберите находку.':quest.powered?'Проверьте землю у сухого дерева за ангелом. Частые щелчки означают, что цель близко.':
      quest.cell?'Включите металлоискатель со стеллажа штаба, чтобы вставить ячейку.':'Металлоискатель в штабе разряжен. Поищите ячейку в мастерской.'];
    return '<h3>Медальон · задний двор</h3>'+notes.map(n=>'<p class="ink">'+n+'</p>').join('');
  }
  const label=k=>({portrait:'Прочесть надпись',box:quest.box?'Осмотреть фотографию':'Открыть ящик',cell:'Взять энергоячейку',
    heal:treat?'Перевязка…':'Аптечка',angel:'Осмотреть ангела',dig:'Раскопать землю',locket:'Подобрать медальон',leave:'Завершить выезд'})[k];
  function equip(sl){
    sl.active=quest.powered;
    toast(quest.cell?'Включите металлоискатель':'Нет питания. Найдите ячейку в мастерской.');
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
      if(q.dug||!q.powered||player.toolId!=='detector'||Math.hypot(player.x-spot.x,player.z-spot.z)>1.98)return false;
      q.dug=true;
    }else{
      if(q[action]||action==='cell'&&!q.box||action==='locket'&&!q.dug)return false;
      q[action]=true;
      if(action==='locket')next.checks.name=next.checks.relic=true;
    }
    return true;
  }
  const messages={portrait:'«Она стояла спиной к дому. Ищи по её взгляду».',box:'На снимке ангел и сухое дерево. Заберите ячейку с крышки.',
    cell:'Энергоячейка в сумке. Включите металлоискатель.',powered:'Ячейка установлена. Ищите за особняком.',
    dug:'На цепочке что-то блестит. Подберите медальон.',locket:'Инициалы совпали с подписью на снимке.'};
  function sync(state){
    if(!caseId||!state)return false;
    const changes=Object.keys(quest).filter(k=>state[k]&&!quest[k]);
    if(!changes.length)return false;
    for(const k of changes)quest[k]=true;
    objects.box.getObjectByName('fragment').visible=quest.box;
    objects.cell.visible=quest.box&&!quest.cell;
    objects.locket.visible=quest.dug&&!quest.locket;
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
      if(!api.haunt.wounded()){toast('Перевязка не требуется');return;}
      if(!treat)treat=2.25;
      return;
    }
    if(action==='angel'){toast(quest.locket?'Теперь ангел смотрит на дом.':'Вдоль линии её взгляда земля просела.');return;}
    if(action==='box'&&quest.box&&!quest.cell)action='cell';
    if(quest[action]){toast(messages[action]);return;}
    api.emitAction({t:'survey',action});
  }
  function scan(dt){
    const slot=api.getActiveSlot();
    if(!quest.dug)objects.dig.visible=false;
    if(slot?.toolId!=='detector'||quest.dug||!l.alive||l.cctvOpen||api.paused())return;
    if(!quest.powered||!slot.active){
      meter(!quest.cell?'Нужна ячейка · мастерская':!quest.powered?'Включите прибор · вставить ячейку':'Прибор выключен',0);
      return;
    }
    const dist=Math.hypot(l.x-spot.x,l.z-spot.z);
    const outdoor=l.z<-13.65;
    const signal=outdoor?api.clamp(1-(dist-.92)/8.7,0,1):0;
    const close=dist<1.8;
    objects.dig.visible=close;
    meter(close?'Сигнал под ногами · смотрите вниз':signal?'Сигнал   '+Math.round(signal*100)+' %':'Поиск · задний двор',signal);
    pulse-=dt;
    if(signal&&pulse<=0){audio.click();pulse=.104+.97*(1-signal)**1.55;}
  }
  function tick(dt){
    display.hidden=true;
    if(!caseId||match.ended)return;
    timer+=dt;
    if(api.getActiveSlot()?.toolId==='detector'){
      const hand=api.hands();
      hand.position.z-=.148;hand.position.x+=.019;
    }
    if(arrival>0){
      arrival=Math.max(0,arrival-dt);
      vehicle.position.z=9.75+3.6*(arrival/2.4)**2;
    }
    for(const light of lights)light.visible=arrival>.21;
    for(const item of w.vanRackItems)item.mesh.visible=w.vanSupply[item.toolId]!==0;
    scan(dt);
    if(treat){
      if(!l.alive||l.cctvOpen||!api.haunt.wounded()||Math.hypot(l.x-2.79,l.z-10.04)>2.7){treat=0;return;}
      treat=Math.max(0,treat-dt);
      const t=1-treat/2.25,move=Math.sin(t*pi);
      meter('Перевязка',t);
      const hands=api.hands();
      hands.position.y-=move*.167;hands.position.x-=move*(.1+.072*Math.sin(t*pi*5));
      if(!treat)api.haunt.treatment();
    }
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
    if(!vehicle||!l.alive)return;
    const car=vehicle;
    const start=performance.now();
    function depart(now){
      if(car!==vehicle||!car.parent)return;
      const t=Math.min(1,(now-start)/1900);car.position.z=9.75-5*t*t;
      if(t<1)requestAnimationFrame(depart);
    }
    requestAnimationFrame(depart);
  }
  const targets=()=>!caseId?[]:Object.values(objects).filter(o=>o.visible&&o.userData.action&&
    Math.hypot(o.position.x-l.x,o.position.z-l.z)<(o===vehicle?5.5:3.7)&&
    (o.userData.action!=='dig'||!quest.dug)&&!api.isSegmentBlocked(l.x,l.z,o.position.x,o.position.z,'sight',l.floorY));
  return {get avatar(){return pick.avatar;},get ride(){return pick.ride;},menu,pose,grip,racks,tripod,detector,
    begin,reset,finish,targets,interact,advance,label,pack,sync,equip,power,tick,journal};
}
