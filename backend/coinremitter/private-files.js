import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {failure,requireValue,wireJSON} from './values.js';

// Candidate-only Linux boundary. No environment loading and no provider calls.
export class PrivatePaymentFiles {
 constructor(directory,{io=fs,platform=process.platform,uid=process.getuid?.(),flags=constants}={}){
  requireValue(platform==='linux'&&Number.isInteger(uid),'private_platform');
  requireValue(path.isAbsolute(directory),'private_directory');
  this.directory=path.resolve(directory);this.io=io;this.uid=uid;this.flags=flags;
  const relative=path.relative(path.resolve(import.meta.dirname,'../..'),this.directory);
  requireValue(relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'private_application_directory');
 }
 async directoryCheck(){
  const stat=await this.io.lstat(this.directory);
  requireValue(stat.isDirectory()&&stat.uid===this.uid&&(stat.mode&0o077)===0,'private_directory');
  requireValue(await this.io.realpath(this.directory)===this.directory,'private_symlink');
 }
 fileCheck(stat){
  requireValue(stat.isFile()&&stat.uid===this.uid&&(stat.mode&0o177)===0&&(stat.mode&0o400)!==0,'private_permissions');
  requireValue(stat.nlink===1&&stat.size<=16384,'private_file');
 }
 name(name){requireValue(['wallet-policy.json','wallet-secrets.json','control.json'].includes(name),'private_filename');return path.join(this.directory,name);}
 async read(name){
  let handle;
  try{
   const file=this.name(name);await this.directoryCheck();
   const before=await this.io.lstat(file);this.fileCheck(before);
   handle=await this.io.open(file,this.flags.O_RDONLY|this.flags.O_NOFOLLOW|this.flags.O_NONBLOCK);
   const stat=await handle.stat();this.fileCheck(stat);
   requireValue(before.ino===stat.ino&&before.dev===stat.dev,'private_replaced');
   const buffer=Buffer.alloc(16385),{bytesRead}=await handle.read(buffer,0,buffer.length,0);
   requireValue(bytesRead<=16384,'private_file');
   const after=await handle.stat();requireValue(after.size===bytesRead&&stat.size===after.size&&stat.mtimeMs===after.mtimeMs,'private_changed');
   return wireJSON(buffer.subarray(0,bytesRead).toString('utf8'));
  }catch{throw failure('private_read');}
  finally{try{await handle?.close();}catch{throw failure('private_read');}}
 }
 async persistStop(record){
  try{
   requireValue(record?.version==='1'&&record.stopped===true,'stop_record');
   requireValue(Object.keys(record).sort().join(',')==='generation,stopped,version','stop_record');
   requireValue(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(record.generation),'stop_record');
   await this.#writeControl(record);
  }catch{throw failure('stop_persistence',503);}
 }
 async preparePermission(expectedGeneration){
  try{
   const old=await this.read('control.json');
   requireValue(Object.keys(old).sort().join(',')==='generation,stopped,version','start_permission');
   requireValue(old.version==='1'&&old.stopped===true&&old.generation===expectedGeneration,'start_permission');
   requireValue(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(expectedGeneration),'start_permission');
   const generation=randomUUID();await this.#writeControl({version:'1',stopped:false,generation});return {generation};
  }catch{throw failure('start_permission',503);}
 }
 async #writeControl(record){
  let handle,temporary;
  try{
   await this.directoryCheck();temporary=path.join(this.directory,'stop-'+randomUUID()+'.tmp');
   handle=await this.io.open(temporary,this.flags.O_WRONLY|this.flags.O_CREAT|this.flags.O_EXCL|this.flags.O_NOFOLLOW,0o600);
   await handle.writeFile(JSON.stringify(record));await handle.sync();await handle.close();handle=null;
   await this.io.rename(temporary,this.name('control.json'));temporary=null;
   const directory=await this.io.open(this.directory,this.flags.O_RDONLY|this.flags.O_DIRECTORY|this.flags.O_NOFOLLOW);
   try{await directory.sync();}finally{await directory.close();}
  }catch{throw failure('stop_persistence',503);}
  finally{
   try{await handle?.close();}catch{throw failure('stop_persistence',503);}
   if(temporary)await this.io.unlink(temporary).catch(()=>{});
  }
 }
}
