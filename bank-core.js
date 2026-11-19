import {bankRules,bankDailyInterest,legacyBankDailyInterest,bankQuote} from './assets/bank-rules.js';
// One saved world policy timestamp, plus one settlement timestamp per player.
// Existing principal and previously accumulated interest are never rewritten.
export function initBankPolicy(g,now=Date.now()){
 if(g.state.bankPolicy?.version!==bankRules.version)g.state.bankPolicy={version:bankRules.version,transitionAt:now};
 for(const p of Object.values(g.state.players))p.bankAccruedAt??=g.state.time||now;
}
export function settleBank(g,p,at=Date.now()){
 const from=p.bankAccruedAt??at;if(!Number.isFinite(at)||at<=from)return;
 const transition=g.state.bankPolicy?.transitionAt??at,add=(seconds,rate)=>{if(seconds>0)p.bankBox=(p.bankBox||0)+Math.max(0,Math.min(rate*bankRules.storageDays-(p.bankBox||0),rate*seconds/86400));};
 if(from<transition)add((Math.min(at,transition)-from)/1000,legacyBankDailyInterest(p.bank||0));
 if(at>transition)add((at-Math.max(from,transition))/1000,bankDailyInterest(p.bank||0));
 p.bankAccruedAt=at;
}
export function bankTransaction(g,p,a,at=Math.max(g.clock||0,Date.now())){
 if(a.withdraw!==undefined&&typeof a.withdraw!=='boolean')throw Error('Некорректная операция банка.');
 const quote=bankQuote(p,a.amount,!!a.withdraw);settleBank(g,p,at);p.bank=quote.principal;p.cash=quote.wallet;
}
