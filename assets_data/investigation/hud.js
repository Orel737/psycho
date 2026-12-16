'use strict';
function installMansionHUD({$,showToast,local:l,worldState:w}) {
  const paths={
    book:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
    light:'M8 3h8v4l-1.5 3v11h-5V10L8 7zM8 6h8M12 13v2',
    crouch:'M13 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9 14l1-6 6 4 4-1M10 8 5 15l10 1-4 5h5M6 15l-3 5',
    hand:'M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v6q3-5 4-2l-5 9q-5 4-10 0l-5-8q0-3 4 1',
    use:'M8 4a9 9 0 1 0 8 0M12 2v10',
    door:'M3 21V3h14v18M4 3l9 3v16l-9-2M10 13v-1M16 12h6l-2.7-3M22 12l-2.7 3',
    close:'M4 21V3h14v18M4 3l9 3v16l-9-2M10 13v-1M22 12h-6l2.7-3M16 12l2.7 3',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    switch:'M9 18v-2a7 7 0 1 1 6 0v2zM10 21h4M12 18v-6',
    breaker:'M14 2 4 14h7l-1 8 10-13h-7z',
    inspect:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0M15 15l6 6',
    camera:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
    video:'M2 6h13v12H2zM15 10l7-4v12l-7-4',
    rack:'M3 3v18M21 3v18M3 11h18M3 19h18M6 11V6h5v5M12 19v-5h6v5',
    chat:'M4 18h-2V4h20v14h-9l-6 4v-4zM7 9h10M7 13h6',
    full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
    exit:'M9 3v6H3M21 9h-6V3M15 21v-6h6M3 15h6v6',
    more:'M5 12h.5M12 12h.5M19 12h.5'
  };
  const icon=name=>'<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="'+(name==='more'?3.5:1.55)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
  const hud=$('hud'),bar=hud.querySelector('.hud-top-right');
  const more=$('hud-more'),full=$('hud-full'),menu=$('menu-full');
  const toggle=open=>{hud.classList.toggle('expanded',open);more.setAttribute('aria-expanded',String(open));};
  const tg=window.Telegram?.WebApp;
  const inFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement||tg?.isFullscreen);
  function sync(){
    const on=inFull();
    menu.textContent=on?'Выйти из полного экрана':'На весь экран';
    full.title=menu.textContent;full.setAttribute('aria-label',full.title);
    full.innerHTML=icon(on?'exit':'full');
  }
  async function fullscreen(){
    try{
      const root=document.documentElement;
      if(tg?.isFullscreen)tg.exitFullscreen();
      else if(inFull())await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
      else if(tg?.initData&&tg.requestFullscreen&&tg.isVersionAtLeast('8.0'))tg.requestFullscreen();
      else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root);
    }catch{ showToast('Браузер не поддерживает полный экран. На iPhone откройте игру с домашнего экрана.'); }
    sync();
  }
  full.onclick=menu.onclick=fullscreen;
  for(const evt of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(evt,sync);
  tg?.onEvent?.('fullscreenChanged',sync);tg?.onEvent?.('fullscreenFailed',()=>showToast('Полный экран недоступен в этой версии Telegram.'));
  sync();
  const buttons={'btn-hud-van':'rack','btn-hud-cctv':'video','btn-hud-journal':'book','case-photo':'camera',
    'btn-hud-ask':'chat','t-use':'use','t-interact':'hand','t-light':'light','t-crouch':'crouch','hud-more':'more'};
  for(const [id,name] of Object.entries(buttons)){
    const o=$(id);o.title=o.textContent;o.setAttribute('aria-label',o.title);
    o.classList.add('quick');o.innerHTML=icon(name)+'<span>'+o.textContent+'</span>';
  }
  more.onclick=()=>toggle(!hud.classList.contains('expanded'));
  document.addEventListener('pointerdown',e=>{if(!bar.contains(e.target)&&hud.classList.contains('expanded'))toggle(false);},true);
  bar.addEventListener('click',e=>{if(e.target.closest('button')!==more)toggle(false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false);if(e.code==='F10'&&!e.repeat){e.preventDefault();fullscreen();}});
  let prev;
  function prompt(u,label){
    const target=$('interact-prompt'),d=u.interactType==='door'&&w.doors.find(i=>i.id===u.doorId);
    const name=d?d.locked?'lock':d.open?'close':'door':
      ({switch:'switch',breaker:'breaker',vanCctv:'video',vanBoard:'rack',vanDepart:'exit',clueProp:'inspect',inspect:'inspect',placedCam:'camera',radio:'chat',candle:'switch'})[u.interactType]||'hand';
    const key=name+label+l.touchMode;
    if(prev!==key||!target.firstElementChild){
      target.innerHTML=(l.touchMode||!label.includes('[E]')?'':'<kbd>E</kbd>')+icon(name);
      if(u.interactType==='survey'){
        const caption=document.createElement('span');caption.className='survey-label';
        caption.textContent=label.replace('[E] ','');target.appendChild(caption);
      }
      target.title=label;target.setAttribute('aria-label',label);prev=key;
    }
  }
  return {prompt,reset(mansion){document.body.classList.toggle('mansion',mansion);toggle(false);}};
}
