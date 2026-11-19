// Only the equipped, owned skin contributes. Wardrobe purchases never stack.
export const skinStats=Object.freeze({'telegram-shadow':{attackSpeed:5,attack:5},hawaiian:{loot:1},suit:{income:1},block:{defense:1},giant:{health:3,radius:2},robot:{defense:3,loot:3},cap:{captureSpeed:3},boss:{attack:3,defense:3},mary:{movement:3},doll:{crit:0.5}});
export const skinBonus=p=>p.skins?.includes(p.skin)?skinStats[p.skin]||{}:{};
const labels={attackSpeed:'к скорости атаки в PvP',income:'к доходу домов',defense:'к защите',health:'к здоровью',radius:'м к радиусу',loot:'к шансу находки',captureSpeed:'к скорости захвата',attack:'к урону в PvP',movement:'к скорости движения',crit:'п.п. к крит. шансу'};
export const skinBonusText=id=>Object.entries(skinStats[id]||{}).map(([key,n])=>'+'+n.toLocaleString('ru-RU')+(key==='radius'?' ':key==='crit'?' ':'% ')+labels[key]).join(' · ');

