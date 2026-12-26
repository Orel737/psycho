'use strict';
// Host-only pursuit and local apparition cues share no player state.
const GhostAttention = (() => {
  function memory() {
    return {lastId:null, lastSeen:null, seenFor:0, listenIn:0, heard:null, heardFor:0};
  }

  // Doors can be pushed open by navigation. They still block vision and hits.
  function behindDoor(a,b,doors) {
    for(const door of doors) {
      const c=door.collider;
      if(!c?.active || door.open || (a.y||0)+1.3<c.minY || (a.y||0)+.3>c.maxY) continue;
      const n=c.maxX-c.minX>c.maxZ-c.minZ?'z':'x', u=n==='x'?'z':'x';
      const mid=n==='x'?(c.minX+c.maxX)/2:(c.minZ+c.maxZ)/2;
      if((a[n]-mid)*(b[n]-mid)>0 || a[n]===b[n]) continue;
      const at=a[u]+(b[u]-a[u])*(mid-a[n])/(b[n]-a[n]);
      if(u==='x'?at>=c.minX&&at<=c.maxX:at>=c.minZ&&at<=c.maxZ) return true;
    }
    return false;
  }

  function sense(mem,dt,ghost,players,kind,prey,visible,roomNode) {
    mem.seenFor-=dt; mem.heardFor-=dt; mem.listenIn-=dt;
    if(mem.seenFor<=0) mem.lastSeen=null;
    if(mem.heardFor<=0) mem.heard=null;
    const banshee=kind==='banshee';
    if(banshee && prey!==mem.lastId) Object.assign(mem,memory(),{lastId:prey});
    let target=null, loudest=null, best=Infinity, strength=0;
    for(const [id,p] of players) {
      if(!p.alive || p.hidden || (banshee && id!==prey) || Math.abs((p.y||0)-(ghost.y||0))>1.35) continue;
      const d=Math.hypot(p.x-ghost.x,p.z-ghost.z);
      // Keep a small bias towards a visible quarry to avoid oscillating between teammates.
      const cost=d-(id===mem.lastId?.65:0);
      if(cost<best && visible(p)) {
        target={...p,id}; best=cost;
      } else if(!target && mem.listenIn<=0) {
        const radius=p.talking?10.5:p.toolId==='spiritBox'?8:p.flashOn||p.uvOn?5:0;
        if(radius-d>strength) { strength=radius-d; loudest=p; }
      }
    }
    if(target) {
      mem.lastId=target.id;
      mem.lastSeen={x:target.x,y:target.y||0,z:target.z};
      mem.seenFor=kind==='oni'?5.4:3.7;
      mem.heard=null;
      mem.listenIn=.45;
    } else if(mem.listenIn<=0) {
      mem.listenIn=.8;
      if(loudest) {
        // Audio points to a fixed navigation landmark. Never steer to an unseen player.
        const node=roomNode(loudest);
        if(node) {
          mem.heard={x:node.x,y:node.y||0,z:node.z};
          mem.heardFor=3.2;
        }
      }
    }
    return {target,clue:target?null:mem.lastSeen||mem.heard};
  }
  function reached(mem,clue) {
    if(clue===mem.lastSeen) mem.lastSeen=null;
    if(clue===mem.heard) mem.heard=null;
  }

  // Looking away before the signal locks cancels the scene. It never steals the camera.
  function noticeTV(state,dt,looking,kind) {
    if(!looking || state.tvUsed) {state.tvFocus=0;return false;}
    state.tvFocus+=dt;
    const hold=kind==='phantom'?.72:kind==='shade'?1.6:1.15;
    if(state.tvFocus<hold) return false;
    state.tvUsed=true; state.tvFocus=0;
    return true;
  }
  return {memory,behindDoor,sense,reached,noticeTV};
})();
