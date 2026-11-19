// Offline only: real OSM geometry -> zoom-filtered, precompressed static tiles.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{Readable}=require('node:stream'),{gzipSync}=require('node:zlib');
const root=path.resolve(__dirname,'..'),deps=path.resolve(root,'../../work/country'),req=createRequire(path.join(deps,'package.json')),parse=req('osm-pbf-parser'),vtpbf=req('vt-pbf');
const input=path.join(deps,'region.osm.pbf'),out=path.join(root,'assets/country/detail-v1');
const feature=(type,coordinates,properties)=>({type:'Feature',geometry:{type,coordinates},properties});
async function* batches(){yield* new Readable({objectMode:true}).wrap(fs.createReadStream(input).pipe(parse()));}
const isArea=t=>t.landuse||['wood','water','scrub','wetland','beach','grassland','sand','bare_rock'].includes(t.natural)||['park','garden','pitch','nature_reserve','golf_course'].includes(t.leisure);
function joinRings(parts){const result=[];while(parts.length){let ring=parts.pop().slice();let changed=true;while(ring[0]!==ring.at(-1)&&changed){changed=false;for(let i=parts.length-1;i>=0;i--){const p=parts[i];if(ring.at(-1)===p[0])ring.push(...p.slice(1));else if(ring.at(-1)===p.at(-1))ring.push(...p.slice(0,-1).reverse());else if(ring[0]===p.at(-1))ring.unshift(...p.slice(0,-1));else if(ring[0]===p[0])ring.unshift(...p.slice(1).reverse());else continue;parts.splice(i,1);changed=true;break;}}result.push(ring);}return result;}
(async()=>{
 const {default:geojsonvt}=await import(require('node:url').pathToFileURL(path.join(deps,'node_modules/geojson-vt/src/index.js')).href);
 const ways=new Map(),relations=[],needed=new Set(),nodes=new Map();
 for await(const batch of batches())for(const o of batch){const t=o.tags||{};if(o.type==='way'&&(t.highway||isArea(t)||t.waterway||t.railway||t.natural==='coastline')){ways.set(o.id,o);for(const id of o.refs)needed.add(id);}else if(o.type==='relation'&&t.type==='multipolygon'&&isArea(t))relations.push(o);}
 for await(const batch of batches())for(const o of batch)if(o.type==='node'&&needed.has(o.id))nodes.set(o.id,[o.lon,o.lat]);
 const layers={land:[],roads:[],waterways:[],rail:[],coast:[],places:JSON.parse(fs.readFileSync(path.join(root,'assets/country/places.json'))).features};
 const coastParts=[];
 for(const o of ways.values()){const t=o.tags,c=o.refs.map(id=>nodes.get(id));if(c.some(p=>!p))continue;
  if(t.highway&&!['construction','proposed','raceway'].includes(t.highway))layers.roads.push(feature('LineString',c,{class:t.highway,name:t['name:en']||t.name||'',bridge:t.bridge==='yes'?1:0,tunnel:t.tunnel==='yes'?1:0}));
  if(t.waterway&&!['dam','weir'].includes(t.waterway))layers.waterways.push(feature('LineString',c,{class:t.waterway,name:t['name:en']||t.name||''}));
  if(['rail','light_rail','tram'].includes(t.railway)&&t.tunnel!=='yes')layers.rail.push(feature('LineString',c,{class:t.railway}));
  if(t.natural==='coastline'){coastParts.push(o.refs);layers.coast.push(feature('LineString',c,{}));}
  if(isArea(t)&&c.length>=4&&o.refs[0]===o.refs.at(-1))layers.land.push(feature('Polygon',[c],{class:t.natural||t.landuse||t.leisure,osmId:o.id}));
 }
 // Closed mapped outer rings only; incomplete relations are deliberately omitted.
 for(const o of relations){const t=o.tags,parts=o.members.filter(m=>m.type==='way'&&m.role!=='inner'&&ways.has(m.id)).map(m=>ways.get(m.id).refs);for(const r of joinRings(parts)){if(r.length<4||r[0]!==r.at(-1))continue;const c=r.map(id=>nodes.get(id));if(c.some(p=>!p))continue;layers.land.push(feature('Polygon',[c],{class:t.natural||t.landuse||t.leisure,osmId:'relation-'+o.id}));}}
 // Coast is real OSM; only the ocean-side closure outside the extract is synthetic.
 const coastChains=joinRings(coastParts.map(p=>p.slice())).sort((a,b)=>b.length-a.length);
 const main=coastChains[0]?.map(id=>nodes.get(id));if(main&&Math.abs(main[0][1]-main.at(-1)[1])>1){if(main[0][1]>main.at(-1)[1])main.reverse();layers.land.unshift(feature('Polygon',[[...main,[30,main.at(-1)[1]],[30,main[0][1]],main[0]]],{class:'water',ocean:1}));}
 console.log('Mapped features',Object.fromEntries(Object.entries(layers).map(([k,v])=>[k,v.length])),'coast chains',coastChains.length,'main endpoints',main&&[main[0],main.at(-1)]);
 const indexes=Object.fromEntries(Object.entries(layers).map(([k,features])=>[k,new geojsonvt({type:'FeatureCollection',features},{maxZoom:14,indexMaxZoom:7,tolerance:2,buffer:64})]));
 const tile=(lon,lat,z)=>[Math.floor((lon+180)/360*2**z),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*2**z)];
 let count=0,bytes=0,maxBytes=0;const zooms={};
 for(let z=6;z<=14;z++){let[x0,y1]=tile(34.15,29.4,z),[x1,y0]=tile(35.95,33.5,z);zooms[z]={tiles:0,bytes:0};for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
  const tiles={};for(const [name,index]of Object.entries(indexes)){if((name==='rail'&&z<10)||(name==='waterways'&&z<9))continue;const t=index.getTile(z,x,y);if(!t)continue;
   if(name==='roads')t.features=t.features.filter(f=>z>=13|| (z>=11?['motorway','trunk','primary','secondary','tertiary','residential','unclassified']:z>=9?['motorway','trunk','primary','secondary','tertiary']:['motorway','trunk','primary']).includes(f.tags.class.replace(/_link$/,'')));
   if(t.features.length)tiles[name]=t;
  }if(!Object.keys(tiles).length)continue;const dir=path.join(out,'tiles',String(z),String(x));fs.mkdirSync(dir,{recursive:true});const body=vtpbf.fromGeojsonVt(tiles),packed=gzipSync(body);fs.writeFileSync(path.join(dir,y+'.pbf'),body);fs.writeFileSync(path.join(dir,y+'.pbf.gz'),packed);count++;bytes+=packed.length;maxBytes=Math.max(maxBytes,packed.length);zooms[z].tiles++;zooms[z].bytes+=packed.length;
 }console.log('Zoom',z,zooms[z]);}
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({version:1,source:'Local OpenStreetMap / Geofabrik regional extract',bounds:[34.15,29.4,35.95,33.5],features:Object.fromEntries(Object.entries(layers).map(([k,v])=>[k,v.length])),tiles:count,gzipBytes:bytes,maxGzipTileBytes:maxBytes,zooms,coastline:!!layers.land.find(f=>f.properties.ocean),limitations:'Mapped closed ways and available closed relation outer rings. Geometry is display-only; gameplay buildings and routes are unchanged.'},null,2));
 require('./compact-map-tiles.cjs')(out);
})().catch(e=>{console.error(e);process.exitCode=1;});
