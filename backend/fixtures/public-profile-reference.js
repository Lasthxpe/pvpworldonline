// Frozen pre-change packet oracle. Intentionally retains repeated derivation.
import {newTransferReceipt} from '../../backend/transfer-chat.js';
import {activeWishes} from '../../assets/gift-rules.js';
import {premiumNameEffect,nicknameColor} from '../../assets/player-name.js';
import {randomUUID} from 'node:crypto';
import {characterLevel} from '../../xp-rules.js';
import {transferQuote,transferUnlockLevel} from '../../assets/money-transfer.js';
import {effectiveCrew,gearScore,combatStats,equippedGear,gearName} from '../../gear-rules.js';
import {strength,equippedWeapon,items} from '../../content.js';
import {weapons,vehicles,collections} from '../../catalog.js';
export function originalPublicProfile(g,p,income=g.rate(p),owned=Object.values(g.state.owned).filter(o=>o.owner===p.id).length){const c=g.state.clans?.[p.clanId],cartel=c&&!c.archived&&c.members[p.id]?{id:c.id,name:c.name,emblem:c.emblem}:null;return {public:{wishlist:!p.ai&&!p.deleted&&!g.state.accountLifecycle?.[p.id]?activeWishes(p).map(w=>({id:w.id,product:w.product,at:w.at})):[],giftEligible:!p.ai&&!p.deleted&&!g.state.accountLifecycle?.[p.id],nameEffect:premiumNameEffect(p),nameColor:nicknameColor(p),lastOnlineAt:p.lastOnlineAt||null,owned,cartel,gearScore:gearScore(p),gearCombat:combatStats(p),cash:p.cash,capital:p.cash+p.bank+p.garage.reduce((n,id)=>n+(vehicles.find(v=>v.id===id)?.price||0),0),income:income+p.taxi*160/24,crew:effectiveCrew(p),strength:strength(p),transport:p.garage.filter(x=>x!=='foot').length,weapon:(equippedGear(p).find(i=>i.category==='weapon')?gearName(equippedGear(p).find(i=>i.category==='weapon')):'Без оружия'),earned:p.earned,donated:p.donated||0,deliveries:p.deliveryTotal||0,finds:(p.lootLog||[]).length,accessories:Object.values(p.accessories||{}).filter(Boolean).map(id=>items[id]?.name||id),display:(p.display||[]).map(id=>items[id]?.name||id),collections:(p.collections||[]).map(id=>collections.find(c=>c.id===id)?.name||id)}};}
