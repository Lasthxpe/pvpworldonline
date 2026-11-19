// Only authoritative gift receipts carry chatId; old gifts are not backfilled.
export function giftChatMessages(recipient,gifts=[],previous=[]){
 const seen=new Set(previous.map(g=>g.id));
 return gifts.filter(g=>!seen.has(g.id)&&/^[0-9a-f-]{36}$/i.test(g.chatId||'')&&g.buyer!==recipient&&typeof g.buyer==='string'&&Number.isSafeInteger(g.price)&&g.price>0).map(g=>({id:g.chatId,sender:g.buyer,recipient,channel:'direct',text:'Подарок: '+g.name,at:g.at,requestId:'gift:'+g.chatId,gift:{product:g.product,name:g.name,price:g.price},reply:null}));
}
