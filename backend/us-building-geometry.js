import {createHash} from 'node:crypto';

// Vector-tile IDs identify rendering batches, NOT individual OSM buildings.
// A disconnected exterior ring is a separate capturable footprint.
export function buildingPolygons(geometry){
 const polygons=geometry?.type==='Polygon'?[geometry.coordinates]:geometry?.type==='MultiPolygon'?geometry.coordinates:[];
 return polygons.filter(rings=>rings?.[0]?.length>=4&&rings.every(r=>r.every(p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)))).map(coordinates=>({type:'Polygon',coordinates}));
}
function grid(p){const n=2**28,lat=p[1]*Math.PI/180;return [Math.round((p[0]+180)/360*n),Math.round((1-Math.asinh(Math.tan(lat))/Math.PI)/2*n)];}
function canonicalRing(ring){
 let points=ring.map(grid);if(points.length>1&&points[0][0]===points.at(-1)[0]&&points[0][1]===points.at(-1)[1])points.pop();
 points=points.filter((p,i)=>i===0||p[0]!==points[i-1][0]||p[1]!==points[i-1][1]);
 // Tile boundaries can add collinear survey vertices without changing a house.
 let changed=true;while(changed&&points.length>3){changed=false;points=points.filter((p,i)=>{const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];if((p[0]-a[0])*(b[1]-p[1])===(p[1]-a[1])*(b[0]-p[0])){changed=true;return false;}return true;});}
 let at=0;for(let i=1;i<points.length;i++)if(points[i][0]<points[at][0]||points[i][0]===points[at][0]&&points[i][1]<points[at][1])at=i;
 const order=step=>Array.from({length:points.length},(_,i)=>points[(at+i*step+points.length)%points.length].join(',')).join(';');
 const a=order(1),b=order(-1);return a<b?a:b;
}
export function individualBuilding(geometry,country='US'){
 if(geometry?.type!=='Polygon'||!geometry.coordinates?.[0]?.length)throw Error('An individual building needs one polygon');
 const rings=geometry.coordinates,key=canonicalRing(rings[0])+'|'+rings.slice(1).map(canonicalRing).sort().join('|'),id=country.toLowerCase()+'-bldg-v2-'+createHash('sha256').update(key).digest('hex').slice(0,32);
 const ring=rings[0],origin=ring[0];let area=0,x=0,y=0,west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 for(const p of ring){west=Math.min(west,p[0]);east=Math.max(east,p[0]);south=Math.min(south,p[1]);north=Math.max(north,p[1]);}
 for(let i=1;i<ring.length;i++){const a=[ring[i-1][0]-origin[0],ring[i-1][1]-origin[1]],b=[ring[i][0]-origin[0],ring[i][1]-origin[1]],k=a[0]*b[1]-b[0]*a[1];area+=k;x+=(a[0]+b[0])*k;y+=(a[1]+b[1])*k;}
 const center=Math.abs(area)>1e-18?[origin[0]+x/(3*area),origin[1]+y/(3*area)]:[(west+east)/2,(south+north)/2];
 return {id,center,bounds:[west,south,east,north],country,mapVersion:2,geometry};
}
