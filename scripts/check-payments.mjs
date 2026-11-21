import {paymentConfig} from '../backend/payments.js';
try{
 const cfg=paymentConfig();if(!cfg.apiKey||!cfg.secret)throw Error('Add NOWPAYMENTS_API_KEY and NOWPAYMENTS_IPN_SECRET first.');
 if(cfg.emergencyStop)throw Error('Payments emergency stop is active; provider check refused.');
 const r=await fetch(cfg.base+'/merchant/coins',{headers:{'x-api-key':cfg.apiKey},signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('NOWPayments authentication check failed (HTTP '+r.status+'). Check key and live/sandbox mode.');
 console.log('NOWPayments API key accepted. Mode: '+cfg.mode+'. Checkout enabled: '+cfg.enabled+'.');
 console.log('Settlement enabled: '+cfg.settlementEnabled+'.');
 console.log('Callback: '+cfg.origin+'/api/payments/nowpayments/ipn');
 console.log('IPN secret is configured; authenticity must be verified with a real provider notification.');
 console.log('No invoice was created and no funds were moved.');
}catch(e){console.error(e.name==='TimeoutError'?'NOWPayments connection timed out.':e.message);process.exitCode=1;}
