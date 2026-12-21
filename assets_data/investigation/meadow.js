'use strict';
// A single reusable ground mesh and one instanced draw for the mansion yard.
const MansionGrass=(()=>{
  let patch;
  const caches=[[-5.12,-18.35],[-7.76,-18.79],[-5.21,-20.95]];
  function clearing(x,z){
    const a=Math.abs(x);
    return (a<9.42&&z> -13.79&&z<2.58)||(a<1.52&&z>=2.58)||
      (z>6.42&&z<14.6&&a<3.36)||
      caches.some(([cx,cz])=>(x-cx)**2+(z-cz)**2<.75**2);
  }
  function build(){
    let seed=85431;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const group=new THREE.Group();group.name='Mansion lawn';
    const small=matchMedia('(pointer:coarse)').matches;
    const canvas=document.createElement('canvas');
    const n=canvas.width=canvas.height=small?512:1024;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#39382b';ctx.fillRect(0,0,n,n);
    // Moss, fallen straw and dark soil. Wrap strokes across the edges of the tile.
    const tau=2*Math.PI;
    for(let i=0;i<260;i++){
      const x=rand()*n,y=rand()*n,r=(.012+.122*rand())*n;
      const rgb=rand()<.65?'74,91,46':'32,29,23';
      for(const u of [x,x<n/2?x+n:x-n])for(const v of [y,y<n/2?y+n:y-n]){
        if(u+r<0||u-r>n||v+r<0||v-r>n)continue;
        const grad=ctx.createRadialGradient(u,v,0,u,v,r);
        grad.addColorStop(0,'rgba('+rgb+',.68)');grad.addColorStop(1,'rgba('+rgb+',0)');
        ctx.fillStyle=grad;ctx.fillRect(u-r,v-r,2*r,2*r);
      }
    }
    const palette=['#171c11','#414c2a','#717142','#807452','#292d1a','#b4a36a'];
    ctx.globalAlpha=.45;
    for(let k=0;k<palette.length;k++){
      ctx.strokeStyle=palette[k];ctx.lineWidth=(k===5?.84:1.7)*n/1024;
      for(let j=0;j<(k===5?4:19);j++){
        ctx.beginPath();
        for(let i=0;i<460;i++){
          const x=rand()*n,y=rand()*n,len=n*(.002+.019*rand());
          const a=tau*rand()+Math.sin(x*8/n),dx=len*Math.cos(a),dy=len*Math.sin(a);
          for(let u=0;u<2;u++){
            const xx=x+(u&&x+dx<0?n:u&&x+dx>n?-n:0),yy=y+(u&&y+dy<0?n:u&&y+dy>n?-n:0);
            if(u&&xx===x&&yy===y)break;
            ctx.moveTo(xx,yy);ctx.quadraticCurveTo(xx+.5*dx-.17*dy,yy+.5*dy+.17*dx,xx+dx,yy+dy);
          }
        }
        ctx.stroke();
      }
    }
    const map=new THREE.CanvasTexture(canvas);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.encoding=THREE.sRGBEncoding;map.anisotropy=4;
    const points=[],uv=[],indices=[];
    for(let x=-23;x<23;x+=.5)for(let z=-25;z<21;z+=.5){
      const a=Math.abs(x+.25);
      if((a<9&&z>=-13.5&&z<2.5)||(a<3.5&&z>=6.5&&z<14.5))continue;
      const i=points.length/3;
      for(const [u,v] of [[x,z],[x,z+.5],[x+.5,z+.5],[x+.5,z]]){
        const edge=Math.max(0,Math.abs(u)-19,-v-22,v-14);
        points.push(u,.004-Math.min(.093,edge*.026),v);uv.push(u/3.7,-v/3.7);
      }
      indices.push(i,i+1,i+2,i+2,i+3,i);
    }
    const base=new THREE.BufferGeometry();
    base.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    base.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    base.setIndex(indices);base.computeVertexNormals();
    const lawn=new THREE.Mesh(base,new THREE.MeshStandardMaterial({map,roughness:1,emissiveMap:map,emissive:0x485163}));
    lawn.name='Moss and straw';lawn.receiveShadow=true;lawn.raycast=()=>{};group.add(lawn);
    const pos=[],colors=[],faces=[];
    for(let j=0;j<(small?7:12);j++){
      const a=rand()*tau,h=.063+.19*rand(),x=.19*(rand()-.5),z=.19*(rand()-.5);
      const dx=Math.cos(a),dz=Math.sin(a),bend=.023+.115*rand(),w=.004+rand()*.007;
      const k=pos.length/3;
      for(const [t,b,side] of [[0,0,-1],[0,0,1],[.59,.28,-.71],[.59,.28,.71],[1,1,0]]){
        pos.push(x+dx*bend*b-dz*w*side,t*h,z+dz*bend*b+dx*w*side);
        colors.push(.036+.23*t,.052+.29*t,.023+.063*t);
      }
      faces.push(k,k+2,k+1,k+1,k+2,k+3,k+2,k+4,k+3);
    }
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geom.setIndex(faces);geom.computeVertexNormals();
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.94});
    const wind={value:0};
    mat.onBeforeCompile=s=>{
      s.uniforms.windTime=wind;
      s.vertexShader='uniform float windTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 anchor=instanceMatrix[3].xyz;
        float phase=windTime+anchor.x*.72+anchor.z*.53;
        transformed.x+=position.y*position.y*(.45*sin(phase)+.14*sin(2.3*phase));`);
      s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.042,.058,.078);');
    };
    const count=small?4500:11300;
    const grass=new THREE.InstancedMesh(geom,mat,count),dummy=new THREE.Object3D();
    grass.name='Bent meadow grass';grass.frustumCulled=false;grass.raycast=()=>{};
    grass.onBeforeRender=()=>{wind.value=performance.now()*.0012;};
    let i=0;
    for(let j=0;i<count*6&&i<count;j++){
      const x=rand()*39-19.5,z=rand()*38.75-22.25;
      if(clearing(x,z))continue;
      const density=.55+.22*Math.sin(x*2+z)*Math.cos(z*1.32)+.2*Math.sin(.9*x-2*z);
      if(rand()>density)continue;
      // Keep the same turf below the parked car. Flatten blades along the two wheel paths.
      const tyre=Math.abs(Math.abs(x-5.65)-.879);
      const pressed=z>6.95&&z<15.6?1-.87*Math.exp(-((tyre/.245)**2)):1;
      const height=Math.min(pressed,x>4.63&&x<6.67&&z>7&&z<12.53?.55:1);
      const edge=Math.max(0,Math.abs(x)-19,-z-22,z-14);
      dummy.position.set(x,.002-edge*.026,z);dummy.rotation.y=rand()*tau;
      dummy.scale.set(1.15+rand(),(.27+rand()*.76*density)*height,1.15+rand());
      dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);
      grass.setColorAt(i++,new THREE.Color().setRGB(.48+rand()*.48,.47+.48*density,.55+rand()*.36));
    }
    grass.count=i;group.add(grass);
    import('./expedition/impala-1967/grove.js?v=grove1').then(m=>m.estate(THREE,group))
      .catch(err=>console.warn('Mansion woodland',err));
    return group;
  }
  return {add(scene){if(!patch)patch=build();scene.add(patch);}};
})();
