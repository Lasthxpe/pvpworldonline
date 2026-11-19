// Keep the existing score/tie ordering in one place. No ranking rewards or new scores.
export const rankingKinds=['daily','global','clans'];
export const playerTie=(a,b)=>String(a.name).localeCompare(String(b.name))||String(a.id).localeCompare(String(b.id));
export const rankingScore=(q,kind)=>kind==='daily'?(q.daily||0):kind==='clans'?(q.plantationCount??q.captured??0):(q.captured||0);
export const comparePlayers=(kind)=>(a,b)=>rankingScore(b,kind)-rankingScore(a,kind)||playerTie(a,b);
export const compareCartels=(a,b)=>(b.plantationCount??b.captured??0)-(a.plantationCount??a.captured??0)||(b.hourCents||0)-(a.hourCents||0)||(b.captures||0)-(a.captures||0)||String(a.name).localeCompare(String(b.name));
export function overtakeGap(self,next,kind){if(!next||kind==='clans')return null;const score=rankingScore(self,kind),target=rankingScore(next,kind)+(playerTie(self,next)<0?0:1);return {current:score,target,gap:Math.max(1,target-score),nextRank:next.rank,nextId:next.id};}
