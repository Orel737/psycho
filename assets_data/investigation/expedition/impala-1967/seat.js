'use strict';
// Driver's seat and optional solo approach to the mansion.
function createImpala(api) {
  const {camera,local:l,match,audio,showToast:toast,clamp}=api;
  const v=(...p)=>new THREE.Vector3(...p);
  const url='assets_data/investigation/expedition/impala-1967/';
  let rig,car,bank,group,token,seat=null,motion=null,turn=0,manual=0,ready=false;
  let mirrors,finishMaterials,deck=false,gain=.65,freq=100.7,tape=0;
  let gear=0, pedal=null;
  let wantsDrive=false,travelling=false,trip=null,grip=null,engine=false;
  let makeTrip=null;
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
  const dash=document.createElement('section');
  dash.id='drive-hud';dash.hidden=true;
  dash.innerHTML='<div class="route-guide"><b class="route-cue">Загрузка дороги…</b><span class="distance"></span></div>'+
    '<div class="instrument"><span class="gear">D</span><b class="speed">0</b> км/ч</div>'+
    '<div class="drive-keys"><button data-drive="assist" aria-pressed="true">H · Помощь рулю</button>'+
    '<button data-drive="Shifter">G · Режим</button><button data-drive="Headlights">F · Фары</button>'+
    '<button data-drive="Radio">R · FM</button><button data-drive="Camera" aria-pressed="false">B · Камера</button></div>'+
    '<div class="drive-hint">W · Газ　 S · Тормоз　 A D · Руль　 C · Задний ход</div>'+
    '<button class="drive-skip" data-drive="skip">К дому　↵</button>'+
    '<div class="drive-touch"><button data-drive="Left">◀</button><button data-drive="Right">▶</button>'+
    '<button data-drive="Brake">Тормоз</button><button data-drive="Throttle">Газ</button></div>';
  document.body.appendChild(dash);
  const assist=dash.querySelector('[data-drive="assist"]');
  const speedGear=dash.querySelector('.gear');
  function setGear(n){
    gear=n;speedGear.textContent=ranges[n];
    buttons.Shifter.lastChild.textContent='Режим '+ranges[gear];
    rig.set('Shifter',gear/5);
  }
  function driveAction(key){
    if(key==='skip'){endDrive();return;}
    if(!trip||trip.cut>=0)return;
    if(key==='Camera'){dash.querySelector('[data-drive=Camera]').setAttribute('aria-pressed',String(trip.toggleCamera()));return;}
    if(key==='assist'){trip.toggleAssist();return;}
    if(key==='Shifter'||key==='Reverse'||key==='PrevRange'){
      if(Math.abs(trip.state.speed)>.4){toast('Сначала остановитесь');return;}
      setGear(key==='Reverse'?(gear===1?3:1):(gear+(key==='PrevRange'?5:1))%6);
    }else if(key==='Engine'){
      if(Math.abs(trip.state.speed)<.4){engine=!engine;rig.set('Engine',+engine);}
    }else if(['Radio','Headlights','Dome','Glass_FL','Cassette'].includes(key)){
      if(key==='Cassette'){
        tape=tape?0:1;if(tape)rig.set('Radio',1);rig.selectTape(tape);panel(false);
      }else{
        rig.toggle(key);
      }
    }
  }
  for(const b of dash.querySelectorAll('button')){
    const k=b.dataset.drive;
    b.onpointerdown=e=>{
      e.preventDefault();e.stopPropagation();b.setPointerCapture(e.pointerId);
      if(k==='Left'||k==='Right')manual=k==='Left'?1:-1;
      else if(k==='Brake'||k==='Throttle')pedal=k;
      else driveAction(k);
    };
    b.onlostpointercapture=()=>{if(k===pedal)pedal=null;if(k==='Left'||k==='Right')manual=0;};
    b.onclick=e=>{if(!e.detail)driveAction(k);};
  }
  function closeRoad(){
    trip?.dispose();trip=null;travelling=false;dash.hidden=true;
    document.body.classList.remove('impala-driving','impala-loading','impala-shot');
    manual=0;pedal=null;
  }
  function endDrive(){
    if(!travelling)return;
    const parked=!!trip;
    closeRoad();
    if(!parked)return;
    rig.set('Steering',0);rig.set('Throttle',0);rig.set('Brake',0);
    rig.set('Engine',0);setGear(0);rig.update(1);
    // Restore a walkable exit location rather than the highway start.
    seat={x:car.position.x-2.03,y:1.65,z:car.position.z-.39,yaw:1.25,
      pitch:-.12,flashOn:false,crouch:false,floorY:0};
    motion=null;l.yaw=-.2;l.pitch=-.22;
    Object.assign(l,{x:car.position.x-.409,y:1.097,z:car.position.z+.076});
    camera.position.set(l.x,l.y,l.z);camera.rotation.set(l.pitch,l.yaw,0,'YXZ');
    document.body.classList.add('impala-seated');row.hidden=false;
    toast('X — выйти · Снаряжение в багажнике');
  }
  function driveFrame(dt,keys,joy){
    if(!ready||!makeTrip)return false;
    if(!trip){
      if(api.hands())api.hands().visible=false;
      l.flashOn=false;l.yaw=0;l.pitch=0;
      trip=makeTrip(THREE,api,car,group,rig,dash);
      setGear(3);engine=true;
      document.body.classList.remove('impala-loading');
    }
    const gas=+(pedal==='Throttle'||!!(keys.KeyW||keys.ArrowUp)||joy.y<-.25);
    const brake=+(pedal==='Brake'||!!(keys.KeyS||keys.ArrowDown||keys.Space)||joy.y>.25);
    const axis=manual||Number(!!(keys.KeyA||keys.ArrowLeft))-Number(!!(keys.KeyD||keys.ArrowRight))-joy.x;
    const done=trip.frame(dt,gas,brake,axis,gear,engine);
    const beam=dash.querySelector('[data-drive=Headlights]');
    const on=String(rig.get('Headlights')>.5);
    if(beam.getAttribute('aria-pressed')!==on)beam.setAttribute('aria-pressed',on);
    finishMaterials?.update?.(dt,Math.abs(trip.state.speed),trip.lamp);
    grip?.update(dt,trip.showHands??(trip.cut<0),rig.get('Steering'));
    mirrors.update(dt,trip.inCabin??(trip.cut<0));
    audio.updateSpatialFrame(dt,performance.now());
    if(done)endDrive();
    return true;
  }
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
    closeRoad();makeTrip=null;grip?.dispose();grip=null;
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
    travelling=wantsDrive&&(!api.rehearsal||new URLSearchParams(location.search).get('drive')==='1');wantsDrive=false;
    if(travelling){
      document.body.classList.add('impala-driving','impala-loading');
      dash.hidden=false;dash.classList.remove('moving');assist.setAttribute('aria-pressed','true');
      dash.querySelector('[data-drive=Camera]').setAttribute('aria-pressed','false');
      dash.querySelector('[data-drive=Camera]').textContent='B · Камера';
      dash.querySelector('.route-cue').textContent='Загрузка дороги…';
      dash.querySelector('.distance').textContent='';
      import('./drive.js?v=night15').then(m=>{if(token===pending)makeTrip=m.drive;})
        .catch(e=>{console.warn('Impala route',e);if(token===pending){closeRoad();toast('Дорога не загрузилась · старт у дома');}});
    }
    try{
      const [file,logic,sound,glass,look]=await Promise.all([
        new THREE.GLTFLoader().loadAsync(url+'Cinematic.glb?v=67j'),
        import('./rig.js?v=night13'),import('./audio/controller.js?v=67h'),import('./mirrors.js?v=67h'),import('./finish.js?v=night13')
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
      // #17 timeworn_textile.glb — flattened Hinsdale House topographic paper map resting on passenger seat
      new THREE.GLTFLoader().load('./assets_data/decor/timeworn_textile.glb', gltf => {
        if (token !== pending || !model.parent) return;
        const mapMesh = gltf.scene;
        mapMesh.name = 'Impala_HinsdaleMap';
        // Raycasted passenger seat cushion in Cinematic.glb local space: (-0.35, 0.504, +0.14)
        mapMesh.position.set(-0.34, 0.508, 0.14);
        mapMesh.rotation.set(-0.04, 0.24, 0.02);
        mapMesh.scale.setScalar(1.0);
        mapMesh.traverse(ch => {
          if (!ch.isMesh) return;
          ch.castShadow = false; ch.receiveShadow = true;
          if (ch.material) {
            ch.material = ch.material.clone();
            ch.material.side = THREE.DoubleSide;
            ch.material.emissiveMap = ch.material.map;
            ch.material.emissive.setHex(0x887c6a);
            ch.material.emissiveIntensity = 0.22;
          }
        });
        model.add(mapMesh);
      }, undefined, err => console.warn('Impala map load', err));
      vehicle.add(model);
      const bus={};
      for(const op of ['door','play','stopAll','position','setEngine','setRadio','setTape','setVolume','tune','rev']){
        bus[op]=(...args)=>bank?.[op](...args);
      }
      rig=logic.createImpalaRig(THREE,model,{audio:bus});
      mirrors=glass.createMirrors(THREE,api,model,rig);
      import('./grip.js?v=night11').then(m=>m.createGrip(THREE,model)).then(g=>{
        if(token!==pending){g.dispose();return;}
        grip=g;grip.update(0,!!seat||!!trip,0);
      }).catch(e=>console.warn('Driver grip',e));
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
    if(name==='Trunk')return 'Багажник · снаряжение';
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
    if(travelling)return null;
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
    if(key==='Trunk'){api.cargo.open();return;}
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
    if(travelling){
      if(!e.repeat)driveAction(({Enter:'skip',KeyH:'assist',KeyC:'Reverse',KeyB:'Camera',
        KeyG:e.shiftKey?'PrevRange':'Shifter',KeyF:'Headlights',KeyR:'Radio',KeyI:'Engine',
        KeyV:'Glass_FL',KeyL:'Dome',KeyT:'Cassette'})[e.code]);
      return true;
    }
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
    finishMaterials?.update?.(dt,0);
    grip?.update(dt,!!seat&&!motion,rig.get('Steering'));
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
    closeRoad();grip?.update(0,false,0);
    restore();hide();bank?.stopAll();
    if(!rig)return;
    for(const tag of ['FL','FR','RL','RR'])rig.set('Door_'+tag,0);
    rig.set('Headlights',1);rig.update(1.2);
    bank?.stopAll();
  }
  return {mount,update,aim,label,act,keydown,reset,finish,driveFrame,
    chooseDrive(on){wantsDrive=on;},get travelling(){return travelling;},
    get journey(){return trip;},get seated(){return !!seat||travelling;},get ready(){return ready;},
    cargoLid(open,floor=false){if(!rig||travelling||seat)return;rig.set('Trunk',+open);if(open)rig.set('FalseFloor',+floor);},
    value:key=>rig?.get(key),isVehicle:o=>ready&&o===car};
}
