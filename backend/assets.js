import fs from 'node:fs';import path from 'node:path';import {gzipSync} from 'node:zlib';
const assetCache=new Map();let assetBytes=0;
export function serveAsset(req,res,file){
 const stat=fs.statSync(file),tag='"'+stat.size.toString(16)+'-'+Math.trunc(stat.mtimeMs).toString(16)+'"',headers={'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':file.endsWith('.html')?'no-store':'no-cache','ETag':tag,'Vary':'Accept-Encoding'};
 if((file.includes(path.join('country','detail-v1','tiles'))||file.includes(path.join('country','buildings-v1','tiles')))&&file.endsWith('.pbf'))headers['Cache-Control']='public, max-age=31536000, immutable';
 if(file.includes(path.join('assets','ui-icons'))&&/menu-v2-[a-f0-9]{12}\.webp$/.test(file))headers['Cache-Control']='public, max-age=31536000, immutable';
 if(req.headers['if-none-match']===tag){res.writeHead(304,headers);return res.end();}
 // The new character ships a precompressed GLB; no geometry work on the server.
 if(/telegram-shadow(?:-hi)?-v1\.glb$/.test(file)&&res.compress&&fs.existsSync(file+'.gz')){res.writeHead(200,{...headers,'Content-Encoding':'gzip','Content-Length':fs.statSync(file+'.gz').size});return fs.createReadStream(file+'.gz').pipe(res);}
 // Versioned basemap tiles are built once, never during gameplay.
 if((file.includes(path.join('country','detail-v1','tiles'))||file.includes(path.join('country','buildings-v1','tiles')))&&file.endsWith('.pbf')){
  headers['Cache-Control']='public, max-age=31536000, immutable';
  if(res.compress&&fs.existsSync(file+'.gz')){res.writeHead(200,{...headers,'Content-Encoding':'gzip','Content-Length':fs.statSync(file+'.gz').size});return fs.createReadStream(file+'.gz').pipe(res);}
 }
 const compress=/\.(js|css|json|html|svg)$/.test(file)&&res.compress;
 if(!compress){res.writeHead(200,headers);return fs.createReadStream(file).pipe(res);}
 let cached=assetCache.get(file);if(!cached||cached.tag!==tag){const body=gzipSync(fs.readFileSync(file));if(assetBytes+body.length>64*1024*1024){assetCache.clear();assetBytes=0;}cached={tag,body};assetCache.set(file,cached);assetBytes+=body.length;}
 res.writeHead(200,{...headers,'Content-Encoding':'gzip','Content-Length':cached.body.length});res.end(cached.body);
}
export const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.json':'application/json','.pbf':'application/x-protobuf','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.glb':'model/gltf-binary'};

const allowed=new Set(['headquarters-rules.js','ownership-index.js','manifest.webmanifest','cartel-rules.js','specialization-ui.js','specialization-rules.js','goals-rules.js','goals-ui.js','goals.css','chat-ui.js','chat.css','campaign-rules.js','campaign-ui.js','campaign.css','xp-rules.js','progression-ui.js','contested-core.js','combat-rules.js','combat-ui.js','combat.css','economy-rules.js','economy-ui.js','economy.css','gear-art.js','gear-display.js','gear-inspector.js','gear.css','gear-rules.js','gear-ui.js','travel-rules.js','travel-ui.js','safe-zones.js','safe-zone-ui.js','point-ui.js','crew-recruitment.js','food-distribution.js','movement.js','preview-rig.js','navigation.js','sync-protocol.js','territory.js','public-profile.js','country-map.js','map-tools.js','empire-core.js','empire-ui.js','vehicle-animation.js','royale-ui.js','research-ui.js','profile-pages.js','progression.js','world-systems.js','systems-ui.js','world-view.js','royale.css','source-icons.js','index.html','client.js','catalog.js','content.js','inventory-ui.js','art.js','models.js','rmr-assets.js','rmr-catalog.js','rmr-adapter.js','original-art.js','original-models.js','visuals.js','style.css','style.json','buildings.js','roads.json','assets/network-client.js','assets/account-ui.js']);
export function publicFile(root,pathname){pathname=({'/apple-touch-icon.png':'/assets/pwa/crown-v6-180.png','/apple-touch-icon-precomposed.png':'/assets/pwa/crown-v6-180.png','/apple-touch-icon-180x180.png':'/assets/pwa/crown-v6-180.png','/apple-touch-icon-180x180-precomposed.png':'/assets/pwa/crown-v6-180.png','/favicon.ico':'/assets/pwa/crown-v6-192.png'})[pathname]||pathname;const rel=decodeURIComponent(pathname==='/legal/'||pathname==='/legal'?'/legal/index.html':pathname==='/'?'/index.html':pathname);if(rel.includes('\\')||rel.split('/').includes('..')||/(?:^|\/)(?:qa|test|backup|private|\.)/i.test(rel))return null;const file=path.resolve(root,'.'+rel);if(!file.startsWith(root+path.sep)||(!allowed.has(rel.slice(1))&&!/^\/(assets|tiles|fonts|sprites)\//.test(rel)&&!/^\/legal\/(?:versions\/1\.0\/)?(?:[a-z-]+\.html|release\.json)$/.test(rel)))return null;if(!fs.existsSync(file)&&/^\/assets\/country\/buildings-v1\/tiles\/(12|13|14)\/\d+\/\d+\.pbf$/.test(rel))return path.join(root,'assets/country/buildings-v1/empty.pbf');// MapLibre treats a glyph 404 as an empty vector tile, hiding roads and terrain too.
// Missing optional characters must degrade labels only; never hide the base map.
if(!fs.existsSync(file)&&isMapGlyphRange(rel))return path.join(root,'fonts/empty.pbf');
if(!fs.existsSync(file)||!fs.statSync(file).isFile())return null;return file;}
export function isMapGlyphRange(rel){const m=/^\/fonts\/Noto Sans (?:Regular|Bold)\/(\d+)-(\d+)\.pbf$/.exec(rel);if(!m)return false;const start=Number(m[1]),end=Number(m[2]);return Number.isSafeInteger(start)&&start>=0&&start<=0x10ff00&&start%256===0&&end===start+255;}


