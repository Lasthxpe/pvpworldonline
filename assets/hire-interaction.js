import {validateHireQuote} from '../crew-recruitment.js';

// One priced intention survives transport failure. Only hiring is pending.
export function createHireInteraction({getPlayer,send,refresh=()=>{},notify=()=>{},idFactory=()=>crypto.randomUUID()}){
 let pending=null,retry=null;
 const pendingFor=id=>!!pending&&pending.player===id;
 async function run(action){
  if(pending)return false;
  const p=getPlayer();if(!p)return false;
  try{validateHireQuote(p,action,{requireQuote:true});}
  catch(error){notify(error.message);refresh();return false;}
  const key=JSON.stringify([p.id,action.expectedCrew,action.maxCost]);
  if(retry?.key!==key)retry={key,requestId:idFactory()};
  const intent={type:'hire',expectedCrew:action.expectedCrew,maxCost:action.maxCost,requestId:retry.requestId};
  pending={player:p.id};
  try{refresh();const ok=await send(intent);if(ok)retry=null;return ok;}
  finally{pending=null;refresh();}
 }
 return {run,pendingFor};
}

// Bind the price shown by this DOM, never silently substitute a newer price.
export function bindHireControls(root,{action}){
 for(const button of root.querySelectorAll('[data-action="hire"]'))button.onclick=()=>action({
  type:'hire',expectedCrew:Number(button.dataset.hireCrew),maxCost:Number(button.dataset.hireMaxCost)
 });
}
