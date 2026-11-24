import test from 'node:test';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
import {Engine} from './engine.js';
import {xpForLevel,characterLevel} from './xp-rules.js';
import {shopProducts} from './economy-rules.js';
import {originalDispatch,clientDispatch} from './backend/fixtures/menu-render-reference.js';
// Load browser renderers after a synthetic storage surface, never a real profile.
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const {page:royalePage}=await import('./royale-ui.js');
const {gearPage,selectGearTab,resetGearNavigation,bindGear}=await import('./gear-ui.js');
const {shopPage,selectShopBalance,selectPremium,selectShopProduct,bindShop}=await import('./economy-ui.js');
const candidate=clientDispatch();
const btn=(text,type,id='',disabled=false,extra='')=>`<button data-action="${type}" data-id="${id}" ${disabled?'disabled':''} ${extra}>${text}</button>`;
export function renderFixture(count=128){
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('synthetic-render','Synthetic');p.level=50;p.xpVersion=1;p.xp=xpForLevel(50);p.cash=50000;p.introGuideStage=2;
 p.gear=Array.from({length:count},(_,i)=>({uid:'render-'+i,category:['weapon','armor','helmet','gloves'][i%4],rarity:['common','uncommon','rare','epic'][i%4],upgrade:i%5,stats:[{id:'attack',start:1,max:10}]}));
 p.gearEquipped={};p.commerce.balanceCents=5000;
 return g.snapshot(p.id);
}
export const scope=(state,panel)=>({panel,state,btn,selected:'synthetic-selection',pointDetail:null,pointError:'',royalePage,gearPage,shopPage,expansionUI:()=>null,cartelPage:()=>'<cartels>',plantationPage:()=>'<plantation>',guidePage:()=>'<guide>',html:'<legacy>'});

test('actual client dispatch invokes the active Shop/Gear renderer once; unrelated routing is unchanged',()=>{
 for(const panel of ['Shop','Gear','Crew','Income','Plantation','Plantations','Guide','Unknown']){
  const run=dispatch=>{const calls=[];const render=name=>{calls.push(name);return '<'+name+'>';};const d={...scope({},panel),gearPage:()=>render('Gear'),shopPage:()=>render('Shop'),expansionUI:()=>render('expansion')};
   d.royalePage=id=>id==='Gear'?d.gearPage():id==='Shop'?d.shopPage():null;
   return {html:dispatch(d),calls};};
  const before=run(originalDispatch),after=run(candidate);assert.equal(after.html,before.html,panel);
  if(['Shop','Gear'].includes(panel)){assert.deepEqual(before.calls,[panel,panel]);assert.deepEqual(after.calls,[panel]);}
  else assert.deepEqual(after.calls,before.calls);
 }
});

async function expandedDOM(t,width=390){
 const {JSDOM}=await import(pathToFileURL(process.env.FIRST_SESSION_DOM_MODULE));
 const dom=new JSDOM('<!doctype html><body><main id="content"></main></body>',{url:'http://127.0.0.1/'}),saved=new Map();
 const values={window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,sessionStorage:dom.window.sessionStorage,NodeFilter:dom.window.NodeFilter,AbortController:dom.window.AbortController,AbortSignal:dom.window.AbortSignal,innerWidth:width,innerHeight:844,matchMedia:q=>({matches:q.includes('hover:hover')?width>800:width<=800}),getComputedStyle:dom.window.getComputedStyle};
 for(const [key,value]of Object.entries(values)){saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 const now=Date.now;Date.now=()=>1764000000000;
 t.after(async()=>{(await import('./assets/gear-hover.js')).disposeGearHover();resetGearNavigation();selectShopProduct('premium30');selectShopBalance();Date.now=now;dom.window.close();for(const [key,value]of saved)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 return {dom,root:document.querySelector('main')};
}

test('96 populated Equipment cases preserve exact output at real unlock levels and larger inventories',()=>{
 const now=Date.now;Date.now=()=>1764000000000;
 try{for(const level of [1,5,7,50])for(const count of [0,16,128,512])for(const tab of ['equipment','bag','craft','market','trade','combat']){
  const state=renderFixture(count),p=state.me;p.xp=xpForLevel(level);p.level=level;assert.equal(characterLevel(p),level);
  if(count)p.gearEquipped={weapon:p.gear[0].uid};p.gearSeenIds=p.gear.map(i=>i.uid);
  const item={uid:'listed-item',category:'weapon',rarity:'epic',upgrade:2,stats:[{id:'attack',start:3,max:20}]};
  state.gearMarket=[{id:'listing',seller:'peer',sellerName:'Игрок <&>',item,price:100,at:Date.now()-1000}];
  state.gearOffers=[{id:'incoming',from:'peer',to:p.id,fromName:'Peer',toName:p.name,item:{...item,uid:'incoming-item'},price:50,at:Date.now()-1000}];
  const saved=structuredClone(state),render=dispatch=>{resetGearNavigation();selectGearTab(tab);return dispatch(scope(state,'Gear'));};
  assert.equal(render(candidate),render(originalDispatch),`${level}/${count}/${tab}`);assert.deepEqual(state,saved);
 }}finally{resetGearNavigation();Date.now=now;}
});

test('every Shop product retains exact, insufficient and excess-balance confirmations and eligibility restrictions',()=>{
 const now=Date.now;Date.now=()=>1764000000000;
 try{for(const product of shopProducts)for(const balance of [0,product.price,product.price+1000])for(const restricted of [false,true]){
  const state=renderFixture(16),p=state.me;state.shop.balanceCents=balance;p.commerce.balanceCents=balance;
  if(restricted){if(product.kind==='vehicle')p.garage.push(product.vehicle);if(product.once)p.commerce.orders.push({product:product.id});if(['crew','welcome'].includes(product.kind))p.crew=100;}
  const saved=structuredClone(state),render=dispatch=>{selectShopProduct(product.id);return dispatch(scope(state,'Shop'));};
  const before=render(originalDispatch),after=render(candidate);assert.equal(after,before,`${product.id}/${balance}/${restricted}`);assert.ok(after.includes('shop-confirm'));assert.deepEqual(state,saved);
 }}finally{selectShopProduct('premium30');selectShopBalance();Date.now=now;}
});

test('inventory filters, paging, inspector cancellation and account switching have identical DOM/action traces',
 {skip:!process.env.FIRST_SESSION_DOM_MODULE},async t=>{
 const {root,dom}=await expandedDOM(t);
 async function run(dispatch){
  const state=renderFixture(256);state.me.gearSeenIds=state.me.gear.map(i=>i.uid);state.me.campaign.active=false;
  const trace=[],actions=[];resetGearNavigation();selectGearTab('bag');
  const draw=()=>{root.innerHTML=dispatch(scope(state,'Gear'));bindGear(root,{state,action:async a=>{actions.push(a.type);return false;},draw});};
  const record=()=>trace.push(root.innerHTML),click=async selector=>{const b=root.querySelector(selector);assert.ok(b,selector);await b.onclick();record();};
  draw();const initialSort=root.querySelector('#gear-sort');initialSort.value='daily';initialSort.dispatchEvent(new dom.window.Event('change'));record();assert.equal(root.querySelectorAll('.g-item').length,120);await click('[data-gear="more"]');assert.equal(root.querySelectorAll('.g-item').length,240);
  for(const [selector,value]of [['#gear-sort','score'],['#gear-filter','weapon'],['#gear-rarity','common']]){const input=root.querySelector(selector);input.value=value;input.dispatchEvent(new dom.window.Event('change'));record();}
  await click('[data-gear="select"]');assert.ok(root.querySelector('.gear-inspector[open]'));
  root.querySelector('.gear-inspector').dispatchEvent(new dom.window.Event('cancel',{cancelable:true}));record();assert.equal(root.querySelector('.gear-inspector'),null);
  state.me.id='second-synthetic-account';draw();record();await new Promise(setImmediate);
  return {trace,actions};
 }
 const after=await run(candidate),before=await run(originalDispatch);assert.deepEqual(after.actions,before.actions);assert.equal(after.trace.length,before.trace.length);
 for(let i=0;i<after.trace.length;i++){const a=after.trace[i],b=before.trace[i];let at=0;while(at<Math.min(a.length,b.length)&&a[at]===b[at])at++;assert.ok(a===b,`trace ${i}, char ${at}: candidate ${a.slice(Math.max(0,at-60),at+120)} / original ${b.slice(Math.max(0,at-60),at+120)}`);}
});

test('Shop groups, Premium back navigation, purchase success/failure and history updates match original DOM traces',
 {skip:!process.env.FIRST_SESSION_DOM_MODULE},async t=>{
 const {root}=await expandedDOM(t);
 const {shopBack,shopCanBack}=await import('./economy-ui.js');
 async function run(dispatch){
  const state=renderFixture(16),trace=[],actions=[];selectShopProduct('premium30');selectShopBalance();let succeed=false;
  const draw=()=>{root.innerHTML=dispatch(scope(state,'Shop'));bindShop(root,{state,action:async a=>{actions.push({type:a.type,product:a.product});if(succeed){state.shop.balanceCents-=shopProducts.find(p=>p.id===a.product).price;state.me.commerce.balanceCents=state.shop.balanceCents;}return succeed;},draw});};
  const record=()=>trace.push(root.innerHTML),click=async selector=>{const b=root.querySelector(selector);assert.ok(b,selector);await b.onclick();record();};
  draw();record();for(const group of ['vehicles','gear','history','all'])await click(`[data-shop="group"][data-product="${group}"]`);
  root.scrollTop=121;await click('[data-shop="group"][data-product="premium"]');assert.equal(shopCanBack(),true);assert.equal(shopBack().scroll,121);draw();record();
  selectShopProduct('supplies-epic');draw();record();await click('[data-shop="buy"]');assert.ok(root.querySelector('.shop-message'));
  succeed=true;await click('[data-shop="buy"]');assert.ok(root.querySelector('.commerce-success[open]'));await click('[data-shop="successClose"]');
  state.shop.orders.push({name:'Synthetic supplies',price:shopProducts.find(p=>p.id==='supplies-epic').price,at:Date.now()});draw();await click('[data-shop="group"][data-product="history"]');assert.match(root.textContent,/Synthetic supplies/);
  return {trace,actions,balance:state.me.commerce.balanceCents};
 }
 assert.deepEqual(await run(candidate),await run(originalDispatch));
});

test('pending and rejected Shop operations re-enable controls and never duplicate the submitted intent',
 {skip:!process.env.FIRST_SESSION_DOM_MODULE},async t=>{
 const {root}=await expandedDOM(t);const state=renderFixture(16);let release,calls=0;
 const draw=()=>{root.innerHTML=candidate(scope(state,'Shop'));bindShop(root,{state,action:async()=>{calls++;await new Promise(resolve=>release=resolve);throw Error('synthetic transport failure');},draw});};
 selectShopProduct('premium30');draw();const buy=root.querySelector('[data-shop="buy"]'),first=buy.onclick();
 assert.equal(buy.disabled,true);await buy.onclick();assert.equal(calls,1);release();await assert.rejects(first,/synthetic transport/);
 assert.equal(root.querySelector('[data-shop="buy"]').disabled,false);assert.equal(state.me.commerce.balanceCents,5000);
});

test('100 desktop panel-switch cycles retain one hover surface, one dialog and one purchase handler',
 {skip:!process.env.FIRST_SESSION_DOM_MODULE},async t=>{
 const {root}=await expandedDOM(t,1280),state=renderFixture(128),before=structuredClone(state);state.me.gearSeenIds=state.me.gear.map(i=>i.uid);state.me.campaign.active=false;
 let panel='Gear',purchases=0;const draw=()=>{root.innerHTML=candidate(scope(state,panel));const controls={state,draw,action:async a=>{if(a.type==='economyBuy')purchases++;return false;}};bindShop(root,controls);bindGear(root,controls);};
 for(let i=0;i<100;i++){
  resetGearNavigation();selectGearTab('bag');panel='Gear';draw();assert.equal(document.querySelectorAll('#gear-hover-preview').length,1);
  selectShopProduct('premium30');panel='Shop';draw();assert.equal(document.querySelectorAll('#gear-hover-preview').length,0);assert.equal(document.querySelectorAll('.shop-confirm[open]').length,1);
 }
 const buy=root.querySelector('[data-shop="buy"]');await buy.onclick();assert.equal(purchases,1);assert.equal(document.querySelectorAll('.shop-confirm').length,1);
 assert.equal(state.me.cash,before.me.cash);assert.equal(state.me.commerce.balanceCents,before.me.commerce.balanceCents);assert.deepEqual(state.me.gear,before.me.gear);
});

test('real Equipment HTML is identical on first open, tab changes and repeated draws without changing player data',()=>{
 const now=Date.now;Date.now=()=>1764000000000;
 try{for(const count of [0,16,128])for(const tab of ['equipment','bag','craft','market','trade','combat']){
  const state=renderFixture(count),saved=structuredClone(state);
  const reset=()=>{resetGearNavigation();selectGearTab(tab);};
  reset();const before=[originalDispatch(scope(state,'Gear')),originalDispatch(scope(state,'Gear'))];
  reset();const after=[candidate(scope(state,'Gear')),candidate(scope(state,'Gear'))];
  assert.deepEqual(after,before,`${count}/${tab}`);assert.deepEqual(state,saved);
 }}finally{resetGearNavigation();Date.now=now;}
});

test('real Shop HTML preserves catalog, Premium and priced confirmation dialogs without mutating money or history',()=>{
 const now=Date.now;Date.now=()=>1764000000000;
 try{for(const balance of [0,5000])for(const view of ['catalog','premium','premium30','vehicle-jet','supplies-epic']){
  const state=renderFixture(16);state.shop.balanceCents=balance;state.me.commerce.balanceCents=balance;const saved=structuredClone(state);
  const reset=()=>{selectShopBalance();if(view==='premium')selectPremium();else if(view!=='catalog')selectShopProduct(view);};
  reset();const before=originalDispatch(scope(state,'Shop'));reset();const after=candidate(scope(state,'Shop'));
  assert.equal(after,before,`${balance}/${view}`);assert.deepEqual(state,saved);
 }}finally{selectShopBalance();Date.now=now;}
});

test('real bindings retain inventory navigation and Shop confirmation/cancellation with one action per click',
 {skip:!process.env.FIRST_SESSION_DOM_MODULE},async t=>{
 const {JSDOM}=await import(pathToFileURL(process.env.FIRST_SESSION_DOM_MODULE));
 const dom=new JSDOM('<!doctype html><body><main></main></body>',{url:'http://127.0.0.1/'}),saved=new Map();
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,NodeFilter:dom.window.NodeFilter,AbortController:dom.window.AbortController,AbortSignal:dom.window.AbortSignal,innerWidth:390,innerHeight:844,matchMedia:()=>({matches:true}),getComputedStyle:dom.window.getComputedStyle})){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 }
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 t.after(()=>{resetGearNavigation();selectShopBalance();dom.window.close();for(const [k,v]of saved)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];});
 const state=renderFixture(16),root=document.querySelector('main'),actions=[];let renders=0;
 resetGearNavigation();const drawGear=()=>{renders++;root.innerHTML=candidate(scope(state,'Gear'));bindGear(root,{state,action:async a=>{actions.push(a);return true;},draw:drawGear});};
 drawGear();const inventory=root.querySelector('[data-gear="tab"][data-uid="bag"]');assert.ok(inventory);inventory.click();assert.match(root.textContent,/Твои вещи/);assert.equal(renders,2);
 selectShopBalance();const drawShop=()=>{root.innerHTML=candidate(scope(state,'Shop'));bindShop(root,{state,action:async a=>{actions.push(a);return false;},draw:drawShop});};
 drawShop();const product=root.querySelector('[data-shop="select"]');assert.ok(product);product.click();assert.ok(root.querySelector('.shop-confirm[open]'));
 root.querySelector('[data-shop="cancel"]').click();assert.equal(root.querySelector('.shop-confirm'),null);
 assert.equal(actions.filter(a=>a.type==='economyBuy').length,0);
 root.querySelector('[data-shop="select"]').click();const buy=root.querySelector('[data-shop="buy"]');assert.ok(buy);assert.equal(buy.disabled,false);buy.click();buy.click();await new Promise(setImmediate);
 assert.equal(actions.filter(a=>a.type==='economyBuy').length,1);assert.equal(state.me.cash,50000);assert.equal(state.me.commerce.balanceCents,5000);
});
