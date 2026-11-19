export const protectionFraction=.25;
export const protectionMoney=n=>Math.ceil(Math.max(0,n)*100-1e-8)/100;
export function protectionUntil(p,q){const city=q.city||'tel-aviv',policy=p?.protectionPolicy?.[city];return q.contestedZone?0:policy?Math.min(policy.until||0,policy.covered?.[q.id]||0):p?.protection?.[city]||0;}
export function protectionAlert(p,city,name,now,reason='funds'){const prior=p.protectionNotice;if(prior?.city===city&&now-prior.at<30000)return;p.protectionNotice={id:(p.protectionNoticeSeq||0)+1,city,at:now,text:reason==='funds'?`Автозащита: ${name}. Недостаточно денег — новые дома не защищены. Пополни кошелёк и возобнови защиту в «Империи».`:`Защита в городе ${name} закончилась.`,reason};p.protectionNoticeSeq=p.protectionNotice.id;}

// Persisted per city, seeded from existing territory during migration. Batch
// captures, reconnects and recapturing the same house cannot repeat the prompt.
export function newCityProtectionNotice(p,q,now){
 if(q.contestedZone)return;const city=q.city||'tel-aviv';p.cityProtectionIntroduced??={};
 if(p.cityProtectionIntroduced[city])return;p.cityProtectionIntroduced[city]=true;
 if(p.ai||p.protectionPolicy?.[city]?.auto)return;
 const notice={id:city+':'+now,city,name:q.cityName||'Новый город',at:now};
 p.cityProtectionNotices=[...(p.cityProtectionNotices||[]),notice].slice(-8);
}
