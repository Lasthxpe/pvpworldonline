// Minimums supplied in the merchant's available-coins table. Live processor
// minimums may be higher; the server always enforces the stricter amount.
export const paymentCoins=[
 {id:'usdttrc20',symbol:'USDT',name:'Tether USD',network:'TRON · TRC20',minimum:10.396391,color:'#26a17b',mark:'₮'},
 {id:'btc',symbol:'BTC',name:'Bitcoin',network:'Bitcoin',minimum:.0002625,color:'#f7931a',mark:'₿'},
 {id:'eth',symbol:'ETH',name:'Ethereum',network:'Ethereum',minimum:.0001785,color:'#8b9fe6',mark:'Ξ'},
 {id:'ltc',symbol:'LTC',name:'Litecoin',network:'Litecoin',minimum:.0006299,color:'#6b99ec',mark:'Ł'},
 {id:'bch',symbol:'BCH',name:'Bitcoin Cash',network:'Bitcoin Cash',minimum:.0002108,color:'#27b57d',mark:'₿'},
 {id:'trx',symbol:'TRX',name:'TRON',network:'TRON',minimum:.735,color:'#ed5267',mark:'T'},
 {id:'dgb',symbol:'DGB',name:'DigiByte',network:'DigiByte',minimum:.0147,color:'#669eea',mark:'D'},
 {id:'doge',symbol:'DOGE',name:'Dogecoin',network:'Dogecoin',minimum:12.075,color:'#c6a54d',mark:'Ð'},
 {id:'egld',symbol:'EGLD',name:'MultiversX',network:'MultiversX',minimum:.0105,color:'#54d8b4',mark:'X'},
 {id:'xvg',symbol:'XVG',name:'Verge',network:'Verge',minimum:null,disabled:true,color:'#4ab4d4',mark:'V'}
];
export const maxPaymentCents=10000000;
export function amountCents(text){const s=String(text).trim().replace(',','.');if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;const [whole,fraction='']=s.split('.'),n=Number(whole)*100+Number(fraction.padEnd(2,'0'));return Number.isSafeInteger(n)&&n>=1&&n<=maxPaymentCents?n:null;}
export const usdText=cents=>(cents/100).toFixed(2);
