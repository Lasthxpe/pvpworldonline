import {notificationBadge} from './notification-badge.js';
import {normalizeChatUnread} from './chat-notification-rules.js';
import {apiRequest} from './http-client.js';
let unread=normalizeChatUnread(0),getState=()=>null,pending=false,timer=null,owner=null,revision=0;
export const chatUnreadCount=()=>owner===getState()?.me?.id?unread.count:0;
export const chatUnreadChannels=()=>owner===getState()?.me?.id?{...unread.channels}:normalizeChatUnread(0).channels;
function apply(value,id){if(getState()?.me?.id!==id)return;const next=normalizeChatUnread(value),changed=owner!==id||JSON.stringify(next)!==JSON.stringify(unread);owner=id;unread=next;if(changed)document.dispatchEvent(new Event('chat-unread-change'));}
export function setChatUnreadCount(value,id){if(getState()?.me?.id!==id)return;revision++;apply(value,id);}
export const unreadBadge=()=>notificationBadge(chatUnreadCount(),'chat');
export async function refreshChatUnread(){if(pending||document.hidden||!getState()?.me)return;const id=getState().me.id;if(owner!==id)apply(0,id);const version=revision;pending=true;try{const data=await apiRequest('/api/chat/unread',{retries:0});if(getState()?.me?.id!==id||version!==revision)return;apply(data,id);}catch(e){if(e.status===401)apply(0,id);}finally{pending=false;}}
export function startChatUnread(readState){getState=readState;if(timer)return;const poll=async()=>{await refreshChatUnread();timer=setTimeout(poll,5000);};poll();document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshChatUnread();});document.addEventListener('chat-read-changed',()=>refreshChatUnread());}
