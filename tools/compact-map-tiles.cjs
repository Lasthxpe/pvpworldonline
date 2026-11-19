// Remove sub-pixel terrain and labels from regional tiles before deployment.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{gzipSync}=require('node:zlib');
const root=path.resolve(__dirname,'..'),req=createRequire(path.resolve(root,'../../work/country/package.json'));
const {VectorTile}=req('@mapbox/vector-tile'),Pbf=req('pbf'),encode=req('vt-pbf');
function compact(out){
 const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));let bytes=0,max=0;
 for(let z=6;z<=14;z++){let size=0;for(const x of fs.readdirSync(path.join(out,'tiles',String(z))))for(const file of fs.readdirSync(path.join(out,'tiles',String(z),x)).filter(f=>f.endsWith('.pbf'))){
  const target=path.join(out,'tiles',String(z),x,file);
  if(z<=11){const tile=new VectorTile(new Pbf(fs.readFileSync(target))),layers={};for(const [name,l]of Object.entries(tile.layers)){const kept=[];for(let i=0;i<l.length;i++){const f=l.feature(i);delete f.properties.osmId;
    if(name==='places'&&z<10&&f.properties.class==='village')continue;
    if(name==='waterways'&&z<11&&f.properties.class!=='river')continue;
    if(name==='land'&&!f.properties.ocean){const ring=f.loadGeometry()[0];let a=0;for(let j=0;j<ring.length;j++){const p=ring[j],q=ring[(j+1)%ring.length];a+=p.x*q.y-q.x*p.y;}if(Math.abs(a)/2<(z<=8?400:z<=10?100:24))continue;}
    kept.push(f);
   }if(kept.length)layers[name]={name,extent:l.extent,version:2,length:kept.length,feature:i=>kept[i]};}const body=encode({layers});fs.writeFileSync(target,body);fs.writeFileSync(target+'.gz',gzipSync(body));
  }const n=fs.statSync(target+'.gz').size;size+=n;max=Math.max(max,n);
 }manifest.zooms[z].bytes=size;bytes+=size;}
 manifest.gzipBytes=bytes;manifest.maxGzipTileBytes=max;manifest.regionalSubpixelFiltering=true;fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));console.log('Compressed regional tiles',JSON.stringify(manifest.zooms));
}
module.exports=compact;if(require.main===module)compact(path.join(root,'assets/country/detail-v1'));
