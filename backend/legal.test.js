import test from 'node:test';import assert from 'node:assert/strict';
import {legalRelease,acceptLegal,legalAccepted,guestLegal,requireLegal,legalHTTP,recoverLegal} from './legal.js';
import {tokenHash} from './security.js';import {decompose} from './store.js';
const proof=()=>({hash:legalRelease.hash,adult:true,expiresAt:Date.now()+60000});

test('current server history restores consent without changing original acceptance time',()=>{
 const s={players:{a:{id:'a'},b:{id:'b'}}},p=s.players.a;acceptLegal(s,p,proof(),'test',123);delete p.legalAcceptance;
 assert.ok(recoverLegal(s,p,{headers:{}}));assert.equal(p.legalAcceptance.at,123);requireLegal(p);
 assert.equal(recoverLegal(s,s.players.b,{headers:{}}),false);
 delete p.legalAcceptance;s.legalAcceptanceHistory['a:'+legalRelease.hash].hash='old';assert.equal(recoverLegal(s,p,{headers:{}}),false);
});
test('login attaches only valid unexpired server entry proof; forged cookies and local flags do not count',()=>{
 const p={id:'a'},s={players:{a:p},legalEntryProofs:{[tokenHash('secret')]:proof()}},req={headers:{cookie:'pvp_legal_entry=secret'}};
 assert.equal(recoverLegal(s,p,{headers:{cookie:'pvp_legal_entry=1.0'}}),false);
 assert.equal(recoverLegal(s,p,req,Date.now()+120000),false);
 assert.ok(recoverLegal(s,p,req));requireLegal(p);assert.equal(p.legalAcceptance.method,'verified-entry-proof');
 assert.equal(recoverLegal(s,p,req),false);
});

test('authenticated status recovers entry proof durably before reporting accepted',async()=>{
 const p={id:'a'},state={players:{a:p},legalEntryProofs:{[tokenHash('secret')]:proof()}};let response,commits=0;
 const runtime={game:{state},run:async f=>{commits++;return f({state});}},handler=legalHTTP({runtime,cfg:{},send:(r,s,d)=>response=d,limits:{allow:()=>true},peer:()=>''});
 const req={method:'GET',headers:{cookie:'pvp_legal_entry=secret'}},url=new URL('https://test/api/legal/status');
 await handler(req,{},url,p);assert.equal(response.accepted,true);assert.equal(commits,1);requireLegal(p);
 await handler(req,{},url,p);assert.equal(response.accepted,true);assert.equal(commits,1);
});
test('terms require explicit age confirmation and current document hash; once per version; persisted evidence',()=>{
 const s={players:{a:{id:'a'}}},p=s.players.a;assert.throws(()=>requireLegal(p),{status:428});
 assert.throws(()=>acceptLegal(s,p,{...proof(),adult:false},'test'));assert.throws(()=>acceptLegal(s,p,{...proof(),hash:'old'},'test'));
 acceptLegal(s,p,proof(),'test',123);requireLegal(p);assert.equal(p.legalAcceptance.at,123);acceptLegal(s,p,proof(),'test',456);assert.equal(p.legalAcceptance.at,123);
 const saved=decompose(s);assert.equal(saved.characters[0].state.legalAcceptance.hash,legalRelease.hash);assert.equal(Object.keys(saved.metadata.legalAcceptanceHistory).length,1);
 const reloaded=JSON.parse(JSON.stringify(s));assert.ok(legalAccepted(reloaded.players.a));reloaded.players.a.legalAcceptance.hash='previous';assert.throws(()=>requireLegal(reloaded.players.a));
});
test('guest approval expires and cannot be forged by setting a version cookie',()=>{
 const s={legalEntryProofs:{[tokenHash('secret')]:proof()}};assert.ok(guestLegal(s,{headers:{cookie:'pvp_legal_entry=secret'}}));assert.equal(guestLegal(s,{headers:{cookie:'pvp_legal_entry=1.0'}}),null);
 assert.equal(guestLegal(s,{headers:{cookie:'pvp_legal_entry=secret'}},Date.now()+120000),null);
});
test('legal API validates checkboxes, records authenticated acceptance and keeps preference independent',async()=>{
 const state={players:{a:{id:'a'}}},runtime={game:{state},run:async f=>f({state})};let response,cookies=[];
 const handler=legalHTTP({runtime,cfg:{production:true},send:(r,s,d)=>response={status:s,data:d},limits:{allow:()=>true},peer:()=>''}),res={getHeader:()=>cookies,setHeader:(k,v)=>cookies=v},req={method:'POST',headers:{}};
 await assert.rejects(handler(req,res,new URL('https://test/api/legal/accept'),state.players.a,{version:legalRelease.version,hash:legalRelease.hash,adult:false,terms:true}));
 await handler(req,res,new URL('https://test/api/legal/preferences'),null,{referralStorage:false});assert.ok(cookies.some(x=>x.startsWith('rmr_device=;')));assert.equal(legalAccepted(state.players.a),false);
 await handler(req,res,new URL('https://test/api/legal/accept'),state.players.a,{version:legalRelease.version,hash:legalRelease.hash,adult:true,terms:true});assert.ok(legalAccepted(state.players.a));assert.equal(response.status,200);
});
