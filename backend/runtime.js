import {refreshOwnedIndex} from '../ownership-index.js';
import {commandSignature} from './security.js';

// Copy-on-write undo journal: failed commands never leave partially spent cash,
// transferred items, or changed ownership in the live authoritative world.
export function mutationJournal(root,onOwnershipChange=()=>{}){
 const undo=[],wrapped=new WeakMap(),raw=new WeakMap(),ownershipChanges=new Set();let wholeOwnership=false;
 const unwrap=(value,seen=new WeakSet())=>{if(!value||typeof value!=='object')return value;if(raw.has(value))return raw.get(value);if(wrapped.has(value)||seen.has(value))return value;seen.add(value);for(const key of Object.keys(value))value[key]=unwrap(value[key],seen);return value;};
 function write(target,key,value,ownershipId,persist=true){if(Object.is(target[key],value))return true;const whole=target===root&&key==='owned';if(whole)wholeOwnership=true;const exists=Object.hasOwn(target,key),before=target[key],length=Array.isArray(target)?target.length:null,tail=Array.isArray(target)&&key==='length'&&value<length?target.slice(value):null;
  undo.push(()=>{if(tail){target.length=length;for(let i=0;i<tail.length;i++)target[Number(value)+i]=tail[i];}else if(exists)target[key]=before;else delete target[key];if(length!==null&&key!=='length')target.length=length;if(whole)onOwnershipChange();if(target===root.owned||ownershipId!==undefined&&!['cash','incomeAt','incomeFactor','incomeCap','tradeCash','incomeCollectionRevision'].includes(String(key)))onOwnershipChange(ownershipId??key);});
  if(persist&&ownershipId!==undefined)ownershipChanges.add(String(ownershipId));const result=Reflect.set(target,key,value);if(whole)onOwnershipChange();if(target===root.owned||ownershipId!==undefined&&!['cash','incomeAt','incomeFactor','incomeCap','tradeCash','incomeCollectionRevision'].includes(String(key)))onOwnershipChange(ownershipId??key);return result;
 }
 const wrap=(obj,ownershipId)=>{if(!obj||typeof obj!=='object')return obj;if(wrapped.has(obj))return wrapped.get(obj);const ownedRoot=obj===root.owned;
  const proxy=new Proxy(obj,{get(target,key){return wrap(Reflect.get(target,key),ownedRoot?key:ownershipId);},set(target,key,value){return write(target,key,unwrap(value),ownedRoot?key:ownershipId);},deleteProperty(target,key){if(!Object.hasOwn(target,key))return true;const old=target[key];undo.push(()=>{target[key]=old;if(ownedRoot||ownershipId!==undefined)onOwnershipChange(ownedRoot?key:ownershipId);});if(ownedRoot||ownershipId!==undefined)ownershipChanges.add(String(ownedRoot?key:ownershipId));const result=Reflect.deleteProperty(target,key);if(ownedRoot||ownershipId!==undefined)onOwnershipChange(ownedRoot?key:ownershipId);return result;}});wrapped.set(obj,proxy);raw.set(proxy,obj);return proxy;
 };
 return {original:root,state:wrap(root),get ownershipChanges(){return wholeOwnership?null:ownershipChanges;},write,rollback(){for(let i=undo.length-1;i>=0;i--)undo[i]();}};
}
export class Runtime{
 constructor(game,store){this.game=game;game.indexOwnership=true;this.store=store;this.tail=Promise.resolve();this.depth=0;this.failed=false;this.lastCommitMs=0;}
 enqueue(fn){if(this.failed)return Promise.reject(Object.assign(Error('Сервер временно недоступен'),{status:503}));if(this.depth>=200)return Promise.reject(Object.assign(Error('Сервер занят. Попробуй ещё раз.'),{status:503}));this.depth++;const result=this.tail.then(()=>{if(this.failed)throw Object.assign(Error('Сервер временно недоступен'),{status:503});return fn();});this.tail=result.catch(()=>{}).finally(()=>this.depth--);return result;}
 run(fn,context={}){return this.enqueue(async()=>{
  const original=this.game.state,journal=mutationJournal(original,id=>refreshOwnedIndex(this.game,id)),clock=this.game.clock,counts=new Map(this.game.contestedCounts||[]),accrual=this.game._accrualElapsed;
  this.game.state=journal.state;this.game._transaction=journal;
  try{
   const result=await fn(this.game);const start=performance.now();await this.store.commit(original,{...context,ownershipChanges:journal.ownershipChanges});this.lastCommitMs=performance.now()-start;
   this.game.state=original;this.game._transaction=null;this.game._sharedSnapshot=null;return result;
  }catch(e){journal.rollback();this.game._protectionSync=null;this.game._citySummaries?.clear();this.game._incomeRows=null;this.game._incomeLiveAt?.clear();this.game.state=original;this.game._transaction=null;this.game.clock=clock;this.game.contestedCounts=counts;this.game._accrualElapsed=accrual;this.game._sharedSnapshot=null;
   if(this.store.failed||e.code?.startsWith('08')||e.code==='57P01'){this.failed=true;}
   throw e;
  }
 });}
 command(playerId,action,{authorize}={}){
  return new Promise((resolve,reject)=>{
   this.pendingCommands??=[];
   if(this.pendingCommands.length>=1000){reject(Object.assign(Error('Сервер занят'),{status:503}));return;}
   const receivedAt=Date.now(),entry={playerId,action,resolve,reject,receivedAt,authorize};if(action.type==='combatGuard'){const p=this.game.state.players[playerId],battleId=p?.activeFight||p?.territoryFight;if(battleId){this.game.pendingGuardInputs??=new Map();this.game.pendingGuardInputs.set(entry,{playerId,battleId,at:receivedAt});}}this.pendingCommands.push(entry);
   if(!this.commandTimer)this.commandTimer=setTimeout(()=>{
    this.commandTimer=null;
    const batch=this.pendingCommands;this.pendingCommands=[];
    this.enqueue(()=>this.commitCommands(batch)).catch(error=>batch.forEach(entry=>{this.game.pendingGuardInputs?.delete(entry);entry.reject(error);}));
   },action.type==='combatGuard'?0:10);
  });
 }
 async commitCommands(batch){
  const original=this.game.state,journals=[],accepted=[],receipts=[],actions=[],seen=new Map();
  const counts=new Map(this.game.contestedCounts||[]);
  try{
   const requests=batch.filter(entry=>typeof entry.action?.requestId==='string').map(entry=>({player:entry.playerId,id:entry.action.requestId}));
   const stored=this.store.receipts?await this.store.receipts(original,requests):null;
   for(const entry of batch){
    const {playerId,action}=entry;
    let journal;const priorCounts=new Map(this.game.contestedCounts||[]);
    try{
     if(entry.authorize&&!entry.authorize())throw Object.assign(Error('Сессия завершилась. Войди заново.'),{status:401});
     if(!action||typeof action.type!=='string'||!original.players[playerId])throw Error('Неверное действие');
     const requestId=action.requestId;
     if(requestId!==undefined&&(typeof requestId!=='string'||!requestId.length||requestId.length>100))throw Error('Некорректный номер запроса');
     const signature=commandSignature(action),key=playerId+':'+requestId;
     const old=requestId&&(seen.get(key)||(stored?stored.get(key):await this.store.receipt(original,playerId,requestId)));
     if(old){this.game.pendingGuardInputs?.delete(entry);if(old.signature!==signature)throw Error('Этот номер запроса уже использован');accepted.push({...entry,duplicate:true});continue;}
     journal=mutationJournal(original,id=>refreshOwnedIndex(this.game,id));this.game.state=journal.state;this.game._transaction=journal;
     this.game._commandAt=entry.receivedAt;try{this.game.command(this.game.state.players[playerId],action);}finally{this.game._commandAt=null;this.game.pendingGuardInputs?.delete(entry);}
     this.game.state=original;this.game._transaction=null;journals.push(journal);accepted.push(entry);
     actions.push({player:playerId,action});
     if(requestId){const receipt={player:playerId,id:requestId,signature,result:{ok:true}};receipts.push(receipt);seen.set(key,receipt);}
    }catch(error){journal?.rollback();this.game.state=original;this.game._transaction=null;this.game.contestedCounts=priorCounts;this.game.pendingGuardInputs?.delete(entry);entry.reject(error);}
   }
   if(journals.length){
    const start=performance.now();await this.store.commit(original,{receipts,actions,ownershipChanges:journals.some(j=>j.ownershipChanges===null)?null:new Set(journals.flatMap(j=>[...j.ownershipChanges]))});this.lastCommitMs=performance.now()-start;
   }
   this.game._sharedSnapshot=null;
   for(const entry of accepted)entry.resolve({duplicate:!!entry.duplicate,...(entry.action.type==='bank'?{bank:this.game.bankUpdate?.(entry.playerId)}:{}),...(entry.action.type==='vehicle'?{vehicle:this.game.vehicleUpdate?.(entry.playerId)}:{}),...(entry.action.type==='burger'?{food:this.game.foodUpdate?.(entry.playerId)}:{}),...(['gearList','gearReprice','gearCancelListing','gearBuy','gearOffer','gearAcceptOffer','gearCancelOffer','gearRefresh'].includes(entry.action.type)?{trading:this.game.tradingUpdate?.(entry.playerId)}:{}),...(['gearEquip','gearUnequip'].includes(entry.action.type)?{equipment:this.game.equipmentUpdate?.(entry.playerId)}:{}),...(['combatGuard','combatLesson','combatSurrender'].includes(entry.action.type)?{combat:this.game.combatUpdate?.(entry.playerId)}:{}),...(['move','stop'].includes(entry.action.type)?{navigation:this.game.navigationUpdate?.(entry.playerId)}:{})});
  }catch(error){
   for(let i=journals.length-1;i>=0;i--)journals[i].rollback();this.game._protectionSync=null;this.game._citySummaries?.clear();this.game._incomeRows=null;this.game._incomeLiveAt?.clear();
   this.game.state=original;this.game._transaction=null;this.game.contestedCounts=counts;this.game._sharedSnapshot=null;
   if(this.store.failed)this.failed=true;
   for(const entry of batch){this.game.pendingGuardInputs?.delete(entry);entry.reject(error);}
  }
 }
 async drain(){if(this.commandTimer){clearTimeout(this.commandTimer);this.commandTimer=null;const batch=this.pendingCommands;this.pendingCommands=[];await this.enqueue(()=>this.commitCommands(batch));}await this.tail;}
}
