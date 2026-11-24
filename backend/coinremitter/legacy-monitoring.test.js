import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacySummary,legacyAges} from '../payment-legacy-monitoring.js';
import {Payments} from '../payments.js';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';

const now=1800000000000;
test('malformed legacy diagnostic shapes are explicit unknowns and never mutate evidence',()=>{
 for(const field of ['attempts','reviews','reconciliation'])for(const value of [null,7,'legacy',[],{entry:null},{entry:7},{entry:[]}]){
  const order={mode:'live',createdAt:now,checks:[],[field]:value},before=structuredClone(order);
  const result=legacyAges([order],now);assert.equal(result.diagnosticsIncomplete,true,field+':'+JSON.stringify(value));
  assert.equal(result.unclassifiedRecords,1);assert.equal(result.fundedPending,0);assert.deepEqual(order,before);
 }
 for(const value of [null,1,'row',[]])assert.equal(legacyAges([value],now).diagnosticsIncomplete,true);
});
test('valid legacy ages and summaries retain counts and use exact legacy decimal handling',()=>{
 const order={mode:'live',createdAt:now-600001,status:'creation_unknown',checks:[],reviews:{a:{state:'open'},b:{state:'reviewed'}},
  reconciliation:{a:{halted:true},b:{halted:false}},attempts:{funded:{fundedAt:now-300001,actuallyPaid:'0.1'},zero:{fundedAt:null,actuallyPaid:'0e0'}}};
 const before=structuredClone(order),summary=legacySummary(order),ages=legacyAges([order],now);
 assert.deepEqual(summary,{reviewCases:1,haltedAttempts:1,diagnosticsIncomplete:false});
 assert.equal(ages.uncertainOrders,1);assert.equal(ages.missingNotifications,1);assert.equal(ages.fundedPending,1);assert.equal(ages.diagnosticsIncomplete,false);assert.deepEqual(order,before);
 assert.equal(legacyAges([{createdAt:now}],now).diagnosticsIncomplete,false);
 for(const attempt of [{actuallyPaid:null},{actuallyPaid:'bad'},{actuallyPaid:'1',fundedAt:'bad'}])assert.equal(legacyAges([{createdAt:now,attempts:{a:attempt}}],now).diagnosticsIncomplete,true);
});
test('development/legacy diagnostics share the safe projection and alert without granting',()=>{
 const f=paymentFixture(),events=[];f.game.state.paymentOrders={old:{id:'old',mode:'live',createdAt:now,checks:['12345'],attempts:{'12345':null},reviews:{a:null},reconciliation:{a:null}}};
 const before=structuredClone(f.game.state.paymentOrders),payments=new Payments(f.runtime,{enabled:false,mode:'live'},()=>{throw Error('Provider forbidden');},{now:()=>now,observe:event=>events.push(event)});
 const diagnostics=payments.diagnostics();assert.equal(diagnostics.diagnosticsIncomplete,true);payments.publishAlerts();assert.equal(events.length,1);assert.equal(events[0].diagnosticsIncomplete,true);
 assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);assert.deepEqual(f.game.state.paymentOrders,before);f.service.stop();
});
test('unknown diagnostic sets and overflow are marked incomplete',()=>{
 assert.equal(legacyAges(null,now).diagnosticsIncomplete,true);
 assert.equal(legacyAges(Array.from({length:1025},()=>({createdAt:now})),now).diagnosticsIncomplete,true);
 assert.equal(legacySummary({provider:'coinremitter'}),null);
});
