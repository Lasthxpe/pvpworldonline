import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {Engine} from '../engine.js';
import {capturePoint} from '../world-systems.js';
import {campaignChapters,campaignCaptureTarget} from '../campaign-rules.js';
import {syncCampaign} from '../campaign-core.js';
import {cities,quote} from '../empire-core.js';
import {tickBattles,continueCombatLesson} from '../combat-core.js';
import {hireCost} from '../economy-rules.js';
import {captureSeconds} from '../progression.js';
export function fixture({legacy=true}={}){
 const points=Array.from({length:1100},(_,i)=>({id:'house-'+i,city:'tutorial-city',cityName:'Учебный город',center:[35+i*.0000001,32]}));
 const router={nearest:to=>({point:to}),route:(from,to)=>({points:[from,to]})};
 const g=new Engine(points,router),p=g.join('beginner','Новичок');if(legacy)p.campaign.version=2;p.pos=[35,32];return {g,p,points,router};
}
export const visit=(g,p,id)=>g.command(p,{type:'campaignVisit',id});
export function captureThrough(g,p,index){while(p.campaign.captures<campaignCaptureTarget(index,p)){const q=g.points[p.campaign.captures];assert.equal(capturePoint(g,p,q,0),true);}}
export function runChapter(g,p,index){
 const c=p.campaign;
 switch(index){
  case 0:visit(g,p,'empire');break;
  case 1:{visit(g,p,'protection');if(c.facts.protected){g.command(p,{type:'campaignReview',id:'protected'});break;}const city=cities(g,p)[0].id,offer=quote(cities(g,p),p,{city,hours:6});if(p.cash<offer.cost)g.command(p,{type:'campaignProtectionHelp'});g.command(p,{type:'protection',city,hours:6,method:'cash',maxCost:offer.cost});break;}
  case 2:visit(g,p,'daily');g.command(p,{type:'hire',expectedCrew:p.crew,maxCost:hireCost(p)});break;
  case 3:g.command(p,{type:'setHome',id:g.points[0].id});g.command(p,{type:'homeUpgrade'});break;
  case 4:visit(g,p,'item');g.command(p,{type:'gearEquip',id:c.starterUid});g.command(p,{type:'gearUpgrade',id:c.starterUid});visit(g,p,'workshop');break;
  case 5:practiceTutorial(g,p);break;
  case 6:for(const id of ['market','listing','compare','trade'])visit(g,p,id);break;
  case 7:visit(g,p,'clans');visit(g,p,'social');break;
  case 8:g.accrue(60);g.command(p,{type:'collect'});visit(g,p,'improvement');break;
 }
 captureThrough(g,p,index);syncCampaign(g,p);g.command(p,{type:'campaignClaim',id:String(index)});
}


export function practiceTutorial(g,p){
 g.command(p,{type:'combatTutorial'});const battle=g.state.battles[p.activeFight];
 if(battle.guide){continueCombatLesson(g,p,'intro',battle.at+1000);tickBattles(g,battle.startedAt+4800);}
 const realNow=Date.now;Date.now=()=>battle.guide?.pausedAt!=null?battle.guide.pausedAt+1000:battle.startedAt+100;
 try{g.command(p,{type:'combatGuard'});}finally{Date.now=realNow;}
 tickBattles(g,battle.startedAt+5100);
 if(battle.guide?.step==='result')continueCombatLesson(g,p,'result',battle.guide.pausedAt+1000);
 tickBattles(g,battle.startedAt+31000);
}

export function simulateCampaign(){
 const {g,p}=fixture(),rows=[];let captureFloor=0;
 for(let n=0;n<9;n++){
  runChapter(g,p,n);captureFloor+=Math.ceil(campaignChapters[n].captures/(1+p.crew))*captureSeconds(p);
  rows.push({chapter:n+1,name:campaignChapters[n].name,level:p.level,captures:p.campaign.captures,missionXP:campaignChapters[n].xp,totalXP:p.xp,reward:campaignChapters[n].cash,cash:Math.round(p.cash*100)/100,crew:p.crew,captureOnlyFloorMinutes:Math.round(captureFloor/60*10)/10});
 }
 return {rows,totals:{captures:p.campaign.captures,xp:p.xp,cashRewards:campaignChapters.reduce((s,c)=>s+c.cash,0),specializationPoints:p.specialization.available,credits:{protection:300,home:50,starterUpgrade:5000}},notes:['Uses the real Engine, capturePoint, XP awards, protection quote, home repair, equipment upgrade and tutorial battle.', 'Stationary dense-fixture capture time is a theoretical floor. Travel, reading and UI interactions are excluded. The campaign adds no timers.', 'Fresh gear rolls do not influence the XP or required purchase budget. Optional market purchases and vehicles are excluded.']};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const report=simulateCampaign();await fs.mkdir('qa-artifacts/campaign',{recursive:true});await fs.writeFile('qa-artifacts/campaign/simulation.json',JSON.stringify(report,null,2));console.table(report.rows);console.log(JSON.stringify(report.totals));
}
