import test from 'node:test';import assert from 'node:assert/strict';import {Engine} from './engine.js';import {pointDetails} from './point-core.js';import {pointView} from './point-ui.js';import {xpForLevel} from './xp-rules.js';
test('house mining button hides price below 12 and becomes affordable at its actual $5000 cost',()=>{
 const q={id:'mine-button',center:[35,32]},g=new Engine([q],{nearest:point=>({point})}),p=g.join('qa-mine','QA');g.state.owned[q.id]={owner:p.id,stars:1,cash:0};p.cash=5000;
 const render=level=>{p.xp=xpForLevel(level);p.level=level;g._sharedSnapshot=null;const s=g.snapshot(p.id);s.selectedPoint=q.id;return pointView(s,pointDetails(g,p,q.id),(text,type,id,disabled)=>`<button data-action="${type}" ${disabled?'disabled':''}>${text}</button>`).match(/<button data-action="mineBuild"[^>]*>[\s\S]*?<\/button>/)[0];};
 const locked=render(11);assert.match(locked,/disabled/);assert.match(locked,/12 уровень/);assert.match(locked,/interface-icon--lock/);assert.doesNotMatch(locked,/\$|5 000|Построить/);
 const available=render(12);assert.match(available,/Построить/);assert.doesNotMatch(available,/disabled|lvl|·/);g.command(p,{type:'mineBuild',id:q.id});assert.equal(p.cash,0);assert.equal(g.state.owned[q.id].mine.level,1);
});
