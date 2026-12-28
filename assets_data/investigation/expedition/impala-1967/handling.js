import {relief} from './potholes.js?v=grove1';

// Metres, seconds, radians. d is distance along the map's Z axis from parking.
// Shared by the road, the four contact patches and the route cue.
export const START=465, FORK=217, STOP=13;
export const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
const {sin,cos,atan,exp,hypot,PI}=Math;
export function blend(x,a,b){
  const t=limit((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
}
// Elevation in metres. These are broad crests and hollows, separate from
// the wheel-sized details. All route meshes use the same longitudinal datum.
const profileZ=[9.75,19,34,51,76,102,133,164,184,209,237,270,318,346,373,409,437,453,477,520];
const profileY=[0,.11,.42,.03,1.13,.18,1.52,.33,.12,.67,.31,1.47,.04,.65,.09,1.56,.16,.23,.23,.51];
export function grade(d){
  let lo=0,hi=profileZ.length-1;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(d<profileZ[mid])hi=mid;
    else lo=mid;
  }
  return profileY[lo]+(profileY[hi]-profileY[lo])*blend(d,profileZ[lo],profileZ[hi]);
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
  [405,-4.35,.63,.97,-.083,-4],[401.2,-2.96,.41,.73,-.05,-1],
  [397.4,.71,.56,1.33,-.045,2],[392,-.89,.64,.88,-.057,-3],
  [385,1.22,.59,.77,-.038,3],[357,-.92,.62,1.06,-.049,4],
  [349,-3.66,.89,1.3,-.064,4],
  [328,.44,.94,1.12,-.052,-3],[289,-1.25,.49,.67,-.039,-1],
  [282,-4.46,.44,1.14,-.061,1],
  [263,.9,.56,.9,-.044,-2],[239,-.39,.89,1.08,-.051,-4],
  [178,.96,.53,.69,-.125,5],[170,-.9,.33,2.65,-.061,-7],
  [162,.78,.47,1.69,-.074,-8],[155,-.65,.48,.65,-.098,6],
  [148,.38,.52,.76,.053],[144.2,-1.06,.49,1.48,-.066,5],
  [139.1,.97,.33,1.39,-.073,6],[133,-.81,.36,1.94,-.054,-8],
  [126,.755,.53,.91,-.136,7],[119,-.79,.34,2.12,-.06,6],
  [109,-.98,.43,.67,-.065,8],[101,.84,.42,1.64,-.069,5],
  [92,-.84,1.11,.93,.062],
  [80,.81,.49,.86,-.108,-6],[72,.59,.55,.72,-.105,-7],
  [64,-.99,.29,2.49,-.049,7],[58,-.77,.44,.74,-.104,-8],
  [49,.77,.35,1.69,-.064,-5],[41,.9,.69,.88,.059],[31,-.41,.7,.85,-.087,-5],
  [24,.83,.41,1.85,-.078,8],[19.2,-.68,.57,1.04,-.064,-6],
  [14.3,.46,1.1,.82,-.073,5]
];
// A few exposed basins remain dry. Water height is shared by the
// free surface and the tyre emitter, in metres from the road datum.
export function poolLevel(p){
  if(p[4]>=0||p[0]===385||p[0]===109)return -Infinity;
  const d=p[0];
  return grade(d)+(d>FORK?camber(d,p[1]+1.86)-.026:-.042);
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
// The same offset warps the tread UVs and the trough sampled by each tyre.
export const rutOffset=d=>.089*sin(.41*d)+.037*sin(.89*d)+.013*sin(2.21*d);
// Old hand-laid asphalt repairs: centre along route, offset from yellow
// stripe, half-width, half-length and raised (or settled) fill in metres.
// Keep their masks in road coordinates for both the tyres and the mesh.
export const repairs=[
  [452.4,1.15,.72,1.18,.014],[429.2,-2.15,1.07,.68,-.012],
  [409.6,2.82,.57,.93,.016],[406.75,-1.76,.82,.63,.011],
  [403.9,1.06,.83,.63,-.015],[399.3,-2.97,.75,1.21,.015],
  [389.2,2.22,1.02,.82,.021],[373.2,-1.06,.77,2.35,-.014],
  [361.2,2.7,.58,1.18,.018],[332.8,.85,.69,.88,.014],
  [310.2,-1.26,1.12,.81,.01],[291.3,2.69,.72,1.28,-.017],
  [258.9,1.37,.69,1.27,.017],[226.4,-2.04,.74,1.41,-.018]
];
export function repairMask(p,d,x){
  const z=(d-p[0])/p[3];
  if(Math.abs(z)>1.25)return 0;
  const u=(x-p[1]+z*.092)/p[2];
  if(Math.abs(u)>1.25)return 0;
  const r=Math.sqrt(Math.sqrt(u**4+z**4));
  return blend(r+.056*sin(x*13+z*4)+.062*cos(d*17+u*8),1.08,.82);
}
function camber(d,x){
  // The crown sheds water to both drains, with some subsidence under
  // the heavy lane. Keep the intersection level across the fork.
  return (.017-.073*(x/4.18)**2+.008*x*sin(.098*d+.4))*blend(d,FORK,237);
}
export function surface(d,u){
  if(d<2.8)return 0;
  const paved=blend(d,188,FORK), fade=blend(d,2.8,13);
  let h=.002*sin(d*.91)+.003*sin(3.55*d+u)+.004*cos(.24*d);
  if(paved>0){
    // Rain collects where both lanes have settled under wheel traffic.
    const tyre=Math.abs(Math.abs(u+1.86)-1.86)-.88;
    h-=paved*(.013+.0045*sin(.58*d+2*u))*exp(-tyre*tyre/.134);
    const x=u+1.86;
    // Broken camber, frost heaves and sunken patches. Vary each lane
    // independently, retaining a gentle crown for runoff to either bank.
    h+=paved*(camber(d,x)+.009*cos(.37*d+.89*x)
      +.011*sin(.75*x+.61*d)*cos(.45*d-.68*x)
      +.0042*sin(2.35*x-.72*d)*cos(3.11*d+.77*x)
      +.0032*sin(x*5.2+d*1.32)*sin(3.83*d-x));
    for(const p of repairs)if(Math.abs(d-p[0])<1.25*p[3]){
      const f=repairMask(p,d,x);
      h+=p[4]*f-.005*4*f*(1-f);
    }
  }
  if(paved<1){
    const x=u+rutOffset(d),t=Math.abs(x)-.88;
    const worn=.49+.26*sin(.73*d-1.67*x)+.25*cos(.29*d+.97*x);
    const width=.159+.116*worn+.024*cos(2.3*d+3*x);
    const trough=exp(-(t*t)/(width*width));
    // Mud pushed out of a channel builds asymmetric shoulders. Break up
    // the bank with short cross-slopes rather than rippling the entire road.
    const wall=(Math.abs(t)-width*1.43)/.137;
    const roll=.011*sin(1.68*d+u)+.008*cos(3.1*d-2.8*u)+.005*sin(6*d+3*u);
    const lumps=.009*sin(6.4*x-2.14*d+sin(4*d))+.006*cos(13.7*x+4.28*d);
    const ridge=(.018+.027*worn)*exp(-wall*wall)+.028*exp(-x*x/.23);
    const gap=blend(sin(1.2*d+1.4*x)+.52*sin(2.6*d-1.71*x),.43,1.22);
    const cut=(.04+.046*worn)*trough*(1-.62*gap);
    h+=(.005+roll+ridge-cut+lumps*(1-.67*trough))*(1-paved);
  }
  h+=grade(d);
  for(const p of pits)if(Math.abs(d-p[0])<p[3]*1.5&&Math.abs(u-p[1])<p[2]*1.5){
    h+=pitOffset(p,d,u);
    // Leave an earthen sill where the tread re-emerges, so the puddle
    // meets an actual sloping bed even in a particularly deep wheel rut.
    const sill=poolLevel(p)+.008;
    if(h<sill){
      const r=pitRadius(p,d,u);
      h+=(sill-h)*blend(r,.78,.995)*blend(r,1.23,1.12);
    }
  }
  return h*fade;
}
export function roadHeight(d,x){
  const bed=surface(d,x-route(d));
  if(d>=STOP || typeof MansionGrass==='undefined')return bed;
  // The arrival mesh, parked car and walking player share the same apron.
  const apron=MansionGrass.height(x,Math.min(20,d+9.75))+.012*blend(d,4,8);
  return apron+(bed-apron)*blend(d,10.25,STOP);
}
export function vehicle(){
  const s={elevation:grade(START),d:START,x:route(START),yaw:tangent(START),speed:0,steer:0,spin:0,gas:0,brake:0,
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
    // Suspension travel is local to the road datum. Feeding the entire
    // height of a hill to the springs would make it feel like a pothole.
    s.elevation=grade(s.d);
    const c=s.contacts;
    for(let i=0;i<4;i++){
      const side=(i%2?1:-1)*.879,f=i<2?1.814:-1.21;
      const z=s.d-f*cos(s.yaw)-side*sin(s.yaw),wx=s.x-f*sin(s.yaw)+side*cos(s.yaw);
      const u=wx-route(z),world=roadHeight(z,wx),height=world-s.elevation;
      const drop=c[i]-height;
      // A loaded suspension can extend only so quickly over a sharp lip.
      c[i]=Math.max(height,c[i]-dt*2.75);
      // Use vertical wheel speed so the kick is identical at 60 and 240 Hz.
      if(vel>1&&wet>0)s.shock=Math.max(s.shock,wet*Math.min(1,Math.abs(drop)/dt*.143));
      sprayDistance[i]-=vel*dt;
      if(vel>1.4&&sprayDistance[i]<=0){
        for(const p of pits){
          const line=poolLevel(p);
          if(Math.abs(z-p[0])>=p[3]||world+.005>=line||pitRadius(p,z,u)>.84)continue;
          sprayDistance[i]=.16;
          s.sprays.push({x:wx,z,y:line,side:Math.sign(side),yaw:s.yaw,speed:v,depth:line-world});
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
