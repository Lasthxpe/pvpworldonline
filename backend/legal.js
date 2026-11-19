import fs from 'node:fs';
import {tokenHash,newToken} from './security.js';
import {appendCookie} from './referral-http.js';
const release=JSON.parse(fs.readFileSync(new URL('../legal/release.json',import.meta.url),'utf8'));
export const legalRelease=Object.freeze(release);
export const legalAccepted=p=>!!p?.ai||p?.legalAcceptance?.hash===release.hash;
export function legalCookie(req,name){return new RegExp('(?:^|;\\s*)'+name+'=([a-zA-Z0-9_-]+)(?:;|$)').exec(req.headers.cookie||'')?.[1]||'';}
export function requireLegal(p){if(!legalAccepted(p))throw Object.assign(Error('Прими актуальные правила и подтверди возраст 18+, чтобы продолжить.'),{status:428});}
export function guestLegal(state,req,now=Date.now()){const proof=state.legalEntryProofs?.[tokenHash(legalCookie(req,'pvp_legal_entry'))];return proof?.hash===release.hash&&proof.expiresAt>now?proof:null;}
export function acceptLegal(state,p,proof,method,now=Date.now()){
 if(legalAccepted(p))return p.legalAcceptance;
 if(proof?.hash!==release.hash||proof.adult!==true)throw Object.assign(Error('Подтверди возраст и согласие с правилами.'),{status:428});
 const acceptance={version:release.version,hash:release.hash,at:now,adult:true,method,notice:'privacy-presented'};
 p.legalAcceptance=acceptance;if(typeof proof.referralStorage==='boolean')p.privacyChoice={referralStorage:proof.referralStorage,analyticsStorage:proof.analyticsStorage===true,analyticsVersion:1,at:now,version:release.version};state.legalAcceptanceHistory??={};state.legalAcceptanceHistory[p.id+':'+release.hash]??={player:p.id,...acceptance};return acceptance;
}
export function recoverableLegal(state,p,req,now=Date.now()){
 if(!p||legalAccepted(p))return null;
 const record=state.legalAcceptanceHistory?.[p.id+':'+release.hash];
 if(record?.player===p.id&&record.hash===release.hash&&record.version===release.version&&record.adult===true&&Number.isFinite(record.at))return {record};
 const proof=guestLegal(state,req,now);return proof?.adult===true?{proof}:null;
}
export function recoverLegal(state,p,req,now=Date.now()){
 const evidence=recoverableLegal(state,p,req,now);if(!evidence)return false;
 if(evidence.record){const {player,...record}=evidence.record;p.legalAcceptance={...record};}
 else acceptLegal(state,p,evidence.proof,'verified-entry-proof',now);
 return true;
}
export function legalHTTP({runtime,cfg,send,limits,peer}){return async(req,res,url,p,a)=>{
 if(!url.pathname.startsWith('/api/legal/'))return false;
 const cookie=(name,value,seconds)=>appendCookie(res,name+'='+value+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+seconds+(cfg.production?'; Secure':''));
 if(req.method==='GET'&&url.pathname==='/api/legal/status'){
  if(recoverableLegal(runtime.game.state,p,req))await runtime.run(g=>recoverLegal(g.state,g.state.players[p.id],req),{reason:'legal.acceptance.recovered',player:p.id});
  send(res,200,{...release,authenticated:!!p,accepted:p?legalAccepted(runtime.game.state.players[p.id]):!!guestLegal(runtime.game.state,req),referralStorage:legalCookie(req,'pvp_privacy')==='allow',analyticsStorage:legalCookie(req,'pvp_analytics')==='allow'});return true;
 }
 if(req.method!=='POST')return false;
 if(!limits.allow('legal:'+peer(req),30,60000))throw Object.assign(Error('Подожди минуту.'),{status:429});
 if(url.pathname==='/api/legal/preferences'){
  if(typeof a.referralStorage!=='boolean'||a.analyticsStorage!==undefined&&typeof a.analyticsStorage!=='boolean')throw Error('Выбери настройку хранения.');const analytics=typeof a.analyticsStorage==='boolean'?a.analyticsStorage:legalCookie(req,'pvp_analytics')==='allow';if(p)await runtime.run(g=>{g.state.players[p.id].privacyChoice={referralStorage:a.referralStorage,analyticsStorage:analytics,analyticsVersion:1,at:Date.now(),version:release.version};},{reason:'privacy.choice',player:p.id});cookie('pvp_privacy',a.referralStorage?'allow':'deny',365*86400);cookie('pvp_analytics',analytics?'allow':'deny',180*86400);if(!analytics){cookie('pvp_visitor','',0);cookie('pvp_visit','',0);}
  if(!a.referralStorage){cookie('rmr_ref','',0);cookie('rmr_device','',0);}send(res,200,{ok:true});return true;
 }
 if(url.pathname!=='/api/legal/accept')return false;
 if(a.version!==release.version||a.hash!==release.hash||a.adult!==true||a.terms!==true)throw Object.assign(Error('Подтверди возраст 18+ и принятие актуальных правил.'),{status:400});
 const now=Date.now(),proof={hash:release.hash,adult:true,referralStorage:legalCookie(req,'pvp_privacy')==='allow',analyticsStorage:legalCookie(req,'pvp_analytics')==='allow',at:now,expiresAt:now+3600000},entry=newToken();
 await runtime.run(g=>{if(p)acceptLegal(g.state,g.state.players[p.id],proof,'login',now);else{g.state.legalEntryProofs??={};for(const [k,v]of Object.entries(g.state.legalEntryProofs))if(v.expiresAt<=now)delete g.state.legalEntryProofs[k];if(Object.keys(g.state.legalEntryProofs).length>=2000)throw Error('Попробуй немного позже.');g.state.legalEntryProofs[tokenHash(entry)]=proof;}},{reason:'legal.accepted',player:p?.id});
 if(!p)cookie('pvp_legal_entry',entry,3600);send(res,200,{ok:true,version:release.version});return true;
};}
