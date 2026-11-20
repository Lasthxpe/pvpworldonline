// Read/write probe only: does not import or start the game.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
const uid=process.getuid(),gid=process.getgid(),groups=process.getgroups();
if(uid===0||os.userInfo().username!=='node')throw Error('Benchmark must use the image non-root node identity');
const hostUID=Number(process.env.BENCH_HOST_UID),hostGID=Number(process.env.BENCH_HOST_GID);
if(!Number.isSafeInteger(hostUID)||hostUID<=0||!Number.isSafeInteger(hostGID)||hostGID<=0||!groups.includes(hostGID))throw Error('Missing benchmark host group');
const code=fs.openSync('/app/server.js','r');fs.closeSync(code);
const imageStat=fs.statSync('/app/server.js');
const directories={};
for(const dir of ['/study','/study/private','/study/evidence']){
 const s=fs.statSync(dir);if(s.uid!==hostUID||s.gid!==hostGID||(s.mode&0o7777)!==0o2770)throw Error('Incorrect benchmark directory ownership/mode: '+dir);
 directories[dir]={uid:s.uid,gid:s.gid,mode:(s.mode&0o7777).toString(8)};
 const probe=path.join(dir,'.access-'+crypto.randomUUID());
 try{fs.writeFileSync(probe,'synthetic permission probe',{flag:'wx',mode:0o640});const stat=fs.statSync(probe);if(stat.uid!==uid||stat.gid!==hostGID)throw Error('Setgid inheritance failed');fs.readFileSync(probe);}finally{if(fs.existsSync(probe))fs.unlinkSync(probe);}
}
fs.readFileSync('/study/config.json');
const hostReadableProbe='evidence/access-'+crypto.randomUUID()+'.json';
fs.writeFileSync('/study/'+hostReadableProbe,JSON.stringify({uid,hostUID,hostGID}),{flag:'wx',mode:0o640});
console.log(JSON.stringify({uid,gid,groups,user:os.userInfo().username,hostUID,hostGID,codeReadable:true,imageCode:{uid:imageStat.uid,gid:imageStat.gid,mode:(imageStat.mode&0o7777).toString(8)},hostReadableProbe,directories}));
