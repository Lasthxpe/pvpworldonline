import {miningSelection} from './mining-ui.js';
// The player starts this flow with the existing mining button or requested help.
// Progress/free installation stay server-authoritative; no automatic invitation.
export function updateMiningGuide(state,{panel}){
 document.querySelectorAll('.mining-guide-focus').forEach(e=>e.classList.remove('mining-guide-focus'));
 document.querySelector('#mining-guide-hint')?.remove();
 const g=state.me.miningGuide;
 if(panel!=='Mining'||!g?.started||g.completed||state.me.activeFight||state.me.territoryFight||state.combat)return;
 const selection=miningSelection(),selector=selection.view==='farms'?'[data-mining=choose]':!selection.selected?'[data-mining-select]':'[data-mining=install]';
 if(!g.freeUsed)document.querySelector(selector)?.classList.add('mining-guide-focus');
}
