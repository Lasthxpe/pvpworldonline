import {commerceReport} from './commerce-analytics.js';
import {Pool} from 'pg';
import {newToken,tokenHash} from './security.js';
import {appendCookie,privateCookie} from './referral-http.js';
export const marketingZone='Asia/Jerusalem';
export const israelDay=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:marketingZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const marketingConsent=req=>/(?:^|;\s*)pvp_analytics=allow(?:;|$)/.test(req.headers.cookie||'');
export const marketingCookie=(req,name)=>new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9-]{32,64})(?:;|$)').exec(req.headers.cookie||'')?.[1]||'';
const clean=(value,max=80)=>String(value||'').normalize('NFKC').replace(/[^\p{L}\p{N} ._:/-]/gu,'').trim().slice(0,max);
export function campaignTags(input,origin){
 let ref='';try{const u=new URL(input.referrer);if(/^https?:$/.test(u.protocol)&&u.origin!==origin)ref=u.hostname.slice(0,100);}catch{}
 return {source:clean(input.source)||ref||'direct',medium:clean(input.medium,40),campaign:clean(input.campaign),content:clean(input.content),device:['phone','tablet'].includes(input.device)?input.device:'desktop'};
}
export function reportDates(params,now=new Date()){
 const today=israelDay(now),end=params.get('to')||today,start=params.get('from')||new Date(Date.parse(today+'T12:00:00Z')-6*86400000).toISOString().slice(0,10),valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(!valid(start)||!valid(end)||start>end||end>today||(Date.parse(end)-Date.parse(start))/86400000>365)throw Object.assign(Error('Выбери даты: не больше года и без будущих дней.'),{status:400});
 return {from:start,to:end};
}
export class Marketing{
 constructor(store,{production=false,origin='http://localhost:8770'}={}){this.store=store;this.pool=store.pool?.options?new Pool({...store.pool.options,max:2,statement_timeout:5000,query_timeout:7000,application_name:'pvp-marketing'}):store.pool;this.production=production;this.origin=origin;this.activityDay='';this.activeIds=new Set();this.reportCache=new Map();this.pendingReports=new Map();}
 async initialize(){if(this.pool)await this.pool.query('INSERT INTO commerce_reporting_start(world_id) VALUES($1) ON CONFLICT DO NOTHING',[this.store.world]);if(this.pool)await this.pool.query('INSERT INTO marketing_settings(world_id) VALUES($1) ON CONFLICT DO NOTHING',[this.store.world]);}
 async visit(req,res,input){
  if(input.authReturn===true||!marketingConsent(req)||/bot|crawler|spider|preview|facebookexternalhit|TelegramBot/i.test(req.headers['user-agent']||''))return {ok:true,counted:false};
  const id=typeof input.id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(input.id)?input.id:null;if(!id)throw Object.assign(Error('Некорректное открытие страницы'),{status:400});
  if(!this.pool)return {ok:true,counted:false};
  const visitor=marketingCookie(req,'pvp_visitor')||newToken(),tags=campaignTags(input,this.origin);
  await this.pool.query(`INSERT INTO marketing_visits(world_id,id,visitor_hash,source,medium,campaign,content,device) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,[this.store.world,id,tokenHash(visitor),tags.source,tags.medium,tags.campaign,tags.content,tags.device]);
  appendCookie(res,privateCookie('pvp_visitor',visitor,180*86400,this.production));appendCookie(res,privateCookie('pvp_visit',id,30*86400,this.production));return {ok:true,counted:true};
 }
 async registration(player,req,method='guest',now=Date.now()){
  if(player.ai||player.acquisition)return;
  const record={createdAt:now,method:['email','google'].includes(method)?method:'guest',source:'unknown'};
  const id=marketingCookie(req,'pvp_visit'),visitor=marketingCookie(req,'pvp_visitor');
  if(id&&visitor&&marketingConsent(req)&&this.pool){try{const {rows}=await this.pool.query(`SELECT id,visitor_hash,source,medium,campaign FROM marketing_visits WHERE world_id=$1 AND id=$2 AND visitor_hash=$3 AND visited_at>now()-interval '30 days'`,[this.store.world,id,tokenHash(visitor)]);const v=rows[0];if(v)Object.assign(record,{visitId:v.id,visitorHash:v.visitor_hash,source:v.source,medium:v.medium,campaign:v.campaign});}catch{}}
  player.acquisition=record;
 }
 async active(players,now=new Date()){
  if(!this.pool)return;const day=israelDay(now);if(day!==this.activityDay){this.activityDay=day;this.activeIds.clear();}
  const ids=players.filter(p=>p&&!p.ai&&!p.deleted&&!this.activeIds.has(p.id)).map(p=>p.id);if(!ids.length)return;
  await this.pool.query(`INSERT INTO marketing_activity(world_id,day,character_id) SELECT $1,$2,id FROM unnest($3::text[]) AS id ON CONFLICT DO NOTHING`,[this.store.world,day,ids]);for(const id of ids)this.activeIds.add(id);
 }
 async cleanup(){if(!this.pool)return;const p=this.pool,w=this.store.world;await p.query("DELETE FROM commerce_events WHERE world_id=$1 AND at<now()-interval '365 days'",[w]);await p.query(`DELETE FROM marketing_admin_sessions WHERE world_id=$1 AND expires_at<now()`,[w]);await p.query(`DELETE FROM marketing_visits WHERE world_id=$1 AND visited_at<now()-interval '365 days'`,[w]);await p.query(`DELETE FROM marketing_activity WHERE world_id=$1 AND day<(now() AT TIME ZONE 'Asia/Jerusalem')::date-365`,[w]);await p.query(`UPDATE marketing_registrations SET visitor_hash=NULL,visit_id=NULL WHERE world_id=$1 AND registered_at<now()-interval '365 days' AND visitor_hash IS NOT NULL`,[w]);}
 async close(){if(this.pool&&this.pool!==this.store.pool)await this.pool.end();}
 async report(params){
  const dates=reportDates(params),key=dates.from+':'+dates.to,hit=this.reportCache.get(key);if(hit&&Date.now()-hit.at<30000)return hit.data;if(this.pendingReports.has(key))return this.pendingReports.get(key);
  const task=this.queryReport(dates).catch(()=>{throw Object.assign(Error('Статистика временно недоступна. Попробуй чуть позже.'),{status:503});});this.pendingReports.set(key,task);try{const data=await task;this.reportCache.set(key,{at:Date.now(),data});while(this.reportCache.size>12)this.reportCache.delete(this.reportCache.keys().next().value);return data;}finally{this.pendingReports.delete(key);}
 }
 async queryReport(dates){
  const pool=this.pool;if(!pool)throw Object.assign(Error('Отчёт работает с PostgreSQL.'),{status:503});const args=[this.store.world,dates.from,dates.to],range=`visited_at>=($2::date::timestamp AT TIME ZONE 'Asia/Jerusalem') AND visited_at<(($3::date+1)::timestamp AT TIME ZONE 'Asia/Jerusalem')`,regRange=range.replaceAll('visited_at','registered_at');
  const q=(sql,params=args)=>pool.query(sql,params).then(r=>r.rows);
  const [visits,registrations,activity,payments,days,sources,retention,settings]=await Promise.all([
   q(`SELECT count(*)::int AS visits,count(DISTINCT visitor_hash)::int AS visitors,count(*) FILTER(WHERE device='phone')::int AS phones FROM marketing_visits WHERE world_id=$1 AND ${range}`),
   q(`SELECT count(*)::int AS registrations,count(*) FILTER(WHERE method='guest')::int AS guest,count(*) FILTER(WHERE method='email')::int AS email,count(*) FILTER(WHERE method='google')::int AS google,count(*) FILTER(WHERE first_capture_at IS NOT NULL)::int AS captured,count(*) FILTER(WHERE level3_at IS NOT NULL)::int AS level3,count(*) FILTER(WHERE level10_at IS NOT NULL)::int AS level10 FROM marketing_registrations WHERE world_id=$1 AND ${regRange}`),
   q(`SELECT count(DISTINCT character_id)::int AS active FROM marketing_activity WHERE world_id=$1 AND day BETWEEN $2::date AND $3::date`),
   q(`SELECT count(*)::int AS deposits,count(DISTINCT character_id)::int AS payers,coalesce(sum(amount_usd_cents),0)::bigint::text AS revenue FROM payment_order_report WHERE world_id=$1 AND mode='live' AND credited_at>=($2::date::timestamp AT TIME ZONE 'Asia/Jerusalem') AND credited_at<(($3::date+1)::timestamp AT TIME ZONE 'Asia/Jerusalem')`),
   q(`WITH days AS(SELECT generate_series($2::date,$3::date,interval '1 day')::date AS day),v AS(SELECT (visited_at AT TIME ZONE 'Asia/Jerusalem')::date AS day,count(*)::int AS visits,count(DISTINCT visitor_hash)::int AS visitors FROM marketing_visits WHERE world_id=$1 AND ${range} GROUP BY 1),r AS(SELECT (registered_at AT TIME ZONE 'Asia/Jerusalem')::date AS day,count(*)::int AS registrations FROM marketing_registrations WHERE world_id=$1 AND ${regRange} GROUP BY 1),a AS(SELECT day,count(*)::int AS active FROM marketing_activity WHERE world_id=$1 AND day BETWEEN $2::date AND $3::date GROUP BY 1) SELECT to_char(days.day,'YYYY-MM-DD') AS day,coalesce(v.visits,0) AS visits,coalesce(v.visitors,0) AS visitors,coalesce(r.registrations,0) AS registrations,coalesce(a.active,0) AS active FROM days LEFT JOIN v USING(day) LEFT JOIN r USING(day) LEFT JOIN a USING(day) ORDER BY days.day`),
   q(`WITH v AS(SELECT source,medium,campaign,count(*)::int AS visits,count(DISTINCT visitor_hash)::int AS visitors FROM marketing_visits WHERE world_id=$1 AND ${range} GROUP BY 1,2,3),r AS(SELECT source,medium,campaign,count(*)::int AS registrations,count(*) FILTER(WHERE method='guest')::int AS guest,count(*) FILTER(WHERE method='email')::int AS email,count(*) FILTER(WHERE method='google')::int AS google,count(*) FILTER(WHERE first_capture_at IS NOT NULL)::int AS captured FROM marketing_registrations WHERE world_id=$1 AND ${regRange} GROUP BY 1,2,3) SELECT coalesce(v.source,r.source) AS source,coalesce(v.medium,r.medium) AS medium,coalesce(v.campaign,r.campaign) AS campaign,coalesce(v.visits,0) AS visits,coalesce(v.visitors,0) AS visitors,coalesce(r.registrations,0) AS registrations,coalesce(r.guest,0) AS guest,coalesce(r.email,0) AS email,coalesce(r.google,0) AS google,coalesce(r.captured,0) AS captured FROM v FULL JOIN r USING(source,medium,campaign) ORDER BY visits DESC,registrations DESC,source LIMIT 100`),
   q(`WITH cohort AS(SELECT character_id,(registered_at AT TIME ZONE 'Asia/Jerusalem')::date AS day FROM marketing_registrations WHERE world_id=$1 AND ${regRange}),nowday AS(SELECT (now() AT TIME ZONE 'Asia/Jerusalem')::date AS today) SELECT count(*) FILTER(WHERE day+1<today)::int AS eligible1,count(*) FILTER(WHERE day+7<today)::int AS eligible7,count(*) FILTER(WHERE day+1<today AND EXISTS(SELECT 1 FROM marketing_activity a WHERE a.world_id=$1 AND a.character_id=cohort.character_id AND a.day=cohort.day+1))::int AS returned1,count(*) FILTER(WHERE day+7<today AND EXISTS(SELECT 1 FROM marketing_activity a WHERE a.world_id=$1 AND a.character_id=cohort.character_id AND a.day=cohort.day+7))::int AS returned7 FROM cohort CROSS JOIN nowday`),
   q(`SELECT started_at FROM marketing_settings WHERE world_id=$1`,[this.store.world])
  ]);
  // A true visitor-to-signup rate uses matching visitor IDs, never all signups / page views.
  const converted=await q(`SELECT count(DISTINCT v.visitor_hash)::int AS converted FROM marketing_visits v WHERE v.world_id=$1 AND ${range} AND EXISTS(SELECT 1 FROM marketing_registrations r WHERE r.world_id=$1 AND r.visitor_hash=v.visitor_hash AND r.registered_at>=v.visited_at AND r.registered_at<(($3::date+1)::timestamp AT TIME ZONE 'Asia/Jerusalem'))`);
  return {...dates,commerce:await commerceReport(pool,this.store.world,dates),timezone:marketingZone,startedAt:settings[0]?.started_at||null,updatedAt:new Date().toISOString(),totals:{...visits[0],...registrations[0],...activity[0],...payments[0],converted:converted[0].converted},days,sources,retention:retention[0]};
 }
}
