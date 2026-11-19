import {TerritoryIndex} from '../assets/territory-grid.js';
import {ownershipIndex} from '../ownership-index.js';
import {stableFragment} from '../assets/state-fragments.js';
const views=new WeakMap(),MAX_VIEWS=128,MAX_CELLS=24000;
export function territoryOverview(game,bounds,self,zoom){
 if(game.indexOwnership){
  const index=ownershipIndex(game).territory;let cache=views.get(index);
  if(!cache||cache.revision!==index.revision){cache={revision:index.revision,views:new Map(),cells:0,hits:0,misses:0};views.set(index,cache);}
  // Exact camera bounds preserve the original cell-limit/zoom decisions. The
  // overview geometry is viewer-independent; only the outline identity is not.
  const key=bounds.join(',')+':'+zoom;let view=cache.views.get(key);
  if(view){cache.hits++;cache.views.delete(key);cache.views.set(key,view);}else{
   cache.misses++;view=index.view(bounds,self,1200,zoom);stableFragment(view.cells);stableFragment(view);
   while(cache.views.size&&(cache.views.size>=MAX_VIEWS||cache.cells+view.cells.length>MAX_CELLS)){const old=cache.views.keys().next().value;cache.cells-=cache.views.get(old).cells.length;cache.views.delete(old);}
   cache.views.set(key,view);cache.cells+=view.cells.length;
  }
  return stableFragment({...view,outline:index.outlineManifest(bounds,self)});
 }
 const index=new TerritoryIndex();for(const [id,o]of Object.entries(game.state?.owned||{})){const q=game.pointById.get(id)||o.mapPoint;if(q?.center)index.change(null,{owner:o.owner,center:q.center,bounds:q.bounds,footprint:o.territoryFootprint||q.geometry});}return index.view(bounds,self,1200,zoom);
}
export function territoryCacheStats(game){const index=game.ownershipIndex?.territory,c=index&&views.get(index);return c?{revision:c.revision,entries:c.views.size,cells:c.cells,hits:c.hits,misses:c.misses,maxViews:MAX_VIEWS,maxCells:MAX_CELLS}:null;}
