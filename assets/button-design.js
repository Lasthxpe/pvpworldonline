import {interfaceIcon} from './interface-icons.js';
const closeIcon=interfaceIcon('close'),backIcon=interfaceIcon('back');
function enhanceBack(b){
 const label=b.getAttribute('aria-label')||'';
 if(!b.matches('#back,[data-back]')&&!(b.matches('.g-icon-button')&&/^Назад(?:\s|$)/.test(label)))return false;
 b.classList.add('ui-window-control','ui-back-button');b.classList.remove('ui-button','ui-button-primary');if(!label)b.setAttribute('aria-label','Назад');if(!b.querySelector('[data-menu-icon=back]'))b.innerHTML=backIcon;return true;
}
function enhanceClose(b){
 const label=b.getAttribute('aria-label')||'';
 const known=b.matches('#close,.public-close,.crew-recruit-close,.intro-close,[data-close]')||/^Закрыть(?:\s|$)/.test(label);
 const glyph=['×','✕','X'].includes(b.textContent.trim())&&b.childElementCount===0&&b.closest('#drawer,dialog,#map-tool-popover,#account-save-guide')&&!b.closest('.chat-page,.ux-menu-grid,.wardrobe-grid,.leaderboard,.g-item');
 if(!known&&!glyph)return false;
 b.classList.add('ui-window-control','ui-close-button');b.classList.remove('ui-button','ui-button-primary');if(!label)b.setAttribute('aria-label','Закрыть');if(!b.querySelector('[data-menu-icon=close]'))b.innerHTML=closeIcon;return true;
}
const excluded='.telegram-reward-dialog,.chat-page,.g-inventory-modes,.g-item,.g-slot,.wardrobe-grid,.garage-grid,.vehicle-grid,.shop-product,.store-product,.leaderboard,.market-row,.ux-menu-grid,.g-navigation,.shop-tabs,.store-tabs,.segmented,.subtabs,.profile-tabs,.combat-guard,.crew-passive-grid,.cartel-tabs,.cartel-emblem-picker';
export function enhanceButtons(root){for(const b of root.matches?.('button')?[root]:root.querySelectorAll?.('button')||[]){if(enhanceBack(b)||enhanceClose(b))continue;if(!b.closest('#drawer,dialog,#map-tool-popover')||b.closest(excluded)||b.matches('.commerce-dismiss,.shop-wish-toggle,.wish-remove,.garage-row-open,.profile-name-edit,.public-close,.crew-recruit-close,.intro-close,[aria-label="Закрыть"],[data-close],.g-slot-browse,.g-slot-item,.city-picture,[data-skin-preview]')||b.querySelector('img,canvas'))continue;b.classList.add('ui-button');if(b.matches('.primary,.g-primary,.empire-green,.green,.player-message,[data-ref-copy],[data-ref-cash],[data-ref-diamond],[data-ref-welcome],.crew-recruit-continue'))b.classList.add('ui-button-primary');if(b.matches('.danger'))b.classList.add('ui-button-danger');}}
export function installButtonDesign(){enhanceButtons(document);const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)enhanceButtons(node);});observer.observe(document.body,{childList:true,subtree:true});return ()=>observer.disconnect();}
