// Read-only, no game/DB/provider imports and no permission consumption.
import {PrivatePaymentFiles} from '../../backend/coinremitter/private-files.js';
import {loadOperationalPolicy} from '../../backend/coinremitter/operational-policy.js';
import {PaymentStopLatch} from '../../backend/coinremitter/stop-latch.js';
try{
 if(process.env.COINREMITTER_MODE!=='production')throw Error();
 if(process.env.COINREMITTER_PRIVATE_DIR===process.env.COINREMITTER_CONTROL_DIR)throw Error();
 const config=await loadOperationalPolicy(new PrivatePaymentFiles(process.env.COINREMITTER_PRIVATE_DIR),{profile:'production'});
 const latch=await PaymentStopLatch.open(new PrivatePaymentFiles(process.env.COINREMITTER_CONTROL_DIR),{permitGeneration:process.env.COINREMITTER_START_GENERATION});
 if(latch.stopped)throw Error();
 console.log(JSON.stringify({paymentPreflight:true,profile:'production',wallets:Object.keys(config.wallets).length,
  requestedCheckout:config.enabled,requestedSettlement:config.settlement,permissionConsumed:false,providerCalls:0}));
}catch{console.error('Coinremitter private configuration/preflight refused; no payment permission consumed.');process.exitCode=1;}
