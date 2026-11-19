// Store one timestamp per character, independent of the number of devices.
export function recordPlayerPresence(g,ids,now=Date.now()){
 for(const id of new Set(ids)){const p=g.state.players[id];if(p&&!p.ai&&!p.deleted)p.lastOnlineAt=Math.max(p.lastOnlineAt||0,now);}
}
export function restorePlayerPresence(g,now=Date.now()){
 for(const session of Object.values(g.state.authSessions||{})){
  const at=Math.min(now,session.lastSeenAt||session.createdAt||0),p=g.state.players[session.playerId];
  if(p&&!p.ai&&!p.deleted&&at>(p.lastOnlineAt||0))p.lastOnlineAt=at;
 }
}
