// Shared progression math. Awards are made exclusively by authoritative server events.
export const xpRules={maxLevel:50,ordinaryCapture:5,contestedCapture:10,pvpVictory:50,
 captureCooldownMs:86400000,opponentWindowMs:86400000,repeatVictoryFactors:[1,.25],
 // Provisional meaningful-encounter checks, not combat eligibility thresholds.
 pvpMinSeconds:10,pvpMinDamageFraction:.1,pvpMaxPowerRatio:3};
export const xpToNext=l=>500+100*l+10*l*l;
const thresholds=[0];for(let n=1;n<50;n++)thresholds.push(thresholds.at(-1)+xpToNext(n));
export const xpForLevel=l=>thresholds[Math.min(50,Math.max(1,Math.floor(l)))-1];
export function levelFromXP(xp){let l=1;while(l<50&&xp>=thresholds[l])l++;return l;}
export function legacyLevel(p){return 1+Math.floor(Math.sqrt(Math.max(p.progressPoints||0,(p.captured||0)+Math.floor((p.earned||0)/500)+(p.gearExperience||0))/.84));}
export const characterLevel=p=>p.xpVersion===1?levelFromXP(p.xp||0):legacyLevel(p);
export function xpProgress(p){const level=characterLevel(p),xp=p.xp||0,low=xpForLevel(level),max=level===50,next=max?low:xpForLevel(level+1);return {level,xp,points:xp,current:max?0:Math.max(0,xp-low),required:max?0:next-low,remaining:max?0:Math.max(0,next-xp),percent:max?100:Math.max(0,Math.min(100,(xp-low)/(next-low)*100)),max};}
export const specializationMilestones=[10,...Array.from({length:18},(_,i)=>10+Math.ceil((i+1)*40/18))];
export const specializationPointsAt=level=>level===10?2:1;
