// Explicit offline administrator tool. Never called by deploy.sh or HTTP.
// Does not alter checkout/settlement policy, start a game, or contact a provider.
import {PrivatePaymentFiles} from '../../backend/coinremitter/private-files.js';
try{
 const [directory,expected,confirmation]=process.argv.slice(2);
 if(confirmation!=='--prepare-one-start'||process.argv.length!==5)throw Error();
 const result=await new PrivatePaymentFiles(directory).preparePermission(expected);
 console.log(JSON.stringify({oneStartGeneration:result.generation,checkoutEnabled:false,
  note:'Set COINREMITTER_START_GENERATION only during an explicitly approved start; current processes remain unchanged.'}));
}catch{console.error('Startup permission refused; investigate without automatic retry.');process.exitCode=1;}
