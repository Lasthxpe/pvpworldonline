import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import {walletProbe} from './coinremitter-wallet-probe.mjs';
import {ExistingInvoiceReader} from './coinremitter-existing-observation.mjs';
import {digest, requireValue} from '../backend/coinremitter/values.js';
import {ExistingInvoiceShadow} from './coinremitter-existing-shadow.mjs';

if (!process.versions.node.startsWith('24.')) throw Error('Node 24 required');
const root = path.resolve(import.meta.dirname, '..');
const source = path.resolve(process.argv[2]);
const relative = path.relative(root, source).replaceAll('\\', '/');
requireValue(/^reports\/coinremitter-test-[a-f0-9]{32}$/.test(relative), 'evidence_scope');
const run = JSON.parse(await fs.readFile(path.join(source, 'run.json'), 'utf8'));
requireValue(run.mocked === false && run.testFulfillment === false, 'evidence_scope');
const events = (await fs.readFile(path.join(source, 'observations.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
const creates = events.filter(event => event.operation === '/invoice/create');
requireValue(creates.length === 1, 'invoice_count');
const original = creates[0].response;
const cents = run.invoiceCents ?? 100;
requireValue(cents === 100 || cents === 200, 'observation_amount');
const proof = {invoiceHash: original.invoiceHash, walletHash: original.walletHash, cents};
const wallet = await walletProbe({...process.env, COINREMITTER_TCN_DISCOVERY_INVOICE: ''});
requireValue(digest(wallet.walletId) === proof.walletHash, 'wallet_mismatch');
const reader = new ExistingInvoiceReader({key: process.env.COINREMITTER_TCN_API_KEY,
  password: process.env.COINREMITTER_TCN_API_PASSWORD}, wallet, proof,
  {shadow: process.env.COINREMITTER_TCN_READONLY_SHADOW === '1' ? new ExistingInvoiceShadow(original) : undefined});
const invoice = process.env.COINREMITTER_TCN_EXISTING_INVOICE;
const file = process.env.COINREMITTER_TCN_OPERATOR_STATUS;
requireValue(/^reports\/tcn-connect-[a-f0-9]{32}\/progress\.json$/.test(path.relative(root, path.resolve(file)).replaceAll('\\', '/')), 'evidence_scope');
const observations = path.join(path.dirname(file), 'readonly-observations.jsonl');
let last = '';
async function check() {
  const result = await reader.read(invoice);
  await fs.appendFile(observations, JSON.stringify({at: new Date().toISOString(),
    operation: 'authenticated_existing_invoice_get', ...result, url: undefined}) + '\n', {mode: 0o600});
  const data = result.observation;
  const status = {phase: 'existing_invoice_observed', observationOnly: true, creditsEnabled: false,
    invoiceCents: cents, providerStatus: data.status, providerUSD: data.usd_amount,
    TCNExpected: result.due, TCNReceived: data.paid_amount.TCN, merchantVerified: result.merchantVerified,
    qualification: result.qualification, shadow: result.shadow};
  await fs.writeFile(file, JSON.stringify(status), {mode: 0o600});
  const text = JSON.stringify(status);
  if (text !== last) {console.log(text); last = text;}
  return result;
}
try {
  const result = await check();
  if (result.observation.status !== 'Paid') console.log('\nPRIVATE EXISTING TCN INVOICE:\n' + result.url + '\n');
  console.log('This is the original invoice, matched against its saved fingerprint. No invoice was created.');
  console.log(result.merchantAvailable ? 'Merchant field is present; settlement remains disabled.' :
    'Merchant ID is absent/unqualified in this response. Identity qualification remains incomplete; observation only.');
  console.log('Read-only qualification. Do not pay again. Type status to check; stop to finish.');
  const terminal = readline.createInterface({input: process.stdin, output: process.stdout});
  try {
    for (;;) {
      const command = (await terminal.question('observe> ')).trim();
      if (command === 'stop') break;
      if (command !== 'status') {console.log('Commands: status, stop. Creation and credits are unavailable.'); continue;}
      try {last = ''; await check();} catch (error) {
        console.log('Read-only check refused: ' + (error.code?.startsWith('coinremitter_') ? error.code : 'observation_failed'));
      }
    }
  } finally {terminal.close();}
} catch (error) {
  console.error('Existing-invoice observation refused: ' + (error.code?.startsWith('coinremitter_') ? error.code : 'observation_failed'));
  process.exitCode = 1;
}
