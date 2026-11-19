export const transferUnlockLevel=20;
export const transferFeeThreshold=100000;
export function transferQuote(amount){if(!Number.isSafeInteger(amount)||amount<1||!Number.isSafeInteger(amount*100))throw Error('Введите целое число от $1');const fee=amount*7/100;return {amount,fee,total:(amount*100+fee*100)/100};}
export function maxTransfer(cash){const budget=Math.max(0,Math.floor((Number(cash)||0)*100+1e-6));return Math.floor(budget/107);}
export const transferMoney=amount=>'$'+Number(amount||0).toLocaleString('ru-RU',{maximumFractionDigits:2});
