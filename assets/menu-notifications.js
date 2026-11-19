import {unreadVehicleUnlocks} from './vehicle-unlocks.js';
import {navigationGroups} from './menu-navigation-data.js';import {panelAvailable} from './feature-flags.js';
import {unreadGearCount} from '../gear-rules.js';import {campaignReady} from '../campaign-rules.js';import {goalsSummary} from '../goals-rules.js';import {characterLevel} from '../xp-rules.js';
import {chatUnreadCount} from './chat-unread.js';import {notificationBadge} from './notification-badge.js';
const count=n=>Number.isFinite(Number(n))?Math.max(0,Math.floor(Number(n))):0;
const kinds={Shop:'reward',Garage:'vehicle',Gear:'gear',Connect:'chat',Campaign:'reward',Goals:'reward',Players:'social',Market:'trade',Clans:'cartel',Specializations:'skill',Empire:'protection',MobileMenu:'menu'};
export function menuNotificationState(state={},unread=chatUnreadCount()){
 const p=state.me||{},own=state.cartel?.own,now=state.now||Date.now(),level=characterLevel(p),member=own?.members?.find(m=>m.id===p.id),manager=['leader','officer'].includes(member?.role);
 const requests=new Set((p.friendRequests||[]).filter(id=>id!==p.id&&!p.blocked?.includes(id)&&state.players?.some(q=>q.id===id&&!q.ai)));
 const threats=new Set((own?(state.plantations||[]).filter(site=>site.owner===own.id&&site.attempt&&site.attempt.clanId!==own.id):[]).map(site=>site.id));
 const notices=new Set((own?state.cartel?.notices||p.cartelNotices||[]:[]).filter(n=>!n.read&&n.type!=='attack').map(n=>n.id));
 const raw={Shop:(p.commerce?.gifts||[]).filter(g=>!g.readAt).length,Garage:unreadVehicleUnlocks(p).length,Connect:p.id?count(unread):0,Gear:unreadGearCount(p),Campaign:Number(campaignReady(p)),Goals:level>=3||p.legacyAccess?.goals?goalsSummary(p,now).ready:0,Players:requests.size,Market:(state.gearOffers||[]).filter(o=>o.to===p.id).length+Math.max(0,(p.marketSaleSequence||0)-(p.marketSaleSeen||0)),Specializations:level>=10?count(p.specialization?.available):0,Empire:Object.values(p.protectionPolicy||{}).filter(policy=>policy.auto&&policy.paused).length,Clans:own?threats.size+notices.size+(manager?own.applications?.length||0:0):state.cartel?.invitations?.length||0};
 const ids=[...new Set(navigationGroups.flatMap(([,items])=>items.map(([id])=>id)).filter(panelAvailable))],counts=Object.fromEntries(ids.map(id=>[id,count(raw[id])]));
 return {counts,total:Object.values(counts).reduce((n,v)=>n+v,0)};
}
export const menuNotificationCount=(id,model)=>id==='MobileMenu'?model.total:model.counts[id]||0;
export function menuNotificationBadge(id,model){return notificationBadge(menuNotificationCount(id,model),kinds[id]||'menu').replace('data-count=',`data-notification-menu="${id}" data-count=`);}
function paintBadge(host,id,model){const prior=host.querySelector('.notification-badge'),value=menuNotificationCount(id,model);if(Number(prior?.dataset.count||0)===value)return;prior?.remove();if(value)host.insertAdjacentHTML('afterbegin',menuNotificationBadge(id,model));}
export function updateMenuNotifications(root,state){const menu=root.querySelector('.ux-menu');if(!menu)return;const model=menuNotificationState(state),signature=JSON.stringify(model.counts);if(menu.dataset.notificationState===signature)return;menu.dataset.notificationState=signature;
 for(const button of menu.querySelectorAll('[data-menu]')){const trail=button.querySelector('.ux-menu-trailing');if(trail)paintBadge(trail,button.dataset.menu,model);}
 for(const button of root.ownerDocument?.querySelectorAll('#nav [data-menu]')||[]){const glyph=button.querySelector('.dock-glyph');if(!glyph)continue;paintBadge(glyph,button.dataset.menu,model);const label=(button.getAttribute('aria-label')||'').split(' · уведомлений:')[0],value=menuNotificationCount(button.dataset.menu,model);button.setAttribute('aria-label',label+(value?' · уведомлений: '+value:''));}
}
