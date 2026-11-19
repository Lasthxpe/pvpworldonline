import {randomInt} from 'node:crypto';
const beginnings=['Neon','Silent','Urban','Iron','Night','Silver','Wild','Crimson','Golden','Storm','Swift','Cyber','Street','Shadow','Arctic','Solar','Royal','Steel','Amber','Frost'];
const endings=['Falcon','Fox','Wolf','Raven','Tiger','Lynx','Viper','Hawk','Drifter','Pilot','Rider','Scout','Nomad','Phoenix','Panther','Cobra','Hunter','Comet','Owl','Jaguar'];
export function randomNickname(players,pick=randomInt){
 const taken=new Set(Object.values(players||{}).map(p=>String(p.name||'').toLocaleLowerCase()));
 for(let attempt=0;attempt<64;attempt++){
  const name=beginnings[pick(beginnings.length)]+endings[pick(endings.length)]+pick(1000,10000);
  if(!taken.has(name.toLocaleLowerCase()))return name;
 }
 throw Object.assign(Error('Не удалось подобрать свободный никнейм. Попробуй ещё раз.'),{status:503});
}
