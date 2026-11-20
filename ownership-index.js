import {TerritoryIndex} from './assets/territory-grid.js';
import {pointBaseRate} from './assets/contested-world.js';
// Derived indices stay outside the save. Transactions refresh affected entries
// after writes and undo, so map/stat reads never scan every owned building.
export function installOwnershipIndex(g){
 const owned=(g._transaction?.original||g.state).owned,owners=new Map(),ids=new Set(),rows=new Map(),cells=new Map(),baseRates=new Map(),counts=new Map(),mineRates=new Map(),mineCounts=new Map(),foodCounts=new Map(),zones=new Map(),zoneOwners=new Map();
 const territory=new TerritoryIndex();
 const sum=(map,key,n)=>map.set(key,(map.get(key)||0)+n);
 function change(id,row){const prior=rows.get(id),point=g.pointById.get(id)||row?.mapPoint;territory.change(prior,row?{owner:row.owner,center:point?.center,bounds:point?.bounds,footprint:row.territoryFootprint||point?.geometry||g.captureIndex?.seed.rows.get(String(id))?.geometry}:null);if(prior){const set=owners.get(prior.owner);set?.delete(id);if(!set?.size)owners.delete(prior.owner);ids.delete(id);sum(baseRates,prior.owner,-prior.rate);sum(counts,prior.owner,-1);sum(mineRates,prior.owner,-prior.mine);sum(mineCounts,prior.owner,-Number(prior.mine>0));sum(foodCounts,prior.owner,-prior.food);if(prior.zone){sum(zones,prior.zone,-1);sum(zoneOwners.get(prior.owner),prior.zone,-1);}if(prior.cell)cells.get(prior.cell)?.delete(id);rows.delete(id);}
  if(!row)return;const q=point,next={owner:row.owner,rate:pointBaseRate(q,row),mine:row.mine?50*row.mine.level:0,food:Number(!!row.foodBusiness),zone:q?.contestedZone,center:q?.center,bounds:q?.bounds,footprint:row.territoryFootprint||q?.geometry||g.captureIndex?.seed.rows.get(String(id))?.geometry,cell:q?Math.floor(q.center[0]*100)+','+Math.floor(q.center[1]*100):null};rows.set(id,next);ids.add(id);if(next.cell){if(!cells.has(next.cell))cells.set(next.cell,new Set());cells.get(next.cell).add(id);}if(!owners.has(next.owner))owners.set(next.owner,new Set());owners.get(next.owner).add(id);sum(baseRates,next.owner,next.rate);sum(counts,next.owner,1);sum(mineRates,next.owner,next.mine);sum(mineCounts,next.owner,Number(next.mine>0));sum(foodCounts,next.owner,next.food);if(next.zone){sum(zones,next.zone,1);if(!zoneOwners.has(next.owner))zoneOwners.set(next.owner,new Map());sum(zoneOwners.get(next.owner),next.zone,1);}
 }
 for(const id in owned)change(id,owned[id]);g.ownershipIndex={owned,owners,ids,rows,cells,baseRates,counts,mineRates,mineCounts,foodCounts,zones,zoneOwners,territory,change};return g.ownershipIndex;
}
export function ownershipIndex(g){const original=g._transaction?.original||g.state;return g.ownershipIndex?.owned===original.owned?g.ownershipIndex:installOwnershipIndex(g);}
export function refreshOwnedIndex(g,id){g._ownershipRevision=(g._ownershipRevision||0)+1;g._citySummaries?.clear();if(id===undefined){g.ownershipIndex=null;g._sharedSnapshot=null;return;}if(g.ownershipIndex){const original=g._transaction?.original||g.state;g.ownershipIndex.change(String(id),original.owned[id]);}g._sharedSnapshot=null;}
export function* ownedRows(g,owner){const original=g._transaction?.original||g.state;if(!g.indexOwnership){for(const id in original.owned){const row=original.owned[id];if(owner===undefined||row.owner===owner)yield [id,row];}return;}const index=ownershipIndex(g),ids=owner===undefined?index.ids:index.owners.get(owner)||[];for(const id of ids){const row=original.owned[id];if(row&&(owner===undefined||row.owner===owner))yield [id,row];}}
export function setOwnedValue(g,id,row,key,value,persist=false){if(g._transaction)g._transaction.write(row,key,value,id,persist);else row[key]=value;}
export function checkpointOwned(g,id){if(g._transaction)g._transaction.ownershipChanges?.add(String(id));}

// Collection is one atomic owner checkpoint, not N database updates. A row
// written later carries the current generation and its own income timestamp.
// On restart only older generations are reset, so neither old saved cash nor
// a newly transferred building can be collected twice.
export function clearOwnerCashboxes(g,p,mines=false){
 const revision=p.houseCollectionRevision=(p.houseCollectionRevision||0)+1;p.houseCollectedAt=g.clock;
 if(mines){p.mineCollectionRevision=(p.mineCollectionRevision||0)+1;p.minesCollectedAt=g.clock;}
 for(const [id,o]of ownedRows(g,p.id)){
  setOwnedValue(g,id,o,'cash',0);setOwnedValue(g,id,o,'tradeCash',0);setOwnedValue(g,id,o,'incomeCollectionRevision',revision);
  if(mines&&o.mine){setOwnedValue(g,id,o.mine,'cash',0);setOwnedValue(g,id,o.mine,'incomeCollectionRevision',p.mineCollectionRevision);}
 }
}
export function restoreIncomeCollections(state){
 for(const id in state.owned||{}){const o=state.owned[id];
  const p=state.players?.[o.owner];if(!p)continue;
  // Farms and buildings can be collected independently (e.g. courier).
  if(o.mine)o.mine.incomeAt??=o.incomeAt??state.time??Date.now();
  if((o.incomeCollectionRevision||0)<(p.houseCollectionRevision||0)){
   o.cash=0;o.tradeCash=0;o.incomeAt=Math.max(o.incomeAt||0,p.houseCollectedAt||0);o.incomeCollectionRevision=p.houseCollectionRevision;
  }
  if(o.mine&&(o.mine.incomeCollectionRevision||0)<(p.mineCollectionRevision||0)){
   o.mine.cash=0;o.mine.incomeAt=Math.max(o.mine.incomeAt||0,p.minesCollectedAt||0);o.mine.incomeCollectionRevision=p.mineCollectionRevision;
  }
 }
}
