import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {documentHash} from '../../scripts/prepare-coinremitter-legal-release.mjs';
import {legalRelease,legalAccepted,acceptLegal,recoverLegal} from '../legal.js';

test('approved provider disclosure set matches its LF hash and exact 1.1 archive',async()=>{
 assert.equal(legalRelease.version,'1.1');assert.equal(legalRelease.effectiveDate,'2026-11-24');
 const pages=[];
 for(const doc of legalRelease.documents){
  const name=doc.slug+'.html',current=await fs.readFile(new URL('../../legal/'+name,import.meta.url));
  assert.deepEqual(current,await fs.readFile(new URL('../../legal/versions/1.1/'+name,import.meta.url)));
  assert.match(current.toString(),/Версия 1\.1/);pages.push([name,current.toString()]);
 }
 assert.equal(documentHash(pages),legalRelease.hash);
 for(const name of ['privacy-policy.html','payments-and-refunds.html','cookies-and-storage.html']){
  assert.match((await fs.readFile(new URL('../../legal/'+name,import.meta.url))).toString(),/Coinremitter/);
 }
});
test('accepted 1.0 archive and all 19 SQL migrations are unchanged from the reviewed base',async()=>{
 const root=new URL('../../',import.meta.url),base='7a35eea97a20cfb039722211583b2992c506b20a';
 const tracked=execFileSync('git',['ls-tree','-r','--name-only',base],{cwd:root}).toString().split(/\r?\n/);
 const files=tracked.filter(file=>file.startsWith('legal/versions/1.0/')||/migrations\/.*\.sql$/.test(file));
 assert.equal(files.filter(file=>file.endsWith('.sql')).length,19);
 for(const file of files)assert.deepEqual(await fs.readFile(new URL('../../'+file,import.meta.url)),execFileSync('git',['show',base+':'+file],{cwd:root}),file);
});
test('old consent never becomes new consent; new proof preserves historic evidence',()=>{
 const old={player:'synthetic',version:'1.0',hash:'historic-proof',adult:true,at:123},p={id:'synthetic',legalAcceptance:{...old}},
  state={players:{synthetic:p},legalAcceptanceHistory:{'synthetic:historic-proof':old}};
 assert.equal(legalAccepted(p),false);assert.equal(recoverLegal(state,p,{headers:{}}),false);
 assert.throws(()=>acceptLegal(state,p,{hash:old.hash,adult:true},'test'));
 acceptLegal(state,p,{hash:legalRelease.hash,adult:true},'test',456);
 assert.equal(legalAccepted(p),true);assert.equal(p.legalAcceptance.version,'1.1');
 assert.equal(state.legalAcceptanceHistory['synthetic:historic-proof'],old);assert.equal(Object.keys(state.legalAcceptanceHistory).length,2);
});
