import {saveCommerce} from './commerce-analytics.js';
import {giftChatMessages} from './gift-chat.js';
import {transferChatMessage} from './transfer-chat.js';
import {telegramRows,loadTelegram,saveTelegram} from './telegram-storage.js';
import {saveMarketing} from './marketing-storage.js';
import {referralRows,loadReferrals,saveReferrals} from './referral-storage.js';
import {campaignChapters} from '../campaign-rules.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Pool} from 'pg';
import {tokenHash} from './security.js';
import {isDeepStrictEqual} from 'node:util';
import {jsonbBulk} from './jsonb-batches.js';
import {PaymentRecords} from './payment-records.js';
import {savePaymentBindings} from './payment-bindings.js';

const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):x;
const encode=x=>JSON.stringify(x),without=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!keys.includes(k)));
const recordKinds=['gearListings','gearOffers','battles','paymentOrders','clans','plantations'];
export function decompose(state,{skipOwnership=false}={}){
 const characters=[],wallets=[],gear=[],ownership=[],records=[],sessions=[],accounts=[],emailAccounts=[],identities=[];
 for(const p of Object.values(state.players||{})){
  const data=without(p,['gear','cash','bank','bankBox','taxiBox','displayBox','box','session']);
  if(data.ledger)data.ledger=data.ledger.slice(-256);if(data.commerce)data.commerce=without(data.commerce,['balanceCents','bonusCents']);
  characters.push({id:p.id,name:p.name||'Player',level:p.level||1,xp:p.xp||0,captured:p.captured||0,crew:p.crew||0,position:p.pos,state:data});
  for(const [currency,balance]of Object.entries({cash:p.cash||0,bank:p.bank||0,bankBox:p.bankBox||0,taxiBox:p.taxiBox||0,displayBox:p.displayBox||0,box:p.box||0,diamonds:(p.commerce?.balanceCents||0)-(p.commerce?.bonusCents||0),bonus_diamonds:p.commerce?.bonusCents||0}))wallets.push({character_id:p.id,currency,balance});
  for(const i of p.gear||[])gear.push({id:i.uid,owner_id:p.id,category:i.category,rarity:i.rarity,upgrade:i.upgrade||0,location:'inventory',data:i});
 }
 if(!skipOwnership)for(const id in state.owned){const o=state.owned[id];ownership.push({building_id:id,owner_id:o.owner,cash:o.cash||0,data:o});}
 for(const kind of recordKinds)for(const [key,v]of Object.entries(state[kind]||{})){
  const id=v.id||key;
  if(kind!=='battles'&&v.item){const i=v.item;gear.push({id:i.uid,owner_id:v.seller||v.from,category:i.category,rarity:i.rarity,upgrade:i.upgrade||0,location:kind==='gearListings'?'market':'trade',data:i});}
  records.push({kind,id,data:v.item?{...without(v,['item']),itemUid:v.item.uid}:v});
 }
 for(const [hash,s]of Object.entries(state.authSessions||{}))sessions.push({token_hash:hash,character_id:s.playerId,expires_at:new Date(s.expiresAt).toISOString(),revoked_at:s.revokedAt?new Date(s.revokedAt).toISOString():null,data:without(s,['playerId','expiresAt','revokedAt'])});
 for(const [username,a]of Object.entries(state.accounts||{}))accounts.push({username,character_id:a.playerId,password_hash:a.passwordHash});
 for(const [email,a]of Object.entries(state.emailAccounts||{}))emailAccounts.push({email,character_id:a.playerId,linked_at:a.linkedAt,verified_at:a.verifiedAt||null});
 for(const i of Object.values(state.authIdentities||{}))identities.push({provider:i.provider,subject:i.subject,character_id:i.playerId,verified_at:i.verifiedAt,label:i.label||null});
 const metadata=without(state,['telegram','authIdentities','players','owned','authSessions','accounts','emailAccounts','commandReceipts','referrals','referralMeta','cartelFinance','cartelFinancePending',...recordKinds]);
 if(state.referrals)metadata.referralMeta={version:state.referrals.version,secret:state.referrals.secret};return {characters,wallets,gear,ownership,records,sessions,accounts,emailAccounts,identities,...referralRows(state),...telegramRows(state),metadata};
}
const keys={telegramAccounts:x=>x.id,telegramChallenges:x=>x.id,telegramClaims:x=>x.id,identities:x=>x.provider+':'+x.subject,referralProfiles:x=>x.character_id,referralLinks:x=>x.invitee_id,referralClicks:x=>x.id,referralAudit:x=>x.id,characters:x=>x.id,wallets:x=>x.character_id+':'+x.currency,gear:x=>x.id,ownership:x=>x.building_id,records:x=>x.kind+':'+x.id,sessions:x=>x.token_hash,accounts:x=>x.username,emailAccounts:x=>x.email};
// JSONB preserves values, not object-key insertion order. Compare JSON values on
// a text mismatch so a harmless reordering does not rewrite rows or bump revisions.
const sameJSON=(a,b)=>a===b||a!==undefined&&isDeepStrictEqual(JSON.parse(a),JSON.parse(b));
export function diff(old,rows,key){const next=new Map(),changed=[],removed=[];for(const row of rows){const id=key(row);if(next.has(id))throw Error('Duplicate persistence record identity');const text=encode(row);next.set(id,text);if(!sameJSON(old.get(id),text))changed.push(row);}for(const id of old.keys())if(!next.has(id))removed.push(id);return {next,changed,removed};}
export function diffOwned(old,owned,ids){const changed=[],removed=[],patch=new Map();for(const id of ids){const o=owned[id];if(!o){if(old.has(id))removed.push(id);continue;}const row={building_id:id,owner_id:o.owner,cash:o.cash||0,data:o},text=encode(row);if(!sameJSON(old.get(id),text)){changed.push(row);patch.set(id,text);}}return {changed,removed,patch};}
function* ownershipIds(owned,old){for(const id in owned)yield id;for(const id of old.keys())if(!Object.hasOwn(owned,id))yield id;}
export class FileStore{
 constructor(file){this.file=file;this.revision=0;this.kind='json-development';}
 async load(){try{const state=JSON.parse(await fs.readFile(this.file,'utf8'));this.transferMessages=Object.values(state.developmentChatTransfers||{});return state;}catch(e){if(e.code==='ENOENT')return {};throw e;}}
 async receipts(state,requests){return new Map(requests.map(r=>[r.player+':'+r.id,state.commandReceipts?.[r.player+':'+r.id]]));}
 async receipt(state,player,id){return state.commandReceipts?.[player+':'+id]||null;}
 async commit(state,context={}){
  const receipts=[...(context.receipts||[]),...(context.receipt?[context.receipt]:[])];const saved={...state,commandReceipts:{...state.commandReceipts},developmentChatTransfers:{...state.developmentChatTransfers}};for(const p of Object.values(state.players||{}))for(const entry of p.ledger||[]){const m=transferChatMessage(p.id,entry);if(m)saved.developmentChatTransfers[m.id]=m;}for(const p of Object.values(state.players||{}))for(const m of giftChatMessages(p.id,p.commerce?.gifts))saved.developmentChatTransfers[m.id]=m;for(const receipt of receipts)saved.commandReceipts[receipt.player+':'+receipt.id]=receipt;
  await fs.mkdir(path.dirname(this.file),{recursive:true});
  await fs.writeFile(this.file+'.tmp',encode(saved));for(let attempt=0;;attempt++){try{await fs.rename(this.file+'.tmp',this.file);break;}catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=5)throw error;await new Promise(resolve=>setTimeout(resolve,20*(attempt+1)));}}state.commandReceipts=saved.commandReceipts;state.developmentChatTransfers=saved.developmentChatTransfers;this.transferMessages=Object.values(saved.developmentChatTransfers);state.cartelFinancePending=[];return ++this.revision;
 }
 async health(){return true;}async close(){}
}
export class PostgresStore{
 constructor({databaseURL,world='sandbox',tls=false,tlsCA=null}){
  this.world=world;this.kind='postgres';this.revision=0;this.baseline=Object.fromEntries(Object.keys(keys).map(k=>[k,new Map()]));
  this.financeSeen=new Set();this.ledgerSeen=new Map();this.ledgerIds=new WeakMap();
  this.options={connectionString:databaseURL,max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:30000};
  this.tls=tls;this.tlsCA=tlsCA;this.failed=false;
  this.paymentRecords=new PaymentRecords(this);
 }
 async open(){
  if(this.tls)this.options.ssl={rejectUnauthorized:true,...(this.tlsCA?{ca:await fs.readFile(this.tlsCA,'utf8')}:{})};
  this.pool=new Pool(this.options);this.pool.on('error',()=>{this.failed=true;});
  try{
   this.writer=await this.pool.connect();this.writer.on('error',()=>{this.failed=true;});
   const lock=await this.writer.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',['mapwars-world:'+this.world]);
   if(!lock.rows[0].acquired)throw Error('This world already has an authoritative writer. Do not run a second simulation against it.');
   await this.writer.query('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
   for(const file of (await fs.readdir(new URL('./migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort()){
    const sql=await fs.readFile(new URL('./migrations/'+file,import.meta.url),'utf8'),checksum=tokenHash(sql),old=await this.writer.query('SELECT checksum FROM schema_migrations WHERE version=$1',[file]);
    if(old.rows.length){if(old.rows[0].checksum!==checksum)throw Error('Applied migration was modified: '+file);continue;}
    await this.writer.query('BEGIN');try{await this.writer.query(sql);await this.writer.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)',[file,checksum]);await this.writer.query('COMMIT');}catch(e){await this.writer.query('ROLLBACK');throw e;}
   }
   return this;
  }catch(error){
   this.writer?.release(true);this.writer=null;await this.pool.end();this.pool=null;throw error;
  }
 }
 async load(){
  const query=(s)=>this.pool.query(s,[this.world]);
  const w=await query('SELECT metadata,revision FROM worlds WHERE id=$1');if(!w.rows.length)return {};
  this.revision=Number(w.rows[0].revision);const s={...w.rows[0].metadata,players:{},owned:{},authSessions:{},accounts:{},emailAccounts:{},gearListings:[],gearOffers:[],battles:{},paymentOrders:{},clans:w.rows[0].metadata.clans||{},plantations:w.rows[0].metadata.plantations||{}};
  const [players,wallets,gear,records,sessions,accounts,emailAccounts]=await Promise.all([
   query('SELECT * FROM characters WHERE world_id=$1'),query('SELECT * FROM wallets WHERE world_id=$1'),query('SELECT * FROM gear_instances WHERE world_id=$1'),query("SELECT * FROM world_records WHERE world_id=$1 AND kind<>'paymentOrders'"),query('SELECT * FROM sessions WHERE world_id=$1'),query('SELECT * FROM accounts WHERE world_id=$1'),query('SELECT * FROM email_accounts WHERE world_id=$1')]);
  for(const row of players.rows)s.players[row.id]={...row.state,gear:[]};
  for(const row of wallets.rows){const p=s.players[row.character_id];if(['diamonds','bonus_diamonds'].includes(row.currency)){p.commerce??={};p.commerce.balanceCents=(p.commerce.balanceCents||0)+Number(row.balance);if(row.currency==='bonus_diamonds')p.commerce.bonusCents=Number(row.balance);}else p[row.currency]=Number(row.balance);}
  const items=new Map(gear.rows.map(i=>[i.id,i.data]));for(const row of gear.rows)if(row.location==='inventory')s.players[row.owner_id].gear.push(row.data);
  // Keyset pages use the existing (world_id,building_id) primary key. Do not
  // retain a second full ownership query result or decomposed ownership array.
  this.baseline.ownership=new Map();let after=null;
  for(;;){
   const page=await this.pool.query('SELECT building_id,data FROM building_ownership WHERE world_id=$1'+(after===null?'':' AND building_id>$2')+' ORDER BY building_id LIMIT 2000',after===null?[this.world]:[this.world,after]);
   for(const row of page.rows){const o=row.data;s.owned[row.building_id]=o;this.baseline.ownership.set(row.building_id,encode({building_id:row.building_id,owner_id:o.owner,cash:o.cash||0,data:o}));}
   if(page.rows.length<2000)break;after=page.rows.at(-1).building_id;
  }
  for(const row of records.rows){const d=row.data.itemUid?{...without(row.data,['itemUid']),item:items.get(row.data.itemUid)}:row.data;if(['battles','paymentOrders','clans','plantations'].includes(row.kind))s[row.kind][row.id]=d;else s[row.kind].push(d);}
  await this.paymentRecords.initialize();
  const resident=await this.pool.query("SELECT id,octet_length(jsonb_build_object('kind',kind,'id',id,'data',data)::text) AS bytes FROM world_records WHERE world_id=$1 AND kind='paymentOrders' LIMIT $2",[this.world,this.paymentRecords.maxResident+1]);
  if(resident.rows.length<=this.paymentRecords.maxResident&&resident.rows.reduce((n,row)=>n+row.bytes,0)<=this.paymentRecords.maxBytes){
   const paymentRows=await this.pool.query("SELECT id,data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id=ANY($2::text[])",[this.world,resident.rows.map(row=>row.id)]);
   for(const row of paymentRows.rows)s.paymentOrders[row.id]=row.data;
  }
  for(const row of sessions.rows)s.authSessions[row.token_hash]={...row.data,playerId:row.character_id,expiresAt:new Date(row.expires_at).getTime(),...(row.revoked_at?{revokedAt:new Date(row.revoked_at).getTime()}:{})};
  for(const row of accounts.rows)s.accounts[row.username]={playerId:row.character_id,passwordHash:row.password_hash};
  for(const row of emailAccounts.rows)s.emailAccounts[row.email]={playerId:row.character_id,linkedAt:Number(row.linked_at),...(row.verified_at?{verifiedAt:Number(row.verified_at)}:{})};
  s.authIdentities={};for(const row of (await query('SELECT * FROM auth_identities WHERE world_id=$1')).rows)s.authIdentities[row.provider+':'+row.subject]={provider:row.provider,subject:row.subject,playerId:row.character_id,verifiedAt:Number(row.verified_at),label:row.label};
  const finance=await query('SELECT data FROM cartel_finance WHERE world_id=$1 ORDER BY at DESC,id DESC LIMIT 256');s.cartelFinance=finance.rows.map(x=>x.data).reverse();this.financeSeen=new Set(s.cartelFinance.map(x=>x.id));
  s.telegram=await loadTelegram(query);s.referrals=await loadReferrals(query,s.referralMeta);delete s.referralMeta;const split=decompose(s,{skipOwnership:true});for(const [key,fn]of Object.entries(keys))if(key!=='ownership')this.baseline[key]=new Map(split[key].map(x=>[fn(x),encode(x)]));return s;
 }
 async receipts(state,requests){
  if(!requests.length)return new Map();
  const result=new Map();const collector={query:async(sql,params)=>{const r=await this.pool.query(sql,params);for(const row of r.rows)result.set(row.character_id+':'+row.request_id,row);return r;}};
  await jsonbBulk(collector,`SELECT r.character_id,r.request_id,r.signature,r.result FROM command_receipts r JOIN jsonb_to_recordset($2) AS x(player text,id text) ON r.character_id=x.player AND r.request_id=x.id WHERE r.world_id=$1`,this.world,requests);
  return result;
 }
 async receipt(state,player,id){const r=await this.pool.query('SELECT signature,result FROM command_receipts WHERE world_id=$1 AND character_id=$2 AND request_id=$3',[this.world,player,id]);return r.rows[0]||null;}
 async commit(state,context={}){
  if(this.failed)throw Error('Database connection lost; authoritative simulation stopped');
  const selectedOwnership=context.ownershipChanges instanceof Set?context.ownershipChanges:null;const skipOwnership=!!selectedOwnership||context.ownershipChanges!==null&&!!context.actions?.length&&context.actions.every(x=>['gearEquip','gearUnequip','gearSeen','move','stop'].includes(x.action?.type));
  const pendingFinance=state.cartelFinancePending||[];if(pendingFinance.some(e=>this.financeSeen.has(e.id))||new Set(pendingFinance.map(e=>e.id)).size!==pendingFinance.length)throw Error('Повторное начисление плантации отклонено');
  const data=decompose(state,{skipOwnership:true}),changes=Object.fromEntries(Object.entries(keys).map(([k,fn])=>[k,k==='ownership'?selectedOwnership?diffOwned(this.baseline[k],state.owned,selectedOwnership):skipOwnership?{next:this.baseline[k],changed:[],removed:[]}:diffOwned(this.baseline[k],state.owned,ownershipIds(state.owned||{},this.baseline[k])):diff(this.baseline[k],data[k],fn)])),revision=this.revision+1,c=this.writer,world=this.world;
  // Counts only: diagnose startup collections without logging IDs or player data.
  this.commitPlan=Object.fromEntries(Object.entries(changes).map(([k,v])=>{const summary={changed:v.changed.length,removed:v.removed.length};if(context.reason==='startup-migration'){let bytes=v.changed.length?2+v.changed.length-1:2,max=0;for(const row of v.changed){const text=(v.patch||v.next).get(keys[k](row)),n=Buffer.byteLength(text);bytes+=n;max=Math.max(max,n+2);}summary.encodedBytes=bytes;summary.maxRecordBytes=max;}return [k,summary];}));
  for(const kind of ['identities','emailAccounts'])for(const row of changes[kind].changed){const old=this.baseline[kind].get(keys[kind](row));if(old&&JSON.parse(old).character_id!==row.character_id)throw Error('Existing identity cannot be reassigned to another character');}
  const journalRows=[],journalIds=new Map();for(const p of Object.values(state.players)){const seen=this.ledgerSeen.get(p.id)||new Set(),occurrences=new Map(),ids=[];for(const entry of p.ledger||[]){let id=this.ledgerIds.get(entry);if(!id){const text=encode(canonical(entry)),occurrence=occurrences.get(text)||0;occurrences.set(text,occurrence+1);id=tokenHash(text+':'+occurrence);this.ledgerIds.set(entry,id);}ids.push(id);if(!seen.has(id))journalRows.push({character_id:p.id,id,at:Math.floor(entry.at||0),data:entry});}journalIds.set(p.id,ids.slice(-256));}const events=[];const event=(type,player,id,payload)=>events.push({event_type:type,character_id:player,entity_id:id,payload});
  for(const row of changes.ownership.changed){const old=this.baseline.ownership.get(row.building_id),prior=old?JSON.parse(old):null;if(prior?.owner_id!==row.owner_id)event('building.captured',row.owner_id,row.building_id,{previousOwner:prior?.owner_id||null,transferredCash:row.cash,building:row.data});}
  for(const id of changes.ownership.removed){const old=JSON.parse(this.baseline.ownership.get(id));event('building.released',old.owner_id,id,{previous:old.data});}
  for(const row of changes.gear.changed){const old=this.baseline.gear.get(row.id);event(old?'gear.changed':'gear.created',row.owner_id,row.id,{previous:old?JSON.parse(old):null,current:row});}
  for(const id of changes.gear.removed){const old=JSON.parse(this.baseline.gear.get(id));event('gear.removed',old.owner_id,id,{previous:old});}
  for(const row of changes.characters.changed){const old=this.baseline.characters.get(row.id),before=old?JSON.parse(old):null;const fields=['level','xp','captured','crew'];const changed=Object.fromEntries(fields.filter(k=>before?.[k]!==row[k]).map(k=>[k,{before:before?.[k]??null,after:row[k]}]));if(Object.keys(changed).length)event('character.progress',row.id,row.id,changed);for(const chapter of row.state.campaign?.completed||[])if(!before?.state?.campaign?.completed?.includes(chapter))event('campaign.chapter.completed',row.id,String(chapter+1),{chapter:chapter+1,xp:campaignChapters[chapter]?.xp,cash:campaignChapters[chapter]?.cash,version:row.state.campaign.version});}
  if(context.reason?.startsWith('auth.'))event(context.reason,context.player||null,null,{});
  for(const entry of [...(context.actions||[]),...(context.action?[context]:[])])event('command.accepted',entry.player||null,entry.action.requestId||null,{type:entry.action.type,id:entry.action.id||null});
  await c.query('BEGIN');
  try{
   await c.query('INSERT INTO worlds(id,revision,metadata) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET revision=EXCLUDED.revision,metadata=EXCLUDED.metadata,updated_at=now()',[world,revision,data.metadata]);
   const bulk=async(sql,rows,extra=[])=>{
    const table=/(?:INSERT INTO|UPDATE|DELETE FROM)\s+([a-z_]+)/i.exec(sql)?.[1]||'recordset';let client=c;
    if(context.reason==='startup-migration'&&rows.length){
     this.commitPlan.writes??={};const summary=this.commitPlan.writes[table]??={rows:0,attemptedBatches:0,encodedBytes:0,maxPayloadBytes:0};summary.rows+=rows.length;
     client={query:async(statement,params)=>{const bytes=Buffer.byteLength(params[1]);summary.attemptedBatches++;summary.encodedBytes+=bytes;summary.maxPayloadBytes=Math.max(summary.maxPayloadBytes,bytes);return c.query(statement,params);}};
    }
    try{return await jsonbBulk(client,sql,world,rows,extra);}catch(error){if(error&&typeof error==='object')error.persistenceCollection=table;throw error;}
   };await bulk(`INSERT INTO player_ledger(world_id,character_id,id,at,data) SELECT $1,character_id,id,at,data FROM jsonb_to_recordset($2) AS x(character_id text,id text,at bigint,data jsonb) ON CONFLICT DO NOTHING`,journalRows);
   await bulk(`INSERT INTO characters(world_id,id,name,level,xp,captured,crew,position,state) SELECT $1,id,name,level,xp,captured,crew,position,state FROM jsonb_to_recordset($2) AS x(id text,name text,level int,xp numeric,captured int,crew int,position jsonb,state jsonb) ON CONFLICT(world_id,id) DO UPDATE SET name=EXCLUDED.name,level=EXCLUDED.level,xp=EXCLUDED.xp,captured=EXCLUDED.captured,crew=EXCLUDED.crew,position=EXCLUDED.position,state=EXCLUDED.state,updated_at=now()`,changes.characters.changed);
   const transferMessages=journalRows.map(r=>transferChatMessage(r.character_id,r.data)).filter(Boolean);
   if(transferMessages.length)await bulk(`INSERT INTO chat_messages(world_id,id,sender_id,recipient_id,channel,body,request_id,created_at,transfer_snapshot) SELECT $1,id::uuid,sender,recipient,'direct',text,"requestId",to_timestamp(at/1000.0),transfer FROM jsonb_to_recordset($2) AS x(id text,sender text,recipient text,text text,"requestId" text,at bigint,transfer jsonb) ON CONFLICT(world_id,sender_id,request_id) DO NOTHING`,transferMessages);
   const giftMessages=changes.characters.changed.flatMap(p=>giftChatMessages(p.id,p.state.commerce?.gifts,this.baseline.characters.has(p.id)?JSON.parse(this.baseline.characters.get(p.id)).state.commerce?.gifts:[]));
   if(giftMessages.length)await bulk(`INSERT INTO chat_messages(world_id,id,sender_id,recipient_id,channel,body,request_id,created_at,gift_snapshot) SELECT $1,id::uuid,sender,recipient,'direct',text,"requestId",to_timestamp(at/1000.0),gift FROM jsonb_to_recordset($2) AS x(id text,sender text,recipient text,text text,"requestId" text,at bigint,gift jsonb) ON CONFLICT(world_id,sender_id,request_id) DO NOTHING`,giftMessages);
   await saveReferrals(bulk,changes);
   await saveTelegram(bulk,changes);
   await saveMarketing(bulk,changes.characters.changed,this.baseline.characters);
   await saveCommerce(bulk,changes.characters.changed,this.baseline.characters);
   const finance=[...new Map([...(state.cartelFinance||[]),...(state.cartelFinancePending||[])].map(e=>[e.id,e])).values()].filter(e=>!this.financeSeen.has(e.id));if(finance.length){const rows=finance.map(data=>({id:data.id,clan_id:data.clanId,event_type:data.type,at:data.at,data})),saved=await bulk('INSERT INTO cartel_finance(world_id,id,clan_id,event_type,at,data) SELECT $1,id,clan_id,event_type,at,data FROM jsonb_to_recordset($2) AS x(id text,clan_id text,event_type text,at bigint,data jsonb) ON CONFLICT DO NOTHING RETURNING id',rows);if(saved.rowCount!==finance.length)throw Error('Повторное начисление плантации отклонено');}
   await bulk(`INSERT INTO wallets(world_id,character_id,currency,balance) SELECT $1,character_id,currency,balance FROM jsonb_to_recordset($2) AS x(character_id text,currency text,balance numeric) ON CONFLICT(world_id,character_id,currency) DO UPDATE SET balance=EXCLUDED.balance`,changes.wallets.changed);
   const ledger=changes.wallets.changed.map(row=>{const old=this.baseline.wallets.get(keys.wallets(row));return {...row,delta:row.balance-(old?JSON.parse(old).balance:0)};}).filter(x=>x.delta!==0);
   if(ledger.length)await bulk(`INSERT INTO currency_ledger(world_id,character_id,currency,delta,balance,reason,request_id,revision) SELECT $1,character_id,currency,delta,balance,$3,$4,$5 FROM jsonb_to_recordset($2) AS x(character_id text,currency text,delta numeric,balance numeric)`,ledger, [context.action?.type||context.reason||'simulation',context.receipt?.id||null,revision]);
   await bulk(`INSERT INTO gear_instances(world_id,id,owner_id,category,rarity,upgrade,location,data) SELECT $1,id,owner_id,category,rarity,upgrade,location,data FROM jsonb_to_recordset($2) AS x(id text,owner_id text,category text,rarity text,upgrade int,location text,data jsonb) ON CONFLICT(world_id,id) DO UPDATE SET owner_id=EXCLUDED.owner_id,category=EXCLUDED.category,rarity=EXCLUDED.rarity,upgrade=EXCLUDED.upgrade,location=EXCLUDED.location,data=EXCLUDED.data,updated_at=now()`,changes.gear.changed);
   if(changes.gear.removed.length)await c.query('DELETE FROM gear_instances WHERE world_id=$1 AND id=ANY($2::text[])',[world,changes.gear.removed]);
   await bulk(`INSERT INTO building_ownership(world_id,building_id,owner_id,cash,data) SELECT $1,building_id,owner_id,cash,data FROM jsonb_to_recordset($2) AS x(building_id text,owner_id text,cash numeric,data jsonb) ON CONFLICT(world_id,building_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,cash=EXCLUDED.cash,data=EXCLUDED.data,revision=building_ownership.revision+1,updated_at=now()`,changes.ownership.changed);
   if(changes.ownership.removed.length)await c.query('DELETE FROM building_ownership WHERE world_id=$1 AND building_id=ANY($2::text[])',[world,changes.ownership.removed]);
   await bulk(`INSERT INTO sessions(world_id,token_hash,character_id,expires_at,revoked_at,data) SELECT $1,token_hash,character_id,expires_at,revoked_at,data FROM jsonb_to_recordset($2) AS x(token_hash text,character_id text,expires_at timestamptz,revoked_at timestamptz,data jsonb) ON CONFLICT(world_id,token_hash) DO UPDATE SET expires_at=EXCLUDED.expires_at,revoked_at=EXCLUDED.revoked_at,data=EXCLUDED.data`,changes.sessions.changed);
   await bulk(`INSERT INTO accounts(world_id,username,character_id,password_hash) SELECT $1,username,character_id,password_hash FROM jsonb_to_recordset($2) AS x(username text,character_id text,password_hash text) ON CONFLICT(world_id,username) DO UPDATE SET password_hash=EXCLUDED.password_hash`,changes.accounts.changed);
   if(changes.emailAccounts.removed.length)await c.query('DELETE FROM email_accounts WHERE world_id=$1 AND email=ANY($2::text[])',[world,changes.emailAccounts.removed]);
   await bulk(`INSERT INTO email_accounts(world_id,email,character_id,linked_at,verified_at) SELECT $1,email,character_id,linked_at,verified_at FROM jsonb_to_recordset($2) AS x(email text,character_id text,linked_at bigint,verified_at bigint) ON CONFLICT(world_id,email) DO UPDATE SET linked_at=EXCLUDED.linked_at,verified_at=EXCLUDED.verified_at`,changes.emailAccounts.changed);
   if(changes.sessions.removed.length)await c.query('DELETE FROM sessions WHERE world_id=$1 AND token_hash=ANY($2::text[])',[world,changes.sessions.removed]);
   if(changes.accounts.removed.length)await c.query('DELETE FROM accounts WHERE world_id=$1 AND username=ANY($2::text[])',[world,changes.accounts.removed]);
   for(const key of changes.identities.removed){const n=key.indexOf(':');await c.query('DELETE FROM auth_identities WHERE world_id=$1 AND provider=$2 AND subject=$3',[world,key.slice(0,n),key.slice(n+1)]);}
   await bulk(`INSERT INTO auth_identities(world_id,provider,subject,character_id,verified_at,label) SELECT $1,provider,subject,character_id,verified_at,label FROM jsonb_to_recordset($2) AS x(provider text,subject text,character_id text,verified_at bigint,label text) ON CONFLICT(world_id,provider,subject) DO UPDATE SET verified_at=EXCLUDED.verified_at,label=EXCLUDED.label WHERE auth_identities.character_id=EXCLUDED.character_id`,changes.identities.changed);
   const recordsWritten=await bulk(`INSERT INTO world_records(world_id,kind,id,data) SELECT $1,kind,id,data FROM jsonb_to_recordset($2) AS x(kind text,id text,data jsonb) ON CONFLICT(world_id,kind,id) DO UPDATE SET data=EXCLUDED.data WHERE world_records.kind<>'paymentOrders' OR CASE WHEN world_records.data->>'recordType'='coinremitterBinding' THEN world_records.data->>'orderId'=EXCLUDED.data->>'orderId' AND EXCLUDED.data->>'recordType'='coinremitterBinding' ELSE coalesce(world_records.data->>'player','')=coalesce(EXCLUDED.data->>'player','') AND coalesce(world_records.data->>'provider','nowpayments')=coalesce(EXCLUDED.data->>'provider','nowpayments') END`,changes.records.changed);
   if(recordsWritten.rowCount!==changes.records.changed.length)throw Object.assign(Error('Payment identity conflict'),{code:'23505'});
   await savePaymentBindings(c,world,changes.records.changed);
   for(const key of changes.records.removed){const n=key.indexOf(':');if(key.slice(0,n)==='paymentOrders')throw Error('Financial records cannot be deleted');await c.query('DELETE FROM world_records WHERE world_id=$1 AND kind=$2 AND id=$3',[world,key.slice(0,n),key.slice(n+1)]);}
   if(events.length)await bulk(`WITH inserted AS (INSERT INTO game_events(world_id,revision,event_type,character_id,entity_id,rules_version,payload) SELECT $1,$3,event_type,character_id,entity_id,'foundation-1',payload FROM jsonb_to_recordset($2) AS x(event_type text,character_id text,entity_id text,payload jsonb) RETURNING id) INSERT INTO outbox(event_id) SELECT id FROM inserted`,events, [revision]);
   // Final account cleanup is committed with world/identity changes. Historical
   // finance remains pseudonymous; messages and uploaded profile images do not.
   for(const row of changes.characters.changed)if(row.state.deleted&&!JSON.parse(this.baseline.characters.get(row.id)||'{}').state?.deleted){
    await c.query('DELETE FROM avatar_images WHERE world_id=$1 AND owner_id=$2',[world,row.id]);
    await c.query("UPDATE chat_messages SET body='Сообщение удалено',transfer_snapshot=NULL,gift_snapshot=NULL,reply_snapshot=CASE WHEN reply_to_id IS NULL THEN NULL ELSE jsonb_build_object('id',reply_to_id,'sender',sender_id,'text','Сообщение удалено') END WHERE world_id=$1 AND sender_id=$2",[world,row.id]);
    await c.query("UPDATE chat_messages SET reply_snapshot=jsonb_set(reply_snapshot,'{text}',to_jsonb('Сообщение удалено'::text)) WHERE world_id=$1 AND reply_snapshot->>'sender'=$2",[world,row.id]);
    await c.query('DELETE FROM chat_reads WHERE world_id=$1 AND player_id=$2',[world,row.id]);
   }
   const receipts=[...(context.receipts||[]),...(context.receipt?[context.receipt]:[])];
   if(receipts.length)await bulk(`INSERT INTO command_receipts(world_id,character_id,request_id,signature,result,revision) SELECT $1,player,id,signature,result,$3 FROM jsonb_to_recordset($2) AS x(player text,id text,signature text,result jsonb)`,receipts, [revision]);
   await c.query('COMMIT');this.paymentRecords.noteCommitted(changes.records.changed,this.baseline.records);for(const p of Object.values(state.players)){if(p.ledger?.length>256)p.ledger=p.ledger.slice(-256);this.ledgerSeen.set(p.id,new Set(journalIds.get(p.id)));}this.revision=revision;this.financeSeen=new Set((state.cartelFinance||[]).map(e=>e.id));state.cartelFinancePending=[];for(const [key,change]of Object.entries(changes))if(change.patch){for(const id of change.removed)this.baseline[key].delete(id);for(const [id,text]of change.patch)this.baseline[key].set(id,text);}else this.baseline[key]=change.next;if(state.referrals?.audit.length>2000){state.referrals.audit.splice(0,state.referrals.audit.length-2000);this.baseline.referralAudit=new Map(referralRows(state).referralAudit.map(row=>[row.id,encode(row)]));}if(state.referrals&&Object.keys(state.referrals.clicks).length>10000){const retained=Object.values(state.referrals.clicks).sort((a,b)=>b.createdAt-a.createdAt).slice(0,10000);state.referrals.clicks=Object.fromEntries(retained.map(c=>[c.id,c]));const ids=new Set(retained.map(c=>c.id));this.baseline.referralClicks=new Map([...this.baseline.referralClicks].filter(([id])=>ids.has(id)));}return revision;
  }catch(e){try{await c.query('ROLLBACK');}catch{this.failed=true;}if(/^08|^57P01$|^ECONN/.test(e.code||''))this.failed=true;throw e;}
 }
 async health(){if(this.failed)return false;await this.pool.query('SELECT 1');return true;}
 async close(){if(this.writer){try{await this.writer.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['mapwars-world:'+this.world]);}finally{this.writer.release();this.writer=null;}}if(this.pool)await this.pool.end();}
}
export async function createStore(cfg,file){return cfg.databaseURL?new PostgresStore(cfg).open():new FileStore(file);}


