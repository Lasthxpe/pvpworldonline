// Select visible geometry before applying budgets. Source/OSM ordering says
// nothing about proximity to the camera, particularly in dense city chunks.
const metadata=new WeakMap();
export function geometryBounds(feature){
 let info=metadata.get(feature);if(info)return info;
 let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity,vertices=0;
 const walk=coordinates=>{if(typeof coordinates[0]==='number'){const [x,y]=coordinates;west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);vertices++;}else for(const c of coordinates)walk(c);};
 walk(feature.geometry.coordinates);info={bounds:[west,south,east,north],center:[(west+east)/2,(south+north)/2],vertices};metadata.set(feature,info);return info;
}
export const intersects=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
export function sliceMapDetail(data,bounds){
 return Object.fromEntries(['buildings','roads','land'].map(kind=>[kind,(data[kind]||[]).filter(f=>intersects(geometryBounds(f).bounds,bounds))]));
}
export function selectMapDetail(data,bounds,center){
 const candidates=new Map(),roads=new Map(),land=[],landSeen=new Set(),sx=Math.cos(center[1]*Math.PI/180),score=f=>{const c=geometryBounds(f).center;return ((c[0]-center[0])*sx)**2+(c[1]-center[1])**2;};
 for(const d of data){for(const f of d.buildings||[]){if(!intersects(geometryBounds(f).bounds,bounds))continue;const id=String(f.id??f.properties.id),prior=candidates.get(id);if(!prior||geometryBounds(f).vertices>geometryBounds(prior).vertices)candidates.set(id,f);}for(const f of d.roads||[]){if(!intersects(geometryBounds(f).bounds,bounds))continue;const key=JSON.stringify(f.geometry.coordinates);if(!roads.has(key))roads.set(key,f);}for(const f of d.land||[])if(land.length<1000&&intersects(geometryBounds(f).bounds,bounds)){const key=JSON.stringify(f.geometry);if(!landSeen.has(key)){landSeen.add(key);land.push(f);}}}
 const buildings=[];let buildingVertices=0;
 // Round-robin spatial cells instead of exhausting the budget at the centre.
 const spread=features=>{const cells=new Map();for(const f of features){const c=geometryBounds(f).center,x=Math.max(0,Math.min(7,Math.floor((c[0]-bounds[0])/(bounds[2]-bounds[0]||1)*8))),y=Math.max(0,Math.min(5,Math.floor((c[1]-bounds[1])/(bounds[3]-bounds[1]||1)*6))),key=x+','+y;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(f);}for(const cell of cells.values())cell.sort((a,b)=>score(a)-score(b));const ordered=[];for(let i=0;ordered.length<features.length;i++)for(const cell of cells.values())if(i<cell.length)ordered.push(cell[i]);return ordered;};
 for(const f of spread([...candidates.values()])){if(buildings.length>=6000)break;const size=geometryBounds(f).vertices;if(buildingVertices+size>90000)continue;buildingVertices+=size;buildings.push(f);}
 const selectedRoads=[];let roadVertices=0;
 for(const f of spread([...roads.values()])){if(selectedRoads.length>=1600)break;const size=geometryBounds(f).vertices;if(roadVertices+size>50000)continue;roadVertices+=size;selectedRoads.push(f);}
 return {buildings,roads:selectedRoads,land,buildingVertices,roadVertices,candidateBuildings:candidates.size,truncated:buildings.length<candidates.size};
}
