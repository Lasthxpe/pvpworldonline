import {firstCollectionBonus} from '../economy-rules.js';

const collectionButtons='[data-collect-income],[data-action="collect"],[data-action="collectPoint"],[data-empire-courier]';
const cashFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2,roundingMode:'trunc'});

export function cashAmount(value){
 const amount=Number(value)||0;
 if(amount>0&&amount<.01)return 'Меньше $0,01';
 return '$'+cashFormat.format(Math.abs(amount)>=1?Math.trunc(amount):amount);
}

export function firstCollectionHint(amount,collected){
 return amount>0&&!collected?'Первый сбор +$'+firstCollectionBonus:'';
}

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
