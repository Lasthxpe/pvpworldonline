import {randomUUID} from 'node:crypto';
import {verifyWallet,parseAssetInvoice,LIVE_PROFILE,liveNetworks} from '../backend/coinremitter/multi-asset.js';
import {boundWalletInvoice} from '../backend/coinremitter/wallet-profile.js';
import {lowFeePolicy,feeWithinCap} from '../backend/coinremitter/fee-policy.js';
import {quoteView} from '../backend/coinremitter/purchase-public.js';
import {dollars,digest,requireValue,compare} from '../backend/coinremitter/values.js';

// Observation only. No game, database, grant, refund or withdrawal imports.
export async function pilotQuote(adapter,wallet,walletHash){
 const data=await adapter.wallet();
 const policy={asset:'LTC',wallet,merchant:null,network:liveNetworks.LTC,minimumDeposit:data.minimum_deposit_amount,minimumConfirmations:1};
 verifyWallet(data,policy);requireValue(digest(wallet)===walletHash,'wallet_mismatch');
 const fee=lowFeePolicy(await adapter.metadata(),policy,10);
 const quote=quoteView(policy,1,await adapter.rate('LTC'),fee);
 requireValue(quote.minimumCents>=1,'pilot_minimum');
 return {policy,fee,cents:quote.minimumCents};
}
export async function createPilot(adapter,storage,quote,now=Date.now){
 requireValue(!(await storage.read()),'pilot_already_reserved');
 const id='ltc-pilot-'+randomUUID();
 const record={version:1,scope:'ltc_minimum_paid_observation',id,provider:'coinremitter',mode:'live',verificationProfile:LIVE_PROFILE,
  asset:'LTC',wallet:quote.policy.wallet,network:quote.policy.network,merchant:null,cents:quote.cents,createdAt:now(),
  reference:digest(id).slice(0,30),priceReference:digest([id,quote.cents]).slice(0,30),state:'intent',policy:quote.policy,fee:quote.fee};
 await storage.reserve(record);
 try{
  const data=await adapter.create({amount:dollars(record.cents),fiat_currency:'USD',name:'PvP LTC payment validation',
   custom_data1:record.reference,custom_data2:record.priceReference,expiry_time_in_minutes:'30'});
  Object.assign(record,boundWalletInvoice(data,record,record.policy,'LTC'),{state:'bound',
   originalDue:data.amount??data.total_amount?.LTC,compatibilityExpiresAt:Number(data.expire_on_timestamp)});
  await storage.replace(record);
 }catch(error){await storage.replace({...record,state:record.invoice?'bound':'creation_unknown'});throw error;}
 return record;
}
export async function readPilot(adapter,record,now=Date.now){
 requireValue(record?.scope==='ltc_minimum_paid_observation'&&record.version===1,'pilot_scope');
 requireValue(record.state==='bound'&&record.invoice,'creation_uncertain');
 const wallet=await adapter.wallet();verifyWallet(wallet,record.policy);
 const data=await adapter.get(record.invoice),parsed=parseAssetInvoice(data,record,record.policy);
 const expected=['non_exact_paid_status','non_exact_paid_amount','unconfirmed'];
 const qualified=parsed.issues.every(code=>expected.includes(code));
 const feeQualified=feeWithinCap(parsed.money.due,record.fee);
 const fundsReceived=compare(parsed.money.paid,'0')>0;
 const payable=qualified&&feeQualified&&!fundsReceived&&parsed.status==='Pending'&&now()<parsed.expiresAt;
 return {url:payable?parsed.url:null,safe:{scope:'ltc_real_payment_observation',asset:'LTC',status:parsed.status,
  requestedUSD:dollars(record.cents),providerUSD:parsed.money.usd,totalUSD:parsed.money.totalUSD,
  dueLTC:parsed.money.due,receivedLTC:parsed.money.paid,confirmedLTC:parsed.confirmed,
  issues:parsed.issues,history:parsed.history,feeWithinTenPercent:feeQualified,
  payable,fundsReceived,expired:now()>=parsed.expiresAt,confirmationPolicyQualified:false,payoutVerified:false,
  playerCreditsEnabled:false,diamondsCredited:0,productionChanged:false}};
}
