import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {spawn as spawnProcess} from 'node:child_process';
import {callbackGateway, tunnelEnvironment, startWebhookTunnel, temporaryProbe, stableTunnelToken, cloudflareErrorCode} from '../../scripts/coinremitter-webhook-tunnel.mjs';

async function target() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    calls.push({url: req.url, headers: req.headers, body: Buffer.concat(chunks)});
    res.writeHead(200); res.end('{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {port: server.address().port, calls, close: () => new Promise(resolve => {server.close(resolve); server.closeAllConnections();})};
}

test('gateway exposes only exact POST /ipn, preserves multipart bytes and strips operator credentials', async () => {
  const backend = await target(), evidence = [], gateway = await callbackGateway(backend.port, event => evidence.push(event));
  const base = `http://127.0.0.1:${gateway.port}`;
  try {
    for (const route of ['/orders', '/checkout', '/check', '/stop', '/ipn?x=1', '/ipn/']) {
      assert.equal((await fetch(base + route, {method: 'POST', body: 'x'})).status, 404);
    }
    assert.equal((await fetch(base + '/ipn')).status, 404); assert.equal(backend.calls.length, 0);
    const form = new FormData(); form.set('id', 'synthetic'); form.set('invoice_id', 'synthetic_invoice');
    const request = new Request(base + '/ipn', {method: 'POST', body: form});
    const raw = Buffer.from(await request.arrayBuffer());
    const reply = await fetch(base + '/ipn', {method: 'POST', body: raw,
      headers: {'content-type': request.headers.get('content-type'), authorization: 'Bearer NEVER_FORWARD', cookie: 'NEVER_FORWARD'}});
    assert.equal(reply.status, 200); assert.equal(reply.headers.get('x-pvp-tcn-gateway'), gateway.marker);
    assert.equal(backend.calls.length, 1); assert.deepEqual(backend.calls[0].body, raw);
    assert.equal(backend.calls[0].headers.authorization, undefined); assert.equal(backend.calls[0].headers.cookie, undefined);
    assert.equal(backend.calls[0].headers['x-forwarded-for'], 'callback-gateway');
    assert.equal((await fetch(base + '/ipn', {method: 'POST', body: 'x'.repeat(32769)})).status, 413);
    assert.equal(backend.calls.length, 1); assert.equal(evidence.length, 2);
  } finally {await gateway.close(); await backend.close();}
});

test('tunnel child environment excludes provider secrets, tunnel tokens and ambient configuration', () => {
  const env = tunnelEnvironment({PATH: 'safe', SystemRoot: 'safe', COINREMITTER_TCN_API_KEY: 'secret',
    TUNNEL_TOKEN: 'secret', TUNNEL_CONFIG: 'production', NODE_OPTIONS: 'unsafe', HOME: 'private'}, '/isolated');
  assert.deepEqual(env, {PATH: 'safe', SystemRoot: 'safe', HOME: '/isolated', USERPROFILE: '/isolated'});
});

test('Cloudflare diagnostic extracts only unambiguous known error codes without retaining response bodies', async () => {
  assert.equal(cloudflareErrorCode('<h1>Error <span>1033</span></h1> private-address'), '1033');
  assert.equal(cloudflareErrorCode('error code: 1016'), '1016');
  assert.equal(cloudflareErrorCode('Error 1033 and Error 1016'), null);
  assert.equal(cloudflareErrorCode('other error 1000'), null);
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('<h1>Error 1033</h1> NEVER_REPORT_BODY', {status: 530});
  try {
    const result = await temporaryProbe('https://payments-test.pvpworld.online/orders', {allowStable: true});
    assert.equal(result.status, 530); assert.equal(result.cloudflareErrorCode, '1033');
    assert.equal(JSON.stringify(result).includes('NEVER_REPORT_BODY'), false);
  } finally {globalThis.fetch = original;}
});

test('pre-creation POST validation returns 200 without forwarding or treating a probe as payment', async () => {
  const backend = await target(), events = [];
  const gateway = await callbackGateway(backend.port, event => events.push(event), {validationProbe: true});
  const base = `http://127.0.0.1:${gateway.port}`;
  try {
    for (const value of ['', 'provider-url-check', '{"status":"Paid"}']) {
      assert.equal((await fetch(base + '/ipn', {method: 'POST', body: value})).status, 200);
    }
    assert.equal(backend.calls.length, 0);
    assert.equal((await fetch(base + '/checkout', {method: 'POST', body: ''})).status, 404);
    const probes = events.filter(row => row.operation === 'prebinding_transport_request');
    assert.equal(probes.length, 3); assert.ok(probes.every(row => row.forwarded === false));
    assert.equal(JSON.stringify(events).includes('provider-url-check'), false);
    assert.equal(JSON.stringify(events).includes('Paid'), false);
    gateway.activate();
    assert.equal((await fetch(base + '/ipn', {method: 'POST', body: 'actual-callback'})).status, 200);
    assert.equal(backend.calls.length, 1);
    assert.equal(events.filter(row => row.operation === 'prebinding_transport_request').length, 3);
  } finally {await gateway.close(); await backend.close();}
});

test('public DNS fallback is limited to temporary probe hosts and preserves TLS hostname verification', async () => {
  const originalFetch = globalThis.fetch, originalRequest = https.request; let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (url.startsWith('https://cloudflare-dns.com/dns-query?')) return new Response(JSON.stringify({Status: 0,
      Answer: [{type: 1, data: '192.0.2.1'}]}));
    throw Object.assign(Error('mock DNS'), {cause: {code: 'ENOTFOUND'}});
  };
  https.request = (url, options, callback) => {
    assert.equal(url.hostname, 'synthetic-test.trycloudflare.com');
    assert.equal(options.servername, url.hostname); assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.headers.authorization, undefined);
    options.lookup(url.hostname, {}, (error, address, family) => {
      assert.equal(error, null); assert.equal(address, '192.0.2.1'); assert.equal(family, 4);
    });
    const request = new EventEmitter(); request.end = () => {
      const response = new PassThrough(); response.statusCode = 404; response.headers = {'x-pvp-tcn-gateway': 'mock'};
      callback(response);
    }; return request;
  };
  try {
    assert.equal((await temporaryProbe('https://synthetic-test.trycloudflare.com/orders')).status, 404);
    assert.equal(calls, 2);
    for (const url of ['https://pvpworld.online/orders', 'http://synthetic-test.trycloudflare.com/orders',
      'https://synthetic-test.trycloudflare.com/orders?x=1', 'https://synthetic-test.trycloudflare.com/check']) {
      await assert.rejects(temporaryProbe(url));
    }
    assert.equal(calls, 2);
  } finally {globalThis.fetch = originalFetch; https.request = originalRequest;}
});

function fakeSpawner(record, {announce = true, announceConfig = true} = {}) {
  return (exe, args, options) => {
    record.push({exe, args, options});
    const child = new EventEmitter(); child.pid = 999999; child.exitCode = null; child.signalCode = null;
    child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => {child.signalCode = 'SIGTERM'; child.emit('exit', null); record.push({killed: true}); return true;};
    if (announce) setImmediate(() => child.stderr.write('https://synthetic-test.trycloudflare.com\nRegistered tunnel connection\n' +
      (announceConfig ? 'Updated to new configuration\n' : '')));
    return child;
  };
}

test('stable test tunnel pins its UUID, uses only its token in child environment, and retains gateway isolation', async () => {
  const expectedId = '11111111-2222-3333-4444-555555555555';
  const token = Buffer.from(JSON.stringify({a: 'synthetic-account', t: expectedId, s: 'synthetic-secret-'.repeat(4)})).toString('base64');
  assert.equal(stableTunnelToken(token, expectedId), token);
  assert.equal(stableTunnelToken(' \r\n' + token + '\r\n ', expectedId), token);
  assert.throws(() => stableTunnelToken(expectedId, expectedId), /test_tunnel_token/);
  assert.throws(() => stableTunnelToken('cloudflared.exe service install ' + token, expectedId), /test_tunnel_token/);
  assert.throws(() => stableTunnelToken(token.slice(0, 100) + '\n' + token.slice(100), expectedId), /test_tunnel_token/);
  assert.throws(() => stableTunnelToken(token, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'), /test_tunnel_identity/);
  assert.throws(() => stableTunnelToken('bad', expectedId), /test_tunnel_token/);
  const record = [], backend = await target();
  try {
    const tunnel = await startWebhookTunnel(backend.port, process.execPath, () => {}, {
      stable: true, stableToken: token, expectedTunnelId: expectedId, spawn: fakeSpawner(record), fetcher: async url => {
        assert.equal(url, 'https://payments-test.pvpworld.online/orders');
        return fetch('http://127.0.0.1:18491/orders');
      }});
    try {
      assert.equal(tunnel.notifyURL, 'https://payments-test.pvpworld.online/ipn');
      assert.equal(record[0].args.at(-1), 'run'); assert.equal(record[0].args.includes('--url'), false);
      assert.equal(record[0].args.includes('--token'), false); assert.equal(JSON.stringify(record[0].args).includes(token), false);
      assert.equal(record[0].options.env.TUNNEL_TOKEN, token);
      assert.equal(record[0].options.env.COINREMITTER_TCN_API_KEY, undefined);
      assert.equal((await fetch('http://127.0.0.1:18491/checkout', {method: 'POST'})).status, 404);
    } finally {await tunnel.close();}
    const blocker = http.createServer();
    await new Promise(resolve => blocker.listen(18491, '127.0.0.1', resolve));
    try {
      await assert.rejects(startWebhookTunnel(backend.port, process.execPath, () => {}, {
        stable: true, stableToken: token, expectedTunnelId: expectedId, spawn: fakeSpawner([])}), {code: 'EADDRINUSE'});
      assert.equal(blocker.listening, true);
    } finally {await new Promise(resolve => blocker.close(resolve));}
  } finally {await backend.close();}
});

test('stable startup waits for connector configuration, then bounded 1033 readiness never bypasses isolation', async () => {
  const id = '11111111-2222-3333-4444-555555555555';
  const token = Buffer.from(JSON.stringify({a: 'synthetic', t: id, s: 'synthetic-secret-'.repeat(4)})).toString('base64');
  const backend = await target();
  try {
    for (const failure of [null, 'missing_config', 'persistent_1033', '1016', 'unknown_530', 'wrong_marker']) {
      const record = [], events = []; let probes = 0;
      const operation = startWebhookTunnel(backend.port, process.execPath, row => events.push(row), {
        stable: true, stableToken: token, expectedTunnelId: id, timeoutMs: 1000,
        spawn: fakeSpawner(record, {announceConfig: failure !== 'missing_config'}), pause: async () => {},
        fetcher: async () => {
          probes++;
          assert.ok(events.some(row => row.operation === 'webhook_connector_state' && row.configurationObserved));
          if (failure === 'wrong_marker') return {status: 530, cloudflareErrorCode: '1033', headers: new Headers({'x-pvp-tcn-gateway': 'wrong'})};
          if (failure === '1016') return {status: 530, cloudflareErrorCode: '1016', headers: new Headers()};
          if (failure === 'unknown_530') return {status: 530, headers: new Headers()};
          if (failure === 'persistent_1033' || probes === 1) return {status: 530, cloudflareErrorCode: '1033', headers: new Headers()};
          return fetch('http://127.0.0.1:18491/orders');
        }});
      if (failure) {
        await assert.rejects(operation);
        assert.equal(probes, failure === 'missing_config' ? 0 : failure === 'persistent_1033' ? 10 : 1);
      } else {
        const tunnel = await operation; assert.equal(probes, 2); await tunnel.close();
      }
      assert.equal(record.filter(row => row.killed).length, 1);
    }
  } finally {await backend.close();}
});

test('early token CLI validates locally and never prints the token on success or failure', async () => {
  const id = '11111111-2222-3333-4444-555555555555';
  const token = Buffer.from(JSON.stringify({a: 'synthetic-account', t: id, s: 'synthetic-secret-'.repeat(4)})).toString('base64');
  for (const [value, code] of [[token, 0], [id, 1], ['cloudflared.exe service install ' + token, 1]]) {
    const child = spawnProcess(process.execPath, ['scripts/coinremitter-validate-test-token.mjs'], {
      env: {...process.env, COINREMITTER_TCN_TUNNEL_TOKEN: value, COINREMITTER_TCN_EXPECTED_TUNNEL_ID: id},
      stdio: ['ignore', 'pipe', 'pipe']});
    let output = ''; child.stdout.on('data', bytes => {output += bytes;}); child.stderr.on('data', bytes => {output += bytes;});
    assert.equal(await new Promise(resolve => child.once('exit', resolve)), code);
    assert.equal(output.includes(token), false); assert.equal(output.includes(id), false);
    assert.match(output, code === 0 ? /verified locally/ : /Nothing was started/);
  }
});

test('only the authorized stable hostname is accepted and only with its explicit probe flag', async () => {
  const original = globalThis.fetch; globalThis.fetch = async () => new Response('', {status: 404});
  try {
    await assert.rejects(temporaryProbe('https://payments-test.pvpworld.online/orders'));
    assert.equal((await temporaryProbe('https://payments-test.pvpworld.online/orders', {allowStable: true})).status, 404);
    for (const host of ['pvpworld.online', 'www.pvpworld.online', 'admin.pvpworld.online', 'payments-test.pvpworld.online.evil.invalid']) {
      await assert.rejects(temporaryProbe(`https://${host}/orders`, {allowStable: true}));
    }
  } finally {globalThis.fetch = original;}
});

test('tunnel uses explicit private config and callback-only gateway; shutdown kills only its child', async () => {
  const record = [], events = [];
  const backend = await target();
  const tunnel = await startWebhookTunnel(backend.port, process.execPath, event => events.push(event), {
    spawn: fakeSpawner(record), fetcher: async url => {
      assert.equal(url, 'https://synthetic-test.trycloudflare.com/orders');
      const args = record[0].args, local = args[args.indexOf('--url') + 1];
      return fetch(local + '/orders');
    }});
  try {
    assert.equal(tunnel.notifyURL, 'https://synthetic-test.trycloudflare.com/ipn');
    assert.ok(record[0].args.includes('--no-autoupdate')); assert.ok(record[0].args.includes('--config'));
    assert.equal(record[0].args.includes('run'), false); assert.equal(record[0].args.includes('--token'), false);
    assert.equal(events.find(row => row.operation === 'webhook_tunnel_ready').publicOperatorStatus, 404);
  } finally {await tunnel.close(); await tunnel.close(); await backend.close();}
  assert.equal(record.filter(row => row.killed).length, 1);
});

test('timeout and mismatched public gateway fail closed and clean the temporary child', async () => {
  const backend = await target();
  try {
    for (const timeout of [true, false]) {
      const record = [];
      await assert.rejects(startWebhookTunnel(backend.port, process.execPath, () => {}, {
        spawn: fakeSpawner(record, {announce: !timeout}), timeoutMs: timeout ? 20 : 1000,
        fetcher: async () => new Response('', {status: 404})}));
      assert.equal(record.filter(row => row.killed).length, 1);
    }
  } finally {await backend.close();}
});

test('DNS registration wait is bounded and never accepts an unverified gateway', async () => {
  const backend = await target(), record = [], events = []; let attempts = 0;
  try {
    const tunnel = await startWebhookTunnel(backend.port, process.execPath, event => events.push(event), {
      spawn: fakeSpawner(record), pause: async () => {}, fetcher: async () => {
        attempts++;
        if (attempts < 3) throw Object.assign(Error('synthetic DNS'), {cause: {code: 'ENOTFOUND'}});
        const args = record[0].args; return fetch(args[args.indexOf('--url') + 1] + '/orders');
      }});
    await tunnel.close(); assert.equal(attempts, 3);
    assert.equal(events.filter(event => event.operation === 'webhook_dns_not_ready').length, 2);
    attempts = 0;
    await assert.rejects(startWebhookTunnel(backend.port, process.execPath, () => {}, {
      spawn: fakeSpawner([]), pause: async () => {}, fetcher: async () => {
        attempts++; throw Object.assign(Error('synthetic DNS'), {code: 'ENOTFOUND'});
      }}));
    assert.equal(attempts, 10);
  } finally {await backend.close();}
});

test('unmarked edge 5xx waits are bounded; operator exposure, forbidden access and wrong identity fail closed', async () => {
  const backend = await target();
  try {
    const record = [], events = []; let attempts = 0;
    const tunnel = await startWebhookTunnel(backend.port, process.execPath, row => events.push(row), {
      spawn: fakeSpawner(record), pause: async () => {}, fetcher: async () => {
        if (++attempts <= 3) return new Response('', {status: [502, 503, 504][attempts - 1]});
        const args = record[0].args; return fetch(args[args.indexOf('--url') + 1] + '/orders');
      }});
    await tunnel.close(); assert.equal(attempts, 4);
    assert.equal(events.filter(row => row.operation === 'webhook_edge_not_ready').length, 3);
    for (const status of [200, 403, 404, 502]) {
      let count = 0;
      await assert.rejects(startWebhookTunnel(backend.port, process.execPath, () => {}, {
        spawn: fakeSpawner([]), pause: async () => {}, fetcher: async () => {
          count++; return new Response('', {status,
            headers: status === 502 ? {'x-pvp-tcn-gateway': 'wrong-marker'} : {}});
        }}));
      assert.equal(count, 1);
    }
    let count = 0;
    await assert.rejects(startWebhookTunnel(backend.port, process.execPath, () => {}, {
      spawn: fakeSpawner([]), pause: async () => {}, fetcher: async () => {
        count++; return new Response('', {status: 502});
      }}));
    assert.equal(count, 10);
  } finally {await backend.close();}
});
