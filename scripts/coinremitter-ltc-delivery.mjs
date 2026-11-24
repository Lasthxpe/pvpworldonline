import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {Engine} from '../engine.js';
import {Runtime} from '../backend/runtime.js';
import {PostgresStore} from '../backend/store.js';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {CoinremitterPurchases} from '../backend/coinremitter/purchase-service.js';
import {LIVE_PROFILE,verifyWallet} from '../backend/coinremitter/multi-asset.js';
import {identifier,requireValue,digest} from '../backend/coinremitter/values.js';
import {lateCaseHash} from '../backend/coinremitter/late-permission.js';

// One EXISTING paid invoice; only Wallet/Get are exposed to the coordinator.
// No Create, real player, production database, provider refund or withdrawal.
requireValue(process.versions.node.startsWith('24.'),'node_version');
const moduleFile=process.argv[2];requireValue(moduleFile&&path.isAbsolute(moduleFile),'isolated_pg_module');
const world='coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
const output=path.resolve(import.meta.dirname,'../reports',world+'-real-ltc-delivery');await fs.mkdir(output,{recursive:false,mode:0o700});
let pg,store,runtime;
const result={scope:'real_ltc_isolated_delivery',providerMocked:false,productionAccess:false,newInvoices:0,transfers:0,realPlayerCredits:0,success:false};
try{
 const filename=path.join(process.env.LOCALAPPDATA,'PvPWorldOnline','CoinremitterLiveQualification','PaidPilot','LTC-minimum.json');
 const stat=await fs.lstat(filename);requireValue(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<32768,'pilot_path');
 const pilot=JSON.parse(await fs.readFile(filename,'utf8'));
 requireValue(pilot.scope==='ltc_minimum_paid_observation'&&pilot.state==='bound','pilot_scope');
 requireValue(pilot.wallet===process.env.COINREMITTER_OBSERVE_WALLET&&digest(pilot.wallet)===process.env.COINREMITTER_OBSERVE_WALLET_HASH,'wallet_mismatch');
 const api=new CoinremitterAdapter({enabled:false,settlement:true,key:process.env.COINREMITTER_LIVE_PROBE_KEY,password:process.env.COINREMITTER_LIVE_PROBE_PASSWORD});
 const readOnly={wallet:()=>api.wallet(),get:id=>api.get(id)};
 const actual=await readOnly.get(identifier(pilot.invoice));
 requireValue(actual.status==='Paid'&&Array.isArray(actual.payment_history)&&actual.payment_history.length>0,'paid_required');
 const floors=actual.payment_history.map(row=>{requireValue(/^[1-9]\d{0,5}$/.test(String(row.required_confirmations)),'confirmation_policy');return Number(row.required_confirmations);});
 const minimumConfirmations=Math.max(...floors);
 const policy={...pilot.policy,minimumConfirmations};verifyWallet(await readOnly.wallet(),policy);
 result.confirmationFloor=minimumConfirmations;result.confirmationFloorSource='authenticated_invoice_required_confirmations';
 const {default:EmbeddedPostgres}=await import(pathToFileURL(moduleFile).href);
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-real-ltc-delivery-'));
 const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const password=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 pg=new EmbeddedPostgres({databaseDir:path.join(directory,'postgres'),port,user:'postgres',password,persistent:true,
  initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','shared_buffers=64MB'],onLog(){},onError(){}});
 await pg.initialise();await pg.start();
 const pool=new Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres'}),database='coinremitter_synthetic_'+crypto.randomUUID().replaceAll('-','');
 try{requireValue((await pool.query('SHOW server_version')).rows[0].server_version.startsWith('17.'),'pg_version');await pool.query('CREATE DATABASE '+database);}finally{await pool.end();}
 const options={world,databaseURL:`postgresql://postgres:${password}@127.0.0.1:${port}/${database}`};
 store=await new PostgresStore(options).open();const game=new Engine([],{nearest:p=>({point:p})});
 game.state.coinremitterExperiment=world;game.join('isolated-ltc-recipient','Synthetic LTC');
 const fields=['id','provider','mode','verificationProfile','asset','wallet','network','merchant','cents','createdAt','reference','priceReference','invoice','providerId','url','originalDue','compatibilityExpiresAt'];
 const order=Object.fromEntries(fields.map(key=>[key,pilot[key]]));
 Object.assign(order,{recordType:'coinremitterOrder',verificationProfile:LIVE_PROFILE,player:'isolated-ltc-recipient',status:'waiting',generation:0,reviews:{},notifications:[],reconciliation:{failures:0,nextAt:Date.now()}});
 game.state.paymentOrders??={};game.state.paymentOrders[order.id]=order;
 runtime=new Runtime(game,store);await runtime.run(()=>{},{reason:'test.real-ltc.initialize'});
 const config={environment:'qualification',enabled:false,settlement:true,wallets:{LTC:policy}};
 let service=new CoinremitterPurchases(runtime,config,{LTC:readOnly});
 await service.check(order.id);
 const cases=Object.entries(game.state.paymentOrders[order.id].reviews).filter(([,r])=>r.code==='late_or_unqualified_expiry');requireValue(cases.length===1,'late_case');
 const [caseId,entry]=cases[0];
 await service.operation({type:'approve_late_payment',provider:'coinremitter',orderId:order.id,expectedCents:order.cents,
  requestId:'isolated-ltc-verified-release',caseId,expectedEvidenceHash:lateCaseHash(order,entry)});
 requireValue(game.state.players['isolated-ltc-recipient'].commerce.balanceCents===0,'approval_must_not_credit');
 await service.check(order.id);requireValue(game.state.players['isolated-ltc-recipient'].commerce.balanceCents===0,'independent_recheck_required');
 await new Promise(r=>setTimeout(r,1100));await service.check(order.id);
 const balance=game.state.players['isolated-ltc-recipient'].commerce.balanceCents;
 requireValue(balance>0&&game.state.paymentOrders[order.id].creditedAt,'delivery_failed');
 await service.check(order.id);requireValue(game.state.players['isolated-ltc-recipient'].commerce.balanceCents===balance,'duplicate_credit');
 result.paidDiamondCents=order.cents;result.bonusDiamondCents=game.state.paymentOrders[order.id].bonusCents;result.syntheticBalanceCents=balance;
 await runtime.drain();await store.close();store=await new PostgresStore(options).open();const state=await store.load();
 runtime=new Runtime(new Engine([],{nearest:p=>({point:p})},state),store);service=new CoinremitterPurchases(runtime,config,{LTC:readOnly});
 await service.check(order.id);requireValue(state.players['isolated-ltc-recipient'].commerce.balanceCents===balance,'restart_duplicate');
 const receipts=(await store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[world])).rows[0].n;
 requireValue(receipts===1,'receipt_count');result.receipts=receipts;result.restartPassed=true;result.duplicateCheckPassed=true;result.success=true;
}catch(error){result.error=error.code?.startsWith('coinremitter_')?error.code:'isolated_delivery_failed';process.exitCode=1;}
finally{
 try{await runtime?.drain();if(store?.writer)await store.close();}catch{result.cleanupError=true;result.success=false;process.exitCode=1;}
 try{await pg?.stop();}catch{result.cleanupError=true;result.success=false;process.exitCode=1;}
 await fs.writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2),{mode:0o600});
 console.log(JSON.stringify({...result,evidence:output}));
}
