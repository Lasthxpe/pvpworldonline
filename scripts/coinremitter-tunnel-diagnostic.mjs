import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline/promises';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {callbackGateway, stableTunnelToken, tunnelEnvironment, temporaryProbe} from './coinremitter-webhook-tunnel.mjs';

// Transport only: no Engine, persistence, provider adapter, API wallet credentials or invoices.
const expectedId = '253164f4-63e3-4a75-819a-0b78d11676f1';
const token = stableTunnelToken(process.env.COINREMITTER_TCN_TUNNEL_TOKEN, expectedId);
const executable = process.argv[2]; if (!path.isAbsolute(executable ?? '')) throw Error('Absolute connector path required');
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'reports', 'tcn-tunnel-diagnostic-' + randomBytes(16).toString('hex'));
await fs.mkdir(out, {mode: 0o700});
let writes = Promise.resolve(), count = 0, gateway, child, terminal, closed = false, timer;
let registered = 0, configurationObserved = false;
function record(event) {
  if (++count > 500) {void close(); return;}
  writes = writes.then(() => fs.appendFile(path.join(out, 'events.jsonl'), JSON.stringify({at: Date.now(), ...event}) + '\n', {mode: 0o600}));
  writes.catch(() => void close());
}
async function close() {
  if (closed) return; closed = true; clearTimeout(timer); terminal?.close();
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    await new Promise(resolve => {const limit = setTimeout(resolve, 3000); child.once('exit', () => {clearTimeout(limit); resolve();}); child.kill();});
  }
  await gateway?.close(); await writes;
}
const backend = http.createServer((request, response) => {request.resume(); response.writeHead(404); response.end();});
async function probe() {
  try {
    const response = await temporaryProbe('https://payments-test.pvpworld.online/orders', {allowStable: true}, record);
    await response.body?.cancel();
    const status = {phase: 'transport_diagnostic', httpStatus: response.status,
      cloudflareErrorCode: response.cloudflareErrorCode ?? null,
      gatewayMatched: response.headers.get('x-pvp-tcn-gateway') === gateway.marker,
      registeredConnections: registered, configurationObserved, providerCalls: 0, invoicesCreated: 0};
    record(status); console.log(JSON.stringify(status)); return status.httpStatus === 404 && status.gatewayMatched;
  } catch (error) {
    const code = error.code ?? error.cause?.code;
    const safe = typeof code === 'string' && /^[A-Z_0-9a-z]{1,80}$/.test(code) ? code : 'transport_failed';
    record({phase: 'transport_diagnostic', error: safe, providerCalls: 0}); console.log('Transport probe: ' + safe); return false;
  }
}
try {
  await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
  gateway = await callbackGateway(backend.address().port, record, {validationProbe: true, listenPort: 18491});
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-tcn-diagnostic-'));
  const config = path.join(home, 'config.yml'); await fs.writeFile(config, '{}\n', {mode: 0o600});
  child = spawn(executable, ['tunnel', '--config', config, '--no-autoupdate', '--protocol', 'http2', 'run'],
    {env: {...tunnelEnvironment(process.env, home), TUNNEL_TOKEN: token}, cwd: home,
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
  let tail = '';
  function connectorData(bytes) {
    tail = (tail + bytes.toString()).slice(-16384);
    const lines = tail.split(/\r?\n/); tail = lines.pop();
    for (const line of lines) {
      if (line.includes('Registered tunnel connection')) {registered++; record({phase: 'connector_registered', registered});}
      if (line.includes('Updated to new configuration')) {configurationObserved = true; record({phase: 'connector_configuration_received'});}
      if (/\bERR\b/.test(line)) record({phase: 'connector_error',
        connectionRefused: /connection refused/i.test(line), authenticationRejected: /unauthorized|authentication|invalid token/i.test(line)});
    }
  }
  child.stdout.on('data', connectorData); child.stderr.on('data', connectorData);
  child.once('error', () => {record({phase: 'connector_launch_failed'}); void close();});
  child.once('exit', code => {record({phase: 'connector_exit', code});});
  console.log('TEST tunnel diagnostic only. No wallet credentials, provider calls, invoices or credits.');
  console.log('The test connector stays up for inspection. Commands: status, stop. Auto-stop after 10 minutes.');
  timer = setTimeout(() => void close(), 600000);
  for (let attempt = 0; attempt < 12 && !closed; attempt++) {
    if (await probe()) {console.log('Public gateway verified. No invoice created.'); break;}
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  if (!closed) {
    console.log('Check the TEST tunnel dashboard now. Keep tokens out of screenshots.');
    terminal = readline.createInterface({input: process.stdin, output: process.stdout});
    while (!closed) {
      const command = (await terminal.question('tunnel-diagnostic> ')).trim();
      if (command === 'stop') break;
      if (command === 'status') await probe(); else console.log('Commands: status, stop.');
    }
  }
} finally {
  await close(); await new Promise(resolve => {backend.close(resolve); backend.closeAllConnections();});
}
