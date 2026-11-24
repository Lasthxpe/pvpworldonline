import {requireValue} from './values.js';
function number(env,name,fallback,min,max){const raw=env['COINREMITTER_'+name]??String(fallback);requireValue(/^\d{1,9}$/.test(raw),'infrastructure_configuration');const value=Number(raw);requireValue(value>=min&&value<=max,'infrastructure_configuration');return value;}
export function infrastructureConfig(env={}){
 const limit=number(env,'PROVIDER_LIMIT',55,4,55),reserve=number(env,'SETTLEMENT_RESERVE',20,1,54),concurrency=number(env,'PROVIDER_CONCURRENCY',4,1,8);
 const maxQueue=number(env,'PROVIDER_QUEUE',96,1,512),quoteQueue=number(env,'QUOTE_QUEUE',32,1,512),perWallet=number(env,'WALLET_CONCURRENCY',2,1,8);
 requireValue(reserve<limit&&quoteQueue<=maxQueue&&perWallet<=concurrency,'infrastructure_configuration');
 return {scheduler:{limit,reserve,concurrency,perWallet,maxQueue,quoteQueue,waitMs:number(env,'PROVIDER_WAIT_MS',5000,1,15000)},
  work:{concurrency:number(env,'PAYMENT_CONCURRENCY',2,2,3),maxQueue:number(env,'PAYMENT_QUEUE',64,2,128),perKeyQueue:number(env,'ORDER_QUEUE',4,1,8),waitMs:number(env,'PAYMENT_WAIT_MS',5000,1,15000)},
  admission:{perPlayer:number(env,'ACTIVE_INVOICES_PER_PLAYER',2,1,10),global:number(env,'UNRESOLVED_LIMIT',256,2,1024),perHour:number(env,'INVOICES_PER_HOUR',5,1,100)},
  rateTtlMs:number(env,'RATE_TTL_MS',20000,1000,30000),walletTtlMs:number(env,'WALLET_TTL_MS',120000,1000,300000),metadataTtlMs:number(env,'METADATA_TTL_MS',60000,1000,300000),
  reconcileBatch:number(env,'RECONCILE_BATCH',4,1,8)};
}
