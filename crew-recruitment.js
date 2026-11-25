import {hireCost} from './economy-rules.js';
// The crew's introductory hire guide is separate from specializations.
export const crewRecruitCaptureMilestone=20;
export const crewRecruitGuidePending=p=>(p.lifetimeCaptures??p.captured??0)>=crewRecruitCaptureMilestone&&p.crew===0&&!p.crewRecruitGuideSeen;
export function acknowledgeRecruitGuide(p){
 if((p.lifetimeCaptures??p.captured??0)<crewRecruitCaptureMilestone)throw Error('Сначала захвати '+crewRecruitCaptureMilestone+' зданий');
 p.crewRecruitGuideSeen=true;
}
export function retireCrewPassives(p){
 for(const key of Object.keys(p))if(key==='crewPeak'||key.startsWith('crewPassive'))delete p[key];
}

export function validateHireQuote(p,a,{requireQuote=false}={}){
 const cost=hireCost(p),unquoted=a.expectedCrew===undefined&&a.maxCost===undefined;
 // Old clients may take the free hire, but cannot turn that request into a paid hire.
 if(unquoted&&!requireQuote&&cost===0)return cost;
 if(unquoted)throw Error('Обнови игру и подтверди актуальную цену найма.');
 if(!Number.isSafeInteger(a.expectedCrew)||a.expectedCrew!==p.crew||
    !Number.isSafeInteger(a.maxCost)||a.maxCost<cost||a.maxCost<0)
  throw Error('Условия найма изменились. Проверь наёмников и цену перед новым наймом.');
 return cost;
}
