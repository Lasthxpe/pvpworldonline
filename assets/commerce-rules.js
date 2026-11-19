import {shopProducts} from '../economy-rules.js';
import {characterLevel} from '../xp-rules.js';
export const commercePlacements=['shop_catalog','shop_featured','shop_recommended','garage_vehicle','gear_enhancement','premium_automation','profile_gift','menu_featured','premium_renewal'];
export const commercialPlacement=value=>commercePlacements.includes(value)?value:'shop_catalog';
export function purchaseAttribution(g,p,a,fallback='shop_catalog'){
 if(p.privacyChoice?.analyticsStorage!==true)return {placement:'unattributed',variant:'off',shopVisit:null};
 return {placement:commercialPlacement(a.placement||fallback),variant:presentationVariant(p.id,g.commerceExperiment),shopVisit:/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(a.shopVisit||'')?a.shopVisit:null};
}
export function presentationVariant(id,enabled=false){if(!enabled)return 'off';let hash=2166136261;for(const c of 'shop-copy-v1:'+id)hash=Math.imul(hash^c.charCodeAt(0),16777619);return hash>>>0&1?'benefits':'control';}
export function shopProductReason(p,product){
 if(!product||product.disabled||product.available===false)return 'Товар недоступен';
 if(product.once&&p.commerce?.orders?.some(o=>o.product===product.id))return 'Этот набор уже куплен';
 if(product.kind==='vehicle'&&p.garage?.includes(product.vehicle))return 'Транспорт уже есть в гараже';
 if(['crew','welcome'].includes(product.kind)&&(p.crew||0)+(p.commerce?.crewReserve||0)+(product.count||2)>100)return 'Максимум 100 постоянных наёмников, включая резерв';
 return '';
}
export function premiumNotice(p,now=Date.now()){
 const until=p.commerce?.premiumUntil||0,stage=until>now&&until-now<=86400000?'renew':until<=now&&until>now-3*86400000?'expired':null;
 if(!until||!stage||p.commerce?.commercialNotices?.includes(stage+':'+until))return null;
 return {stage,until,product:'premium30',title:stage==='renew'?'Премиум скоро закончится':'Срок Премиума завершён'};
}
export function offerPlan(state){
 const p=state.me,now=state.now||Date.now(),level=characterLevel(p),premium=(p.commerce?.premiumUntil||0)>now,boost=(p.commerce?.boostUntil||0)>now;
 const usefulGear=new Set((p.gear||[]).filter(i=>(i.upgrade||0)<5).map(i=>i.rarity));
 const scores=shopProducts.filter(x=>!shopProductReason(p,x)).map(product=>{
  let score=0,reason='';const x=product;
  if(x.id==='welcome'&&!premium&&level<=8){score=120;reason='3 дня Премиума, отряд и первые улучшения';}
  if(x.kind==='premium'&&!premium){score=x.days===30?100:90;reason='Больше дохода и быстрее захват';}
  if(x.kind==='premium'&&premium&&(p.commerce.premiumUntil-now)<=86400000){score=x.days===30?110:105;reason='Оставшееся время сохранится';}
  if(x.kind==='supplies'&&usefulGear.has(x.rarity)&&!(p.commerce?.supplies?.[x.rarity]>0)){score=85+['common','uncommon','rare','epic'].indexOf(x.rarity);reason='Для твоего снаряжения: 5 улучшений без игровых денег';}
  if(x.kind==='boost'&&!boost&&level>=5){score=80;reason='24 часа ускоренного захвата и больше находок';}
  if(x.kind==='crew'&&!(p.commerce?.crewReserve>0)&&level>=5){score=x.count===5?65:50;reason='Свободные места заполнятся сразу, остальные — в резерв';}
  if(x.kind==='vehicle'&&level>=8){score=x.vehicle==='heli'?75:x.vehicle==='gt9rs'?70:60;reason='Навсегда в гараже · можно использовать сразу';}
  return {product,score,reason};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.product.price-b.product.price);
 const featured=scores[0]||null,kinds=new Set([featured?.product.kind]),recommended=scores.slice(1).filter(x=>{if(kinds.has(x.product.kind))return false;kinds.add(x.product.kind);return true;}).slice(0,2);
 return {segment:premium?'premium':level<5?'new':level>=30?'established':'developing',featured,recommended,notice:premiumNotice(p,now)};
}
export const suggestionsAllowed=state=>!!state?.me&&characterLevel(state.me)>=5&&!state.me.activeFight&&!state.me.territoryFight&&!state.me.jobs?.length&&![0,1].includes(state.me.introGuideStage);
