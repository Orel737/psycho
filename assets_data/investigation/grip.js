'use strict';
// Contact surfaces in mm, measured in each instrument's grip frame.
// [right edge, finger row centre, far surface, near surface, finger reach, axis, rounded]
const FieldGloves=(()=>{
  const profiles={
    emf:[51,-43,-29,27,78,-1.571,0],spiritBox:[49,-35,3,47,71,-1.571,0],
    thermometer:[20,-51,15,78,47,0,.23],uv:[32,-39,-32,32,65,-1.571,1],
    camera:[102,-11,-41,65,51,0,.18],book:[124,-68,-15,16,68,-1.571,0],
    cctv:[39,-82,-31,46,51,0,.38],crucifix:[19,-69,-8,8,43,0,0],
    salt:[41,-9,-41,41,74,0,1],smudge:[23,-45,-22,22,53,-1.208,.85]
  };
  let cloth;
  const grips=new Map();
  function fabric(){
    if(cloth)return cloth;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const c=canvas.getContext('2d'),pixels=c.createImageData(256,256);
    for(let i=0;i<65536;i++){
      const x=i%256,y=i>>8;
      const grain=174+Math.random()*54+Math.sin((x+2*y)*1.57)*17+Math.cos((x-y)*1.57)*10;
      pixels.data.set([grain,grain,grain,255],4*i);
    }
    c.putImageData(pixels,0,0);
    const map=new THREE.CanvasTexture(canvas);
    map.anisotropy=4;map.wrapS=map.wrapT=THREE.RepeatWrapping;
    cloth=new THREE.MeshStandardMaterial({map,bumpMap:map,bumpScale:.00023,roughness:.79,vertexColors:true,side:THREE.DoubleSide});
    return cloth;
  }
  function make(id){
    const [edge,mid,rear,front,reach,axis,round]=profiles[id],v=(...a)=>new THREE.Vector3(...a),
      positions=[],uv=[],colors=[],tri=[];
    const hide=0x55564e,reinforced=0x282c2b,thread=0x706a56,coat=0x434847;
    // Sweep elliptic sections through the phalanges; joints have independent
    // widths, a padded outer surface and compressed folds on the flexor side.
    function sweep(points,pole,color,steps=14){
      const start=positions.length/3,shade=new THREE.Color(color).convertSRGBToLinear();
      let offset=0;
      for(let i=0;i<points.length;i++){
        const [p,a,b,lum=1]=points[i];
        if(i)offset+=p.distanceTo(points[i-1][0]);
        const d=points[Math.min(points.length-1,i+1)][0].clone().sub(points[Math.max(0,i-1)][0]).normalize();
        const side=d.clone().cross(pole).normalize(),up=side.clone().cross(d);
        for(let j=0;j<=steps;j++){
          const u=j/steps,cs=Math.cos(u*2*Math.PI),sn=Math.sin(u*2*Math.PI);
          const fold=color===coat?1+.038*Math.sin(u*25.132+offset/17)+.018*Math.cos(u*50.265-offset/12):1;
          const point=p.clone().addScaledVector(up,cs*a*fold).addScaledVector(side,sn*b*fold);
          positions.push(point.x,point.y,point.z);
          colors.push(shade.r*lum,shade.g*lum,shade.b*lum);uv.push(u*2,offset/94);
          if(i&&j){
            const k=start+i*(steps+1)+j;
            tri.push(k-steps-2,k-steps-1,k-1,k-steps-1,k,k-1);
          }
        }
      }
    }
    const Y=v(0,1,0),X=v(1,0,0);
    function curve(path,width,shade,pole=Y){
      const shape=new THREE.CatmullRomCurve3(path);
      sweep(shape.getPoints(path.length*3).map(p=>[p,width,width]),pole,shade,7);
    }
    const e=edge,y=mid,f=front,r=rear;
    const wrist=v(e+21,y-19,f+31);
    const uvGrip=id==='uv',notebook=id==='book';
    const tilt=uvGrip?-1:notebook?-.36:1;
    const fore=(uvGrip?v(.55,-.89,.09):v(.39,notebook?-.86:-.72,tilt)).normalize();
    const cuff=wrist.clone().addScaledVector(fore,10);
    const at=n=>cuff.clone().addScaledVector(fore,n);
    sweep([[-18,27],[-10,30],[3,33],[10,34],[22,33],[33,34]].map(([d,s])=>[at(d),s,s*.86]),X,reinforced,22);
    sweep([[0,35,.95],[3,37,1.3],[6,37,.68],[9,37,.7],[20,38,.84],[23,37,.52],[28,42,1.18],
      [36,47,1.04],[45,46,.79],[51,44,.63],[61,49,1.24],[79,51,1],[91,49,.74],[99,54,1.12],[142,56,.88],[283,64,1.05]]
      .map(([d,s,l])=>[at(d),s,s*.93,l]),X,coat,24);
    for(const d of [12])sweep([[at(d),37.7,35.4],[at(d+1.1),38.1,35.8]],X,thread,24);
    const pivot=(r+f)*.5;
    sweep([[v(e+10,y+1,r-7),22,8,.66],[v(e+14,y+1,r-1),39,13,.85],
      [v(e+17,y+1,pivot),43,16,1.2],[v(e+18,y-3,f-2),40,18,.91],
      [v(e+21,y-9,f+12),37,22,1.07],[wrist,31,23,.93],[at(6),27,21,.92]],Y,hide,22);
    curve([v(e+25,y+25,r),v(e+32,y+23,pivot),v(e+35,y+16,f),v(e+34,y+1,f+27)],.69,thread);
    for(let i=0;i<4;i++){
      const length=[.946,1,.957,.795][i];
      const wy=y+[31,10,-10,-29][i];
      const rad=[10.65,10.85,10.12,8.92][i];
      const s=reach*length,wrap=Math.max(0,s-edge*2),z=r-10;
      const path=[v(e+16,wy,pivot+5),v(e+13,wy,r+9+round*8),v(e+6,wy+1,r-4+round*8),
        v(e-10,wy+2,z+round*4),v(e-s*.55,wy+2,z),v(e-s*.88,wy+.6,z+round*7),v(e-s,wy-2,z+round*17+wrap)];
      const line=new THREE.CatmullRomCurve3(path);
      const bands=[[0,1.13],[.18,1.12],[.285,1.06],[.32,1.1],[.37,1],[.51,.92],[.557,.85],[.58,.99],[.616,.94],[.73,.86],[.76,.8],[.79,.91],[.85,.87],[.917,.8],[.966,.62],[.993,.39],[1,.025]];
      sweep(bands.map(([u,m])=>[line.getPoint(u),rad*m,rad*m*.95,m<.86?.73:1]),Y,hide);
      for(const u of [.33,.595])sweep([u-.009,u+.009].map(k=>[line.getPoint(k),rad*(u<.4?1.105:1),rad*(u<.4?1.06:.99)]),Y,reinforced);
    }
    const thumbY=y+(id==='thermometer'?13:22);
    const thumb=new THREE.CatmullRomCurve3([
      v(e+21,y-9,f+15),v(e+10,y-5,f+18),v(e-2,thumbY-10,f+15-round*5),
      v(e-19,thumbY+1,f+12-round*3),v(e-Math.min(42,reach*.72),thumbY+6,f+10)
    ]);
    sweep([[0,22,1],[.15,20,1.1],[.31,17,1.05],[.4,15,.91],[.47,13,.86],
      [.501,12,.77],[.53,13.7,1.16],[.66,13.1,1.2],[.72,11.7,.75],[.75,11.3,.62],
      [.79,12,1.07],[.89,11.4,1],[.945,9,.87],[.981,6,.89],[1,.01,.65]]
      .map(([u,b,lum])=>[thumb.getPoint(u),b,b*.902,lum]),Y,hide,18);
    for(const span of [[.55,.69],[.77,.95]]){
      const section=[];
      for(let i=0;i<=7;i++){
        const u=span[0]+(span[1]-span[0])*i/7,p=thumb.getPoint(u);
        p.z+=u>.75?8:9;
        section.push([p,8.8*Math.sin(.03+3.08*i/7)**.43,3.04]);
      }
      sweep(section,Y,reinforced,12);
    }
    const geom=new THREE.BufferGeometry();
    for(const [name,a,n] of [['position',positions,3],['color',colors,3],['uv',uv,2]])geom.setAttribute(name,new THREE.Float32BufferAttribute(a,n));
    geom.setIndex(tri);geom.computeVertexNormals();
    const mesh=new THREE.Mesh(geom,fabric());mesh.name='Field grip / '+id;mesh.frustumCulled=false;
    mesh.rotation.x=axis;
    if(uvGrip)mesh.rotateY(1.09);mesh.scale.setScalar(.001);
    if(id==='book'){
      const group=new THREE.Group(),other=mesh.clone();
      other.scale.x*=-1;other.position.set(.014,.001,-.019);
      group.add(mesh,other);return group;
    }
    return mesh;
  }
  function fit(rig){
    const id=rig.activeToolId,show=rig.gripMap==='mansion'&&!!profiles[id]&&!rig.tunerOpen;
    if(rig.activeGlove)rig.activeGlove.visible=false;
    if(show){
      if(!grips.has(id))grips.set(id,make(id));
      const item=rig.toolObjects[id],g=grips.get(id);
      if(g.parent!==item)item.add(g);
      g.visible=true;rig.activeGlove=g;
    }
    for(const mesh of rig.armSides.R.fallbackMeshes)mesh.visible=!show&&!rig.fieldArm;
    if(rig.fieldArm)rig.fieldArm.visible=!show;
    rig.armSides.L.wrapper.visible=!show;
    const sage=rig.toolObjects.smudge?.userData;
    if(sage?.sprig)sage.sprig.rotation.x=(rig.gripMap==='mansion'?-1:1)*Math.PI/2.6;
    const indicators=rig.toolObjects.cctv?.userData.status;
    if(indicators)for(const mesh of indicators)mesh.visible=rig.gripMap!=='mansion';
  }
  return {fit};
})();
