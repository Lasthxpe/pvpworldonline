import sharp from 'sharp';import {createHash} from 'node:crypto';import fs from 'node:fs/promises';import path from 'node:path';
export async function normalizeAvatar(value){
 if(typeof value!=='string'||value.length>45000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Выбери изображение JPG, PNG или WebP в меню аватара');
 const bytes=Buffer.from(value.slice(value.indexOf(',')+1),'base64');if(bytes.length>32768)throw Error('Изображение слишком большое');
 try{const image=sharp(bytes,{limitInputPixels:65536,failOn:'warning'}),info=await image.metadata();if(info.format!=='jpeg'||info.width!==128||info.height!==128)throw Error();return await image.rotate().resize(128,128,{fit:'cover'}).jpeg({quality:82}).toBuffer();}catch{throw Error('Не удалось обработать изображение. Выбери другой файл.');}
}
export class AvatarStore{
 constructor(store){this.store=store;this.directory=store.file?store.file+'.avatars':null;this.pending=new Map();this.cache=new Map();}
 async put(owner,body,commit){const previous=this.pending.get(owner)||Promise.resolve();const task=previous.catch(()=>{}).then(async()=>{const id=createHash('sha256').update(body).digest('hex');if(this.store.kind==='postgres')await this.store.pool.query('INSERT INTO avatar_images(world_id,owner_id,id,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[this.store.world,owner,id,body]);else{await fs.mkdir(this.directory,{recursive:true});try{await fs.writeFile(path.join(this.directory,id+'.jpg'),body,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}}
  await commit(id);if(this.cache.size>=500)this.cache.delete(this.cache.keys().next().value);this.cache.set(id,body);if(this.store.kind==='postgres')await this.store.pool.query('DELETE FROM avatar_images WHERE world_id=$1 AND owner_id=$2 AND id<>$3',[this.store.world,owner,id]);return id;
 });this.pending.set(owner,task);try{return await task;}finally{if(this.pending.get(owner)===task)this.pending.delete(owner);}}
 async get(id){if(!/^[a-f0-9]{64}$/.test(id))return null;if(this.cache.has(id))return this.cache.get(id);let body;if(this.store.kind==='postgres')body=(await this.store.pool.query('SELECT body FROM avatar_images WHERE world_id=$1 AND id=$2 LIMIT 1',[this.store.world,id])).rows[0]?.body;else try{body=await fs.readFile(path.join(this.directory,id+'.jpg'));}catch(e){if(e.code!=='ENOENT')throw e;}if(body){if(this.cache.size>=500)this.cache.delete(this.cache.keys().next().value);this.cache.set(id,body);}return body||null;}
}
