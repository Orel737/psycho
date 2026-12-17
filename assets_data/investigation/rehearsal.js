'use strict';
// Opt-in, loopback only. No network players, campaign writes or other encounters.
function createRehearsal(api){
  const {local:player,worldState:world,camera,$,showToast}=api;
  const names=['Рывок','Под кроватью','Сон','На кровати','За дверью','Потолок','Окно','Голос','Перед лицом'];
  const hints=[
    'Смотрите прямо на фигуру в коридоре.',
    'Дождитесь руки. Нажмите C и посмотрите под кровать.',
    'Глаза закроются на три секунды.',
    'Наведите взгляд на затылок.',
    'Следите за дверным косяком.',
    'Посмотрите вверх.',
    'Среднее окно над козырьком.',
    'Прислушайтесь к отголоску в комнате.',
    'Внезапное появление со звуком.'
  ];
  let started=false,chosen=0,pending=false;
  const log=[];
  const root=document.createElement('section');
  root.id='rehearsal';
  root.innerHTML='<small>ОСОБНЯК　 /　 ПРОВЕРКА СЦЕН</small><h2>Проявления</h2><p>Сцены с резким звуком. Прогресс не сохраняется.</p><nav></nav><output></output><a href="./">В обычную игру</a>';
  document.body.append(root);
  const status=root.querySelector('output');
  const buttons=names.map((label,i)=>{
    const b=document.createElement('button');b.textContent=(i+1)+'　'+label;
    b.onclick=()=>select(i);root.querySelector('nav').append(b);return b;
  });
  function select(i){
    if(!started){
      started=true;
      window.selectMap('mansion');$('btn-solo').click();$('case-accept').click();
      root.classList.add('live');$('lock-hint').style.display='none';
    }
    if(api.paused()||player.cctvOpen){report('Закройте открытое окно перед проверкой');return;}
    chosen=i;pending=true;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    status.textContent='Загрузка сцены…';
  }
  function report(text){
    log.push([Math.round(performance.now()),names[chosen],text]);
    if(log.length>32)log.shift();
    console.info('Проверка сцены',log.at(-1));status.textContent=text;
  }
  window.addEventListener('keydown',e=>{
    if(!started||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    const digit=e.code.match(/^(?:Digit|Numpad)([1-9])$/);
    if(!digit&&e.code!=='KeyR')return;
    e.preventDefault();e.stopImmediatePropagation();select(digit?+digit[1]-1:chosen);
  },true);
  function move(x,y,z,yaw,pitch){
    Object.assign(player,{x,z,floorY:y,y:y+1.65,yaw,pitch,crouch:false,flashOn:false,camShake:0});
    camera.position.set(x,player.y,z);camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld();
  }
  function run({actor,stage,bedspots,bedData,spawn,interrupt,doorPeek,windowWatch,pathClear}){
    if(!pending||!actor||!stage.props||api.paused()||document.hidden)return;
    if((chosen===2&&!api.kit.ready('sleep'))||(chosen===7&&!api.kit.ready('warning')))return;
    pending=false;interrupt();api.kit.stopVoice();stage.props.root.visible=false;
    world.breaker.on=true;
    world.roomLights.forEach(r=>r.on=true);
    const bed=bedspots[0],v=(...a)=>new THREE.Vector3(...a),p=v(bed.x,3.25,bed.z),data=bedData(bed);
    if(chosen===0){
      move(-1.66,0,-1.76,0,-.02);
      const start=v(-1.66,0,-4.96);
      if(!pathClear(start)){report('Проход перекрыт. Освободите коридор и нажмите R.');return;}
      spawn('stand',start,12,{forceRush:true});
    }else if(chosen===1){
      move(5.48,3.25,-2.55,-Math.PI/2,-.58);spawn('bed',p,32,data);
    }else if(chosen===2){
      move(5.95,3.25,-2.55,-Math.PI/2,-.6);
      spawn('sleep',p,5.48,{...data,eye:camera.position.clone(),pitch:player.pitch,from:player.yaw});
    }else if(chosen===3){
      move(5.23,3.25,-2.51,-Math.PI/2,-.18);
      spawn('seated',p,12,{...data,yaw:data.yaw+Math.PI+.56});
    }else if(chosen===4){
      move(-.28,0,-2.17,1.57,-.13);
      const door=world.doors[2];door.locked=false;door.open=true;door.angle=door.targetAngle=1.45;
      door.pivot.rotation.y=door.angle*door.swing;door.collider.active=false;
      if(!doorPeek()){report('Проём не виден. Нажмите R для повтора.');return;}
    }else if(chosen===5){
      move(-1.62,3.25,-2.04,0,.24);
      spawn('ceiling',v(-1.62,3.25,-4.76),9,{escape:v(0,0,-1)});
    }else if(chosen===6){
      move(0,0,7.94,0,.34);
      if(!windowWatch()){report('Верхнее окно недоступно');return;}
    }else if(chosen===8){
      move(-1.66,0,-1.76,0,-.02);
      api.kit.duck(.14);spawn('face',v(-1.66,0,-2.36),1.28,{strike:.62});
    }else{
      move(-1.66,0,-1.76,0,-.05);
      api.kit.voice('warning',v(-1.16,1.53,-2.33));
    }
    report(hints[chosen]+'　 R — повтор');
  }
  return {run,log};
}
