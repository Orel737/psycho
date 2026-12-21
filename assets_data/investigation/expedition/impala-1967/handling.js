import {relief} from './potholes.js?v=grove1';

// Metres, seconds, radians. d is distance along the map's Z axis from camp.
// Shared by the road, the four contact patches and the route cue.
export const START=465, FORK=217, STOP=13;
export const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
const {sin,cos,atan,exp,hypot,PI}=Math;
export function blend(x,a,b){
  const t=limit((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
}
export function highway(d){
  return -39.35+10*blend(d,280,383)-7*blend(d,395,480);
}
export function route(d){
  return highway(d)+1.86*blend(d,153,217)+45*(1-blend(d,108,FORK))
    -6.7*sin(PI*blend(d,27,105));
}
export const tangent=d=>atan((route(d+.25)-route(d-.25))*2);
export const width=d=>2.45+1.52*blend(d,173,211);
// d, lane offset, half-width, half-length, depth/rise, Blender profile
// (a negative profile number mirrors the cut along the direction of travel).
export const pits=[
  [443,.87,.64,.91,-.058,1],[419,-.71,.77,1.17,-.064,2],
  [385,1.22,.59,.77,-.038,3],[357,-.92,.62,1.06,-.049,4],
  [328,.44,.94,1.12,-.052,-3],[289,-1.25,.49,.67,-.039,-1],
  [263,.9,.56,.9,-.044,-2],[239,-.39,.89,1.08,-.051,-4],
  [178,.96,.53,.69,-.125,5],[155,-.65,.48,.65,-.079,6],
  [148,.38,.52,.76,.053],[126,.755,.53,.91,-.136,7],
  [109,-.98,.43,.67,-.065,8],[92,-.84,1.11,.93,.062],
  [80,.81,.49,.86,-.108,-6],[72,.47,.55,.72,-.055,-7],
  [58,-.77,.44,.74,-.104,-8],[41,.9,.69,.88,.059],[31,-.41,.7,.85,-.064,-5]
];
// A few exposed basins remain dry. Water height is shared by the
// free surface and the tyre emitter, in metres from the road datum.
export function poolLevel(p){
  return p[4]>=0||p[0]===385||p[0]===109?-Infinity:p[0]>FORK?-.021:-.045;
}
// Barycentric sampling follows the diagonal of each Blender triangle. The
// two bytes at a vertex store height and distance from the chipped lip.
function profile(p,d,u,channel){
  const grid=relief[Math.abs(p[5])-1];
  const x=24+(u-p[1])/p[2]*(p[5]<0?-16:16),z=24+(d-p[0])/p[3]*16;
  if(x<0||x>=48||z<0||z>=48)return channel?255:200;
  const i=Math.floor(x),j=Math.floor(z),k=2*(j*49+i)+channel;
  const a=x-i,b=z-j;
  return grid[k]*(1-Math.max(a,b))+grid[k+98+2]*Math.min(a,b)
    +grid[k+(a>b?2:98)]*Math.abs(a-b);
}
export function pitRadius(p,d,u){
  if(p[5])return profile(p,d,u,1)*.01;
  const a=(d-p[0])/p[3],b=(u-p[1])/p[2];
  return hypot(a,b)*(1+.105*sin(6*b+4*a+p[0])+.073*cos(9*a-3*b)+.053*sin(16*b-13*a));
}
export function pitOffset(p,d,u){
  if(p[5]){
    const h=(profile(p,d,u,0)-200)/200;
    return h*(h<0?-p[4]:.059);
  }
  const r=pitRadius(p,d,u);
  return p[4]*(1-blend(r,.19,1));
}
export function surface(d,u){
  if(d<16)return 0;
  const paved=blend(d,188,FORK), fade=blend(d,16,32);
  let h=.002*sin(d*.91)+.003*sin(3.55*d+u)+.004*cos(.24*d);
  if(paved<1){
    let rough=.012*sin(1.68*d+u)+.008*cos(3.1*d-2.8*u)+.006*sin(6*d+3*u);
    rough-=.027*exp(-((Math.abs(u)-.877)**2)/.087);
    h+=rough*(1-paved);
  }
  for(const p of pits)if(Math.abs(d-p[0])<p[3]*1.5&&Math.abs(u-p[1])<p[2]*1.5)
    h+=pitOffset(p,d,u);
  return h*fade;
}
export function roadHeight(d,x){
  return surface(d,x-route(d));
}
export function vehicle(){
  const s={d:START,x:route(START),yaw:tangent(START),speed:0,steer:0,spin:0,gas:0,brake:0,
    lift:0,roll:0,pitch:0,shock:0,assist:true,shoulder:false,contacts:[0,0,0,0],sprays:[]};
  const sprayDistance=[0,0,0,0];
  let vz=0,vp=0,vr=0,pedal=1;
  function step(dt,gas,brake,axis,gear){
    const {speed:v,d,x,yaw}=s;
    const wet=1-blend(d,185,FORK), vel=Math.abs(v);
    // At the fork either road can support the car. Widen the exit over 10 m.
    const asphaltEdge=Math.abs(x-highway(d))-width(FORK);
    const gravelEdge=Math.abs(x-route(d))-width(STOP)*blend(d,FORK,FORK-10);
    const shoulder=blend(Math.min(asphaltEdge,gravelEdge),-.55,.35);
    s.shoulder=shoulder>.5;
    const pull=gear===1?-1:gear>=3?1:0;
    const vmax=[0,5.6,0,32,17,10][gear];
    // Ease off the throttle before the bend, then brake if coasting is
    // insufficient. A signed pedal keeps the two assist commands exclusive.
    const target=16+10*blend(d,FORK,FORK+90);
    const request=s.assist&&pull>0 ? blend(target-v,0,1.8)-.76*blend(v-target,0,1.85) : 1;
    pedal+=(request-pedal)*(1-exp(-dt*9));
    s.gas=gas*Math.max(0,pedal);
    s.brake=Math.max(brake,-pedal);
    const coasting=pull ? .43*(1-s.gas) : 0;
    const drag=(.26+.00185*v*v+wet*.21+shoulder*1.8+coasting)*dt;
    const force=s.gas*pull*(4.35-.92*wet-1.32*shoulder)*(1-(vel/(vmax||1))**1.47);
    let next=v+force*dt;
    const loss=drag+(8.45-wet*2.32-shoulder*.77)*s.brake*dt;
    next=Math.sign(next)*Math.max(0,Math.abs(next)-loss);
    s.speed=limit(next,-5.6,32);
    const accel=(s.speed-v)/dt;
    // Bicycle model. Steering assist is a look-ahead correction; direct input
    // takes priority. Wet gravel has less lateral grip than wet asphalt.
    const look=limit(5+vel*.82,6.4,24);
    const bearing=atan((x-route(d-look))/look);
    const correction=limit(2*3.024*sin(bearing-yaw)/look,-.17,.17);
    const lock=.282/(1+.0047*v*v);
    const desired=axis*lock+(s.assist&&pull>0?correction*(1-.94*Math.abs(axis)):0);
    s.steer+=(limit(desired/.282,-1,1)-s.steer)*(1-exp(-dt*(axis?6.8:8)));
    const cap=(6.8-2.3*wet-1.4*shoulder)/Math.max(1,vel);
    const rate=limit(v*Math.tan(.282*s.steer)/3.024,-cap,cap);
    s.yaw=limit(yaw+rate*dt,tangent(d)-.87,tangent(d)+.87);
    s.d-=cos(s.yaw)*s.speed*dt;
    s.x-=sin(s.yaw)*s.speed*dt;
    s.spin=(s.spin+s.speed*dt/.336)%(2*PI);
    if(s.d>START+6){s.d=START+6;s.speed=0;}
    // Soft verge before the rail. Project the car back along the shoulder,
    // dissipating only the incoming normal component; never leave the strip.
    const road=route(s.d), offset=s.x-road;
    const left=2.06+3.26*blend(s.d,174,215), right=2.06+.22*blend(s.d,174,215);
    if(offset< -left||offset>right){
      const basis=tangent(s.d);
      s.x=road+limit(offset,-left,right);
      if((s.yaw-basis)*s.speed*offset<0){s.speed*=.64;s.yaw=basis;s.shock=.88;}
    }
    const c=s.contacts;
    for(let i=0;i<4;i++){
      const side=(i%2?1:-1)*.879,f=i<2?1.814:-1.21;
      const z=s.d-f*cos(s.yaw)-side*sin(s.yaw),wx=s.x-f*sin(s.yaw)+side*cos(s.yaw);
      const u=wx-route(z),height=surface(z,u);
      const drop=c[i]-height;
      // A loaded suspension can extend only so quickly over a sharp lip.
      c[i]=Math.max(height,c[i]-dt*2.75);
      // Use vertical wheel speed so the kick is identical at 60 and 240 Hz.
      if(vel>1&&wet>0)s.shock=Math.max(s.shock,wet*Math.min(1,Math.abs(drop)/dt*.143));
      sprayDistance[i]-=vel*dt;
      if(vel>1.4&&height<-.02&&sprayDistance[i]<=0){
        for(const p of pits){
          const line=poolLevel(p);
          if(Math.abs(z-p[0])>=p[3]||height+.005>=line||pitRadius(p,z,u)>.84)continue;
          sprayDistance[i]=.16;
          s.sprays.push({x:wx,z,y:line,side:Math.sign(side),yaw:s.yaw,speed:v,depth:line-height});
          break;
        }
      }
    }
    const lift=(c[0]+c[1]+c[2]+c[3])*.25;
    const pitch=(c[0]+c[1]-c[2]-c[3])/6.048+.0044*accel;
    const roll=(c[1]+c[3]-c[0]-c[2])/3.516-.007*rate*v;
    vz+=((lift-s.lift)*171-16*vz)*dt;s.lift+=vz*dt;
    vp+=((pitch-s.pitch)*91-10*vp)*dt;s.pitch+=vp*dt;
    vr+=((roll-s.roll)*109-12*vr)*dt;s.roll+=vr*dt;
    s.shock=Math.max(s.shock*exp(-dt*11),Math.min(1,Math.abs(vz)*4+Math.abs(vp)));
  }
  s.drive=(dt,gas,brake,axis,gear)=>{
    s.sprays.length=0;
    for(let t=dt;t>0;t-=1/120)step(Math.min(t,1/120),gas,brake,axis,gear);
  };
  return s;
}
