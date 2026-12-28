'use strict';
// Shared contract data travels with the host's matchStart, personal rewards stay on this device.
function createFieldOffice(api) {
  const { $, local, match, net, worldState:w, audio, ghostTypes, tools, showToast, emitAction,
    broadcastWorldEvent, getRoomAt, getActiveSlot, scene, camera, renderer, isSegmentBlocked } = api;
  const root = 'assets_data/investigation/';
  const html=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const stories = [
    ['Дом без часов','17 ноября 1996','Соседи слышат плач на втором этаже. В день исчезновения хозяйки все часы в доме остановились в 03:17.','Я сняла батарейки ещё вчера. Сейчас часы снова пробили три.','На обороте снимка время 03:18. У окна стоит та, кого мы ищем.','Если услышишь четвёртый удар, не смотри на лестницу.'],
    ['Обратное течение','4 апреля 1987','Из пустого дома неделю течёт вода. Сантехник поднялся в ванную и больше не вышел.','Перекрыл воду на улице. Трубы всё равно гудят. Кто-то стучит изнутри.','В отражении виден человек в рабочей куртке. На полу сухо.','Я нашёл источник. Это не трубы. Это кто-то дышит.'],
    ['Вторая смена','8 февраля 1992','Ночная сиделка заметила, что в зеркале за её спиной кто-то ведёт те же записи.','Я нарочно ошиблась в дате. Та, в стекле, исправила меня.','На снимке две одинаковые фигуры. Только одна отбрасывает тень.','Это я здесь заперта. Не выпускай её.'],
    ['Колыбельная','22 августа 1974','После отъезда семьи в детской каждую ночь загорается свет. В доме остался только смотритель.','Поставил кресло к двери. Утром оно опять стояло у кровати.','Пустое покрывало продавлено посередине, словно на нём кто-то сидит.','Я думал, это ребёнок плачет. А оно просто училось.'],
    ['Место за столом','9 мая 1981','Арендаторы всегда накрывали стол на одного лишнего гостя. Последней из дома ушла повариха.','Пятый стул я унесла на чердак. Теперь он сам спускается к ужину.','На спинке стула тёмный отпечаток. На стекле окна такой же.','Только не садись на свободное место. Оно занято.'],
    ['Последняя опись','13 декабря 2003','Архивист описывал имущество пропавшей семьи. В последнем отчёте он нашёл собственное имя.','В каждом ящике одна и та же фотография. На каждой я на шаг ближе к двери.','На краю кадра виден человек, который должен был держать камеру.','Если найдёшь мой пропуск, сравни номер с записью в архиве.']
  ];
  const tasks = {
    identify:['Определить тип призрака',150], photo:['Снять проявление ручной камерой',100],
    name:['Установить настоящее имя',80], cctv:['Поймать призрака на камере наблюдения',75],
    relic:['Найти личную вещь',60], hunt:['Пережить охоту в доме',100],
    banish:['Изгнать призрака',300], team:['Вернуть всю команду живой',150]
  };
  const shop = {
    emf:['Выносная антенна','Дальность обнаружения следов ЭМП +1 м за уровень.',165],
    thermometer:['Быстрый датчик','Время замера −0,35 с за уровень.',145],
    uv:['Усиленная оптика','Дальность УФ-луча +1,5 м за уровень.',155],
    cctv:['Комплект штативов','Дополнительная камера в комплекте за уровень.',190],
    camera:['Полевая камера','Своя камера в багажнике. Второй уровень увеличивает дальность снимка.',160],
    smudge:['Запас благовоний','Дополнительная упаковка в багажнике за уровень.',110]
  };
  const medals = [
    ['Первые показания','Установить личность', p=>p.names>0],
    ['По ту сторону','Сфотографировать призрака', p=>p.photos>0],
    ['Чистая работа','Изгнать три сущности', p=>p.exorcisms>=3],
    ['Архивариус','Опознать все девять типов', p=>p.seen.length===9],
    ['Без потерь','Вернуть команду после охоты', p=>p.rescues>0]
  ];
  const ranks=['Стажёр','Наблюдатель','Исследователь','Эксперт','Медиум','Хранитель'];
  const profile={cash:0,xp:0,runs:0,correct:0,names:0,photos:0,exorcisms:0,survived:0,rescues:0,earned:0,seen:[],medals:[],rare:[],gear:{},paid:[]};
  const storeKey='ghost.career.v1';
  try { Object.assign(profile, JSON.parse(localStorage.getItem(storeKey)||'{}')); } catch {}
  const level=()=>1+Math.floor(profile.xp/350);
  const rank=()=>ranks[Math.min(ranks.length-1,Math.floor((level()-1)/3))];
  function save(){
    try { if(!api.rehearsal)localStorage.setItem(storeKey, JSON.stringify(profile)); }
    catch { showToast('Профиль доступен только до закрытия игры',true); }
    $('career-summary').textContent=rank()+'  ·  Ур. '+level()+'  /  $'+profile.cash;
  }
  function icon(id){
    return tools[id] ? '<img class="kit-icon" src="'+root+id+'.webp" alt="">' : '';
  }
  function gear(id){return active ? profile.gear[id]||0 : 0;}
  let active=false, offer=null, data=null, story=null, page='case', captured='', pendingPhoto=false;
  const checks={}, found=new Set(), objects=new Map(), examine=[], devices=[];
  let showed=false, wasHunted=false, timer=0, ice=false;
  const pack=()=>({survey:api.expedition.pack(),returned:!!match.returned,deaths:match.deaths||0,found:[...found],checks:{name:!!checks.name,relic:!!checks.relic,cctv:!!checks.cctv,photo:!!checks.photo},devices:devices.map(d=>!!d.open)});
  function setOffer(o){
    offer=o;
    $('brief-teaser').textContent=o?'Дело № '+o.num+'   /   '+stories[o.story][0]:'';
    $('brief-teaser').classList.toggle('hidden',!o);
  }
  function prepare(multi=false){
    if(!api.mansion()){setOffer(null);return null;}
    if(offer && offer.multi===multi)return offer;
    const pool=['photo','name','cctv','hunt'];
    const jobs=['identify','banish','relic'];
    if(multi)jobs.push('team');
    while(jobs.length<(multi?6:5))jobs.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    setOffer({multi,uid:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),
      num:String(100+Math.floor(Math.random()*9900)).padStart(4,'0'),
      story:Math.floor(Math.random()*stories.length),jobs,rare:Math.random()<.12});
    return offer;
  }
  const shot=i=>'<figure class="case-shot"><img src="'+root+'case'+i+'.webp" alt="Снимок из дела"><figcaption>Архив · '+stories[i][1]+'</figcaption></figure>';
  function objectives(o, progress={}){
    return o.jobs.map(k=>'<div class="job '+(progress[k]?'done':'')+'"><span>'+(progress[k]?'✓ ':'')+tasks[k][0]+'</span><b>$'+tasks[k][1]+'</b></div>').join('');
  }
  function briefing(o){
    const s=stories[o.story];
    return '<small>Дело № '+html(o.num)+' · '+s[1]+'</small><h2>'+s[0]+'</h2><p>'+s[2]+'</p>';
  }
  function openOffice(tab){
    const panel=$('office');
    panel.classList.remove('hidden');
    const content=$('office-content');
    const brief=tab==='brief';
    $('office-tabs').classList.toggle('hidden',brief);
    $('office-account').textContent=brief?'Особняк Теней':rank()+'   /   Уровень '+level()+'   /   $'+profile.cash;
    for(const b of panel.querySelectorAll('[data-ledger]')) b.classList.toggle('active',b.dataset.ledger===tab);
    if(brief){
      const o=offer;
      content.innerHTML='<div class="case-columns"><div>'+shot(o.story)+briefing(o)+'</div><div><h3>Условия контракта</h3>'+objectives(o)+
        '<p>Начните с ключа на столике в прихожей и удостоверения в гостиной. Сопоставьте документы в кабинете или возьмите металлоискатель в багажнике и найдите ячейку в мастерской. Для выплаты вернитесь живыми с верной версией или изгоните призрака.</p>'+
        '<button id="case-accept" class="action-solid">'+(o.multi?'К команде':'Взять дело')+'</button></div></div>';
      if(!o.multi&&!api.rehearsal&&api.expedition.ride==='car'&&api.mansion()){
        const drive=document.createElement('button');
        drive.id='case-drive';drive.className='action-solid';drive.textContent='За рулём Impala';
        $('case-accept').before(drive);
        $('case-accept').textContent='Сразу у дома';
        $('case-accept').classList.remove('action-solid');
        drive.onclick=()=>{panel.classList.add('hidden');api.impala.chooseDrive(true);startSolo();};
      }
      $('case-accept').onclick=()=>{panel.classList.add('hidden');api.impala.chooseDrive(false);if(!o.multi)startSolo();};
    }else if(tab==='shop'){
      content.innerHTML='<h2>Снаряжение</h2><p>Покупки действуют во всех следующих выездах. Базовые приборы выдаются бесплатно.</p><div class="ledger-grid">'+Object.entries(shop).map(([id,[title,desc,cost]])=>{
        const n=profile.gear[id]||0, price=cost*(n+1);
        return '<article>'+icon(id)+'<h3>'+title+'</h3><small>'+tools[id].name+' · '+n+' / 2</small><p>'+desc+'</p><button data-buy="'+id+'" '+(n>=2||profile.cash<price?'disabled':'')+'>'+(n===2?'Улучшено':(n?'Улучшить':'Купить')+' · $'+price)+'</button></article>';
      }).join('')+'</div>';
      for(const b of content.querySelectorAll('[data-buy]'))b.onclick=()=>{
        const id=b.dataset.buy,n=profile.gear[id]||0,cost=shop[id][2]*(n+1);
        if(n>=2||profile.cash<cost)return;
        profile.gear[id]=n+1;profile.cash-=cost;save();openOffice('shop');
      };
    }else if(tab==='collection'){
      content.innerHTML='<h2>Каталог сущностей · '+profile.seen.length+' / 9</h2><div class="ledger-grid">'+ghostTypes.map((g,i)=>{
        const known=profile.seen.includes(g.id);
        return '<article class="'+(known?'':'sealed')+'"><small>Объект 0'+(i+1)+'</small><h3>'+(known?g.name:'Не опознан')+'</h3><p>'+(known?g.desc:'Определите тип и завершите расследование.')+'</p></article>';
      }).join('')+'</div>';
    }else{
      const stats=[['Выезды',profile.runs],['Выжил',profile.survived],['Опознаны',profile.correct],['Изгнаны',profile.exorcisms],['Снимки',profile.photos],['Доход','$'+profile.earned]];
      content.innerHTML='<h2>Личное дело</h2><progress max="350" value="'+profile.xp%350+'"></progress><small>'+profile.xp%350+' / 350 опыта до следующего уровня</small><div class="ledger-stats">'+stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div><h3>Знаки отличия</h3>'+medals.map(([title,desc],i)=>'<div class="job '+(profile.medals.includes(i)?'done':'')+'"><span>'+title+'</span><small>'+desc+'</small></div>').join('')+'<h3>Редкие награды · '+profile.rare.length+' / 6</h3><p>'+(profile.rare.map(i=>'Негатив «'+stories[i][0]+'»').join(' · ')||'За полное раскрытие дела можно получить редкий негатив из архива.')+'</p><div class="ledger-grid">'+profile.rare.map(shot).join('')+'</div>';
    }
    content.scrollTop=0;
  }
  function startSolo(){
    audio.init();net.cleanup();net.isSolo=net.isHost=true;net.myId='solo';
    net.myName=$('player-name').value.trim()||api.defaultUser;
    net.peersMeta.set('solo',{id:'solo',name:net.myName,isHost:true});
    api.hostStartMatch();
  }
  function closeOffice(){$('office').classList.add('hidden');}
  function init(){
    save();
    $('career-summary').onclick=()=>openOffice('profile');
    $('office-close').onclick=closeOffice;
    $('brief-teaser').onclick=()=>{if(offer)openOffice('brief');};
    for(const b of document.querySelectorAll('[data-ledger]')) b.onclick=()=>openOffice(b.dataset.ledger);
    $('btn-solo').onclick=()=>{ if(prepare())openOffice('brief');else startSolo(); };
    for(const b of document.querySelectorAll('[data-leaf]'))b.onclick=()=>{page=b.dataset.leaf;api.renderJournal();};
    $('case-note').oninput=e=>{if(data)api.preferences.set('note',JSON.stringify([data.uid,e.target.value]));};
    $('case-photo').onclick=takePhoto;
    $('soul-call').onclick=()=>emitAction({t:'spiritCall'});
    $('revive').onclick=()=>emitAction({t:'returnHunter'});
    $('inspect-close').onclick=closeInspect;
    $('inspect-take').onclick=take;
    $('inspect-turn').oninput=e=>{turn=e.target.valueAsNumber*.0174533;};
    const zoom=$('inspect-zoom');
    zoom.oninput=()=>{eye.zoom=zoom.valueAsNumber/100;eye.updateProjectionMatrix();};
    $('inspect-move').onwheel=e=>{e.preventDefault();zoom.value=zoom.valueAsNumber-Math.sign(e.deltaY)*15;zoom.oninput();};
    $('inspect-move').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
    $('inspect-move').onpointermove=e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId)||!drag)return;
      turn+=(e.clientX-drag[0])*.018;tilt+=(e.clientY-drag[1])*.018;drag=[e.clientX,e.clientY];
    };
  }
  function journal(){
    $('journal-contract-sub').textContent=active?'Дело № '+data.num+'   /   '+identity():match.ghostName;
    $('journal-tabs').classList.toggle('hidden',!active);
    $('journal-case').classList.toggle('hidden',!active||page!=='case');
    $('journal-investigate').classList.toggle('hidden',active&&page!=='evidence');
    $('journal-help').classList.toggle('hidden',!active||page!=='help');
    document.querySelectorAll('[data-leaf]').forEach(b=>b.classList.toggle('active',b.dataset.leaf===page));
    if(!active)return;
    $('case-history').innerHTML=briefing(data)+(captured?'<figure class="case-shot"><img src="'+captured+'" alt="Снимок проявления"><figcaption>Снимок с полевой камеры</figcaption></figure>':shot(data.story))+
       api.expedition.journal()+'<h3>Находки</h3>'+[...objects.entries()].map(([id,o])=>'<p class="journal-find '+(found.has(id)?'ink':'')+'">'+(found.has(id)?o.title+' — '+o.text:o.hint)+'</p>').join('');
    $('case-tasks').innerHTML=objectives(data,checks)+'<p class="ink">'+(checks.name?html(identity())+' · имя подтверждено':'Сверить пропуск с дневником в кабинете или найти медальон за домом.')+'</p>';
    let note=[];try{note=JSON.parse(api.preferences.get('note')||'[]')||[];}catch{}
    $('case-note').value=note[0]===data.uid?note[1]:'';
  }
  function identity(){return !active||checks.name?match.ghostName:'Личность не установлена';}
  function update(){
    $('hud-ghost-info').textContent=identity();
    api.buildQuickPhraseButtons();
    if(!$('journal-modal').classList.contains('hidden'))journal();
  }
  function begin(cfg){
    active=api.mansion();found.clear();objects.clear();examine.length=devices.length=0;
    Object.keys(checks).forEach(k=>delete checks[k]);
    page='case';captured='';showed=wasHunted=pendingPhoto=false;timer=0;ice=false;
    if(!active)return;
    data=cfg.caseFile||prepare(!net.isSolo);story=stories[data.story];
    local.thermoScanDuration=1.45-.35*gear('thermometer');
    local.belt.find(s=>s.toolId==='cctv').charges+=gear('cctv');
    w.vanSupply.smudge+=gear('smudge');
    if(gear('camera'))w.vanSupply.camera++;
    const initial=String(match.ghostName).replace(/[^А-ЯЁA-Z]/gi,'').slice(0,1)+'.';
    const add=(id,title,hint,text,obj)=>{
      if(!obj)return;
      Object.assign(obj.userData,{interactType:'clueProp',clueId:id,title,bonus:0});
      objects.set(id,{title,hint,text,obj});
    };
    const existing=id=>w.glbProps.find(g=>g.userData.clueId===id);
    const at=key=>w.glbProps.find(g=>g.userData.asset===key);
    const serial=String(data.num).replace(/\D/g,'').slice(-3);
    add('mansion_key','Ключ с биркой','Прихожая · столик у входа','Кабинет. На кольце выбито «'+serial+'».',existing('mansion_key'));
    add('living_id','Удостоверение','Гостиная · журнальный столик','№ '+serial+' · '+initial+' Остальная часть имени затёрта.',existing('living_id'));
    add('study_diary','Личный дневник','Кабинет · дневник под замком','Запись № '+serial+'. «'+story[3]+'»',at('closedLeatherJournal'));
    add('van_id','Карточка вызова','Багажник · документы',story[2],api.cargo.card);
    add('study_pistol','Личная вещь','Кабинет · наследство семьи','На рукояти инициалы владельца.',existing('study_pistol'));
    add('record','Плёнка из столовой','Столовая · старый приёмник',story[5],at('weatheredSovietRadio'));
    for(const radio of w.glbProps.filter(g=>g.userData.asset==='weatheredSovietRadio')){
      if(radio===objects.get('record')?.obj)continue;
      radio.userData.interactType='radio';examine.push(radio);
    }
    const letter=['«Больше не заводи часы. Слышишь бой — закрой дверь».','«Под мойкой сухо. Это течёт со второго этажа».','«Она пишет левой рукой. Я всегда писала правой».','«Смотритель, прошу, не открывайте детскую после заката».','«Я накрыла на четверых. Почему на столе пять приборов?»','«В описи нет ни зеркала, ни окна в кабинете».'][data.story];
    const paper=(x,y,z,picture)=>{
      const obj=new THREE.Mesh(new THREE.BoxGeometry(.24,.008,.17),new THREE.MeshStandardMaterial({color:0xbcae8e}));
      obj.position.set(x,y+.006,z);obj.rotation.y=.19;scene.add(obj);
      const tex=picture?new THREE.TextureLoader().load(root+'case'+data.story+'.webp'):api.makeCanvasTex(512,360,ctx=>{
        ctx.fillStyle='#beaf8b';ctx.fillRect(0,0,512,360);ctx.font='27px Caveat,serif';ctx.fillStyle='#322922';ctx.fillText(story[1],30,50);
        const lines=letter.match(/.{1,28}(?:\s|$)/g)||[];lines.forEach((line,i)=>ctx.fillText(line,25,100+i*37));
      });
      const face=new THREE.Mesh(new THREE.PlaneGeometry(.218,.144),new THREE.MeshBasicMaterial({map:tex,color:picture?0xbebcb2:0x868078}));
      face.rotation.x=-Math.PI/2;face.position.y=.0045;obj.add(face);return obj;
    };
    add('photo_old','Фотография','Спальня · у кровати',story[4],paper(-8.318,3.84,-3.998,true));
    add('letter','Письмо','Кухня · рабочий стол',letter,paper(-5.72,.902,-11.08,false));
    for(const d of w.drawers)register(d);
    for(const p of w.props){
      if(p.pos.z>0)continue;
      p.mesh.userData.interactType='inspect';examine.push(p.mesh);
    }
  }
  function register(d){
    d.obj.userData.interactType='drawer';d.obj.userData.index=devices.length;
    d.open=false;d.rest=d.obj.position.clone();d.frac=0;devices.push(d);examine.push(d.obj);
  }

  // The inspection camera renders a clone. The original stays in the room until host confirmation.
  let viewing=null, preview=null, turn=0, tilt=0, drag=null, reach=0;
  const display=new THREE.Scene(), eye=new THREE.PerspectiveCamera(36,1,.01,10), stand=new THREE.Group();
  const key=new THREE.DirectionalLight(0xffead1,2.1);
  key.position.set(2,3,1);eye.position.z=2.25;
  display.add(stand,key,new THREE.HemisphereLight(0xdceaff,0x655645,1.4));
  function inspect(obj,id){
    if(!obj)return;
    if(id==='study_diary'&&!found.has('mansion_key'))return showToast('Замок с биркой. Нужен ключ из прихожей.');
    if(document.pointerLockElement)document.exitPointerLock();
    viewing=id||'prop';turn=tilt=0;stand.clear();
    const copy=obj.clone();copy.position.set(0,0,0);copy.rotation.y=0;
    const box=new THREE.Box3().setFromObject(copy),size=box.getSize(new THREE.Vector3()).length();
    if(size>0){copy.position.sub(box.getCenter(new THREE.Vector3()));stand.scale.setScalar(1.23/size);}
    stand.add(copy);tilt=['photo_old','letter'].includes(id)?1.42:.65;
    const item=objects.get(id);
    $('inspect-title').textContent=item?.title||'Осмотр предмета';
    $('inspect-text').textContent=item?.text||'Поверните предмет, проведя по нему пальцем или мышью.';
    $('inspect-take').classList.toggle('hidden',!item||found.has(id));
    $('inspect-turn').value=0;$('inspect-zoom').value=100;$('inspect-zoom').oninput();
    $('inspect-modal').classList.remove('hidden');
    if(id==='record')api.kit.radio(data.story,story[5],obj.getWorldPosition(new THREE.Vector3()));
    if(!preview){
      preview=new THREE.WebGLRenderer({canvas:$('inspect-move'),antialias:true,alpha:true});
      preview.outputEncoding=THREE.sRGBEncoding;preview.setSize(420,420,false);
    }
  }
  function closeInspect(){viewing=null;stand.clear();$('inspect-modal').classList.add('hidden');}
  function take(){const id=viewing;closeInspect();if(objects.has(id))emitAction({t:'archive',id});}
  function interact(u){
    if(!active)return false;
    if(u.interactType==='radio'||(u.clueId==='record'&&found.has('record'))){
      api.kit.radio(undefined,undefined,u._hitObj.getWorldPosition(new THREE.Vector3()));
    }else if(u.interactType==='drawer'){
      emitAction({t:'cabinet',index:u.index});
    }else if(u.interactType==='inspect'||objects.has(u.clueId)){
      inspect(u._hitObj,u.clueId);
    }else return false;
    reach=.55;return true;
  }
  function sync(s){
    if(!s||!active)return;
    match.returned=!!s.returned;match.deaths=s.deaths||0;let changed=api.expedition.sync(s.survey);
    for(const id of s.found||[]){
      if(!objects.has(id)||found.has(id))continue;
      found.add(id);changed=true;
      if(!['record','study_diary'].includes(id))objects.get(id).obj.visible=false;
      else objects.get(id).obj.userData.archived=true;
      if(viewing===id)closeInspect();
    }
    for(const k of Object.keys(s.checks||{}))if(tasks[k]&&s.checks[k]&&!checks[k]){
      changed=true;checks[k]=true;
      if(data.jobs.includes(k))showToast(tasks[k][0]+'  ✓  $'+tasks[k][1]);
    }
    devices.forEach((d,i)=>{if(s.devices?.[i]!==undefined)d.open=s.devices[i];});
    if(changed)update();
  }
  const sendState=s=>broadcastWorldEvent({t:'caseSync',state:s});
  function mark(id){
    if(active&&!checks[id]){const s=pack();s.checks[id]=true;sendState(s);}
  }
  function host(sender,p){
    if(!active||!match.started||match.ended)return;
    const player=match.players.get(sender);
    if(!player)return;
    const near=(obj,dist=3.45,inVan=false)=>obj&&Math.hypot(player.x-obj.x,player.z-obj.z,player.y+1-obj.y)<dist&&
      (inVan?getRoomAt(player.x,player.z,player.y).id==='van':!isSegmentBlocked(player.x,player.z,obj.x,obj.z,'sight',player.y));
    if(p.t==='spiritCall'&&!player.alive){
      if(!ice||Date.now()-ice>22000){
        ice=Date.now();
        const closest=w.props.find(o=>near(o.pos,2));
        broadcastWorldEvent({t:'soulWhisper',index:w.props.indexOf(closest),room:getRoomAt(player.x,player.z,player.y).name});
      }
      return;
    }
    if(!player.alive)return;
    if(p.t==='survey'){
      const next=pack();
      if(api.expedition.advance(p.action,player,next))sendState(next);
    }else if(p.t==='archive'){
      const item=objects.get(p.id);
      if(!item||!near(item.obj.position,3.45,p.id==='van_id')||found.has(p.id)||(p.id==='study_diary'&&!found.has('mansion_key')))return;
      const s=pack();s.found.push(p.id);
      if(['photo_old','study_pistol'].includes(p.id))s.checks.relic=true;
      if(s.found.includes('living_id')&&s.found.includes('study_diary'))s.checks.name=true;
      sendState(s);
    }else if(p.t==='cabinet'){
      const d=devices[p.index];if(!d||!near(d.obj.position))return;
      const s=pack();s.devices[p.index]=!d.open;sendState(s);
    }else if(p.t==='capture'&&match.ghostVisible){
      const lens=p.fromCam?w.placedCameras.find(c=>c.id===p.fromCam&&!c.broken):player;
      if(!lens||(!p.fromCam&&player.toolId!=='camera')||Math.abs((lens.y||0)-match.ghostPos.y)>1.5)return;
      const dx=match.ghostPos.x-lens.x,dz=match.ghostPos.z-lens.z,dist=Math.hypot(dx,dz);
      const yaw=p.fromCam?lens.baseYaw+(lens.panOffset||0):player.yaw;
      if(dist>15||(-dx*Math.sin(yaw)-dz*Math.cos(yaw))<dist*.55||isSegmentBlocked(lens.x,lens.z,match.ghostPos.x,match.ghostPos.z,'sight',lens.y||0))return;
      mark(p.fromCam?'cctv':'photo');
    }else if(p.t==='returnHunter'){
      const dead=[...match.players].find(([id,s])=>!s.alive&&net.peersMeta.has(id));
      const candle=w.candles.find(c=>c.lit&&near(c.pos,2.6));
      if(!dead||match.huntActive||!checks.name||!candle||match.returned){
        broadcastWorldEvent({t:'exorcismFailed',callerId:sender,reason:'Нужно установить имя, зажечь свечу и подойти к ней вне охоты. Один обряд за дело.'});return;
      }
      match.returned=true;
      broadcastWorldEvent({t:'candleUpdate',candleId:candle.id,lit:false});
      broadcastWorldEvent({t:'revived',id:dead[0]});
    }
  }
  function event(ev){
    if(!active)return;
    if(ev.t==='caseSync')sync(ev.state);
    if(ev.t==='huntAlert'){
      if(ev.active)wasHunted=!!getRoomAt(local.x,local.z).inside&&local.alive;
      else if(wasHunted&&local.alive)checks.hunt=true;
    }
    if(ev.t==='ghostBanished'&&wasHunted&&local.alive)checks.hunt=true;
    if(ev.t==='playerKilled'){
      const state=match.players.get(ev.playerId);if(state)state.alive=false;
      match.deaths=(match.deaths||0)+1;
      if(net.myId===ev.playerId){api.cargo.close();closeInspect();$('phrase-drawer').classList.add('hidden');$('journal-modal').classList.add('hidden');$('van-modal').classList.add('hidden');wasHunted=false;}
    }
    if(ev.t==='revived'){
      const state=match.players.get(ev.id);if(state)Object.assign(state,{x:5.65,y:0,z:13.63,alive:true,sanity:45});
      match.returned=true;
      if(ev.id===net.myId){
        local.alive=true;local.sanity=45;local.x=5.65;local.z=13.63;local.floorY=0;local.y=1.65;local.crouch=false;
        local.deathCamTimer=0;api.scares.reset();api.rebuildViewmodel();
      }
      showToast('Свеча погасла. Охотник вернулся к машине.');
    }
    if(ev.t==='soulWhisper'){
      const prop=w.props[ev.index];if(prop){prop.hoverTimer=.8;prop.pendingVel=new THREE.Vector3(.15,.05,.15);}
      if(getActiveSlot()?.toolId==='spiritBox'&&getActiveSlot().active&&local.alive){
        audio.radioSquawk();api.speak(ev.room,.65);showToast('Голос из-за грани · '+ev.room);
      }else if(!local.alive)showToast('Сигнал отправлен. Следующий через 22 с.');
    }
  }
  function visible(cam,range){
    if(!match.ghostVisible||match.banished||!w.ghostEntity?.root.visible||Math.abs(cam.position.y-1.4-match.ghostPos.y)>1.75)return false;
    const pos=match.ghostPos.clone();pos.y+=match.ghostCrawlMode==='ceiling'?2.28:1.25;
    if(cam.position.distanceTo(pos)>range||isSegmentBlocked(cam.position.x,cam.position.z,pos.x,pos.z,'sight',match.ghostPos.y))return false;
    cam.updateMatrixWorld();pos.project(cam);
    return pos.z<1&&pos.z>0&&Math.abs(pos.x)<.93&&Math.abs(pos.y)<.94;
  }
  function takePhoto(){
    if(!active||!local.alive||local.cctvOpen||getActiveSlot()?.toolId!=='camera')return;
    if(!visible(camera,gear('camera')>=2?14:9)){showToast('В кадре нет проявления');return;}
    audio.click();pendingPhoto=true;
  }
  function afterRender(){
    if(!active||!pendingPhoto)return;
    pendingPhoto=false;
    if(!visible(camera,gear('camera')>=2?14:9))return;
    const c=document.createElement('canvas'),src=renderer.domElement;
    c.width=480;c.height=Math.round(480*src.height/src.width);
    c.getContext('2d').drawImage(src,0,0,c.width,c.height);
    captured=c.toDataURL('image/jpeg',.85);
    emitAction({t:'capture'});showToast('Снимок в журнале');
  }
  function tick(dt){
    if(!active||match.ended)return;
    const dead=!local.alive;
    document.body.classList.toggle('beyond',dead);
    $('soul-call').classList.toggle('hidden',!dead);
    $('revive').classList.toggle('hidden',dead||match.returned||![...match.players].some(([id,p])=>!p.alive&&net.peersMeta.has(id)));
    $('case-photo').classList.toggle('hidden',dead||local.cctvOpen||getActiveSlot()?.toolId!=='camera');
    if(viewing){stand.rotation.set(tilt,turn,0,'YXZ');preview.render(display,eye);}
    if(reach>0){
      reach=Math.max(0,reach-dt);const a=Math.sin(Math.PI*reach/.55);
      api.hands().position.z-=a*.14;api.hands().position.y+=a*.048;
    }
    for(const d of devices){
      d.frac+=((d.open?1:0)-d.frac)*Math.min(1,dt*8);
      if(d.hinge)d.obj.rotation.y=d.frac*d.hinge;
      else d.obj.position.copy(d.rest).addScaledVector(d.dir,d.frac*.27);
    }
  }
  function checkFeed(c,dt){
    if(!active||match.ended||!local.alive||checks.cctv||!api.realFeed()||c.broken)return;
    timer-=dt;
    if(timer<=0&&visible(w.cctvCam,14)){
      timer=.32;
      emitAction({t:'capture',fromCam:c.id});
    }
  }
  function payout(res){
    if(!active||showed)return;
    showed=true;closeInspect();document.body.classList.remove('beyond');
    if(profile.paid.includes(data.uid))return;
    const complete={...checks,identify:res.correct,banish:res.banished,team:res.allSafe};
    const wins=data.jobs.filter(k=>complete[k]);
    const pay=wins.reduce((v,k)=>v+tasks[k][1],0);
    const ok=res.anyAlive&&(res.correct||res.banished);
    const earnings=ok?pay:0, xp=ok?75+wins.length*40:0;
    const oldRank=rank(),fresh=[];
    profile.paid.push(data.uid);profile.paid=profile.paid.slice(-100);
    profile.runs++;profile.survived+=Number(local.alive);
    if(ok){
      profile.cash+=earnings;profile.earned+=earnings;profile.xp+=xp;
      profile.photos+=Number(!!checks.photo);profile.names+=Number(!!checks.name);
      profile.exorcisms+=Number(res.banished);profile.correct+=Number(res.correct);
      if(res.allSafe&&checks.hunt)profile.rescues++;
      if(res.correct&&!profile.seen.includes(match.ghostType.id))profile.seen.push(match.ghostType.id);
      medals.forEach(([title,,eligible],i)=>{
        if(eligible(profile)&&!profile.medals.includes(i)){profile.medals.push(i);fresh.push(title);}
      });
      if(res.banished&&res.correct&&(data.rare||wins.length===data.jobs.length)&&!profile.rare.includes(data.story)){
        profile.rare.push(data.story);fresh.push('Негатив «'+story[0]+'»');
      }
      if(rank()!==oldRank)fresh.push('Новое звание · '+rank());
    }
    save();
    try{localStorage.removeItem('ghost.menu.note');}catch{}
    $('debrief-title').textContent=ok?'Дело закрыто':res.anyAlive?'Версия не подтвердилась':'Группа погибла';
    $('debrief-sub').textContent='Дело № '+data.num+'   /   '+res.ghostName+'   /   '+res.ghostRoom;
    $('debrief-details').innerHTML='<h3>'+html(res.actualName)+'</h3><p>'+html(res.actualEvidences)+'</p>'+objectives(data,complete)+
       '<p>'+(local.alive?'Вы выжили':'Вы погибли')+' · '+(res.guessedName?'Версия группы — '+html(res.guessedName):'Без версии')+'</p><div class="report-pay">'+(ok?'+$'+earnings+'   /   +'+xp+' опыта':'Без выплаты')+'</div><p>'+fresh.join(' · ')+'</p>';
  }
  return {init,openOffice,closeOffice,prepare,setOffer,get offer(){return offer;},get active(){return active;},get checks(){return checks;},
    get viewing(){return !!viewing;},examine,devices,pack,sync,host,event,begin,tick,checkFeed,payout,icon,journal,identity,gear,takePhoto,afterRender,interact,
    closeInspect,reach(){reach=.55;}, get profile(){return profile;}};
}
