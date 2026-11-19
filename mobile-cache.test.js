import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import sharp from 'sharp';
test('release import map versions every discovered module and is deterministic',async()=>{
 const before=await fs.readFile('index.html','utf8');execFileSync(process.execPath,['scripts/build-browser-importmap.mjs']);assert.equal(await fs.readFile('index.html','utf8'),before);
 const {imports}=JSON.parse(before.match(/<script type="importmap">(.*?)<\/script>/s)[1]);
 for(const [alias,target] of Object.entries(imports)){
  const url=new URL(target,'https://test.invalid');const bytes=await fs.readFile('.'+url.pathname);
  assert.equal(url.searchParams.get('v'),createHash('sha256').update(bytes).digest('hex').slice(0,16),alias);
 }
 assert.equal(imports.three,imports['/assets/three/three.module.js']);
 for(const file of ['/world-view.js','/movement.js','/country-map.js'])assert.ok(imports[file],file);
 assert.ok(Object.keys(imports).some(k=>k.startsWith('/gear-art.js?')));
 assert.match(before,/src="\/client.js\?v=[a-f0-9]{16}"/);
 for(const match of before.matchAll(/<link rel="stylesheet" href="([^"?]+)\?v=([a-f0-9]{16})">/g)){const bytes=await fs.readFile('.'+match[1]);assert.equal(match[2],createHash('sha256').update(bytes).digest('hex').slice(0,16));}
});
test('home-screen crown fills its canvas, has clear margins and dark background',async()=>{
 for(const size of [32,180,192,512]){
  const {data,info}=await sharp(await fs.readFile('assets/pwa/crown-v6-'+size+'.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,size);assert.equal(info.height,size);let left=size,right=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const a=data[(y*size+x)*4+3];assert.equal(a,255);if(x===0||y===0||x===size-1||y===size-1)assert.deepEqual([...data.subarray((y*size+x)*4,(y*size+x)*4+3)],[16,32,25]);if(data[(y*size+x)*4]>50){left=Math.min(left,x);right=Math.max(right,x);}}
  assert.ok(right-left>size*.79&&right-left<size*.91);assert.ok(left>0&&right<size-1);
 }
});

