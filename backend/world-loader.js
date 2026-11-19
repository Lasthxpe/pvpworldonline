import fs from 'node:fs';import path from 'node:path';import {contestedZones} from '../assets/contested-world.js';import {attachFoodLocations} from '../food-core.js';import {RoadRouter} from '../navigation.js';
export function loadWorld(root){
const raw=fs.readFileSync(path.join(root,'buildings.js'),'utf8');
const buildings=JSON.parse(raw.slice(raw.indexOf('{')).replace(/;\s*$/,''));
const points=fs.existsSync(path.join(root,'assets/country/points.json'))?JSON.parse(fs.readFileSync(path.join(root,'assets/country/points.json'),'utf8')):buildings.features.map(f=>{const ring=f.geometry.type==='MultiPolygon'?f.geometry.coordinates[0][0]:f.geometry.coordinates[0];return {id:String(f.properties.id),center:ring.reduce((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length],[0,0])}});
const captureFeatures=[...buildings.features];
const districts=new Map(),districtRouters=new Map();for(const z of contestedZones){const data=JSON.parse(fs.readFileSync(path.join(root,z.dataUrl.slice(1)),'utf8'));districts.set(z.id,data);captureFeatures.push(...data.buildings);points.push(...data.points);districtRouters.set(z.id,new RoadRouter(JSON.parse(fs.readFileSync(path.join(root,z.networkUrl.slice(1)),'utf8')),{compact:true}));}
const foodFile=path.join(root,'assets/country/mcdonalds-osm.json');
if(fs.existsSync(foodFile))attachFoodLocations(points,JSON.parse(fs.readFileSync(foodFile,'utf8')).locations||[]);

const network=JSON.parse(fs.readFileSync(path.join(root,fs.existsSync(path.join(root,'assets/country/network.json'))?'assets/country/network.json':'roads-network.json'),'utf8'));return {points,districts,districtRouters,captureFeatures,router:new RoadRouter(network,{compact:true})};
}
