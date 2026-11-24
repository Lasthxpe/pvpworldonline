import path from 'node:path';
import {spawn} from 'node:child_process';
const [postgres,dom]=process.argv.slice(2);
if(!postgres||!dom||!path.isAbsolute(postgres)||!path.isAbsolute(dom))throw Error('Absolute isolated PostgreSQL and DOM test modules required');
// Reuse both existing safe launchers; no database URL/provider credentials.
for(const args of [['scripts/test-coinremitter-isolated.mjs',postgres,dom],['scripts/test-payments-isolated.mjs',postgres]]){
  const code=await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{cwd:path.resolve(import.meta.dirname,'..'),env:process.env,stdio:'inherit'});
    child.once('error',reject);child.once('exit',resolve);
  });
  if(code!==0){process.exitCode=code??1;break;}
}
