import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import readline from 'node:readline/promises';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {Engine} from '../engine.js';
import {Runtime} from '../backend/runtime.js';
import {PostgresStore} from '../backend/store.js';
import {configuration} from '../backend/coinremitter/config.js';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {CoinremitterExperiment} from '../backend/coinremitter/service.js';
import {handler} from '../backend/coinremitter/http.js';
import {mockConfig, mockAdapter} from './coinremitter-mock.mjs';
import {compare, dollars} from '../backend/coinremitter/values.js';
import {connectObservation} from './coinremitter-connect-bootstrap.mjs';
import {ExistingInvoiceReader, observationView} from './coinremitter-existing-observation.mjs';
import {startWebhookTunnel} from './coinremitter-webhook-tunnel.mjs';
import {observationStatus, pollObservation} from './coinremitter-operator-state.mjs';
import {WALLET_PROFILE} from '../backend/coinremitter/wallet-profile.js';
import {walletProfileMock} from './coinremitter-wallet-mock.mjs';

// Explicit TCN command only; never loads .env, the production game, providers
// other than Coinremitter, a world snapshot, Cloudflare, or a simulation timer.
const root = path.resolve(import.meta.dirname, '..');
if (!process.versions.node.startsWith('24.')) throw Error('Use Node.js 24 to match production');
const mocked = process.argv.includes('--mock');
const oneDollar = process.argv.includes('--one-dollar-observation');
const walletFulfillment = process.argv.includes('--wallet-profile-fulfillment');
if (walletFulfillment && (oneDollar || process.env.COINREMITTER_TCN_WEBHOOK_TEST === '1')) throw Error('Separate wallet-profile test required');
if (walletFulfillment && !mocked && !process.argv.includes('--authorize-one-tcn-invoice')) throw Error('Explicit one-invoice TCN authorization required');
const scenario = process.env.COINREMITTER_TCN_SCENARIO ?? 'exact';
const invoiceCents = process.env.COINREMITTER_TCN_INVOICE_CENTS ?? '100';
if (!['100', '200'].includes(invoiceCents)) throw Error('Invalid observation invoice amount');
const requestedUSD = dollars(Number(invoiceCents));
const webhook = process.env.COINREMITTER_TCN_WEBHOOK_TEST === '1';
if (webhook && (!oneDollar || mocked)) throw Error('Webhook test requires explicit private observation mode');
if (!['exact', 'underpayment', 'overpayment'].includes(scenario) || (!oneDollar && scenario !== 'exact')) {
  throw Error('Invalid observation scenario');
}
const discoverMerchant = oneDollar && process.env.COINREMITTER_TCN_DISCOVER_MERCHANT === '1';
let config = mocked ? {...mockConfig, merchant: discoverMerchant ? null : mockConfig.merchant} : configuration(process.env, {discoverMerchant: discoverMerchant || walletFulfillment});
if (walletFulfillment) config = Object.freeze({...config, merchant: null, compatibilityProfile: WALLET_PROFILE, testFulfillment: true});
if (oneDollar && config.testFulfillment) throw Error('One-dollar connection must be observation-only');
if (!config.enabled || !config.settlement) throw Error('Explicit TCN-only controls and credentials required');
if (!process.argv[2] || !path.isAbsolute(process.argv[2])) throw Error('Absolute PostgreSQL 17 tool module required');
const {default: EmbeddedPostgres} = await import(pathToFileURL(process.argv[2]).href);
const world = 'coinremitter-test-' + randomBytes(16).toString('hex');
const out = path.join(root, 'reports', world);
await fs.mkdir(out, {recursive: false, mode: 0o700});
await fs.writeFile(path.join(out, 'run.json'), JSON.stringify({mocked, realMoneyFulfillment: false,
  startedAt: new Date().toISOString(), testFulfillment: config.testFulfillment, walletFulfillment, scenario, invoiceCents: Number(invoiceCents)}), {mode: 0o600});
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-tcn-lab-'));
const listener = net.createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const dbPort = listener.address().port; await new Promise(resolve => listener.close(resolve));
const password = randomBytes(24).toString('hex');
const pg = new EmbeddedPostgres({databaseDir: path.join(temporary, 'postgres'), port: dbPort,
  user: 'postgres', password, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'shared_buffers=64MB'], onLog() {}, onError() {}});
const token = randomBytes(32).toString('hex');
const router = {nearest: point => ({point})};
let store, runtime, service, server, timer, terminal, closing = false, evidenceWrites = Promise.resolve();
let evidenceCount = 0, callbackHints = 0;
let operatorOrder, operatorReader, operatorWork, webhookTunnel, lastStatus = '';
async function checkOperator() {
  if (!operatorReader) return service.check(operatorOrder);
  if (operatorWork) throw Object.assign(Error('Observation busy'), {code: 'coinremitter_busy'});
  operatorWork = (async () => {
    const order = runtime.game.state.paymentOrders[operatorOrder];
    const result = await operatorReader.read(order.invoice);
    return runtime.run(game => {
      game.state.paymentOrders[operatorOrder].observation = observationView(result);
    }, {reason: 'payment.coinremitter.test.readonly_observation'});
  })();
  try {return await operatorWork;} finally {operatorWork = null;}
}
function progress(phase) {
  const file = process.env.COINREMITTER_TCN_OPERATOR_STATUS;
  if (!file) return Promise.resolve();
  const relative = path.relative(root, path.resolve(file)).replaceAll('\\', '/');
  if (!/^reports\/tcn-connect-[a-f0-9]{32}\/progress\.json$/.test(relative)) throw Error('Invalid operator status path');
  return fs.writeFile(file, JSON.stringify({phase, observationOnly: true, creditsEnabled: false,
    invoiceCents: operatorOrder ? Number(invoiceCents) : null, utc: new Date().toISOString()}), {mode: 0o600});
}
function showPayment() {
  if (!operatorOrder) return;
  if (walletFulfillment) {showWalletPayment(); return;}
  let status;
  try {status = observationStatus(runtime.game.state.paymentOrders[operatorOrder],
    runtime.game.state.players['tcn-synthetic'], {requestedUSD, webhook, callbackHints});}
  catch (error) {service.stop(); throw error;}
  const text = JSON.stringify(status);
  if (text !== lastStatus) { console.log(text); lastStatus = text; }
}
function showWalletPayment() {
  const order = runtime.game.state.paymentOrders[operatorOrder];
  const status = {scope: 'isolated_tcn_synthetic_delivery', mocked,
    providerStatus: order.observation?.status ?? 'Awaiting verification',
    testDiamondCents: runtime.game.state.players['tcn-synthetic'].commerce.balanceCents,
    testCredited: !!order.testCreditedAt, reviews: Object.keys(order.reviews).length,
    issues: order.observation?.issues ?? [], realMoneyFulfillment: false};
  const text = JSON.stringify(status);
  if (text !== lastStatus) {console.log(text); lastStatus = text;}
}
function artifact(event) {
  if (event.operation === 'callback' && event.origin === 'untrusted_http') {
    callbackHints++;
    if (webhook) console.log('Untrusted invoice webhook received; authenticated polling determines payment status. Credits disabled.');
  }
  if (++evidenceCount > 2000) { service?.stop(); throw Error('Evidence budget exhausted'); }
  evidenceWrites = evidenceWrites.then(() => fs.appendFile(path.join(out, 'observations.jsonl'), JSON.stringify(event) + '\n', {mode: 0o600}));
  evidenceWrites.catch(() => service?.stop());
}
const adapter = mocked ? (walletFulfillment ? walletProfileMock(config, artifact) :
  mockAdapter(artifact, {observedShape: process.env.COINREMITTER_MOCK_OBSERVED_SHAPE === '1'})) : new CoinremitterAdapter(config, {observer: artifact});
async function close() {
  if (closing) return; closing = true; service?.stop(); clearInterval(timer); terminal?.close();
  await webhookTunnel?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await operatorWork?.catch(() => {});
  if (runtime) await runtime.drain();
  await store?.close(); await pg.stop(); await evidenceWrites;
}
process.once('SIGINT', () => void close()); process.once('SIGTERM', () => void close());
try {
  await pg.initialise(); await pg.start();
  const pool = new Pool({host: '127.0.0.1', port: dbPort, user: 'postgres', password, database: 'postgres'});
  const database = 'coinremitter_synthetic_' + randomBytes(8).toString('hex');
  try {
    const version = (await pool.query('SHOW server_version')).rows[0].server_version;
    if (!version.startsWith('17.')) throw Error('PostgreSQL 17 required');
    await pool.query('CREATE DATABASE ' + database);
  } finally { await pool.end(); }
  const options = {world, databaseURL: `postgresql://postgres:${password}@127.0.0.1:${dbPort}/${database}`};
  store = await new PostgresStore(options).open();
  const game = new Engine([], router);
  game.state.coinremitterExperiment = world; game.join('tcn-synthetic', 'TCN Synthetic');
  if (walletFulfillment) game.state.coinremitterCompatibilityProfile = WALLET_PROFILE;
  runtime = new Runtime(game, store); await runtime.run(() => {}, {reason: 'test.initialize'});
  service = new CoinremitterExperiment(runtime, config, adapter, Date.now, artifact);
  await service.wallet();
  // Fixed loopback binding, ephemeral HTTP port, no public listener.
  server = http.createServer(handler(service, {token, player: 'tcn-synthetic'}));
  server.requestTimeout = 15000; server.headersTimeout = 10000; server.maxConnections = 8;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  console.log((mocked ? 'MOCK ' : '') + 'TCN-only lab ready at http://127.0.0.1:' + server.address().port + '/ipn');
  console.log('Commands: create <USD cents> <unique request>, orders, check <order>, recover <order> <invoice>, replay <order> <status>, review <order> <case>, evidence, restart, stop');
  console.log('Only TCN: pay the hosted invoice manually. No withdrawal API is implemented.');
  if (walletFulfillment) {
    const created = await service.create('tcn-synthetic', 100, 'wallet-profile-one-invoice');
    operatorOrder = created.id;
    console.log('ISOLATED TCN ONLY: synthetic bonus credits, no live accounts or real purchase bonuses.');
    console.log('PRIVATE NEW TCN TEST INVOICE:\n' + created.url);
    console.log('Exactly one USD 1.00 invoice; 30-minute expiry. Use status, restart, health, orders, stop.');
    await checkOperator(); showPayment();
  }
  if (webhook) {
    await progress('starting_isolated_webhook_tunnel');
    webhookTunnel = await startWebhookTunnel(server.address().port, process.env.COINREMITTER_TCN_CLOUDFLARED,
      artifact, {onExit: () => {service?.stop();}, stable: process.env.COINREMITTER_TCN_STABLE_WEBHOOK === '1',
        stableToken: process.env.COINREMITTER_TCN_TUNNEL_TOKEN,
        expectedTunnelId: process.env.COINREMITTER_TCN_EXPECTED_TUNNEL_ID});
    config = Object.freeze({...config, notifyURL: webhookTunnel.notifyURL});
    console.log('Temporary HTTPS callback ready. Only POST /ipn is forwarded; operator routes are blocked.');
  }
  if (oneDollar) {
    await progress('creating_one_dollar_invoice');
    let created;
    const connected = await connectObservation(runtime, config, adapter, Number(invoiceCents));
    config = connected.config; service = new CoinremitterExperiment(runtime, config, adapter, Date.now, artifact);
    created = connected.order;
    if (connected.readOnlyProof) operatorReader = new ExistingInvoiceReader(config,
      {walletId: config.wallet}, connected.readOnlyProof, {adapter});
    operatorOrder = created.id;
    webhookTunnel?.activate();
    await checkOperator();
    const observed = runtime.game.state.paymentOrders[operatorOrder].observation;
    const usdVerified = observed && compare(observed.money.usd, requestedUSD) === 0 && !observed.issues.includes('fiat_currency');
    console.log('\nPRIVATE HOSTED TCN INVOICE (keep this URL out of chat/reports):\n' + created.url + '\n');
    console.log(usdVerified ? `USD ${requestedUSD} verified by authenticated Get Invoice. Pay ONLY with TCN test funds.` :
      'Invoice created, but USD denomination needs review. Inspect the hosted page; do not pay yet.');
    console.log('Type status to check this invoice. Type stop when finished. Credits remain disabled.');
    console.log('Requested expiry: 24 hours. Merchant identity remains unverified if omitted by the provider.');
    if (scenario === 'underpayment') {
      console.log('UNDERPAYMENT TEST: send LESS than TCNExpected once. For 2 TCN due, pay 1 TCN. Do not top up.');
    } else if (scenario === 'overpayment') {
      console.log('OVERPAYMENT TEST: send MORE than TCNExpected once (if due is 1 TCN, use 1.5 TCN). No refunds or extra diamonds.');
    }
    if (scenario !== 'exact') {
      console.log('If the TCN payment page has no editable amount, DO NOT press an exact-payment button. Report that limitation.');
      console.log('Use TCN test funds only. Do not use a withdrawal API or real cryptocurrency.');
    }
    showPayment();
    await progress(usdVerified ? 'awaiting_tcn_payment' : 'invoice_requires_observation');
  }
  timer = setInterval(() => void pollObservation({
    busy: () => service.active || operatorWork || closing,
    check: () => operatorReader ? checkOperator() : service.reconcile(), show: showPayment, artifact}), 15000);
  terminal = readline.createInterface({input: process.stdin, output: process.stdout});
  while (!closing) {
    const [command, first, second] = (await terminal.question('tcn> ')).trim().split(/\s+/);
    try {
      if (command === 'stop') break;
      if (command === 'health') {console.log(JSON.stringify(await service.health())); continue;}
      if (command === 'status' && operatorOrder) {
        await checkOperator(); lastStatus = ''; showPayment(); continue;
      }
      if (command === 'create' && (oneDollar || walletFulfillment)) { console.log('One invoice already created. Use status.'); continue; }
      if (command === 'orders') console.log(JSON.stringify(service.status('tcn-synthetic')));
      else if (command === 'create') console.log(JSON.stringify(await service.create('tcn-synthetic', Number(first), second)));
      else if (command === 'check') console.log(JSON.stringify(await service.check(first)));
      else if (command === 'recover') console.log(JSON.stringify(await service.check(first, second)));
      else if (command === 'replay') {
        const order = runtime.game.state.paymentOrders[first];
        if (!order?.invoice) throw Error('Bound test invoice required');
        console.log(JSON.stringify(await service.notification({id: order.providerId, invoice_id: order.invoice,
          status: second}, {source: 'synthetic_replay'})));
      } else if (command === 'review') {
        console.log(JSON.stringify(await service.acknowledgeReview(first, second, crypto.randomUUID())));
      }
      else if (command === 'evidence') {
        console.log(JSON.stringify(Object.values(runtime.game.state.paymentOrders).filter(row => row.recordType === 'coinremitterOrder')
          .map(row => ({order: row.id, status: row.status, observation: row.observation, reviews: row.reviews}))));
      } else if (command === 'restart') {
        if (service.active || service.notificationActive || operatorWork) throw Error('Wait for the current check to finish');
        service.stop(); await runtime.drain(); await store.close();
        store = await new PostgresStore(options).open(); const state = await store.load();
        runtime = new Runtime(new Engine([], router, state), store);
        service = new CoinremitterExperiment(runtime, config, adapter, Date.now, artifact);
        server.removeAllListeners('request'); server.on('request', handler(service, {token, player: 'tcn-synthetic'}));
        console.log('Reopened the same isolated world; no invoice recreation.');
      } else console.log('Unknown command');
    } catch (error) {
      // Do not print provider bodies, request options, SQL errors or credentials.
      console.log('Operation refused: ' + (error.code?.startsWith('coinremitter_') ? error.code : 'lab_operation_failed'));
    }
  }
  artifact({operation: 'lab_finished', realMoneyFulfillment: false});
  if (oneDollar) await progress('observation_lab_stopped');
  for (const order of Object.values(runtime.game.state.paymentOrders).filter(row => row.recordType === 'coinremitterOrder')) {
    artifact({operation: 'order_summary', cents: order.cents, status: order.status,
      testCredited: !!order.testCreditedAt});
  }
} finally { await close(); }
