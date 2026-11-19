// Treasury amounts are integer cents. Balance against the live 10x plantation economy.
export const headquartersRules=Object.freeze({maxLevel:10,relocationMs:7*86400000,relocationCostCents:2500000,levelCosts:[0,10000000,20000000,35000000,55000000,80000000,115000000,160000000,220000000,300000000]});
export const headquartersBranches=Object.freeze({
 production:{name:'Производство',description:'Дополнительная продукция плантаций распределяется по обычным правилам. Доход домов не меняется.',effects:[4,8,12,16,20],requires:[1,3,5,7,9],costs:[1200000,3000000,6500000,12000000,20000000],unit:'% к продукции'},
 intelligence:{name:'Разведка',description:'Подробные тревоги, история угроз и публичные характеристики противников в зоне вашей плантации.',effects:[1,2,3],requires:[1,4,7],costs:[800000,3000000,8000000],unit:'ур.'}
});
export function headquartersAt(g,id){id=String(id);const key=g.state.owned[id]?.headquartersId,c=key&&g.state.clans?.[key];return c&&!c.archived&&c.headquarters?.pointId===id?c:null;}
export const headquartersTier=(c,key)=>c?.headquarters?Math.max(0,Math.min(headquartersBranches[key]?.effects.length||0,Math.floor(c.headquarters.upgrades?.[key]||0))):0;
export const productionPercent=c=>headquartersBranches.production.effects[headquartersTier(c,'production')-1]||0;
export const productionRate=(base,c)=>Math.round(base*(100+productionPercent(c))/100);
export const treasuryAvailable=c=>Math.max(0,(c.balanceCents||0)-(c.project?.reservedCents||0));
export function headquartersUpgrade(c,target){
 const h=c?.headquarters;if(!h)return {allowed:false,reason:'Сначала назначьте штаб-квартиру'};
 if(target==='level'){if(h.level>=headquartersRules.maxLevel)return {allowed:false,reason:'Максимальный уровень'};return {allowed:true,target,tier:h.level+1,costCents:headquartersRules.levelCosts[h.level],name:'Штаб-квартира · уровень '+(h.level+1),description:h.level===1?'Открывает захват плантаций для участников картеля':'Новые ступени развития и престиж картеля',effect:'Уровень '+(h.level+1)+'/10'};}
 const rule=typeof target==='string'&&Object.hasOwn(headquartersBranches,target)?headquartersBranches[target]:null;if(!rule)return {allowed:false,reason:'Неизвестное направление'};
 const tier=headquartersTier(c,target);if(tier>=rule.effects.length)return {allowed:false,reason:'Направление полностью развито'};
 return {allowed:h.level>=rule.requires[tier],reason:h.level<rule.requires[tier]?'Нужен штаб уровня '+rule.requires[tier]:'',target,tier:tier+1,costCents:c.project?.target===target&&c.project.tier===tier+1?c.project.costCents:rule.costs[tier],requires:rule.requires[tier],name:rule.name+' '+['I','II','III','IV','V'][tier],description:rule.description,current:tier?rule.effects[tier-1]:0,next:rule.effects[tier],effect:rule.effects[tier]+' '+rule.unit};
}
