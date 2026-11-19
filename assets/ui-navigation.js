import {menuCommercialOffer} from './commerce-ui.js';
import {cartelLabel} from './clan-navigation.js';
import {interfaceIcon} from './interface-icons.js';
import {navigationGroups as groups} from './menu-navigation-data.js';
import {menuNotificationState,menuNotificationBadge} from './menu-notifications.js';
import {panelAvailable} from './feature-flags.js';


export function navigationMenu(state){
 const notifications=menuNotificationState(state);
 return `<div class="ux-menu">${!state?.me?.skins?.includes('telegram-shadow')&&!state?.me?.telegramRewardNotice?`<a class="ux-telegram-banner" href="https://t.me/pvpworldonline" target="_blank" rel="noopener noreferrer" aria-label="Подписаться на Telegram PvP World Online (откроется в новой вкладке)"><img src="/assets/promos/telegram-community-v1.webp" width="1280" height="511" alt="Подпишись на Telegram. Эксклюзивный скин и 3 дня Премиума." decoding="async"></a>`:''}${menuCommercialOffer(state)}${groups.map(([title,items])=>`<section class="ux-menu-group"><h3>${title}</h3><div class="ux-menu-grid">${items.filter(([id])=>panelAvailable(id)).map(([id,label,desc,type])=>`<button data-menu="${id}">${interfaceIcon(type)}<span class="ux-menu-copy"><b>${id==='Clans'?cartelLabel(state):label}</b><small>${desc}</small></span><span class="ux-menu-trailing">${menuNotificationBadge(id,notifications)}<span class="ux-chevron" aria-hidden="true">›</span></span></button>`).join('')}</div></section>`).join('')}</div>`;
}
