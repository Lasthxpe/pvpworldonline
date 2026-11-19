import {mergeOutlineShapes} from './territory-outline-geometry.js';
const shapes=new Map(),owners=new Map();let revision=0,view='';
self.onmessage=async({data})=>{const {id,outline,players,self:player,known={}}=data;try{
 const query=new URLSearchParams({range:JSON.stringify(outline.range),since:String(revision),view});const response=await fetch('/api/territory/outlines?'+query,{credentials:'same-origin'});if(!response.ok)throw Error('Territory unavailable');const result=await response.json();if(result.reset)shapes.clear();for(const id of result.removed)shapes.delete(id);for(const row of result.shapes)shapes.set(row.id,row);revision=result.revision;view=result.view;
 const {fill}=mergeOutlineShapes(shapes,players,player,owners);fill.features=fill.features.map(f=>known[f.id]===f.properties.shapeRevision?{...f,geometry:null}:f);postMessage({id,key:result.key,view,fill,shapes:shapes.size});
 }catch(e){postMessage({id,error:e.message});}};
