import {readFile as read} from 'node:fs/promises';
import path from 'node:path';

// Evidence belongs to a historical, one-time ownership conversion, not to the
// public application bundle. Inspect state before doing any private-file I/O.
export function needsUSRepairEvidence(state={}){
 return state.usBuildingGeometryVersion!==2&&Object.entries(state.owned||{}).some(([id,o])=>id.startsWith('us-omt-')&&o?.mapPoint?.country==='US');
}

export function validateUSRepairEvidence(plan){
 const invalid=()=>{throw Object.assign(Error('Invalid private US repair evidence. Restore the verified original file; no ownership repair was applied.'),{code:'INVALID_US_REPAIR_EVIDENCE'});};
 if(!plan||typeof plan!=='object'||Array.isArray(plan)||(plan.version!==undefined&&plan.version!==2)||!plan.captures||typeof plan.captures!=='object'||Array.isArray(plan.captures)||!Object.keys(plan.captures).length)invalid();
 for(const [id,r]of Object.entries(plan.captures)){
  if(!id.startsWith('us-omt-')||!r||typeof r.owner!=='string'||!r.owner||!Array.isArray(r.position)||r.position.length!==2||!r.position.every(Number.isFinite)||Math.abs(r.position[0])>180||Math.abs(r.position[1])>90||!Number.isFinite(r.radius)||r.radius<=0||!Number.isFinite(r.capturedAt)||r.capturedAt<=0||typeof r.geometryHash!=='string'||!/^[a-f0-9]{64}$/i.test(r.geometryHash))invalid();
  if(r.crew!==undefined&&(!Number.isFinite(r.crew)||r.crew<0)||r.proof!==undefined&&typeof r.proof!=='string')invalid();
 }
 return plan;
}

export async function loadUSRepairEvidence({required=false,file=process.env.US_BUILDING_REPAIR_PLAN_FILE,baseDir=process.cwd(),readFile=read}={}){
 if(!required)return {captures:{}};
 if(!file)throw Object.assign(Error('Legacy US ownership requires verified private repair evidence. Set US_BUILDING_REPAIR_PLAN_FILE before starting this world; no ownership repair was applied.'),{code:'US_REPAIR_EVIDENCE_REQUIRED'});
 let text;try{text=await readFile(path.resolve(baseDir,file),'utf8');}catch{throw Object.assign(Error('Private US repair evidence is unavailable. Check US_BUILDING_REPAIR_PLAN_FILE, its mount and read permissions; no ownership repair was applied.'),{code:'US_REPAIR_EVIDENCE_UNAVAILABLE'});}
 let plan;try{plan=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Object.assign(Error('Private US repair evidence is not valid JSON; no ownership repair was applied.'),{code:'INVALID_US_REPAIR_EVIDENCE'});}
 return validateUSRepairEvidence(plan);
}
