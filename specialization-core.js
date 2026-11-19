import {spendDiamonds} from './economy-core.js';
import {migrateXP,syncMilestones} from './xp-core.js';
import {specializationSkills,skillRequirement,specializationResetCost} from './specialization-rules.js';
export function specializationCommand(g,p,a){if(!['specializationUpgrade','specializationReset'].includes(a.type))return false;migrateXP(p);if(p.level<10)throw Error('Откроется на уровне 10');
 if(a.type==='specializationUpgrade'){const skill=specializationSkills.find(s=>s.id===a.id);if(!skill)throw Error('Неизвестный навык');const r=skillRequirement(p,skill);if(r.reason)throw Error(r.reason);if(a.rank!==r.rank+1)throw Error('Ранг уже изменился. Обнови окно');p.specialization.ranks[skill.id]=r.rank+1;}
 else{if(!p.specialization.spent)throw Error('Нет распределённых очков');if(a.resets!==(p.specialization.resets||0))throw Error('Распределение уже сброшено');const cost=specializationResetCost(p);spendDiamonds(p,cost);p.specialization.ranks={};p.specialization.resets=(p.specialization.resets||0)+1;}
 syncMilestones(p);g._sharedSnapshot=null;return true;
}
