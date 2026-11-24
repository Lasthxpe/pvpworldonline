// Original dispatch from 7c2b66d. Test oracle only, never imported by the client.
import fs from 'node:fs';
export function originalDispatch({panel,state,btn,selected,pointDetail,pointError,royalePage,expansionUI,cartelPage,plantationPage,gearPage,shopPage,guidePage,html=''}){
 html=royalePage(panel,{...state,selectedPoint:selected,pointDetail,pointError},btn)??expansionUI(panel,state,btn)??html;
 if(panel==='Plantations')html=cartelPage(state,true);
 if(panel==='Plantation')html=plantationPage(state);
 if(panel==='Gear')html=gearPage(state);
 if(panel==='Shop')html=shopPage(state);
 if(panel==='Guide')html=guidePage(state);
 return html;
}
// Execute the actual client dispatch, excluding DOM installation/binding.
export function clientDispatch(){
 const source=fs.readFileSync(new URL('../../client.js',import.meta.url),'utf8');
 const start=source.indexOf('html=royalePage(panel,'),end=source.indexOf('if(!pointViewCache.shouldRender(',start);
 if(start<0||end<0)throw Error('Client rendering boundary changed; review extraction');
 return new Function('scope',`const {panel,state,btn,selected,pointDetail,pointError,royalePage,expansionUI,cartelPage,plantationPage,gearPage,shopPage,guidePage}=scope;let html=scope.html??'';${source.slice(start,end)}return html;`);
}
