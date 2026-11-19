// Rewards are store credit, never cash or a withdrawable balance.
export const referralRules=Object.freeze({version:2,commissionBps:1000,clickDays:7,activeInputSeconds:120,activeDaySeconds:300,welcomeCents:300,
 milestones:[
  {id:'level20',name:'Надёжный союзник',level:20,captures:0,activeSeconds:0,activeDays:0,diamonds:300},
  {id:'level50',name:'Легенда мира',level:50,captures:0,activeSeconds:0,activeDays:0,diamonds:500}
 ]});
export const referralIncomeSources=new Set(['cashbox','buildingIncome','miningIncome','deliveryIncome']);
export function referralMilestoneProgress(link,level,m){return [Math.min(1,Math.max(0,level/m.level))];}
