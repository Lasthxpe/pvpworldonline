import test from 'node:test';import assert from 'node:assert/strict';import {randomNickname} from './nickname-generator.js';import {authenticationHTTP} from './auth-http.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';import {AccountService} from './account-service.js';
test('generator skips case-insensitive collisions without changing player state',()=>{
 const players={a:{name:'NEONFALCON1000'},b:{name:'Taken'}},before=JSON.stringify(players),sequence=[0,0,1000,0,0,1001];assert.equal(randomNickname(players,()=>sequence.shift()),'NeonFalcon1001');assert.equal(JSON.stringify(players),before);
 for(let i=0;i<500;i++){const name=randomNickname(players);assert.match(name,/^[A-Za-z][A-Za-z0-9]{1,23}$/);assert.ok(!Object.values(players).some(p=>p.name.toLowerCase()===name.toLowerCase()));players['qa-'+i]={name};}
});
test('collisions have a bounded retry limit',()=>{let calls=0;assert.throws(()=>randomNickname({a:{name:'NeonFalcon1000'}},(...args)=>{calls++;return args.length===2?1000:0;}),/свободный никнейм/);assert.equal(calls,64*3);});
test('public suggestion endpoint is rate limited and never registers an account',async()=>{
 const state={players:{a:{name:'Explorer'}}},before=JSON.stringify(state);let response,allowed=true,key;
 const h=authenticationHTTP({runtime:{game:{state}},cfg:{production:false},mail:{enabled:false},emailLogin:{},limits:{allow:k=>{key=k;return allowed;}},peer:()=> 'qa-ip',send:(res,status,data)=>response={status,data},setCookie:()=>{throw Error('No session should be created');}});
 const req={method:'GET',headers:{}},url=new URL('https://pvpworld.online/api/auth/nickname');assert.equal(await h.handle(req,{},url,null,null),true);assert.equal(response.status,200);assert.match(response.data.name,/^[A-Za-z]+[0-9]{4}$/);assert.equal(key,'nickname:qa-ip');assert.equal(JSON.stringify(state),before);
 allowed=false;await assert.rejects(h.handle(req,{},url,null,null),e=>e.status===429);assert.equal(JSON.stringify(state),before);
});
test('two registrations racing for one suggested name cannot create duplicate characters',async()=>{
 const g=new Engine([],{nearest:point=>({point})}),rt=new Runtime(g,{commit:async()=>{}}),accounts=new AccountService(rt);let a,b;
 await rt.run(g=>{a=accounts.finish(g,{provider:'google',subject:'qa-a'},{purpose:'login',browserHash:'qa-a'});b=accounts.finish(g,{provider:'google',subject:'qa-b'},{purpose:'login',browserHash:'qa-b'});});
 const name=randomNickname(g.state.players),results=await Promise.allSettled([accounts.complete(a.ticket,'qa-a','create',name,null,''),accounts.complete(b.ticket,'qa-b','create',name,null,'')]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);assert.equal(Object.values(g.state.players).filter(p=>p.name===name).length,1);
});
