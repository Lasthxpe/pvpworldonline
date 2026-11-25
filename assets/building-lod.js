// Native vector footprints cover the entire viewport. Detailed gameplay geometry
// is an enhancement, never a centre-only replacement for that tiled base map.
export const DETAIL_ZOOM=15;
export const OUTLINE_ZOOM=18;
export const EXTRUSION_ZOOM=13.5;
export const BUILDING_FOOTPRINT_FILTER=['!',['has','part']];
export const BUILDING_EXTRUSION_FILTER=['!',['has','hide_3d']];
export const EXTRUSION_OPACITY=['interpolate',['linear'],['zoom'],13.5,0,14.25,.65,15.5,.87975];
const outlineOpacity=['case',['has','outline_only'],.2,0];
export const FOOTPRINT_OPACITY=['interpolate',['linear'],['zoom'],12.5,0,13.5,.5,14.75,.5,15.5,outlineOpacity];
export const BASE_BUILDING_OPACITY=['interpolate',['linear'],['zoom'],11.5,0,13,.24,14.75,.5,15.5,0];
// Strictly increasing height compression keeps stacked roofs distinct at every zoom.
// Hard caps put different floors on one plane and cause depth fighting.
const compressedHeight=height=>['interpolate',['linear'],['zoom'],13.5,['/', ['*',8,height],['+',8,height]],14.25,['/', ['*',12,height],['+',12,height]],14.75,['/', ['*',18,height],['+',18,height]],15.5,['/', ['*',40,height],['+',40,height]],16.5,['/', ['*',120,height],['+',120,height]],17.5,height];
export function buildingHeight(property='h'){return compressedHeight(['min',400,['max',.5,['to-number',['get',property],9]]]);}
export function buildingBase(property='min_height',heightProperty='h'){return compressedHeight(['min',['min',400,['max',.5,['to-number',['get',heightProperty],9]]],['max',0,['to-number',['get',property],0]]]);}
// The world reuses basemap footprints. Regional canonical footprints are
// prebuilt vector tiles: full-screen visuals never depend on the bounded
// gameplay GeoJSON selection. Both use the existing GPU tile-cache budget.
export function installBuildingFallback(map){
 const base=map.getLayer('building');if(!base||map.getLayer('world-houses'))return;
 map.addLayer({id:'world-houses',type:'fill-extrusion',source:base.source,'source-layer':base.sourceLayer||base['source-layer']||'building',filter:base.filter?['all',base.filter,BUILDING_EXTRUSION_FILTER]:BUILDING_EXTRUSION_FILTER,minzoom:EXTRUSION_ZOOM,
  paint:{'fill-extrusion-color':'#adb2b5','fill-extrusion-height':buildingHeight('render_height'),'fill-extrusion-base':buildingBase('render_min_height','render_height'),'fill-extrusion-opacity':EXTRUSION_OPACITY,'fill-extrusion-opacity-transition':{duration:0,delay:0}}});
 if(map.getSource?.('country')&&!map.getSource('country-buildings')){map.addSource('country-buildings',{type:'vector',tiles:['/assets/country/buildings-v1/tiles/{z}/{x}/{y}.pbf'],minzoom:12,maxzoom:14,bounds:[34.15,29.4,35.95,33.5],promoteId:{buildings:'id'},attribution:'© OpenStreetMap contributors · Geofabrik'});const color=['coalesce',['feature-state','captureColor'],['feature-state','color'],'#68768a'];map.addLayer({id:'country-house-footprints',type:'fill',source:'country-buildings','source-layer':'buildings',minzoom:12,paint:{'fill-color':color,'fill-opacity':0}});map.addLayer({id:'country-houses',type:'fill-extrusion',source:'country-buildings','source-layer':'buildings',minzoom:EXTRUSION_ZOOM,paint:{'fill-extrusion-color':color,'fill-extrusion-height':buildingHeight(),'fill-extrusion-base':buildingBase(),'fill-extrusion-opacity':0,'fill-extrusion-opacity-transition':{duration:0,delay:0}}});}

 if(map.addSource&&!map.getSource('us-buildings')){map.addSource('us-buildings',{type:'vector',tiles:['/assets/world/buildings-v6/tiles/{z}/{x}/{y}.pbf'],minzoom:12,maxzoom:14,bounds:[-180,18,37.98,72],promoteId:{buildings:'id'},attribution:'© OpenStreetMap contributors · OpenFreeMap'});const color=['coalesce',['feature-state','captureColor'],['feature-state','color'],'#68768a'];map.addLayer({id:'us-house-footprints',type:'fill',source:'us-buildings','source-layer':'buildings',filter:BUILDING_FOOTPRINT_FILTER,minzoom:12,paint:{'fill-color':color,'fill-opacity':0}});map.addLayer({id:'us-houses',type:'fill-extrusion',source:'us-buildings','source-layer':'buildings',filter:BUILDING_EXTRUSION_FILTER,minzoom:EXTRUSION_ZOOM,paint:{'fill-extrusion-color':color,'fill-extrusion-height':buildingHeight(),'fill-extrusion-base':buildingBase(),'fill-extrusion-opacity':0,'fill-extrusion-opacity-transition':{duration:0,delay:0}}});}
}
export function viewportBounds(map,padding=0){
 const b=map.getBounds(),dx=(b.getEast()-b.getWest())*padding,dy=(b.getNorth()-b.getSouth())*padding;
 return [b.getWest()-dx,b.getSouth()-dy,b.getEast()+dx,b.getNorth()+dy];
}
export function applyBuildingLOD(map,ready){
 const country=!!map.__countryBuildingTiles,us=!!map.__usBuildingTiles,tiled=country||us||!!map.__nativeBuildingTiles;for(const id of ['world-houses','building'])if(map.getLayer(id))map.setLayoutProperty?.(id,'visibility',tiled||ready?'none':'visible');for(const id of ['us-houses','us-house-footprints','country-houses','country-house-footprints'])if(map.getLayer(id))map.setLayoutProperty?.(id,'visibility',id.startsWith('us-')?(us?'visible':'none'):(country?'visible':'none'));for(const id of ['houses','world-houses','country-houses','us-houses'])if(map.getLayer(id))map.setPaintProperty(id,'fill-extrusion-color-transition',{duration:0,delay:0});for(const [id,type]of [['us-houses','fill-extrusion-opacity'],['us-house-footprints','fill-opacity']])if(map.getLayer(id))map.setPaintProperty(id,type,us?(id==='us-houses'?EXTRUSION_OPACITY:['interpolate',['linear'],['zoom'],12,0,13,.3,14.25,.2,15.5,outlineOpacity]):0);if(map.getLayer('country-houses'))map.setPaintProperty('country-houses','fill-extrusion-opacity',country?EXTRUSION_OPACITY:0);if(map.getLayer('country-house-footprints'))map.setPaintProperty('country-house-footprints','fill-opacity',country?['interpolate',['linear'],['zoom'],12,0,13,.3,14.25,.2,15.5,0]:0);
 for(const id of ['houses','house-footprints'])if(map.getLayer(id))map.setLayoutProperty?.(id,'visibility',tiled?'none':'visible');
 if(tiled){ready=false;}

 if(map.getLayer('world-houses'))map.setPaintProperty?.('world-houses','fill-extrusion-opacity',ready||tiled?0:EXTRUSION_OPACITY);
 if(map.getLayer('building'))map.setPaintProperty?.('building','fill-opacity',ready||tiled?0:BASE_BUILDING_OPACITY);
 if(map.getLayer('houses'))map.setPaintProperty?.('houses','fill-extrusion-opacity',ready?EXTRUSION_OPACITY:0);
 if(map.getLayer('house-footprints'))map.setPaintProperty?.('house-footprints','fill-opacity',ready?FOOTPRINT_OPACITY:0);
}
