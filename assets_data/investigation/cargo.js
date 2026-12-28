'use strict';
// The equipment stock and belt belong to the match. This view borrows the
// existing pickup meshes, so it never loads a second set of tool assets.
function createCargo(api,actions){
  const {scene,worldState:w,local:l,match,tools,$,impala,showToast:toast}=api;
  const ids=Object.keys(tools);
  const camera=new THREE.PerspectiveCamera(47,1,.025,48);
  const boot=new THREE.Vector3(),dir=new THREE.Vector3(),toward=new THREE.Vector3();
  const modal=document.createElement('section');
  modal.id='cargo';modal.hidden=true;
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','cargo-title');
  modal.innerHTML=`
    <div id="cargo-view" aria-label="Листайте снаряжение свайпом">
      <div class="cargo-guide"><span>←</span> Листать <span>→</span></div>
    </div>
    <div class="cargo-panel">
      <header><span id="cargo-title"></span><button id="cargo-close" aria-label="Закрыть багажник">✕</button></header>
      <section class="cargo-item" aria-live="polite">
        <div class="cargo-count"><span id="cargo-number"></span><span id="cargo-stock"></span></div>
        <div class="cargo-nav"><button id="cargo-prev" aria-label="Предыдущий предмет">‹</button>
          <strong id="cargo-name"></strong><button id="cargo-next" aria-label="Следующий предмет">›</button></div>
        <div id="cargo-progress"></div><p id="cargo-desc"></p>
      </section>
      <div class="cargo-caption">Пояс <span id="cargo-destination"></span></div>
      <div id="cargo-slots"></div>
      <div class="cargo-main"><button id="cargo-equip"></button><button id="cargo-return">Вернуть</button></div>
      <div class="cargo-extra">
        <button id="cargo-refill">Пополнить запасы</button><button id="cargo-heal">Аптечка</button>
        <button id="cargo-video">Камеры</button><button id="cargo-flood">Прожектор</button>
        <button id="cargo-file">Карточка дела</button><button id="cargo-secret">Двойное дно</button>
      </div>
      <button id="cargo-depart">Завершить выезд <span>↗</span></button>
    </div>`;
  document.body.append(modal);
  let car=false,active=false,tray,carrier,lid,card,light,index=0,slot=0,secret=false;
  let power=0,elapsed=0,poses=[],lastWheel=-Infinity,width=0,height=0;
  const measured=new WeakMap();
  const label=()=>car?'Багажник':'Кофр';
  function near(){
    return !!tray&&l.alive&&match.started&&!match.ended&&!impala.seated&&
      Math.abs(l.floorY)<.28&&l.z>=boot.z-.37&&Math.hypot(l.x-boot.x,l.z-boot.z)<2.22;
  }
  function aim(){
    if(!near()||active||l.cctvOpen||api.paused())return false;
    api.camera.getWorldDirection(dir);
    return toward.copy(boot).sub(api.camera.position).normalize().dot(dir)>.851;
  }
  function prepare(){
    // Match the original call card's archive id and host-side proximity check.
    const map=api.makeCanvasTex(512,312,c=>{
      c.fillStyle='#ded2ac';c.fillRect(0,0,512,312);
      c.fillStyle='#40372d';c.font='bold 35px Georgia';c.fillText('КАРТОЧКА ВЫЗОВА',27,57);
      c.fillRect(26,76,460,3);
      c.font='26px Georgia';c.fillText('Особняк Теней',27,124);
      for(let i=0;i<4;i++)c.fillRect(27,165+i*33,448,1);
      c.strokeStyle='#984437';c.lineWidth=4;c.strokeRect(301,215,164,56);
      c.fillStyle=c.strokeStyle;c.font='bold 22px Georgia';c.fillText('АРХИВ',343,252);
    });
    card=new THREE.Mesh(new THREE.BoxGeometry(.27,.164,.003),new THREE.MeshBasicMaterial({map}));
    card.position.set(5.65,.85,12.06);
    light=w.roomLights.get('van').light;light.intensity=0;light.distance=2.1;
    light.color.setHex(0xffe5b5);
    // The portable work light now sits at the vehicle.
    const spot=new THREE.SpotLight(0xffe0ad,0,29,.77,.62,1.32);
    spot.position.set(5.18,.87,7.04);spot.target.position.set(.4,1.1,.1);
    scene.add(spot,spot.target);
    w.vanFloodlight={on:false,spot,target:spot.target,bulbMat:new THREE.MeshBasicMaterial(),lever:null};
  }
  function mount(ride){
    car=ride==='car';
    boot.set(5.65,car?.89:1.03,car?12.24:10.71);
    light.position.copy(boot).add(new THREE.Vector3(-.16,.39,-.32));
    card.position.copy(boot);
    const zone=api.rooms().find(r=>r.id==='van');
    zone.minZ=boot.z-.37;zone.maxZ=boot.z+2.22;
    const btn=$('btn-hud-van');
    btn.title=label()+' [I]';btn.setAttribute('aria-label',btn.title);
    if(btn.querySelector('span'))btn.querySelector('span').textContent=btn.title;
    carrier=new THREE.Group();carrier.name='Equipment carrier';scene.add(carrier);
    carrier.position.set(5.65,car?.702:1.01,car?11.86:10.53);
    if(!car)carrier.scale.setScalar(.54);
    tray=new THREE.Group();tray.name='Equipment tray';carrier.add(tray);
    const part=(parent,x,y,z,w,h,d,color,metal=.12)=>{
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,metalness:metal,roughness:.58}));
      m.position.set(x,y,z);parent.add(m);return m;
    };
    if(!car){
      part(carrier,0,-.185,0,1.29,.43,.77,0x202529);
      for(const x of [-.45,.45])part(carrier,x,-.17,0,.058,.426,.79,0x6d6860,.61);
      lid=new THREE.Group();carrier.add(lid);lid.position.set(0,.04,-.39);
      part(lid,0,.052,.39,1.31,.11,.8,0x292e31);
    }
    part(tray,0,.012,0,1.224,.026,.618,0x222527);
    for(const z of [-.31,.31])part(tray,0,.044,z,1.24,.082,.014,0x65503a,.53);
    for(const x of [-.615,-.322,.322,.615])part(tray,x,.056,0,.012,.089,.63,0x544e43,.53);
    for(const x of [-.47,0,.47]){
      part(tray,x,.029,0,x?.257:.616,.01,.59,x?0x191e21:0x3f423d);
      part(tray,x,.086,.312,x?.06:.18,.006,.016,x?0x777269:0xdd9c42,.65);
    }
    for(const item of w.vanRackItems)item.mesh.traverse(c=>{if(c.isLight)c.visible=false;});
    carrier.visible=!car;tray.visible=false;
    const snapshot=tray;
    Promise.allSettled([...api.models.cache.values()]).then(()=>{
      if(tray===snapshot){
        for(const item of w.vanRackItems)measured.delete(item.mesh);
        if(active)display();
      }
    });
  }
  function clearItems(){
    for(const slot of poses){slot.model.removeFromParent();slot.holder.removeFromParent();}
    poses=[];
  }
  function display(){
    clearItems();
    for(let side=-1;side<=1;side++){
      const id=ids[(index+side+ids.length)%ids.length];
      if(!w.vanSupply[id])continue;
      const model=w.vanRackItems.find(t=>t.toolId===id).mesh;
      const holder=new THREE.Group();
      holder.add(model);model.visible=true;
      let shape=measured.get(model);
      if(!shape){
        // Fit the visible vertices once. The slanted detector shaft makes
        // a transformed axis-aligned GLB box much taller than the object.
        const bounds=new THREE.Box3(),v=new THREE.Vector3();
        let yy=0,yz=0,zz=0,y=0,z=0,n=0;
        const measure=()=>{
          bounds.makeEmpty();
          holder.updateMatrixWorld(true);
          model.traverseVisible(p=>{
            if(!p.isMesh||p.material?.opacity===0||!p.geometry.attributes.position)return;
            const a=p.geometry.attributes.position;
            for(let i=0;i<a.count;i++){
              v.fromBufferAttribute(a,i).applyMatrix4(p.matrixWorld);
              bounds.expandByPoint(v);
              if(id==='detector'){
                yy+=v.y*v.y;yz+=v.y*v.z;zz+=v.z*v.z;y+=v.y;z+=v.z;n++;
              }
            }
          });
        };
        measure();
        if(bounds.isEmpty()){holder.remove(model);continue;}
        const tilt=n?.5*Math.atan2(2*(yz-y*z/n),zz-yy+(y*y-z*z)/n):0;
        if(tilt){holder.rotation.x=tilt;measure();}
        shape={bounds,tilt};measured.set(model,shape);
      }
      const {bounds,tilt}=shape;
      const size=bounds.getSize(new THREE.Vector3());
      const max=Math.max(size.x,size.y,size.z);
      holder.rotation.order='YXZ';
      if(size.y===max)holder.rotation.x=-Math.PI/2;
      if((size.x===max)===!!side)holder.rotation.y=Math.PI/2;
      const center=bounds.getCenter(new THREE.Vector3()).applyEuler(holder.rotation);
      const span=size.applyEuler(holder.rotation);
      const factor=Math.min((side?.246:.58)/Math.max(.001,Math.abs(span.x)),.55/Math.max(.001,Math.abs(span.z)),.158/Math.max(.001,Math.abs(span.y)));
      holder.rotation.x+=tilt;
      holder.scale.setScalar(factor);
      holder.position.copy(center).multiplyScalar(-factor);
      holder.position.add(new THREE.Vector3(side*.469,.036+Math.abs(span.y)*factor*.5,0));
      tray.add(holder);poses.push({holder,model});
    }
  }
  function draw(){
    const id=ids[index],def=tools[id],count=w.vanSupply[id],current=l.belt[slot].toolId;
    $('cargo-title').textContent=car?'Impala  /  Багажник':'Мотоцикл  /  Кофр';
    $('cargo-number').textContent=String(index+1).padStart(2,'0')+'  /  '+ids.length;
    $('cargo-stock').textContent=count?'В наличии  × '+count:'Нет в запасе';
    $('cargo-name').textContent=def.fullName;
    $('cargo-desc').textContent=def.desc;
    $('cargo-progress').style.setProperty('--progress',100*(index+1)/ids.length+'%');
    $('cargo-destination').textContent='Ячейка '+(slot+1)+'  ·  '+(tools[current]?.name||'Свободна');
    $('cargo-slots').replaceChildren(...l.belt.map((s,i)=>{
      const btn=document.createElement('button'),t=tools[s.toolId];
      btn.setAttribute('aria-pressed',String(slot===i));
      btn.setAttribute('aria-label',(i+1)+' '+(t?.fullName||'Свободно'));btn.title=t?.fullName||'Свободно';
      const n=document.createElement('small');n.textContent=i+1;btn.append(n);
      if(t){
        const img=new Image();img.alt='';
        img.onerror=()=>img.replaceWith(document.createTextNode(t.name));
        img.src='assets_data/investigation/'+t.id+'.webp';btn.append(img);
      }else btn.append('–');
      btn.onclick=()=>select(i);return btn;
    }));
    $('cargo-equip').disabled=!count||current===id;
    $('cargo-equip').textContent=current===id?'Уже на поясе':current?'Заменить · '+(slot+1):'Взять · '+(slot+1);
    $('cargo-return').disabled=!current;
    $('cargo-secret').hidden=!car||!impala.ready;
    $('cargo-secret').textContent=secret?'Снаряжение':'Двойное дно';
    $('cargo-flood').textContent=w.vanFloodlight.on?'Погасить свет':'Прожектор';
    $('cargo-flood').setAttribute('aria-pressed',String(w.vanFloodlight.on));
  }
  function select(i){if(!l.belt[i])return;slot=i;draw();api.audio.click();}
  function browse(n){
    if(secret)toggleFloor();
    index=(index+n+ids.length)%ids.length;draw();display();api.audio.click();
  }
  function toggleFloor(){
    if(!car||!impala.ready)return;
    secret=!secret;
    impala.cargoLid(true,secret);draw();
  }
  function open(){
    if(!near()||active||l.cctvOpen||api.paused())return;
    if(car&&!impala.ready&&impala.travelling)return;
    if(document.pointerLockElement)document.exitPointerLock();
    actions.release();slot=l.belt.findIndex(s=>!s.toolId);if(slot<0)slot=l.slotIdx;
    secret=false;active=true;elapsed=0;width=0;
    if(car)impala.cargoLid(true);
    document.body.classList.add('cargo-open');modal.hidden=false;
    draw();display();update(0);$('cargo-next').focus({preventScroll:true});
  }
  function close(){
    if(!active)return;
    active=false;secret=false;l.vanTargetSlot=-1;
    if(car)impala.cargoLid(false);
    modal.hidden=true;document.body.classList.remove('cargo-open');
    clearItems();actions.release();
  }
  function update(dt){
    if(!tray)return;
    if(active&&!near())close();
    if(!active&&!power)return;
    elapsed+=dt;
    power=car&&impala.ready?impala.value('Trunk'):THREE.MathUtils.clamp(power+(active?1:-1)*dt*2.7,0,1);
    if(lid)lid.rotation.x=-power*1.76;
    carrier.visible=!car||power>.02;
    tray.visible=active&&power>.14&&!secret&&!(impala.value('FalseFloor')>.01);
    light.intensity=power*3.32;
    if(!active)return;
    const fade=Math.min(1,elapsed/.87);
    const t=1-(1-fade)**3;
    const unit=car?1:.54;
    camera.position.copy(carrier.position).addScaledVector(toward.set(-.045,1.46,.96),unit*(1+.39*(1-t)));
    camera.lookAt(carrier.position);
    if(width!==innerWidth||height!==innerHeight){
      width=innerWidth;height=innerHeight;
      const view=$('cargo-view').getBoundingClientRect();
      const sceneHeight=Math.max(1.38,1.48*height/Math.max(1,view.width),.93*height/Math.max(1,view.height));
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(sceneHeight/(2*1.75)));
      camera.setViewOffset(width,height,(width-view.width)*.5,(height-view.height)*.5,width,height);
    }
    camera.updateMatrixWorld(true);
    if($('cargo-flood').getAttribute('aria-pressed')!==String(w.vanFloodlight.on))draw();
  }
  function reset(){
    close();tray=carrier=lid=light=null;power=index=0;
    if(card){card.geometry.dispose();card.material.map.dispose();card.material.dispose();card=null;}
    const b=$('btn-hud-van');b.title='Стеллаж [I]';b.setAttribute('aria-label',b.title);
    if(b.querySelector('span'))b.querySelector('span').textContent=b.title;
  }
  $('cargo-next').onclick=()=>browse(1);$('cargo-prev').onclick=()=>browse(-1);
  $('cargo-close').onclick=close;
  $('cargo-equip').onclick=()=>{
    if(!near())return;
    if(secret)toggleFloor();
    l.vanTargetSlot=slot;actions.equip(ids[index]);draw();display();
  };
  $('cargo-return').onclick=()=>{
    const s=l.belt[slot];if(!s.toolId||!near())return;
    w.vanSupply[s.toolId]++;l.belt[slot]={toolId:null,active:false,charges:0};
    api.rebuildViewmodel();api.audio.click();draw();display();
  };
  $('cargo-refill').onclick=actions.refill;
  $('cargo-flood').onclick=()=>api.emitAction({t:'toggleVanFloodlight'});
  $('cargo-video').onclick=()=>{if(w.placedCameras.length)close();actions.cctv();};
  $('cargo-file').onclick=()=>{close();api.field.interact({clueId:'van_id',_hitObj:card});};
  $('cargo-secret').onclick=toggleFloor;
  $('cargo-heal').onclick=()=>api.expedition.interact('heal');
  $('cargo-depart').onclick=()=>{close();api.depart();};
  function key(e){
    if(e.code==='Tab')return;
    if(e.code==='Enter'&&e.target instanceof HTMLButtonElement&&e.target!==$('cargo-next')&&e.target!==$('cargo-prev'))return;
    e.preventDefault();
    if(e.repeat&&!e.code.startsWith('Arrow'))return;
    if(['Escape','KeyI'].includes(e.code))close();
    else if(['ArrowLeft','KeyA','KeyQ'].includes(e.code))browse(-1);
    else if(['ArrowRight','KeyD'].includes(e.code))browse(1);
    else if(['KeyE','Enter','Space'].includes(e.code))$('cargo-equip').click();
    else if(/^Digit[1-9]$/.test(e.code))select(Number(e.code.slice(-1))-1);
    else if(e.code==='KeyM')$('cargo-video').click();
  }
  modal.addEventListener('wheel',e=>{
    if(e.target.closest('.cargo-panel')&&modal.lastElementChild.scrollHeight>modal.lastElementChild.clientHeight+2&&!e.target.closest('.cargo-item'))return;
    e.preventDefault();
    const delta=e.deltaY||e.deltaX;
    if(delta&&e.timeStamp-lastWheel>125){lastWheel=e.timeStamp;browse(Math.sign(delta));}
  },{passive:false});
  let down;
  modal.addEventListener('pointerdown',e=>{down=e.target.closest('button')?null:[e.clientX,e.clientY];});
  modal.addEventListener('pointerup',e=>{
    if(!down)return;
    const dx=e.clientX-down[0],dy=e.clientY-down[1];down=null;
    if(Math.abs(dx)>Math.max(32,Math.abs(dy)*1.5))browse(-Math.sign(dx));
  });
  return {prepare,reset,mount,aim,near,open,close,update,key,camera,get card(){return card;},get label(){return label();},get active(){return active;}};
}
