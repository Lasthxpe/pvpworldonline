export function currentClan(state){if(state.cartel&&Object.hasOwn(state.cartel,'own'))return state.cartel.own||null;const p=state.me,id=p.clanId||p.clan?.id||(typeof p.clan==='string'?p.clan:null),list=Array.isArray(state.clans)?state.clans:Object.values(state.clans||{});return list.find(c=>c.id===id||c.members?.some(m=>(typeof m==='string'?m:m.id)===p.id))||(p.clan&&typeof p.clan==='object'?p.clan:null)||(id?{id,name:p.clanName||'Твой картель'}:null);}

export const cartelLabel=state=>state&&currentClan(state)?'Картель':'Картели';
