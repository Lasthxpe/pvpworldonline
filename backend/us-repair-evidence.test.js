import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {needsUSRepairEvidence,loadUSRepairEvidence,validateUSRepairEvidence} from './us-repair-evidence.js';
import {publicFile} from './assets.js';
const legacy=()=>({players:{synthetic:{cash:100}},owned:{'us-omt-synthetic':{owner:'synthetic',mapPoint:{country:'US'}}}});
const fixture=()=>({version:2,captures:{'us-omt-synthetic':{owner:'synthetic',position:[-73,40],radius:50,capturedAt:1000,geometryHash:'a'.repeat(64),proof:'synthetic-test',crew:3}}});
test('fresh, ordinary and converted worlds do not read private evidence',async()=>{
 let reads=0;const readFile=async()=>{reads++;throw Error('unexpected private read');};
 for(const state of [{},{owned:{}},{...legacy(),usBuildingGeometryVersion:2},{owned:{'us-bldg-v2-synthetic':{mapPoint:{country:'US'}}}}]){
  assert.equal(needsUSRepairEvidence(state),false);assert.deepEqual(await loadUSRepairEvidence({required:needsUSRepairEvidence(state),file:'missing-private-file',readFile}),{captures:{}});
 }
 assert.equal(reads,0);
});
test('legacy ownership requires an explicit private input without modifying state',async()=>{const state=legacy(),before=JSON.stringify(state);assert.equal(needsUSRepairEvidence(state),true);await assert.rejects(loadUSRepairEvidence({required:true,file:''}),{code:'US_REPAIR_EVIDENCE_REQUIRED'});assert.equal(JSON.stringify(state),before);});
test('relative and absolute private paths load exact original evidence',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-repair-fixture-')),file=path.join(dir,'evidence.json'),plan=fixture();await fs.writeFile(file,JSON.stringify(plan));assert.deepEqual(await loadUSRepairEvidence({required:true,file:'evidence.json',baseDir:dir}),plan);assert.deepEqual(await loadUSRepairEvidence({required:true,file}),plan);assert.equal(validateUSRepairEvidence(plan),plan);});
test('unavailable, malformed, empty and invalid evidence fail with redacted errors',async()=>{
 await assert.rejects(loadUSRepairEvidence({required:true,file:'synthetic-missing',readFile:async()=>{throw Error('private-detail');}}),e=>e.code==='US_REPAIR_EVIDENCE_UNAVAILABLE'&&!e.message.includes('private-detail'));
 await assert.rejects(loadUSRepairEvidence({required:true,file:'fixture',readFile:async()=>'{private-detail'}),e=>e.code==='INVALID_US_REPAIR_EVIDENCE'&&!e.message.includes('private-detail'));
 for(const plan of [{version:2,captures:{}},{captures:[]},{...fixture(),version:99},(()=>{const p=fixture();p.captures['us-omt-synthetic'].position=[Infinity,40];return p;})()])assert.throws(()=>validateUSRepairEvidence(plan),{code:'INVALID_US_REPAIR_EVIDENCE'});
});
test('private evidence is not a browser asset',()=>{assert.equal(publicFile(process.cwd(),'/data/private/repairs/us-building-v2-plan.json'),null);assert.equal(publicFile(process.cwd(),'/backend/repairs/us-building-v2-plan.json'),null);});
test('asset importer requires configuration before reading inputs or fetching assets',()=>{const env={...process.env};delete env.RMR_SAVED_CLIENT_DIR;const r=spawnSync(process.execPath,['sync-rmr-assets.cjs'],{cwd:process.cwd(),env,encoding:'utf8'});assert.notEqual(r.status,0);assert.match(r.stderr,/Set RMR_SAVED_CLIENT_DIR/);});
test('asset provenance does not store a workstation path',async()=>{const manifest=JSON.parse(await fs.readFile('rmr-assets-manifest.json','utf8'));assert.equal(manifest.savedClient,'external:RMR_SAVED_CLIENT_DIR');const source=await fs.readFile('sync-rmr-assets.cjs','utf8');assert.ok(source.includes("savedClient:'external:RMR_SAVED_CLIENT_DIR'"));});
