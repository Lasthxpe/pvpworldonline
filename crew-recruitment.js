// The crew's introductory hire guide is separate from specializations.
export const crewRecruitGuidePending=p=>(p.lifetimeCaptures??p.captured??0)>=3&&p.crew===0&&!p.crewRecruitGuideSeen;
export function acknowledgeRecruitGuide(p){
 if((p.lifetimeCaptures??p.captured??0)<3)throw Error('Сначала захвати 3 здания');
 p.crewRecruitGuideSeen=true;
}
export function retireCrewPassives(p){
 for(const key of Object.keys(p))if(key==='crewPeak'||key.startsWith('crewPassive'))delete p[key];
}
