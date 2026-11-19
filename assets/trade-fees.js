// Integer cents: buyers pay the displayed price; the seller receives the net.
export function saleQuote(amount){
 const grossCents=Math.round(amount*100);
 if(!Number.isSafeInteger(grossCents)||grossCents<0)throw Error('Некорректная сумма сделки');
 const feeCents=Math.round(grossCents*7/100);
 return {gross:grossCents/100,fee:feeCents/100,net:(grossCents-feeCents)/100};
}
