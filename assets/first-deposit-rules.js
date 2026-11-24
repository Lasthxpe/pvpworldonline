export const firstDepositPercent=50,firstDepositCapCents=10000;
export function firstDepositBonus(cents,eligible=true){return eligible&&Number.isSafeInteger(cents)&&cents>0?Math.min(firstDepositCapCents,Math.floor(cents/2)):0;}
export function firstDepositStatus(p,orders=[],historicallyPaid=false){
 const paid=(p.commerce?.credits||[]).some(c=>!String(c.id).startsWith('test-')&&['nowpayments','payment'].includes(c.source));
 const settled=orders.some(o=>o.player===p.id&&o.mode==='live'&&o.creditedAt);
 return {eligible:!p.ai&&!p.commerce?.firstRealDeposit&&!paid&&!settled&&!historicallyPaid,percent:firstDepositPercent,capCents:firstDepositCapCents};
}
