export function mobileTerritoryView(map){
 const width=map.getCanvas?.().clientWidth||0,coarse=!!globalThis.matchMedia?.('(pointer: coarse)').matches;
 return width>0&&(width<=600||coarse&&width<1000);
}
// Preserve the actual filled ownership geometry, including holes. On a small
// display, outlining every courtyard creates visual noise; stroke exteriors only.
export function outerTerritoryBorders(fill){
 return {type:'FeatureCollection',features:fill.features.map(f=>({...f,geometry:{type:'MultiLineString',coordinates:f.geometry.type==='MultiPolygon'?f.geometry.coordinates.map(p=>p[0]):[f.geometry.coordinates[0]]}}))};
}
