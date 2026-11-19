import {tokenHash} from './security.js';
// Called inside the same transaction that creates/updates the character.
export async function saveMarketing(bulk,characters,baseline=new Map()){
 const previous=p=>JSON.parse(baseline.get(p.id)||'{}');
 const rows=characters.filter(p=>{if(p.state.ai||p.state.deleted||!p.state.acquisition?.createdAt)return false;const old=previous(p);return !old.state?.acquisition||!(old.state?.lifetimeCaptures||old.captured||0)&&(p.state.lifetimeCaptures||p.captured||0)>0||old.level<3&&p.level>=3||old.level<10&&p.level>=10;}).map(p=>{
  const a=p.state.acquisition;return {id:tokenHash('marketing:'+p.id),character_id:p.id,at:a.createdAt,method:a.method,visitor_hash:a.visitorHash||null,visit_id:a.visitId||null,source:a.source||'unknown',medium:a.medium||'',campaign:a.campaign||'',captured:(p.state.lifetimeCaptures||p.captured||0)>0,level:p.level};
 });
 await bulk(`INSERT INTO marketing_registrations(world_id,id,character_id,registered_at,method,visitor_hash,visit_id,source,medium,campaign,first_capture_at,level3_at,level10_at)
 SELECT $1,id,character_id,to_timestamp(at/1000.0),method,visitor_hash,visit_id,source,medium,campaign,CASE WHEN captured THEN now() END,CASE WHEN level>=3 THEN now() END,CASE WHEN level>=10 THEN now() END
 FROM jsonb_to_recordset($2) AS x(id text,character_id text,at bigint,method text,visitor_hash text,visit_id uuid,source text,medium text,campaign text,captured boolean,level integer)
 ON CONFLICT(world_id,id) DO UPDATE SET first_capture_at=coalesce(marketing_registrations.first_capture_at,EXCLUDED.first_capture_at),level3_at=coalesce(marketing_registrations.level3_at,EXCLUDED.level3_at),level10_at=coalesce(marketing_registrations.level10_at,EXCLUDED.level10_at)`,rows);
 // Preserve anonymous counts after deletion; remove the link back to the player.
 const removed=characters.filter(p=>p.state.deleted&&!previous(p).state?.deleted).map(p=>({id:p.id}));
 await bulk(`UPDATE marketing_registrations SET character_id=NULL,visitor_hash=NULL,visit_id=NULL WHERE world_id=$1 AND character_id IN (SELECT id FROM jsonb_to_recordset($2) AS x(id text))`,removed);
 await bulk(`DELETE FROM marketing_activity WHERE world_id=$1 AND character_id IN (SELECT id FROM jsonb_to_recordset($2) AS x(id text))`,removed);
}
