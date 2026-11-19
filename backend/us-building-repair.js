import {createHash} from 'node:crypto';
import {buildingPolygons,individualBuilding} from './us-building-geometry.js';
import {footprintDistance} from '../capture-geometry.js';

// One-time conversion of the broken rendering-batch ownership format. A batch
// never confers ownership of remote components. Evidence is generated from the
// authoritative capture/command audit, not supplied by a browser.
export function repairUSBuildingOwnership(state,plan={captures:{}},{now=Date.now()}={}){
 const archive=[],summary={version:2,at:now,oldRecords:0,oldShapes:0,newBuildings:0,unverified:0,owners:{}};
 if(state.usBuildingGeometryVersion===2)return {archive,summary};
 const remap=new Map(),affected=new Map();state.owned??={};
 for(const [id,o]of Object.entries(state.owned)){
  if(!id.startsWith('us-omt-')||o.mapPoint?.country!=='US')continue;
  const oldPoint=o.mapPoint,polygons=buildingPolygons(oldPoint.geometry),evidence=plan.captures?.[id],verified=evidence?.owner===o.owner&&evidence.capturedAt===o.xpByPlayer?.[o.owner]&&evidence.geometryHash===createHash('sha256').update(JSON.stringify(oldPoint.geometry)).digest('hex');
  const allowed=polygons.filter(g=>polygons.length===1||verified&&footprintDistance(evidence.position,g,oldPoint.center)<=evidence.radius+.001).map(g=>({...individualBuilding(g),city:oldPoint.city,cityName:oldPoint.cityName,sourceFeature:oldPoint.sourceFeature||id.slice(7)}));
  if(verified)allowed.sort((a,b)=>footprintDistance(evidence.position,a.geometry,a.center)-footprintDistance(evidence.position,b.geometry,b.center));
  let added=0,anchor=null;const ids=[];
  for(const q of allowed){const existing=state.owned[q.id];if(existing&&existing.owner!==o.owner)continue;ids.push(q.id);anchor??=q.id;if(existing)continue;
   state.owned[q.id]={owner:o.owner,stars:1,security:false,cash:0,incomeAt:now,incomeFactor:o.incomeFactor,incomeCap:o.incomeCap,xpByPlayer:{...o.xpByPlayer},gearRewardAt:o.gearRewardAt,mapPoint:q,...(verified?{captureOrigin:{pos:[...evidence.position],radius:evidence.radius,at:evidence.capturedAt,repairVersion:2}}:{})};added++;
  }
  const owner=state.players?.[o.owner];
  if(anchor){const target=state.owned[anchor];target.stars=Math.max(target.stars||1,o.stars||1);target.security=!!(target.security||o.security);target.cash=(target.cash||0)+(o.cash||0);target.tradeCash=(target.tradeCash||0)+(o.tradeCash||0);if(o.mine){if(!target.mine)target.mine={...o.mine};else{target.mine.cash=(target.mine.cash||0)+(o.mine.cash||0);target.mine.level=Math.max(target.mine.level||0,o.mine.level||0);}}if(o.foodBusiness)target.foodBusiness=o.foodBusiness;
   // A service/business remains attached to one real house, never cloned across
   // every component in the old rendering batch.
   if(oldPoint.food){Object.assign(target.mapPoint,{food:true,foodCenter:oldPoint.foodCenter,foodName:oldPoint.foodName,foodBrand:oldPoint.foodBrand});}
  }else if(owner){const refund=(o.cash||0)+(o.tradeCash||0)+(o.mine?.cash||0);owner.cash+=refund;if(refund)owner.ledger=[...(owner.ledger||[]),{at:summary.at,type:'mapRepair',delta:refund,balance:owner.cash}].slice(-256);}
  archive.push({id,owned:o,verified,retained:ids});delete state.owned[id];remap.set(id,{ids,anchor});affected.set(o.owner,(affected.get(o.owner)||0)+added-1);summary.oldRecords++;summary.oldShapes+=polygons.length;summary.newBuildings+=added;if(!verified&&polygons.length>1)summary.unverified++;
 }
 for(const p of Object.values(state.players||{})){
  if(affected.has(p.id)){p.captured=Math.max(0,p.captured+affected.get(p.id));p.lifetimeCaptures=Math.max(p.lifetimeCaptures||0,p.captured);summary.owners[p.id]={ownershipChange:affected.get(p.id),captured:p.captured};}
  if(remap.has(p.homePoint)){const anchor=remap.get(p.homePoint).anchor;if(!anchor)throw Error('US house repair needs a verified home footprint');p.homePoint=anchor;}
  for(const policy of Object.values(p.protectionPolicy||{}))for(const [id,{ids}]of remap)if(policy.covered?.[id]!==undefined){const until=policy.covered[id];delete policy.covered[id];for(const next of ids)policy.covered[next]=Math.max(policy.covered[next]||0,until);}
 }
 for(const clan of Object.values(state.clans||{}))if(remap.has(clan.headquarters?.pointId)){const anchor=remap.get(clan.headquarters.pointId).anchor;if(!anchor)throw Error('US house repair needs a verified headquarters footprint');clan.headquarters.pointId=anchor;}
 state.usBuildingGeometryVersion=2;if(archive.length)state.usBuildingGeometryRepair=summary;
 return {archive,summary};
}
