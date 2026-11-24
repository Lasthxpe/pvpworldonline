import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {requireValue,dollars} from '../backend/coinremitter/values.js';
import {pilotQuote,createPilot,readPilot} from './coinremitter-ltc-pilot.mjs';

const directory=path.join(process.env.LOCALAPPDATA,'PvPWorldOnline','CoinremitterLiveQualification','PaidPilot');
const filename=path.join(directory,'LTC-minimum.json');
async function read(){try{const s=await fs.lstat(filename);requireValue(s.isFile()&&!s.isSymbolicLink()&&s.size<32768,'pilot_path');return JSON.parse(await fs.readFile(filename,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function write(file,record){const handle=await fs.open(file,'wx',0o600);try{await handle.writeFile(JSON.stringify(record));await handle.sync();}finally{await handle.close();}}
const storage={read,reserve:record=>write(filename,record),async replace(record){
 requireValue((await read())?.id===record.id,'pilot_owner');
 const temporary=filename+'.'+crypto.randomUUID()+'.tmp';try{await write(temporary,record);await fs.rename(temporary,filename);}finally{await fs.unlink(temporary).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}};
let terminal;
try{
 requireValue(process.versions.node.startsWith('24.'),'node_version');
 const stat=await fs.lstat(directory);requireValue(stat.isDirectory()&&!stat.isSymbolicLink(),'pilot_path');
 const adapter=new CoinremitterAdapter({enabled:true,settlement:false,key:process.env.COINREMITTER_LIVE_PROBE_KEY,password:process.env.COINREMITTER_LIVE_PROBE_PASSWORD});
 let record=await read();terminal=readline.createInterface({input:process.stdin,output:process.stdout});
 if(!record){
  const quote=await pilotQuote(adapter,process.env.COINREMITTER_OBSERVE_WALLET,process.env.COINREMITTER_OBSERVE_WALLET_HASH);
  console.log('Current minimum invoice: USD '+dollars(quote.cents)+'. LTC Mainnet only. Your sending wallet fee is additional.');
  console.log('ONE real-wallet test invoice, observation only. No game credits, production changes, refunds or withdrawals.');
  if((await terminal.question('Type CREATE to authorize this exact minimum invoice, or anything else to cancel: ')).trim()!=='CREATE')throw Error('cancelled');
  record=await createPilot(adapter,storage,quote);
 }else console.log('Reopening the existing LTC pilot only. No invoice recreation.');
 requireValue(record.wallet===process.env.COINREMITTER_OBSERVE_WALLET,'wallet_mismatch');
 async function status(){
  const result=await readPilot(adapter,record);
  await fs.appendFile(path.join(directory,'LTC-evidence.jsonl'),JSON.stringify({utc:new Date().toISOString(),...result.safe})+'\n',{mode:0o600});
  console.log(JSON.stringify(result.safe));
  if(result.url)console.log('\nPRIVATE LTC INVOICE — do not paste into chat:\n'+result.url+'\nPay exactly the shown LTC amount on Litecoin Mainnet. Review the sending fee before confirming.');
  else if(result.safe.fundsReceived)console.log('Funds received. Do NOT pay again. Await confirmations/forwarding; game credits remain disabled.');
  else if(result.safe.status!=='Paid')console.log('Payment link withheld. Do not pay until evidence is reviewed.');
 }
 await status();
 while(true){const command=(await terminal.question('ltc-pilot> ')).trim();if(command==='stop')break;if(command==='status')await status();else console.log('Use status or stop. Do not pay again.');}
}catch(error){console.error('LTC pilot stopped safely; no automatic retry: '+(error.code?.startsWith('coinremitter_')?error.code:'pilot_cancelled_or_failed'));process.exitCode=1;}
finally{terminal?.close();}
