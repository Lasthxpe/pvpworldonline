import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {publicFile} from '../backend/assets.js';
// Every importer resolves to the same release, including old query-string aliases.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base='https://release.invalid',imports={},seen=new Set();
async function visit(specifier,parent='/'){
 const url=new URL(specifier,base+parent);
 if(url.origin!==base)return;
 const file=publicFile(root,url.pathname);
 if(!file||!file.endsWith('.js'))throw new Error('Non-public browser dependency: '+url.pathname);
 const source=await fs.readFile(file,'utf8');
 const version=createHash('sha256').update(source).digest('hex').slice(0,16);
 const target=url.pathname+'?v='+version;
 imports[url.pathname+url.search]=target;imports[url.pathname]=target;
 if(seen.has(url.pathname))return target;
 seen.add(url.pathname);
 const pattern=/(?:\b(?:import|export)\s+(?:[^;'"\n]*?\s+from\s*)?|\bimport\s*\(\s*)['"]([^'"]+)['"]/g;
 for(const match of source.matchAll(pattern)){
  const dep=match[1];
  if(dep==='three')imports.three=await visit('/assets/three/three.module.js');
  else if(dep.startsWith('.')||dep.startsWith('/'))await visit(dep,url.pathname);
 }
 return target;
}
const entry=await visit('/client.js');
const authEntry=await visit('/assets/auth-welcome.js');
imports.three=await visit('/assets/three/three.module.js');
let html=await fs.readFile(path.join(root,'index.html'),'utf8');
html=html.replace(/<script type="importmap">[\s\S]*?<\/script>/,'<script type="importmap">'+JSON.stringify({imports:Object.fromEntries(Object.entries(imports).sort(([a],[b])=>a.localeCompare(b)))})+'</script>');
for(const source of ['/assets/session-bootstrap.js','/assets/maplibre.js','/buildings.js']){
 const version=createHash('sha256').update(await fs.readFile(publicFile(root,source))).digest('hex').slice(0,16);
 html=html.replace(new RegExp('src="'+source.replaceAll('.','\\.')+'(?:\\?[^" ]*)?"'),'src="'+source+'?v='+version+'"');
}
html=html.replace(/src="\/client\.js(?:\?[^" ]*)?"/,'src="'+entry+'"');
html=html.replace(/src="\/assets\/auth-welcome\.js(?:\?[^" ]*)?"/,'src="'+authEntry+'"');
for(const match of [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)(?:\?[^" ]*)?">/g)]){
 const file=publicFile(root,match[1]);if(!file)throw Error('Missing public stylesheet: '+match[1]);
 const version=createHash('sha256').update(await fs.readFile(file)).digest('hex').slice(0,16);
 html=html.replace(match[0],'<link rel="stylesheet" href="'+match[1]+'?v='+version+'">');
}

await fs.writeFile(path.join(root,'index.html'),html);
console.log('Versioned '+seen.size+' browser modules.');
