/**
 * Three.js controller for Cinematic.glb. Supply the loaded scene and, optionally,
 * one bank from ./audio/controller.js. Call update(deltaSeconds) per frame.
 * Values are 0…1 (1 opens, lowers, ejects or switches on), Steering is −1…1.
 * For independent copies use a fresh scene.clone(true) for each controller.
 */
export function createImpalaRig(THREE, scene, { audio = null, lights = true } = {}) {
  const root = scene.getObjectByName('Impala1967');
  if (!root) throw Error('Expected the articulated 1967 Impala');
  const parts = Object.create(null), controls = new Map();
  const emit = [], originals = new Map(), copies = new Map(), bulbs = [];
  const tags = ['FL','FR','RL','RR'];
  const state = (name, node, k) => {
    const position = node?.position.clone(), rotation = node?.quaternion.clone();
    controls.set(name,{ node, k, position, rotation, from:0, value:0, to:0, t:0, duration:0 });
    if (node) parts[name] = node;
  };
  root.traverse(node => {
    if (node.userData.impala) state(node.name, node, node.userData.impala);
  });
  for (const name of ['Engine','Radio','Headlights','Seat','Panel','Courtesy','StopLamp','Reverse']) state(name);
  const suspension=controls.get('Suspension');
  if (!suspension) throw Error('Missing Impala suspension pivot');
  // The GLB prism grid is only 1 mm in front of the ruby lens. It fights
  // the depth buffer from the chase camera. Filter that pattern on the
  // lens itself instead and retain the independent white reversing lamp.
  const prisms=new Map();
  const groups = {
    'Instrument | luminous vermilion':['Panel',1,.065,.02,.94],
    'Instrument | tungsten indices':['Panel',1,.50,.19,1.15],
    'Instrument | recessed face':['Panel',1,.46,.12,.033],
    'Radio | dial bed':['Panel',1,.35,.1,.054],
    'Radio | silk screen':['Panel',1,.52,.16,1.05],
    'Interior | opal dome':['Courtesy',1,.57,.25,2.65],
    'Lens':['Headlights',1,.71,.415,1.85],
    'Amber':['Headlights',1,.212,.027,.87],
    'Tail | striated ruby lens':['StopLamp',1,.024,.004,6.6],
    'Tail | reversing light':['Reverse',1,.81,.55,1.37],
  };
  root.traverse(o => {
    const m = o.material, spec = groups[m?.name];
    if(m?.name==='Tail | moulded prism'){
      prisms.set(o,o.visible);
      o.visible=false;
      return;
    }
    if (!o.isMesh || !spec || !m.emissive) return;
    if (!copies.has(m)) {
      const local = m.clone(), [channel,r,g,b,strength] = spec;
      local.emissive.setRGB(r,g,b);
      local.emissiveIntensity = 0;
      // Preserve the fine prism cuts, with two incandescent centres behind
      // each lens. The intensity still follows the brake and light switches.
      if(channel==='StopLamp'){
        local.customProgramCacheKey=()=>'impala-stop-prisms';
        local.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec2 tailUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\ntailUV=vec2(abs(position.x),position.y);');
          shader.fragmentShader='varying vec2 tailUV;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
            #include <emissivemap_fragment>
            vec2 glass67=vec2((abs(tailUV.x-.572)-.134)*12.8,(tailUV.y-.35)*31.);
            float radius67=dot(glass67,glass67);
            float core=exp(-radius67);
            float filament=exp(-radius67*3.7);
            vec2 uv67=tailUV*vec2(401.,514.);
            vec2 prism=cos(uv67)*(1.-smoothstep(vec2(1.),vec2(4.),fwidth(uv67)));
            float ribs=.97+dot(prism,vec2(.144,.093));
            float edge67=1.-.64*smoothstep(1.1,1.69,abs(glass67.y));
            totalEmissiveRadiance*=ribs*edge67*(vec3(.89,.37,.31)
              +core*vec3(2.69,4.74,2.31)+filament*vec3(3.1,13.8,22.));
          `);
        };
      }
      copies.set(m,local);emit.push({local,channel,strength});
    }
    originals.set(o,m);o.material = copies.get(m);
  });
  function bulb(channel,light,position,intensity,target) {
    const body=suspension.node;
    light.position.set(...position).sub(suspension.position); body.add(light);
    if (target) { light.target.position.set(...target).sub(suspension.position);body.add(light.target); }
    bulbs.push({channel,light,intensity});
  }
  if (lights) {
    bulb('Panel',new THREE.PointLight(0xffb668,0,.91,2),[.26,.879,.292],.64);
    bulb('Courtesy',new THREE.PointLight(0xffc583,0,1.65,2),[0,1.292,-.218],1.31);
    for (const side of [-1,1]) {
      bulb('Headlights',new THREE.SpotLight(0xffdba6,0,29,.598,.79,1),
        [.71*side,.676,2.675],8.2,[1.58*side,-.19,13]);
    }
  }
  // The cabin and chase views never need their fill lights simultaneously.
  // Exchange the two light rigs without growing the shader's global light
  // array or recompiling all of the forest materials on a camera cut.
  const cabin=bulbs.filter(b=>b.channel==='Courtesy'||b.channel==='Panel').map(b=>({
    bulb:b, channel:b.channel, intensity:b.intensity, color:b.light.color.clone(),
    distance:b.light.distance, position:b.light.position.clone()
  }));
  let exterior=false,beamPower=1;
  function exteriorLights(on,power=1){
    beamPower=power;
    if(on===exterior)return;
    exterior=on;
    cabin.forEach(({bulb:b,position,color,distance,channel,intensity},i)=>{
      if(on){
        // A short diffuse bounce just behind each reflector also reaches
        // the bumper, grass, stones and reflective posts beside the car.
        b.channel='StopLamp';b.intensity=1.8;
        b.light.position.set(i?.62:-.62,.61,-2.94).sub(suspension.position);
        b.light.color.setRGB(1,.014,.003);
        b.light.distance=4.9;
      }else{
        b.channel=channel;b.intensity=intensity;
        b.light.position.copy(position);b.light.color.copy(color);
        b.light.distance=distance;
      }
    });
  }
  const get = name => {
    const c=controls.get(name);
    if (!c) throw RangeError('Unknown Impala control: '+name);
    return c.value;
  };
  const ease = t => t*t*(3-2*t);
  let charm=0,velocity=0,phase=0,rev=0,impulse=0,previousPitch=0;
  let fore=0,foreRate=0,forwardForce=0,sideForce=0,previousSpeed=0;
  let crank = 0, rebound = 0, pulse = 0, running = false, disposed = false;
  const clamp = (x,lo=0,hi=1) => Math.max(lo,Math.min(hi,x));
  const move = (name,value,seconds) => {
    const c=controls.get(name);
    if (c.to===value) return;
    c.from=c.value;c.to=value;c.t=0;
    c.duration=seconds*Math.max(.17,Math.abs(value-c.from));
  };
  function set(name,amount) {
    if (disposed) return;
    const prev=controls.get(name);
    if (!prev || !Number.isFinite(Number(amount))) throw RangeError('Invalid Impala control: '+name);
    const value=clamp(Number(amount),name==='Steering'?-1:0);
    if (prev.to===value) return;
    const on=value>0;
    if (name.startsWith('Door_')) {
      if(!on)velocity+=name.endsWith('L')?1.33:-1.33;
      if (on && !prev.to) audio?.door(true,name.toLowerCase());
      move(name,value,on ? .78 : .395);
    } else if (name.startsWith('Glass_')) move(name,value,1.13);
    else if (name==='Engine') {
      if(!on)previousSpeed=forwardForce=sideForce=0;
      velocity+=on?.29:-.57;
      running=on;crank=on?1.414:0;rebound=on?0:1.16;
      audio?.setEngine(on); move('Key',on?1:0,.158);
      move('Headlights',value,on ? .24 : .52);
      move(name,value,.19);
    } else if (name==='Radio') {
      audio?.setRadio(on); pulse=.118; move('RadioButton',1,.055); move(name,value,.089);
    } else if (name==='Seat') {
      velocity+=on?1.03:-.91;
      if (on) audio?.play('seat');
      move('Suspension',value,.375); move(name,value,.43);
    } else if (name==='Shifter'){
      impulse=.43;
      move(name,value,.63);move('RangeIndex',value,.63);
    } else if (name==='Cassette') {
      audio?.play('cassette',{rate:on?1:.91});move(name,value,.38);
    } else if (name==='Trunk') {
      if (value<.95) move('FalseFloor',0,.57);
      move(name,value,.96);
    } else if (name==='FalseFloor') {
      if (on) move('Trunk',1,.96);
      move(name,value,.62);
    } else {
      move(name,value,name==='Hood'?1.14:name==='Steering' ? .38 : name==='Headlights'?(on ? .21 : .36):.24);
    }
  }
  function toggle(name) {
    if (!controls.has(name)) throw RangeError('Unknown Impala control: '+name);
    set(name,controls.get(name).to>.5?0:1);
  }
  function pose(c) {
    const { node, k, position, rotation, value } = c;
    if (!node || k.operation==='emit') return;
    node.position.copy(position);node.quaternion.copy(rotation);
    let travel=value*k.travel;
    if(node.name==='Dial')travel+=.063;
    if(node.name==='Volume'||node.name==='Tuning')travel-=143;
    if(k.operation==='slideX')node.position.x+=travel;
    if(k.operation==='insertTape'){
      // Lift in front of the threshold, straighten, then slide into the guides.
      const rise=ease(clamp(value/.68)),push=ease(clamp((value-.68)/.32));
      const socket=controls.get('Cassette').position;
      node.position.x+=(socket.x-position.x)*rise;
      node.position.y+=(socket.y-position.y)*rise;
      node.position.z+=(socket.z-position.z+.122)*rise-.122*push;
      node.rotateX(.419*rise);
    }
    if (k.operation==='rotateX') node.rotateX(travel*Math.PI/180);
    if (k.operation==='rotateY') node.rotateY(travel*Math.PI/180);
    if (k.operation==='rotateZ') node.rotateZ(travel*Math.PI/180);
    if (k.operation==='slideY') node.position.y+=travel;
    // The top chrome lip clears the inner door card as the glass enters its channel.
    if (node.name.startsWith('Glass_')) {
      const side=node.name.endsWith('L') ? 1 : -1;
      node.position.x+=side*.058*value;
      node.rotateZ(-side*.28*value);
    }
    if (k.operation==='slideZ') node.position.z+=travel;
  }
  const v=new THREE.Vector3();
  const anchors={bench:[.362,.57,-.034],engine:[0,.78,1.9],exhaust:[-.57,.32,-2.4]};
  function syncAudio() {
    if (!audio?.position) return;
    root.updateWorldMatrix(true,true);
    for (const [name,xyz] of Object.entries(anchors)) {
      v.set(...xyz).applyMatrix4(root.matrixWorld);
      audio.position(name,v.x,v.y,v.z);
    }
    for (const [name,node] of Object.entries(parts)) {
      if (name.startsWith('Door_') || name==='Key' || name==='Cassette') {
        v.set(0,0,name.startsWith('Door_')?-.57:0).applyMatrix4(node.matrixWorld);
        audio.position(name==='Key'?'ignition':name==='Cassette'?'radio':name.toLowerCase(),v.x,v.y,v.z);
      }
    }
  }
  let tape=0,request=0,tapeWait=0,playing=0;
  function selectTape(index){
    if(!Number.isInteger(index)||index<0||index>3||disposed)return;
    request=index;
    if(tape!==request&&tape){
      move('Tape'+tape,0,.82);audio?.play('cassette');
      audio?.setTape?.(0);playing=tape=0;tapeWait=.84;
    }
  }
  function dials(gain,mhz){
    move('Volume',gain,.24);move('Tuning',(mhz-88)/20,.25);
    move('Dial',(mhz-88)/20,.25);
    audio?.setVolume?.(gain);audio?.tune?.(mhz);
  }
  function update(dt) {
    if (disposed || !Number.isFinite(dt) || dt<0) return;
    tapeWait=Math.max(0,tapeWait-dt);
    if(request && !tape && !tapeWait){
      tape=request;move('Tape'+tape,1,.89);audio?.play('cassette');
    }
    if(tape&&tape!==playing&&get('Tape'+tape)===1){
      playing=tape;audio?.setTape?.(tape);
    }
    if (pulse>0 && (pulse-=dt)<=0) move('RadioButton',0,.122);
    if (crank>0 && (crank-=dt)<=0) {
      move('Key',.667,.097); move('Tach',1,.218);
    }
    if (running && crank<=0) {
      if (get('Tach')>.985) move('Tach',.507,.418);
    } else if (rebound>0) move('Tach',0,.52);
    const open=tags.some(tag=>controls.get('Door_'+tag).to>.05 || get('Door_'+tag)>.055);
    const dash=Math.max(controls.get('Engine').to,controls.get('Headlights').to,controls.get('Radio').to);
    const braking=controls.get('Brake').to;
    const tail=Math.max(controls.get('Headlights').to*.24,braking);
    const reverse=running && Math.abs(get('Shifter')-.2)<.04;
    move('StopLamp',tail,tail?.18:.31);
    move('Reverse',reverse?1:0,reverse?.2:.35);
    move('Panel',dash,dash ? .33 : .49);
    move('Courtesy',open?1:controls.get('Dome').to,open ? .25 : .58);
    for (const [name,c] of controls) {
      if (c.value===c.to) continue;
      if (name==='FalseFloor' && c.to>0 && get('Trunk')<.95) continue;
      if (name==='Trunk' && c.to<.95 && get('FalseFloor')>.01) continue;
      c.t+=dt;
      if (c.t>=c.duration) c.value=c.to;
      else c.value=c.from+(c.to-c.from)*ease(clamp(c.t/c.duration));
      pose(c);
      if (name.startsWith('Door_') && !c.value && !c.to && c.from>.021) audio?.door(false,name.toLowerCase());
    }
    // Steering knuckles have different lock angles on the inside and outside.
    const direct=(name,value)=>{
      const c=controls.get(name);
      if(c&&value!==c.value){c.value=c.to=value;pose(c);}
    };
    const steer=get('Steering');
    direct('Knuckle_L',steer*(1+.071*steer));
    direct('Knuckle_R',steer*(1-.071*steer));
    // Clear the previous frame's axle spin before applying a new wheel pose.
    pose(controls.get('Knuckle_L'));pose(controls.get('Knuckle_R'));
    const seconds=Math.min(dt,.1);
    phase+=seconds;
    const gas=get('Throttle');
    const drive=running&&crank<=0;
    const last=rev;
    rev+=(gas*(drive?1:0)-rev)*(1-Math.exp(-seconds*(gas>rev?7:3)));
    if(Math.abs(rev-last)>.0001)audio?.rev?.(rev);
    if(drive&&controls.get('Tach').to===.507&&get('Tach')<=.51){
      const pointer=controls.get('Tach');
      pose(pointer);
      pointer.node.rotateZ((.84*rev+.007*Math.sin(phase*12)));
    }
    impulse=Math.max(0,impulse-seconds);
    const force=drive?Math.sin(phase*26)*.23:0;
    // Solve a damped pendulum in short steps even after the tab was hidden.
    for(let t=seconds;t>1e-6;t-=.012){
      const h=Math.min(t,.012);
      velocity+=(force+sideForce-53*charm-3.4*velocity)*h;
      charm+=velocity*h;
      foreRate+=(forwardForce-53*fore-4.6*foreRate)*h;
      fore+=foreRate*h;
    }
    const pendant=controls.get('Pendant');
    if(pendant){
      pendant.value=pendant.to=clamp(charm/.157,-1,1);
      pose(pendant);
      pendant.node.rotateX(clamp(fore,-.24,.24));
    }
    pose(suspension);
    suspension.node.position.y+=force*.0017;
    suspension.node.rotateX(.0033*impulse*Math.sin(impulse*14)+.002*rev);
    suspension.node.rotateZ(-get('Suspension')*.004);
    if (rebound>0) {
      rebound=Math.max(0,rebound-dt);
      const swing=(rebound/1.16)**2*Math.sin((1.16-rebound)*15);
      suspension.node.rotateZ(.0058*swing);
      suspension.node.position.y-=.0056*swing;
    }
    // Incandescent lamps dim slightly while the starter is drawing current.
    const dip=ease(clamp((1.26-crank)/.122))*ease(clamp(crank/.17));
    const level=channel => get(channel) * (channel==='Courtesy' ? 1 : 1-dip*.39);
    for (const {local,channel,strength} of emit) local.emissiveIntensity=level(channel)*strength;
    for (const {light,channel,intensity} of bulbs)
      light.intensity=level(channel)*intensity*(channel==='Headlights'?beamPower:1);
    syncAudio();
  }
  function dispose() {
    if (disposed) return;
    for(const [piece,visible] of prisms)piece.visible=visible;
    disposed=true;
    for (const c of controls.values()) if (c.node) {c.value=0;pose(c);}
    for (const [o,m] of originals) o.material=m;
    for (const m of copies.values()) m.dispose();
    for (const {light} of bulbs) {
      suspension.node.remove(light);if (light.target) suspension.node.remove(light.target);
      light.dispose?.();
    }
    audio?.stopAll?.();
  }
  // The static deck in the studio scene carries a prop cassette. Runtime
  // media use the actual three tray objects, one at a time.
  parts.Cassette.visible=false;
  dials(.65,100.7);
  update(0);
  function roadFeedback(roll,pitch,speed,shock,dt=1/60,steer=get('Steering')){
    // Local +Z points forward. The pendant trails acceleration, swings out
    // of bends and responds to a pitch change once, independent of frame rate.
    const accel=dt>0?(speed-previousSpeed)/dt:0;
    forwardForce=clamp(accel*1.58,-9,8);
    sideForce=clamp(-speed*speed*Math.tan(.282*steer)*.42+roll*17,-6,6);
    foreRate+=clamp((pitch-previousPitch)*2.7,-.12,.12);
    previousPitch=pitch;previousSpeed=speed;
    if(running&&crank<=0){
      const v=Math.abs(speed);
      const rpm=v<9?v/11:v<17?.32+(v-9)/15:.38+(v-17)/24;
      audio?.rev?.(clamp(.53*rpm+.4*get('Throttle')+.045*shock));
    }
  }
  return {set,toggle,update,get,dispose,parts,selectTape,dials,roadFeedback,exteriorLights};
}
