// Decode the same ground-road features for gameplay tiles and routing-only tiles.
const nonRoadClasses=new Set(['rail','transit','aerialway','ferry','construction']);
export function readRoads(vector,x,y,z=14){
 const roads=[],layer=vector.layers.transportation;
 for(let i=0;i<(layer?.length||0);i++){
  const source=layer.feature(i);
  // OpenMapTiles encodes metro as class=transit, subclass=subway. Its projected
  // tracks can be closer than the street above; never let them become road edges.
  // Filtering by class preserves legitimate road tunnels and pedestrian paths.
  if(nonRoadClasses.has(source.properties.class))continue;
  const feature=source.toGeoJSON(x,y,z);
  if(!['LineString','MultiLineString'].includes(feature.geometry.type))continue;
  if(feature.geometry.type==='LineString')feature.geometry={type:'MultiLineString',coordinates:[feature.geometry.coordinates]};
  feature.properties={class:source.properties.class||'minor',layer:Number(source.properties.layer)||0};
  roads.push(feature);
 }
 return roads;
}
