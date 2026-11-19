import test from 'node:test';
import assert from 'node:assert/strict';
import {GuidancePacer,guidanceTiming} from './assets/guidance-flow.js';

test('arrival leaves a quiet interval before welcome and secondary education',()=>{
 const p=new GuidancePacer(),ready=(now,extra={})=>p.ready({id:'fresh',now,...extra});
 assert.equal(ready(0,{primary:true}),false);
 assert.equal(ready(guidanceTiming.welcome-1,{primary:true}),false);
 assert.equal(ready(guidanceTiming.welcome,{primary:true}),true);
 assert.equal(ready(guidanceTiming.arrival-1),false);
 assert.equal(ready(guidanceTiming.arrival),true);
});
test('a visible message blocks other guidance and closing it starts a full six-second break',()=>{
 const p=new GuidancePacer(),ready=(now,extra={})=>p.ready({id:'fresh',now,...extra});
 ready(0);assert.equal(ready(8000),true);
 for(const now of [8000,12000,24000])assert.equal(ready(now,{busy:true}),false);
 assert.equal(ready(25000),false);
 assert.equal(ready(30999),false);
 assert.equal(ready(31000),true);
 // Another guide starts; elapsed session time must not bypass the cooldown.
 assert.equal(ready(31001,{busy:true}),false);
 assert.equal(ready(31002),false);
 assert.equal(ready(37001),false);
 assert.equal(ready(37002),true);
});
test('foreground menus, combat and onboarding gates cannot consume an unseen guide',()=>{
 const p=new GuidancePacer();p.ready({id:'a',now:0});
 assert.equal(p.ready({id:'a',now:10000,blocked:true}),false);
 assert.equal(p.ready({id:'a',now:11000,blocked:false}),true);
 // Switching accounts resets arrival timing instead of inheriting eligibility.
 assert.equal(p.ready({id:'b',now:12000}),false);
 assert.equal(p.ready({id:'b',now:19999}),false);
 assert.equal(p.ready({id:'b',now:20000}),true);
});
test('immediately dismissed cards still leave a break before another guide',()=>{
 const p=new GuidancePacer();p.ready({id:'a',now:0});
 assert.equal(p.ready({id:'a',now:8000}),true);p.opened();
 assert.equal(p.ready({id:'a',now:8001}),false);
 assert.equal(p.ready({id:'a',now:14000}),false);
 assert.equal(p.ready({id:'a',now:14001}),true);
});
