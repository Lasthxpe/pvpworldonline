import {contestedZones,contestedZoneAt} from './assets/contested-world.js';
// Only the retired synthetic IDs are remapped. Existing OSM and Israel IDs stay intact.
export function migrateRealDistricts(state,districts,routers){
 if(state.realDistrictsVersion===1)return {moved:0};let moved=0;
 for(const [id,entry]of Object.entries(state.owned||{})){
  const match=/^pvp:([^:]+):(\d+)$/.exec(id);if(!match)continue;
  const target=districts.get(match[1])?.points[Number(match[2])];if(!target)throw Error('Missing real building for saved territory '+id);
  if(state.owned[target.id])throw Error('Conflicting real building ownership '+target.id);
  state.owned[target.id]={...entry};delete state.owned[id];moved++;
 }
 const legacyCenters={...Object.fromEntries(contestedZones.map(z=>[z.id,z.center])),pacific:[-118.244,34.052],oasis:[55.27,25.205],strait:[103.82,1.352]};
 for(const p of Object.values(state.players||{})){
  const old=Object.entries(legacyCenters).find(([,c])=>Math.abs(p.pos[0]-c[0])<.007&&Math.abs(p.pos[1]-c[1])<.004);
  if(old&&!contestedZoneAt(p.pos)){const z=contestedZones.find(z=>z.id===old[0]);p.pos=routers.get(z.id)?.nearest(z.center,0)?.point||[...z.center];p.route=[];p.jobs=[];p.motion=null;}
 }
 // Sector geometry changed; retire only in-flight synthetic territory challenges.
 for(const [id,b]of Object.entries(state.battles||{}))if(b.territory){for(const p of Object.values(state.players||{})){if(p.activeFight===id){delete p.activeFight;p.combatUntil=0;p.jobs=[];}if(p.territoryFight===id)delete p.territoryFight;}delete state.battles[id];}
 state.contestedWindows={};state.contestedCooldowns={};state.realDistrictsVersion=1;return {moved};
}
