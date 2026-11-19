import {referralMarkup} from './assets/referral-ui.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './scripts/simulate-campaign.js';
import {Engine} from './engine.js';
import {xpForLevel} from './xp-rules.js';
import {migrateXP} from './xp-core.js';
import {referralTick,referralStatus,ensureReferralProfile} from './backend/referrals.js';
import {MotionBuffer} from './world-view.js';
import {makeMotion,sampleMotion} from './movement.js';
import {distance} from './navigation.js';

test('friend invitations are pending, bilateral on acceptance, rejected durably and safe to resend',()=>{
 const {g,p}=fixture(),q=g.join('friend-target','Friend');
 g.command(p,{type:'friendPlayer',id:q.id});g.command(p,{type:'friendPlayer',id:q.id});
 assert.ok(!p.friends?.includes(q.id));assert.deepEqual(p.friendOutgoing,[q.id]);assert.deepEqual(q.friendRequests,[p.id]);assert.equal(q.friendNotices.length,1);
 assert.throws(()=>g.command(p,{type:'friendRespond',id:q.id,accept:true}));
 const restored=new Engine(g.points,g.router,structuredClone(g.state)),a=restored.state.players[p.id],b=restored.state.players[q.id];
 restored.command(b,{type:'friendRespond',id:a.id,accept:false});assert.deepEqual(a.friendOutgoing,[]);assert.deepEqual(b.friendRequests,[]);
 restored.command(a,{type:'friendPlayer',id:b.id});restored.command(b,{type:'friendRespond',id:a.id,accept:true});
 assert.ok(a.friends.includes(b.id));assert.ok(b.friends.includes(a.id));assert.equal(a.friendNotices.at(-1).type,'accepted');
 assert.throws(()=>restored.command(b,{type:'friendRespond',id:a.id,accept:true}));
 restored.command(a,{type:'friendPlayer',id:b.id});assert.ok(!b.friends.includes(a.id));
});

test('specializations grant exactly twenty points across 50 levels, preserve investments and charge five diamonds per reset',()=>{
 const {g,p}=fixture();let last=0;
 for(let l=1;l<=50;l++){p.xp=xpForLevel(l);migrateXP(p);assert.ok(p.specialization.total>=last);if(l!==10)assert.ok(p.specialization.total-last<=1);if(l===10)assert.equal(p.specialization.total,2);last=p.specialization.total;}
 assert.equal(last,20);p.specialization.ranks={captureSpeed:3,income:2};migrateXP(p);assert.equal(p.specialization.available,15);
 p.commerce.balanceCents=499;const cash=p.cash;
 assert.throws(()=>g.command(p,{type:'specializationReset',resets:0}),/алмаз/);assert.equal(p.specialization.spent,5);
 p.commerce.balanceCents=1000;p.commerce.bonusCents=200;
 g.command(p,{type:'specializationReset',resets:0});assert.equal(p.cash,cash);assert.equal(p.commerce.balanceCents,500);assert.equal(p.commerce.bonusCents,0);assert.equal(p.specialization.available,20);
 assert.throws(()=>g.command(p,{type:'specializationReset',resets:0}));assert.equal(p.commerce.balanceCents,500);
});

function referral(){const {g,p}=fixture(),q=g.join('new-referral','Referral');ensureReferralProfile(g,p);const link=g.state.referrals.links[q.id]={id:q.id,referrerId:p.id,status:'active',createdAt:g.clock,commissionBps:1000,flags:[],milestones:{},stats:{captures:0,captureIds:{},activeMs:0,activeDays:0,incomeMicros:'0',commissionPaidCents:'0'}};return {g,p,q,link};}
test('two referral stages require real levels 20 and 50 and pay 3 then 5 diamonds once',()=>{
 const {g,p,q,link}=referral();q.xp=xpForLevel(19);referralTick(g,q,0);assert.deepEqual(link.milestones,{});
 assert.throws(()=>g.command(p,{type:'referralClaimDiamond',id:q.id,milestone:'level20',level:50}));
 q.xp=xpForLevel(20);referralTick(g,q,0);assert.equal(link.milestones.level20.diamonds,300);assert.equal(referralStatus(g,p).rules.milestones.length,2);assert.doesNotMatch(referralMarkup(referralStatus(g,p),'https://example.test'),/NaN|Infinity|undefined/);
 g.command(p,{type:'referralClaimDiamond',id:q.id,milestone:'level20'});assert.equal(p.commerce.balanceCents,300);
 q.xp=xpForLevel(49);referralTick(g,q,0);assert.equal(link.milestones.level50,undefined);
 q.xp=xpForLevel(50);g.command(p,{type:'referralClaimDiamond',id:q.id,milestone:'level50'});assert.equal(p.commerce.balanceCents,800);
 const restored=new Engine(g.points,g.router,structuredClone(g.state));assert.throws(()=>restored.command(restored.state.players[p.id],{type:'referralClaimDiamond',id:q.id,milestone:'level50'}));
});
test('legacy paid referral rewards count toward the replacement stages without removing funds or paying twice',()=>{
 const {g,p,q,link}=referral();link.milestones.first={diamonds:200,claimedAt:g.clock};p.commerce.balanceCents=200;
 q.xp=xpForLevel(20);referralTick(g,q,0);assert.equal(link.milestones.level20.diamonds,100);
 g.command(p,{type:'referralClaimDiamond',id:q.id,milestone:'level20'});assert.equal(p.commerce.balanceCents,300);
 q.xp=xpForLevel(50);referralTick(g,q,0);g.command(p,{type:'referralClaimDiamond',id:q.id,milestone:'level50'});assert.equal(p.commerce.balanceCents,800);
});
test('displayed route advances with the character through bends, preview, acknowledgement and stop',()=>{
 const origin=[34.77,32],points=[[34.771,32],[34.771,32.001],[34.772,32.001]],motion=makeMotion(origin,points,20,1,0),buffer=new MotionBuffer(),p={id:'a',pos:origin,heading:0,moving:false,motion:makeMotion(origin,[],20,0,0),route:[]};
 buffer.sample([p],0,0);buffer.beginMove(p.id,'move-one');buffer.previewMove(p.id,'move-one',{id:p.id,motion},[p],0,0);
 for(let at=16;at<14000;at+=16){const visible=buffer.sample([p],at,0)[0],expected=sampleMotion(motion,at);assert.ok(distance(visible.pos,expected.pos)<.01);assert.deepEqual(visible.route,expected.done?[]:motion.points.slice(expected.nextIndex));}
 buffer.finishMove(p.id,'move-one');const ack={...p,motion,route:points,moving:true};const visible=buffer.sample([ack],14000,14000)[0];assert.ok(visible.route.length>0);
 buffer.beginStop(p.id,[ack],14000,14000,'stop-one');assert.deepEqual(buffer.sample([ack],14100,14000)[0].route,[]);
});
