import fs from 'node:fs/promises';
import path from 'node:path';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {requireValue} from '../backend/coinremitter/values.js';
import {observeUnpaidInvoice} from './coinremitter-unpaid-observation.mjs';

const [coin] = process.argv.slice(2);
requireValue(['BTC','DOGE','LTC','BNB'].includes(coin), 'asset');
requireValue(process.versions.node.startsWith('24.'), 'node_version');
const directory = path.join(process.env.LOCALAPPDATA, 'PvPWorldOnline', 'CoinremitterLiveQualification', 'InvoiceObservation');
// Parent/ACL is established by the private PowerShell wrapper.
const stat = await fs.lstat(directory);requireValue(stat.isDirectory() && !stat.isSymbolicLink(), 'private_path');
const filename = path.join(directory, coin + '.json');
async function read() {
  try {const stat = await fs.lstat(filename);requireValue(!stat.isSymbolicLink() && stat.size < 32768, 'private_path');
    return JSON.parse(await fs.readFile(filename, 'utf8'));}
  catch (error) {if (error.code === 'ENOENT') return null;throw error;}
}
async function durableWrite(file, record, flags) {
  const handle = await fs.open(file, flags, 0o600);
  try {await handle.writeFile(JSON.stringify(record));await handle.sync();} finally {await handle.close();}
}
const storage = {read, reserve: record => durableWrite(filename, record, 'wx'),
  async replace(record) {
    const current = await read();requireValue(current?.id === record.id, 'observation_owner');
    const temporary = filename + '.' + crypto.randomUUID() + '.tmp';
    try {await durableWrite(temporary, record, 'wx');await fs.rename(temporary, filename);}
    finally {await fs.unlink(temporary).catch(error => {if (error.code !== 'ENOENT') throw error;});}
  }};
try {
  const adapter = new CoinremitterAdapter({enabled: true, settlement: false,
    key: process.env.COINREMITTER_LIVE_PROBE_KEY, password: process.env.COINREMITTER_LIVE_PROBE_PASSWORD});
  const result = await observeUnpaidInvoice({coin, walletId: process.env.COINREMITTER_OBSERVE_WALLET,
    walletHash: process.env.COINREMITTER_OBSERVE_WALLET_HASH, adapter, storage});
  console.log(JSON.stringify(result));
} catch (error) {
  console.error('Unpaid observation stopped; no automatic retry: ' +
    (error.code?.startsWith('coinremitter_') ? error.code : 'observation_failed'));
  process.exitCode = 1;
}
