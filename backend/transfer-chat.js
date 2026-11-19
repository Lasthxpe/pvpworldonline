import {randomUUID} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A transfer receipt is created only by the money command, never by chat input.
export function transferChatMessage(recipient,entry){
 const t=entry?.transfer;if(entry?.type!=='giftReceived'||!t||!uuid.test(t.id)||typeof t.from!=='string'||t.from===recipient||!Number.isSafeInteger(entry.delta)||entry.delta<1)return null;
 return {id:t.id,sender:t.from,recipient,channel:'direct',text:'$'+entry.delta.toLocaleString('ru-RU'),at:entry.at,requestId:'transfer:'+t.id,transfer:{id:t.id,amount:entry.delta},reply:null};
}
export const newTransferReceipt=from=>({id:randomUUID(),from});
