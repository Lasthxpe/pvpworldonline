import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {CoinremitterPurchases} from '../coinremitter/purchase-service.js';

// Synthetic fixtures only; no credentials, external HTTP or production world.
export function paymentFixture({store,state,users=2,infrastructure={},Service=CoinremitterPurchases}={}){
 let now=1800000000000,sequence=0;const saved=new Map(),calls={wallet:0,rate:0,metadata:0,create:0,get:0};
 const world=store?.world??'coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
 const game=new Engine([],{nearest:point=>({point})},state);
 for(let i=0;i<users;i++)if(!game.state.players['synthetic-'+i])game.join('synthetic-'+i,'Synthetic '+i);
 game.state.coinremitterExperiment=world;
 const runtime=new Runtime(game,store??{world,commit:async()=>{}});
 const wallets={BTC:{wallet:'synthetic-btc',merchant:null,network:'Bitcoin Main Net',minimumDeposit:'0.001',minimumConfirmations:2},
  LTC:{wallet:'synthetic-ltc',merchant:null,network:'Mainnet',minimumDeposit:'0.001',minimumConfirmations:3}};
 const adapters={};
 for(const [asset,policy]of Object.entries(wallets))adapters[asset]={
  wallet:async()=>{calls.wallet++;return {wallet_id:policy.wallet,coin_symbol:asset,blockchain_network_name:policy.network,minimum_deposit_amount:policy.minimumDeposit};},
  rate:async()=>{calls.rate++;return [{short_name:asset,price:'0.01'}];},
  metadata:async()=>{calls.metadata++;return [{coin_symbol:asset,network_name:policy.network,fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.000001',processing_fee:'0.23'}}}];},
  create:async fields=>{
   calls.create++;const n=++sequence,row={id:'synthetic-provider-'+n,invoice_id:'synthetic-invoice-'+n,url:'https://invoice.coinremitter.com/view/synthetic-'+n,wallet_id:policy.wallet,
    coin_symbol:asset,custom_data1:fields.custom_data1,custom_data2:fields.custom_data2,fiat_currency:'USD',usd_amount:fields.amount,
    total_amount:{USD:fields.amount,[asset]:String(Number(fields.amount)*.01)},paid_amount:{USD:'0',[asset]:'0'},status:'Pending',status_code:0,payment_history:[],expire_on_timestamp:String(now+1800000)};
   saved.set(row.invoice_id,row);return structuredClone(row);
  },
  get:async id=>{
   calls.get++;const row=structuredClone(saved.get(id));if(!row)throw Error('Unknown synthetic invoice');
   return {...row,status:'Paid',status_code:1,paid_amount:row.total_amount,payment_history:[{txid:'synthetic-transaction-'+id,amount:row.total_amount[asset],confirmation:String(policy.minimumConfirmations),required_confirmations:String(policy.minimumConfirmations)}]};
  }
 };
 const config={enabled:true,settlement:true,environment:'qualification',wallets,infrastructure};
 const service=new Service(runtime,config,adapters,()=>now);
 return {game,runtime,service,config,adapters,calls,saved,now:()=>now,advance:ms=>{now+=ms;},world};
}
