const DAY=86400000;
// Execute only inside the single-writer runtime, so reloads cannot resurrect
// expired identities or race with current snapshots. Reward tombstones survive.
export async function runRetention({runtime,store,chat,avatars},now=Date.now()){
 await runtime.run(g=>{
  const s=g.state;
  for(const [hash,t]of Object.entries(s.telegram?.challenges||{}))if(t.expiresAt<=now)delete s.telegram.challenges[hash];
  for(const [id,link]of Object.entries(s.telegram?.links||{}))if(s.players[id]?.deleted){if(link.rewardClaimed)link.profile={id:link.telegramUserId};else delete s.telegram.links[id];}else if(!link.rewardClaimed&&link.expiresAt<now-30*DAY)delete s.telegram.links[id];
  for(const [id,at]of Object.entries(s.telegramProcessed||{}))if(at<now-7*DAY)delete s.telegramProcessed[id];
  for(const p of Object.values(s.players||{}))if(p.acquisition?.createdAt<now-365*DAY){delete p.acquisition.visitorHash;delete p.acquisition.visitId;}
  for(const [key,v]of Object.entries(s.legalEntryProofs||{}))if(v.expiresAt<=now)delete s.legalEntryProofs[key];
  for(const [key,v]of Object.entries(s.authSessions||{}))if(Math.min(v.expiresAt,v.revokedAt||Infinity)<now-90*DAY)delete s.authSessions[key];
  const closed=new Set(Object.entries(s.accountLifecycle||{}).filter(([,d])=>d.finalizedAt&&d.finalizedAt<now-365*DAY).map(([id])=>id));
  for(const profile of Object.values(s.referrals?.profiles||{}))if(closed.has(profile.id))profile.identities=[];
  for(const link of Object.values(s.referrals?.links||{}))if(closed.has(link.id)||closed.has(link.referrerId)){delete link.evidence;delete link.observations;delete link.lastEvidence;delete link.signup;}
  if(s.referrals){for(const e of s.referrals.audit||[])if([e.player,e.invitee,e.referrer].some(id=>closed.has(id)))delete e.evidence;for(const [id,c]of Object.entries(s.referrals.clicks||{}))if(c.expiresAt<now)delete s.referrals.clicks[id];}
 },{reason:'privacy.retention'});
 if(store.pool)await runtime.enqueue(async()=>{
  const c=await store.pool.connect();try{await c.query('BEGIN');const world=store.world;
   // Clear quote copies first to satisfy reply foreign keys and pair constraint.
   await c.query('DELETE FROM telegram_bot_updates WHERE world_id=$1 AND handled_at<$2',[world,new Date(now-7*DAY)]);
   await c.query(`UPDATE chat_messages SET reply_to_id=NULL,reply_snapshot=NULL WHERE world_id=$1 AND reply_to_id IN (SELECT id FROM chat_messages WHERE world_id=$1 AND created_at<$2)`,[world,new Date(now-180*DAY)]);
   await c.query('DELETE FROM chat_messages WHERE world_id=$1 AND created_at<$2',[world,new Date(now-180*DAY)]);
   await c.query('DELETE FROM outbox WHERE processed_at IS NOT NULL AND event_id IN (SELECT id FROM game_events WHERE world_id=$1 AND occurred_at<$2)',[world,new Date(now-90*DAY)]);
   await c.query('DELETE FROM game_events e WHERE world_id=$1 AND occurred_at<$2 AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.event_id=e.id)',[world,new Date(now-90*DAY)]);
   await c.query('DELETE FROM referral_clicks WHERE world_id=$1 AND expires_at<$2',[world,now]);
   const closed=`SELECT id FROM characters WHERE world_id=$1 AND COALESCE((state->>'accountDeletedAt')::bigint,0)>0 AND (state->>'accountDeletedAt')::bigint<$2`;
   await c.query(`DELETE FROM referral_identity_observations WHERE world_id=$1 AND character_id IN (${closed})`,[world,now-365*DAY]);
   // Keep immutable reward ledger and qualification history; scrub identity payloads.
   await c.query(`UPDATE referral_audit SET data=data-'evidence' WHERE world_id=$1 AND (character_id IN (${closed}) OR invitee_id IN (${closed}) OR referrer_id IN (${closed}))`,[world,now-365*DAY]);
   await c.query(`UPDATE referral_profiles SET data=jsonb_set(data,'{identities}','[]'::jsonb) WHERE world_id=$1 AND character_id IN (${closed})`,[world,now-365*DAY]);
   await c.query(`UPDATE referral_links SET data=data-'evidence'-'observations'-'lastEvidence'-'signup' WHERE world_id=$1 AND (invitee_id IN (${closed}) OR referrer_id IN (${closed}))`,[world,now-365*DAY]);
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 });else if(chat?.file){
  await chat.tail;await chat.ready;const expired=new Set(chat.messages.filter(m=>m.at<now-180*DAY).map(m=>m.id));chat.messages=chat.messages.filter(m=>!expired.has(m.id));for(const m of chat.messages)if(expired.has(m.reply?.id))m.reply=null;
  const fs=await import('node:fs/promises'),rows=chat.messages.map(message=>({kind:'message',message}));for(const [key,at]of chat.reads){const i=key.indexOf(':');rows.push({kind:'read',user:key.slice(0,i),thread:key.slice(i+1),at});}await fs.writeFile(chat.file+'.retention.tmp',rows.map(x=>JSON.stringify(x)).join('\n')+'\n');await fs.rename(chat.file+'.retention.tmp',chat.file);
 }
 avatars?.cache.clear();
}
