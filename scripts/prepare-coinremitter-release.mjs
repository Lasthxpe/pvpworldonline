import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..');
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:10485760});
const list=(...args)=>git(...args).toString('utf8').split(/\r?\n/).filter(Boolean);
const tracked=new Set(['.gitignore','assets/payment-checkout.js','assets/payment-history.js','backend/payments.js','backend/legal.test.js','deploy/linux/FILES.md','deploy/linux/common.sh','deploy/linux/deploy.sh','deploy/linux/preflight.sh','scripts/test-payments-isolated.mjs','server.js']);
for(const file of ['economy-core.js','assets/first-deposit-rules.js','backend/store.js','backend/payment-operations.js','backend/payment-records.js','backend/payment-bindings.js','backend/payment-legacy-monitoring.js','backend/payment-history-page.js','backend/fixtures/payment-infrastructure.js','backend/migrations/020-payment-infrastructure.sql','scripts/benchmark-payment-infrastructure.mjs','deploy/PAYMENT-INFRASTRUCTURE.md'])tracked.add(file);
function allowed(file){
 if(tracked.has(file))return true;
 if(/^backend\/coinremitter\/[^/]+\.(js|mjs)$/.test(file))return true;
 if(/^assets\/payment-[^/]+\.js$/.test(file)||/^backend\/payment-(fulfillment|checkout-router)\.js$/.test(file))return true;
 if(/^deploy\/linux\/(coinremitter\.compose\.yaml|payment-[^/]+\.mjs)$/.test(file)||file==='deploy/COINREMITTER-TCN-LAB.md')return true;
 if(/^legal\/(?:versions\/1\.1\/)?(?:terms-of-use\.html|privacy-policy\.html|payments-and-refunds\.html|community-rules\.html|referrals-and-promotions\.html|cookies-and-storage\.html|index\.html|release\.json)$/.test(file)||file==='legal/PUBLISHED')return true;
 if(/^legal-drafts\/coinremitter-release\/(payments-and-refunds\.html|privacy-policy\.html|cookies-and-storage\.html|REVIEW\.md|source-hashes\.json)$/.test(file))return true;
 return /^scripts\/(coinremitter-|check-coinremitter|connect-coinremitter|diagnose-coinremitter|observe-coinremitter|observe-existing-coinremitter|save-coinremitter|setup-coinremitter|start-coinremitter|test-coinremitter|package-coinremitter|prepare-coinremitter)[^/]*\.(mjs|ps1)$/.test(file);
}
const base='7a35eea97a20cfb039722211583b2992c506b20a';
// Include staged and unstaged changes alike; HEAD changes after publication.
const candidates=[...new Set([...list('diff','--name-only',base),...list('ls-files','--others','--exclude-standard')])].sort();
const unexpected=candidates.filter(file=>!allowed(file));if(unexpected.length)throw Error('Unexpected candidate paths: '+unexpected.join(', '));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),files=[];
for(const file of candidates){
 const stat=await fs.lstat(path.join(root,file));if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1048576)throw Error('Candidate file refused: '+file);
 const bytes=await fs.readFile(path.join(root,file));
 files.push({path:file,bytes:bytes.length,sha256:sha(bytes),normalizedLFsha256:sha(Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n')))});
}
const migrations=list('ls-tree','-r','--name-only',base,'backend/migrations').filter(file=>file.endsWith('.sql'));
if(migrations.length!==19)throw Error('Expected exactly 19 migrations');
for(const file of migrations)if(!git('show',base+':'+file).equals(await fs.readFile(path.join(root,file))))throw Error('Migration bytes changed: '+file);
const allSQL=(await fs.readdir(path.join(root,'backend/migrations'))).filter(file=>file.endsWith('.sql')).sort();
if(allSQL.length!==20||allSQL.at(-1)!=='020-payment-infrastructure.sql')throw Error('Unexpected migration set');
const addedMigration={path:'backend/migrations/020-payment-infrastructure.sql',sha256:sha(await fs.readFile(path.join(root,'backend/migrations/020-payment-infrastructure.sql')))};
const result={baseRevision:base,sourceRevision:git('rev-parse','HEAD').toString().trim(),commitCreated:false,pushed:false,deployed:false,
 fileCount:files.length,totalBytes:files.reduce((n,f)=>n+f.bytes,0),migrationsByteIdentical:19,addedMigrations:[addedMigration],files};
const destination=path.join(root,'reports','payment-release-review-'+randomUUID());await fs.mkdir(destination,{recursive:false});
await fs.writeFile(path.join(destination,'manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({manifest:path.join(destination,'manifest.json'),baseRevision:result.baseRevision,files:result.fileCount,bytes:result.totalBytes,migrationsByteIdentical:19}));
