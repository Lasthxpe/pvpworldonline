const collectionButtons='[data-collect-income],[data-action="collect"],[data-action="collectPoint"],[data-empire-courier]';

export function createIncomeCollectionInteraction(send,root=document){
 let pending=false;
 function syncControls(container=root){
  if(!pending)return;
  for(const button of container.querySelectorAll(collectionButtons)){
   if(button.disabled)continue;
   button.disabled=true;
   button.dataset.incomePending='';
   button.setAttribute('aria-busy','true');
  }
 }
 return {syncControls,async run(command){
  if(pending)return false;
  pending=true;
  try{syncControls();return await send(command);}
  finally{
   pending=false;
   for(const button of root.querySelectorAll('[data-income-pending]')){
    button.disabled=false;
    delete button.dataset.incomePending;
    button.removeAttribute('aria-busy');
   }
  }
 }};
}
