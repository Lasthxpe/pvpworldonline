import fs from 'node:fs/promises';
import {legalHTTP,legalRelease,acceptLegal,requireLegal,recoverableLegal,recoverLegal} from './legal.js';
import {rotateSession} from './account-service.js';
import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import http from 'node:http';
import {Marketing,campaignTags,reportDates,israelDay} from './marketing.js';import {marketingHTTP} from './marketing-http.js';import {PostgresStore} from './store.js';import {Runtime} from './runtime.js';import {Engine} from '../engine.js';import {AccountService} from './account-service.js';import {hashPassword,RateLimiter} from './security.js';import {xpForLevel} from '../xp-rules.js';
test('campaign tags are bounded and do not store full referrer URLs or markup',()=>{
 const tags=campaignTags({source:'<script>evil</script>',campaign:'a'.repeat(200),referrer:'https://example.com/path?email=private@example.test',device:'invalid'},'https://game.test');assert.equal(tags.campaign.length,80);assert.ok(!tags.source.includes('<'));assert.equal(tags.device,'desktop');assert.equal(campaignTags({referrer:'https://example.com/private?secret=1'},'https://game.test').source,'example.com');assert.equal(campaignTags({referrer:'https://game.test/secret'},'https://game.test').source,'direct');
});
test('report periods validate real dates, future ranges, bounded duration and Israel midnight',()=>{
 const now=new Date('2026-11-17T23:10:00Z');assert.equal(israelDay(now),'2026-11-18');assert.deepEqual(reportDates(new URLSearchParams(),now),{from:'2026-11-12',to:'2026-11-18'});for(const [from,to]of [['2026-02-30','2026-03-01'],['2026-11-19','2026-11-19'],['2020-01-01','2026-11-18'],['2026-11-18','2026-11-17']])assert.throws(()=>reportDates(new URLSearchParams({from,to}),now));
});
test('analytics is a separate optional choice and withdrawal clears its identifiers',async()=>{
 const state={players:{p:{id:'p'}}},runtime={game:{state},run:async fn=>fn({state})},cookies=[],response={getHeader:()=>cookies,setHeader:(k,v)=>{cookies.splice(0,cookies.length,...v);}};let result;
 const legal=legalHTTP({runtime,cfg:{production:true},limits:{allow:()=>true},peer:()=>'',send:(res,status,data)=>result=data}),req={method:'POST',headers:{}};
 await legal(req,response,new URL('https://qa.test/api/legal/preferences'),state.players.p,{referralStorage:false,analyticsStorage:true});assert.ok(cookies.some(c=>c.startsWith('pvp_analytics=allow;')));assert.equal(state.players.p.privacyChoice.analyticsStorage,true);assert.ok(cookies.some(c=>c.startsWith('rmr_device=;')));
 await legal({...req,method:'GET',headers:{cookie:'pvp_analytics=allow'}},response,new URL('https://qa.test/api/legal/status'),null);assert.equal(result.analyticsStorage,true);assert.equal(result.referralStorage,false);
 await legal(req,response,new URL('https://qa.test/api/legal/preferences'),state.players.p,{referralStorage:true,analyticsStorage:false});assert.ok(cookies.some(c=>c.startsWith('pvp_visit=;')&&c.includes('Max-Age=0')));assert.ok(cookies.some(c=>c.startsWith('pvp_visitor=;')&&c.includes('Max-Age=0')));assert.equal(state.players.p.privacyChoice.analyticsStorage,false);
});
const databaseURL=process.env.MARKETING_TEST_DATABASE_URL;
test('isolated PostgreSQL marketing records accurate registrations, opt-in visits, activity, funnel, retention and protected reports',{skip:!databaseURL},async()=>{
 const store=await new PostgresStore({databaseURL,world:'marketing-qa-'+randomUUID()}).open();let marketing,server;
 try{
  const g=new Engine([],{nearest:point=>({point})});await store.commit(g.state,{reason:'synthetic.fixture'});const runtime=new Runtime(g,store);marketing=new Marketing(store,{origin:'http://qa.test'});await marketing.initialize();
  const response=()=>({headers:{},getHeader(k){return this.headers[k];},setHeader(k,v){this.headers[k]=v;}}),id=randomUUID(),data={id,source:'telegram',campaign:'launch',medium:'social',device:'phone'},res=response();
  assert.equal((await marketing.visit({headers:{}},res,data)).counted,false);assert.equal(res.headers['Set-Cookie'],undefined);
  assert.equal((await marketing.visit({headers:{cookie:'pvp_privacy=allow'}},res,data)).counted,false,'referral consent cannot authorize analytics');
  const req={headers:{cookie:'pvp_analytics=allow','user-agent':'QA Browser'}};assert.equal((await marketing.visit(req,res,data)).counted,true);req.headers.cookie+='; '+res.headers['Set-Cookie'].map(x=>x.split(';')[0]).join('; ');await marketing.visit(req,response(),data);
  assert.equal((await store.pool.query('SELECT count(*)::int AS n FROM marketing_visits WHERE world_id=$1',[store.world])).rows[0].n,1);
  assert.equal((await marketing.visit({headers:{cookie:req.headers.cookie,'user-agent':'TelegramBot'}},response(),{...data,id:randomUUID()})).counted,false);
  const today=israelDay(),baseDate=new Date(Date.parse(today+'T12:00:00Z')-10*86400000),base=baseDate.getTime();await store.pool.query('UPDATE marketing_visits SET visited_at=$2 WHERE world_id=$1',[store.world,baseDate]);
  let guest;await runtime.run(async game=>{guest=game.join('guest','Synthetic guest');await marketing.registration(guest,req,'guest',base+1000);},{reason:'character.created'});
  // Existing guest links email: it must remain a guest registration.
  await runtime.run(async()=>marketing.registration(guest,req,'email',base+2000));
  for(const method of ['email','google']){
   const accounts=new AccountService(runtime,{now:()=>base+1000});let ticket;
   await runtime.run(game=>{ticket=accounts.finish(game,{provider:method,subject:method+'@synthetic.test'},{browserHash:'qa-browser'}).ticket;});
   await accounts.complete(ticket,'qa-browser','create','Synthetic '+method,null,'QA Browser',(game,p,provider)=>marketing.registration(p,{headers:{}},provider,base+1000));
  }
  await runtime.run(game=>{const p=game.join('bot','Synthetic AI');p.ai=true;});
  await runtime.run(()=>{guest.captured=1;guest.lifetimeCaptures=1;guest.xp=xpForLevel(3);guest.level=3;});
  await marketing.active([guest,g.state.players.bot],new Date(base+86400000));await marketing.active([guest],new Date(base+7*86400000));await marketing.active([guest],new Date(base+7*86400000));
  const params=new URLSearchParams({from:baseDate.toISOString().slice(0,10),to:today}),report=await marketing.report(params);
  assert.equal(report.totals.visits,1);assert.equal(report.totals.visitors,1);assert.equal(report.totals.registrations,3);assert.equal(report.totals.guest,1);assert.equal(report.totals.email,1);assert.equal(report.totals.google,1);assert.equal(report.totals.captured,1);assert.equal(report.totals.level3,1);assert.equal(report.totals.active,1);assert.equal(report.totals.converted,1);assert.equal(report.retention.eligible1,3);assert.equal(report.retention.returned1,1);assert.equal(report.retention.returned7,1);assert.equal(report.sources.find(s=>s.source==='telegram').registrations,1);assert.ok(!JSON.stringify(report).includes('@synthetic.test'));assert.ok(!JSON.stringify(report).includes('Synthetic guest'));
  await store.pool.query(`INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders','synthetic-live',$2),($1,'paymentOrders','synthetic-sandbox',$3)`,[store.world,JSON.stringify({player:'guest',mode:'live',cents:1000,creditedAt:base+2000,createdAt:base,status:'credited'}),JSON.stringify({player:'guest',mode:'sandbox',cents:2000,creditedAt:base+2000,createdAt:base,status:'sandbox_finished'})]);marketing.reportCache.clear();const paid=await marketing.report(params);assert.equal(paid.totals.deposits,1);assert.equal(paid.totals.payers,1);assert.equal(paid.totals.revenue,'1000');
  const before=report.totals.registrations,commit=store.commit.bind(store);store.commit=async()=>{throw Error('synthetic rollback');};await assert.rejects(runtime.run(async game=>{const p=game.join('failed','Synthetic failed');await marketing.registration(p,req,'guest');}),/synthetic rollback/);store.commit=commit;marketing.reportCache.clear();assert.equal((await marketing.report(params)).totals.registrations,before);
  // Real HTTP password check, no dashboard data before authentication, CSRF and logout.
  const password='synthetic-test-password',passwordHash=await hashPassword(password),cfg={production:false},limits=new RateLimiter(),body=async req=>{let data='';for await(const c of req)data+=c;return JSON.parse(data||'{}');},send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  const handler=marketingHTTP({marketing,store,cfg,limits,peer:()=> 'qa-peer',send,body,allowedOrigin:req=>req.headers.origin==='http://qa.test',passwordHash});
  server=http.createServer(async(req,res)=>{try{if(!await handler(req,res,new URL(req.url,'http://local'))){res.writeHead(404);res.end();}}catch(e){send(res,e.status||400,{error:e.message});}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(origin+'/admin/api/stats')).status,401);assert.equal((await fetch(origin+'/admin/api/stats',{headers:{cookie:'pvp_admin='+'a'.repeat(64)}})).status,401);
  const post=(path,data,headers={})=>fetch(origin+path,{method:'POST',headers:{Origin:'http://qa.test','Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  assert.equal((await post('/admin/api/login',{password},{Origin:'https://evil.test'})).status,403);assert.equal((await post('/admin/api/login',{password:'wrong'})).status,401);
  const login=await post('/admin/api/login',{password});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);const session=cookie.split(';')[0];
  assert.equal((await fetch(origin+'/admin/api/stats?'+params,{headers:{cookie:session}})).status,200);const shell=await fetch(origin+'/admin');assert.match(shell.headers.get('x-robots-tag'),/noindex/);assert.ok(!(await shell.text()).includes(password));assert.equal(shell.headers.get('cache-control'),'no-store');
  assert.equal((await post('/admin/api/logout',{}, {cookie:session})).status,200);assert.equal((await fetch(origin+'/admin/api/stats',{headers:{cookie:session}})).status,401);
  for(let n=0;n<6;n++)await post('/admin/api/login',{password:'wrong'});assert.equal((await post('/admin/api/login',{password})).status,429);
  await marketing.close();marketing=new Marketing(store,{origin:'http://qa.test'});assert.equal((await marketing.report(params)).totals.registrations,3);
  const loaded=await store.load();assert.equal(loaded.players.guest.acquisition.method,'guest');await runtime.drain();
  await runtime.run(game=>{game.state.players.guest.deleted=true;});const erased=(await store.pool.query('SELECT character_id,visitor_hash FROM marketing_registrations WHERE world_id=$1 AND method=$2',[store.world,'guest'])).rows[0];assert.equal(erased.character_id,null);assert.equal(erased.visitor_hash,null);
  // Execute the actual guest route with synthetic dependencies: first join creates
  // one registration, resuming that same character never creates another.
  const source=await fs.readFile(new URL('../server.js',import.meta.url),'utf8'),at=source.indexOf("if(url.pathname==='/api/join'){"),end=source.indexOf("\n  if(!p)return send(res,401",at),route=source.slice(at,end),AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;assert.ok(at>0&&end>at);
  let reply;const deps={url:new URL('http://qa.test/api/join'),limits:new RateLimiter(),peer:()=> 'guest-qa',req:{headers:{'user-agent':'Synthetic QA'}},res:{},token:null,p:null,a:{name:'Synthetic route guest'},game:g,runtime,store,cfg:{production:false},marketing,randomUUID,guestLegal:()=>({hash:legalRelease.hash,adult:true}),acceptLegal,recoverableLegal,recoverLegal,requireLegal,requestReferralEvidence:()=>({device:'synthetic-fixture'}),restoreReferralClick:async()=>{},referralCookie:()=>null,attributeReferral:()=>{},observeReferralIdentity:()=>{},rotateSession,setCookie:()=>{},snapshot:id=>g.snapshot(id),send:(res,status,data)=>{reply={status,data};}};
  const execute=new AsyncFunction(...Object.keys(deps),route),beforeRoute=(await store.pool.query('SELECT count(*)::int AS n FROM marketing_registrations WHERE world_id=$1',[store.world])).rows[0].n;await execute(...Object.values(deps));assert.equal(reply.status,200);const joined=g.state.players[reply.data.me.id];assert.equal(joined.acquisition.method,'guest');deps.p=joined;await execute(...Object.values(deps));assert.equal((await store.pool.query('SELECT count(*)::int AS n FROM marketing_registrations WHERE world_id=$1',[store.world])).rows[0].n,beforeRoute+1);

 }finally{if(server)await new Promise(r=>server.close(r));await marketing?.close();await store.close();}
});
