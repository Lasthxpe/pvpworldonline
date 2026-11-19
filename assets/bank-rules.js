import {characterLevel} from '../xp-rules.js';
export const bankRules=Object.freeze({version:2,maximum:100000000,dailyRate:.01,storageDays:2,minimumDeposit:10,level:6});
export const bankDailyInterest=balance=>Math.min(Math.max(0,Number(balance)||0),bankRules.maximum)*bankRules.dailyRate;
export const legacyBankDailyInterest=balance=>Math.min(balance,1e8)*.01+Math.max(0,Math.min(balance-1e8,9e8))*.005+Math.max(0,balance-1e9)*.001;
export const bankUnlocked=p=>characterLevel(p)>=bankRules.level||!!p.legacyAccess?.bank;
export const bankCapacity=p=>Math.max(0,bankRules.maximum-(p.bank||0));
export const bankMaximum=(p,withdraw=false)=>Math.max(0,withdraw?p.bank||0:Math.min(p.cash||0,bankCapacity(p)));
export const bankRound=n=>Math.round(n*1e8)/1e8;
export function bankQuote(p,amount,withdraw=false){
 const n=Number(amount);if(!Number.isFinite(n)||n<=0||n>Number.MAX_SAFE_INTEGER||Math.abs(n-bankRound(n))>1e-9)throw Error('Укажи корректную сумму.');
 if(!bankUnlocked(p))throw Error('Банк откроется на 6 уровне');
 if(withdraw){if(n>(p.bank||0))throw Error('На счёте недостаточно денег.');}
 else{if(n<bankRules.minimumDeposit)throw Error('Минимальный вклад — $10.');if(n>bankCapacity(p))throw Error('Лимит вклада — $100 000 000. Уменьши сумму.');if(n>(p.cash||0))throw Error('В кошельке недостаточно денег.');}
 const principal=bankRound((p.bank||0)+(withdraw?-n:n));return {amount:n,principal,daily:bankDailyInterest(principal),wallet:bankRound((p.cash||0)+(withdraw?n:-n))};
}
