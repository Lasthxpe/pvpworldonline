export const chatNotificationKey=t=>t.channel==='direct'?'direct:'+t.peer:t.channel==='cartel'?'cartel:'+t.cartelId:t.channel;
export const mutedChatKeys=p=>Object.keys(p?.chatMuted||{}).filter(key=>p.chatMuted[key]===true);
export const chatChannels=Object.freeze(['global','market','cartel','direct']);
export function normalizeChatUnread(value){const n=x=>Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;const channels=Object.fromEntries(chatChannels.map(k=>[k,value?.channels?n(value.channels[k]):k==='direct'?n(value?.count??value):0]));return {count:Object.values(channels).reduce((sum,x)=>sum+x,0),channels};}
