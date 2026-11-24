// Read-only check under the intended container UID, with network disabled.
import {PrivatePaymentFiles} from '../backend/coinremitter/private-files.js';
import {loadOperationalPolicy} from '../backend/coinremitter/operational-policy.js';
import {PaymentStopLatch} from '../backend/coinremitter/stop-latch.js';
try{
 const policy=await loadOperationalPolicy(new PrivatePaymentFiles('/run/pvpworld-payments'),{profile:'production'});
 const latch=await PaymentStopLatch.open(new PrivatePaymentFiles('/run/pvpworld-payment-control'));
 if(policy.enabled||policy.settlement||!latch.stopped||latch.error||Object.keys(policy.wallets).join(',')!=='LTC'||policy.wallets.LTC.minimumConfirmations!==3)throw Error();
 console.log(JSON.stringify({uid:process.getuid(),assets:['LTC'],confirmationFloor:3,checkout:false,settlement:false,stopped:true,privateLoaderPassed:true,providerCalls:0}));
}catch{console.error('Read-only closed provisioning check refused; no configuration changed.');process.exitCode=1;}
