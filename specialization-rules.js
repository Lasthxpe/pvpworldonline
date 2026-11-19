export const specializationBranches=[{id:'expansion',name:'Экспансия',icon:'⌖',text:'Больше территории, меньше времени.'},{id:'economy',name:'Экономика',icon:'$',text:'Доход и ресурс для длинных вылазок.'},{id:'combat',name:'Боевая подготовка',icon:'◇',text:'Сильнее в бою, без изменения КС.'}];
export const specializationSkills=[
 ['captureSpeed','expansion','Быстрый захват','Скорость захвата',1,[1.5,3,4.5,6,8],'%'],
 ['radius','expansion','Контроль района','Радиус захвата',2,[1,2,3,4,6],' м'],
 ['movement','expansion','Мобильность','Скорость передвижения',3,[1,2.5,4,6,8],'%'],
 ['income','economy','Управляющий','Доход зданий',1,[1,2,3.5,5,7],'%'],
 ['efficiency','economy','Бережливая команда','Меньше расход энергии при захвате',2,[1,2,3,4.5,6],'%'],
 ['recovery','economy','Второе дыхание','Восстановление энергии в минуту',3,[.1,.2,.35,.5,.75],''],
 ['health','combat','Закалка','Здоровье',1,[1,2,3.5,5,7],'%'],
 ['attack','combat','Точный удар','Атака',2,[1,2,3,4,5],'%'],
 ['defense','combat','Стойкость','Защита',3,[1,2.5,4,6,8],'%']
].map(([id,branch,name,description,tier,values,unit])=>({id,branch,name,description,tier,values,unit}));
export function skillRank(p,id){return Math.max(0,Math.min(5,Math.floor(Number(p.specialization?.ranks?.[id])||0)));}
export function specializationBonuses(p){return Object.fromEntries(specializationSkills.map(s=>[s.id,s.values[skillRank(p,s.id)-1]||0]));}
export const specializationSpent=p=>specializationSkills.reduce((n,s)=>n+skillRank(p,s.id),0);
// Twenty points compete for 45 ranks. Breadth is optional, never a prerequisite.
export const specializationRankLevels=Object.freeze([10,13,20,30,40]);
export function skillRequirement(p,skill){const rank=skillRank(p,skill.id),level=specializationRankLevels[Math.min(rank,4)];return {rank,level,required:0,reason:rank===5?'Максимальный ранг':p.level<level?'Уровень '+level:!(p.specialization?.available>0)?'Нет свободных очков':''};}
export const specializationResetCost=()=>500;
