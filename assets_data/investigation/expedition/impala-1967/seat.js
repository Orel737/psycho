'use strict';
// Driver's seat for the parked Impala on the mansion contract.
function createImpala(api) {
  const {camera,local:l,match,audio,showToast:toast,clamp}=api;
  const v=(...p)=>new THREE.Vector3(...p);
  const url='assets_data/investigation/expedition/impala-1967/';
  let rig,car,bank,group,token,seat=null,motion=null,turn=0,manual=0,ready=false;
  let mirrors,finishMaterials,deck=false,gain=.65,freq=100.7,tape=0;
  let gear=0, pedal=null;
  const ranges=['P','R','N','D','2','1'];
  const names=['FM','Night Drive','Dead Air','Side B'];
  const row=document.createElement('div');
  row.id='impala-controls';row.hidden=true;row.setAttribute('aria-label','Управление Импалой');
  const actions=[
    ['Engine','I','Зажигание'],['Radio','R','Радио'],['Deck','B','Магнитола'],
    ['Headlights','F','Фары'],['Dome','L','Плафон'],['Glass_FL','V','Стекло'],
    ['Shifter','G','Селектор'],['Depart','↵','Уехать'],['Exit','X','Выйти']
  ];
  const stereo=[
    ['Quieter','−','Тише'],['Louder','+','Громче'],['Down','[','−0,1 МГц'],['Up',']','+0,1 МГц'],
    ...names.slice(1).map((name,i)=>['Tape'+(i+1),String(i+1),name]),
    ['Cassette','T','Кассета'],['Back','B','Назад']
  ];
  const buttons={},status=document.createElement('output');
  row.append(status);
  function panel(open){
    deck=open;
    row.classList.toggle('stereo',deck);
    status.textContent=(tape?names[tape]:'FM '+freq.toFixed(1)+' МГц')+'  ·  '+Math.round(gain*100)+'%';
    buttons.Cassette.lastChild.textContent=tape?'Извлечь':'Вставить';
    for(let n=1;n<=3;n++)buttons['Tape'+n].setAttribute('aria-pressed',String(tape===n));
  }
  for(const [key,short,label] of [['Left','A','Влево'],['Right','D','Вправо'],['Brake','S','Тормоз'],['Throttle','W','Газ'],...actions,...stereo]){
    const b=buttons[key]=document.createElement('button');b.type='button';b.title=label;
    b.className=stereo.some(s=>s[0]===key)?'deck-key':'vehicle-key';
    const k=document.createElement('kbd');k.textContent=short;b.append(k,label);
    b.addEventListener('pointerdown',ev=>{
      ev.stopPropagation();ev.preventDefault();b.setPointerCapture(ev.pointerId);
      if(key==='Left'||key==='Right')manual=key==='Left'?1:-1;
      else if(key==='Brake'||key==='Throttle')pedal=key;
      else act(key);
    });
    b.onlostpointercapture=()=>{if(pedal===key)pedal=null;if(key==='Left'||key==='Right')manual=0;};
    b.onclick=ev=>{if(!ev.detail)act(key);};row.append(b);
  }
  panel(false);
  api.$('hud').appendChild(row);
  const hide=()=>{
    row.hidden=true;manual=turn=0;pedal=null;panel(false);document.body.classList.remove('impala-seated');
  };
  function restore(){
    if(!seat)return;
    Object.assign(l,seat);seat=null;motion=null;hide();
    if(api.hands())api.hands().visible=!l.cctvOpen;
    camera.position.set(l.x,l.y,l.z);camera.rotation.set(l.pitch,l.yaw,0,'YXZ');
  }
  function reset(){
    token?.abort();token=null;
    restore();hide();
    mirrors?.dispose();finishMaterials?.dispose();mirrors=finishMaterials=null;
    rig?.dispose();bank?.dispose();
    gear=tape=0;gain=.65;buttons.Shifter.lastChild.textContent='Режим P';freq=100.7;panel(false);
    if(group){
      group.removeFromParent();
      const freed=new Set();
      group.traverse(o=>{
        if(!o.isMesh)return;
        for(const item of [o.geometry,o.material,...Object.values(o.material).filter(v=>v?.isTexture)]){
          if(item && !freed.has(item)){freed.add(item);item.dispose();}
        }
      });
    }
    car=group=bank=rig=null;ready=false;
  }
  async function mount(vehicle,fallback){
    reset();car=vehicle;
    const pending=token=new AbortController();
    try{
      const [file,logic,sound,glass,look]=await Promise.all([
        new THREE.GLTFLoader().loadAsync(url+'Cinematic.glb?v=67g'),
        import('./rig.js?v=67g'),import('./audio/controller.js?v=67g'),import('./mirrors.js?v=67g'),import('./finish.js?v=67g')
      ]);
      if(token!==pending)return;
      const model=group=file.scene;model.name='bodywork';model.rotation.y=-Math.PI/2;
      model.traverse(o=>{
        if(!o.isMesh)return;
        o.receiveShadow=true;o.castShadow=false;
        const m=o.material;
        // Retain details in dark scenes even at the lowest reflection setting.
        if(m.name==='Glass')m.depthWrite=false;
        else if(m.emissive && (!m.emissiveIntensity || m.emissive.getHex()===0)){
          m.emissive.copy(m.color);m.emissiveMap=m.map;m.emissiveIntensity=.105;
        }
      });
      try{finishMaterials=look.finishCar(THREE,api.renderer,model);}
      catch(e){console.warn('Impala material lighting',e);}
      vehicle.add(model);
      const bus={};
      for(const op of ['door','play','stopAll','position','setEngine','setRadio','setTape','setVolume','tune','rev']){
        bus[op]=(...args)=>bank?.[op](...args);
      }
      rig=logic.createImpalaRig(THREE,model,{audio:bus});
      mirrors=glass.createMirrors(THREE,api,model,rig);
      ready=true;
      if(audio.ctx){
        const loaded=await sound.createImpalaAudio(audio.ctx,{destination:audio.master||audio.ctx.destination,spatial:true,signal:pending.signal});
        if(token!==pending){loaded.dispose();return;}
        bank=loaded;rig.update(0);rig.dials(gain,freq);
        if(tape&&rig.get('Tape'+tape)===1)bank.setTape(tape);
        if(rig.get('Engine')>.5)bank.setEngine(true);
        if(rig.get('Radio')>.5)bank.setRadio(true);
      }
    }catch(e){
      if(token!==pending)return;
      console.warn('Impala',e);
      if(!ready){reset();fallback();}
    }
  }
  const labels={Engine:'Двигатель',Radio:'Радио',Cassette:'Кассета',Headlights:'Фары',
    Dome:'Плафон',Glass_FL:'Стекло',Shifter:'Селектор',Exit:'Выйти из машины',
    Trunk:'багажник',FalseFloor:'двойное дно',Hood:'капот',Door_FL:'дверь водителя',
    Door_FR:'дверь пассажира',Door_RL:'заднюю дверь',Door_RR:'заднюю дверь',
    Sit:'Сесть за руль',Depart:'Завершить выезд',Steering:'Повернуть руль'};
  function label(name){
    if(!name)return '';
    if(name==='Sit'||name==='Exit'||name==='Depart'||name==='Steering')return labels[name];
    if(name==='Volume')return 'Громкость · '+Math.round(gain*100)+'%';
    if(name==='Tuning')return 'Настройка · '+freq.toFixed(1)+' МГц';
    if(name.startsWith('Tape'))return names[+name[4]];
    if(name==='Cassette')return tape?'Извлечь · '+names[tape]:'Вставить кассету';
    const on=rig.get(name)>.5;
    if(name==='Engine')return on?'Заглушить двигатель':'Завести двигатель';
    if(name==='Glass_FL')return (on?'Поднять':'Опустить')+' стекло';
    if(name==='Shifter')return 'Селектор · '+ranges[gear]+' → '+ranges[(gear+1)%6];
    if(seat)return (on?'Выключить ':'Включить ')+labels[name].toLowerCase();
    return (on?'Закрыть ':'Открыть ')+labels[name];
  }
  const direction=v(),hit=v(),ray=new THREE.Ray(),box=new THREE.Box3();
  function aim(){
    if(!ready||!l.alive||l.cctvOpen||!match.started||match.ended||motion||api.paused())return null;
    const x=car.position.x,z=car.position.z;
    if(Math.abs(l.x-x)>4||Math.abs(l.z-z)>5.6||l.floorY>.3)return null;
    camera.getWorldDirection(direction);
    ray.set(camera.position,direction);
    if(seat){
      let best=.974,action=null;
      for(const [key,dx,dy,dz] of [['Volume',-.082,.741,-.516],['Tuning',.082,.741,-.516],['Tape1',-.109,.502,-.41],['Tape2',0,.502,-.41],['Tape3',.109,.502,-.41],['Radio',0,.765,-.508],['Cassette',0,.713,-.5],['Engine',-.234,.642,-.52],['Shifter',-.208,.792,-.359],['Steering',-.411,.778,-.29],['Glass_FL',-.862,.86,-.19],['Dome',0,1.30,.219]]){
        if(key==='Tape'+tape)continue;
        const dot=hit.set(x+dx,dy,z+dz).sub(camera.position).normalize().dot(direction);
        if(dot>best){best=dot;action=key;}
      }
      return action;
    }
    if(l.x<x-1 && Math.abs(l.z-z+.35)<1.43 && rig.get('Door_FL')>.62 &&
      camera.position.distanceTo(hit.set(x-.87,.93,z-.34))<2.62 && hit.sub(camera.position).normalize().dot(direction)>.785)return 'Sit';
    box.min.set(x-1.02,.27,z-2.74);box.max.set(x+1.02,1.335,z+2.63);
    if(!ray.intersectBox(box,hit)||hit.distanceTo(camera.position)>2.68)return null;
    const dy=hit.z-z,dx=hit.x-x;
    if(dy<-.96)return 'Hood';
    if(dy>1.17){
      if(rig.get('Trunk')>.9 && direction.y<-.46 && l.z>z+2.45)return 'FalseFloor';
      return 'Trunk';
    }
    if(Math.abs(dx)<.65)return 'Depart';
    const which='Door_'+(dy<.032?'F':'R')+(dx<0?'L':'R');
    if(which==='Door_FL'&&rig.get(which)>.62)return 'Sit';
    return which;
  }
  function enter(){
    if(seat||rig.get('Door_FL')<.6)return;
    const {x,y,z,yaw,pitch,flashOn,crouch,floorY}=l;
    seat={x,y,z,yaw,pitch,flashOn,crouch,floorY};
    motion={in:true,t:0};
    l.flashOn=false;l.crouch=false;
    document.body.classList.add('impala-seated');
    row.hidden=false;
  }
  function exit(){
    if(!seat||motion)return;
    pedal=null;manual=0;
    rig.set('Door_FL',1);rig.set('Seat',0);rig.set('Steering',0);
    motion={in:false,t:0};row.hidden=true;
  }
  function act(key){
    if(!ready||!key||motion||!l.alive||match.ended||api.paused())return;
    audio.init();
    if(key==='Sit'){enter();return;}
    if(key==='Exit'){exit();return;}
    if(key==='Depart'){api.depart();return;}
    if(key==='Deck'||key==='Back'){panel(!deck);return;}
    if(key==='Cassette'||key.startsWith('Tape')){
      const n=key==='Cassette'?(tape?0:1):+key[4];
      tape=n===tape?0:n;
      if(tape)rig.set('Radio',1);
      rig.selectTape(tape);panel(deck);
      toast(tape?names[tape]:'FM '+freq.toFixed(1)+' МГц');return;
    }
    if(['Louder','Quieter','Up','Down','Tuning','Volume'].includes(key)){
      if(['Up','Down','Tuning'].includes(key)){
        if(tape){rig.selectTape(0);tape=0;}
        freq=clamp(Math.round(freq*10)+(key==='Down'?-1:1),880,1080)/10;
      }else gain=clamp(Math.round(gain*20)+(key==='Quieter'?-1:1),0,20)/20;
      rig.set('Radio',1);rig.dials(gain,freq);panel(true);return;
    }
    if(key==='Shifter'||key==='PrevRange'){
      gear=(gear+(key==='Shifter'?1:5))%6;
      buttons.Shifter.lastChild.textContent='Режим '+ranges[gear];
      rig.set('Shifter',gear/5);
      return;
    }
    if(key==='Steering'){turn=turn<.2?.77:-.77;rig.set(key,turn);return;}
    if(key==='Door_FL'&&rig.get(key)<.1)toast('Откройте дверь и нажмите ещё раз, чтобы сесть');
    if(key==='FalseFloor'&&rig.get(key)<.1)toast('Тайник под полом багажника');
    rig.toggle(key);
  }
  window.addEventListener('wheel',e=>{
    if(!seat||motion||api.paused()||!e.deltaY)return;
    const id=aim();if(id!=='Tuning'&&id!=='Volume')return;
    act(id==='Tuning'?(e.deltaY<0?'Up':'Down'):(e.deltaY<0?'Louder':'Quieter'));
    e.preventDefault();
  },{passive:false});
  function keydown(e){
    if(!seat||api.paused())return false;
    if(['KeyJ','Tab'].includes(e.code))return false;
    const key=(e.shiftKey&&e.code==='KeyG'?'PrevRange':null)||actions.find(([id,k])=>'Key'+k===e.code)?.[0]||
      ({Enter:'Depart',Escape:deck?'Back':'Exit',KeyE:aim(),Space:'Engine',KeyT:'Cassette',
        Digit1:'Tape1',Digit2:'Tape2',Digit3:'Tape3',BracketLeft:'Down',BracketRight:'Up',
        Minus:'Quieter',Equal:'Louder',NumpadAdd:'Louder',NumpadSubtract:'Quieter'})[e.code];
    if(key&&(!e.repeat||['Louder','Quieter','Up','Down'].includes(key)))act(key);
    return true;
  }
  function update(dt,keys,joy){
    if(!ready)return;
    if(!l.alive||match.ended){if(seat){restore();rig.set('Seat',0);}return;}
    const active=seat&&!motion&&!api.paused();
    rig.set('Throttle',active&&(pedal==='Throttle'||keys.KeyW||keys.ArrowUp||joy.y<-.25)?1:0);
    rig.set('Brake',active&&(pedal==='Brake'||keys.KeyS||keys.ArrowDown||joy.y>.25)?1:0);
    rig.update(dt);
    mirrors.update(dt,!!seat&&!motion);
    if(!seat)return;
    const x=car.position.x,z=car.position.z;
    l.x=x-.409;l.z=z+.076;l.floorY=car.position.y-.006;l.y=1.097;l.flashOn=false;
    if(motion){
      motion.t+=dt;
      const into=motion.in;
      const t=clamp((motion.t-(into?0:.54))/.68,0,1);
      let f=t*t*(3-2*t);if(!into)f=1-f;
      const bend=Math.sin(Math.PI*f);
      l.x=seat.x+(l.x-seat.x)*f;
      l.z=seat.z+(l.z-seat.z)*f-(seat.z-z+.085)*bend*.5;
      l.y=seat.y+(l.y-seat.y)*f-.164*bend;
      l.yaw=seat.yaw+Math.atan2(Math.sin(-.20-seat.yaw),Math.cos(-.20-seat.yaw))*f;
      l.pitch=seat.pitch+(-.33-seat.pitch)*f;
      if(into&&t>.67)rig.set('Seat',1);
      if(t>=1){
        motion=null;rig.set('Door_FL',0);
        if(!into){restore();return;}
        l.yaw=-.20;
      }
    }else{
      l.yaw=clamp(l.yaw,-1.76,1.62);l.pitch=clamp(l.pitch,-1.42,.72);
      const a=manual||Number(!!(keys.KeyA||keys.ArrowLeft))-Number(!!(keys.KeyD||keys.ArrowRight))-joy.x;
      if(Math.abs(a)>.09){turn=clamp(turn+a*dt*2.35,-1,1);rig.set('Steering',turn);}
      if(keys.KeyC){turn=0;rig.set('Steering',0);}
    }
    row.hidden=!!motion||api.paused();
    for(const [k] of actions)if(!['Exit','Depart','Deck'].includes(k)){
      const down=String(k==='Shifter'?gear!==0:rig.get(k)>.5);
      if(buttons[k].getAttribute('aria-pressed')!==down)buttons[k].setAttribute('aria-pressed',down);
    }
  }
  function finish(){
    restore();hide();bank?.stopAll();
    if(!rig)return;
    for(const tag of ['FL','FR','RL','RR'])rig.set('Door_'+tag,0);
    rig.set('Headlights',1);rig.update(1.2);
    bank?.stopAll();
  }
  return {mount,update,aim,label,act,keydown,reset,finish,get seated(){return !!seat;},get ready(){return ready;},
    value:key=>rig?.get(key),isVehicle:o=>ready&&o===car};
}
