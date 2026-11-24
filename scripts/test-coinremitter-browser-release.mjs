import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..'),scratch=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-payment-browser-build-'));
await fs.mkdir(path.join(scratch,'scripts'));await fs.mkdir(path.join(scratch,'backend'));
for(const relative of ['index.html','scripts/build-browser-importmap.mjs','backend/assets.js'])await fs.copyFile(path.join(root,relative),path.join(scratch,relative));
for(const entry of await fs.readdir(root)){if(/\.(js|css)$/.test(entry))await fs.copyFile(path.join(root,entry),path.join(scratch,entry));}
await fs.cp(path.join(root,'assets'),path.join(scratch,'assets'),{recursive:true,filter:async file=>(await fs.stat(file)).isDirectory()||/\.(js|css)$/.test(file)});
await fs.writeFile(path.join(scratch,'package.json'),'{"type":"module"}');
const result=await new Promise(resolve=>{
 const child=spawn(process.execPath,['scripts/build-browser-importmap.mjs'],{cwd:scratch,env:{},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{output+=b;});child.once('exit',code=>resolve({code,output}));
});
assert.equal(result.code,0,result.output);
const html=await fs.readFile(path.join(scratch,'index.html'),'utf8');
for(const name of ['payment-checkout','payment-checkout-state','payment-provider-ui','payment-history'])assert.match(html,new RegExp('/assets/'+name+'\\.js\\?v=[a-f0-9]{16}'));
console.log(JSON.stringify({browserBuild:true,productionAccess:false,sourceIndexModified:false,evidence:scratch,output:result.output.trim()}));
