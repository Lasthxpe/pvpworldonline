import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomBytes, createHash} from 'node:crypto';
import {requireValue} from '../backend/coinremitter/values.js';

export function cloudflareErrorCode(text) {
  const plain = text.slice(0, 16384).replace(/<[^>]*>/g, ' ');
  const codes = [...plain.matchAll(/\berror\s*(?:code\s*)?:?\s*(1016|1033)\b/gi)].map(match => match[1]);
  const unique = [...new Set(codes)]; return unique.length === 1 ? unique[0] : null;
}

async function summarize530(response) {
  if (response.status !== 530) return response;
  const reader = response.body?.getReader(); let size = 0; const chunks = [];
  try {
    if (reader) for (;;) {
      const {done, value} = await reader.read(); if (done) break;
      const remaining = 16384 - size; chunks.push(Buffer.from(value.subarray(0, remaining)));
      size += Math.min(remaining, value.length); if (size >= 16384) break;
    }
    return {status: response.status, headers: response.headers,
      cloudflareErrorCode: cloudflareErrorCode(Buffer.concat(chunks).toString('utf8'))};
  } finally {await reader?.cancel().catch(() => {}); reader?.releaseLock();}
}

// Public transport probe only; never used for provider requests or credentials.
// TLS remains bound to the original temporary hostname on both resolution paths.
export async function temporaryProbe(url, options = {}, observer = () => {}) {
  const target = new URL(url);
  const approvedStable = options.allowStable === true && target.hostname === 'payments-test.pvpworld.online';
  requireValue(target.protocol === 'https:' && (approvedStable || /^[a-z0-9-]+\.trycloudflare\.com$/.test(target.hostname)), 'probe_host');
  requireValue(!target.port && !target.username && !target.password && !target.search && !target.hash, 'probe_host');
  requireValue(['/orders', '/ipn', '/checkout'].includes(target.pathname), 'probe_path');
  const headers = {'user-agent': 'Mozilla/5.0 PvPWorld-TCN-Lab'};
  if (options.contentType) headers['content-type'] = options.contentType;
  const method = options.method ?? 'GET';
  requireValue(['GET', 'POST'].includes(method), 'probe_method');
  try {
    return await summarize530(await fetch(url, {method, headers, body: options.body, redirect: 'error', signal: AbortSignal.timeout(4000)}));
  } catch (error) {
    if (!['ENOTFOUND', 'EAI_AGAIN'].includes(error.cause?.code ?? error.code)) throw error;
    const dns = await fetch('https://cloudflare-dns.com/dns-query?type=A&name=' + target.hostname,
      {headers: {accept: 'application/dns-json'}, signal: AbortSignal.timeout(4000)});
    requireValue(dns.ok, 'probe_dns');
    const text = await dns.text(); requireValue(Buffer.byteLength(text) <= 16384, 'probe_dns');
    const answer = JSON.parse(text);
    const address = answer.Status === 0 && answer.Answer?.find(row => row.type === 1 && net.isIP(row.data) === 4)?.data;
    if (!address) throw error;
    observer({operation: 'webhook_probe_public_dns', at: Date.now(), tlsVerification: true});
    return new Promise((resolve, reject) => {
      const request = https.request(target, {method, headers, rejectUnauthorized: true,
        servername: target.hostname, autoSelectFamily: false, signal: AbortSignal.timeout(4000),
        lookup: (_host, flags, callback) => flags.all ? callback(null, [{address, family: 4}]) : callback(null, address, 4)},
      response => {
        const summary = {status: response.statusCode,
          headers: new Headers({'x-pvp-tcn-gateway': response.headers['x-pvp-tcn-gateway'] ?? ''})};
        if (summary.status !== 530) {resolve(summary); response.destroy(); return;}
        const chunks = []; let size = 0;
        const finish = () => {resolve({...summary, cloudflareErrorCode: cloudflareErrorCode(Buffer.concat(chunks).toString('utf8'))}); response.destroy();};
        response.once('error', reject); response.once('end', finish);
        response.on('data', chunk => {
          chunks.push(chunk.subarray(0, 16384 - size)); size += Math.min(16384 - size, chunk.length);
          if (size >= 16384) finish();
        });
      });
      request.once('error', reject); request.end(options.body);
    });
  }
}

// Callback-only gateway: no arbitrary target, operator route or header forwarding.
export async function callbackGateway(port, observer = () => {}, {validationProbe = false, listenPort = 0} = {}) {
  requireValue(Number.isInteger(port) && port > 0 && port <= 65535, 'gateway_target');
  requireValue(Number.isInteger(listenPort) && listenPort >= 0 && listenPort <= 65535, 'gateway_listener');
  let active = 0, count = 0, since = Date.now();
  const marker = randomBytes(16).toString('hex');
  const server = http.createServer(async (request, response) => {
    const reply = code => {response.writeHead(code, {'cache-control': 'no-store', 'x-pvp-tcn-gateway': marker}); response.end();};
    if (request.method !== 'POST' || request.url !== '/ipn') {request.resume(); return reply(404);}
    if (Date.now() - since >= 60000) {since = Date.now(); count = 0;}
    if (++count > 60 || active >= 2) {request.resume(); return reply(503);}
    active++;
    let bytes = 0, status = 502;
    try {
      const chunks = [];
      for await (const chunk of request) {
        bytes += chunk.length;
        requireValue(bytes <= 32768, 'request_size', 413); chunks.push(chunk);
      }
      if (validationProbe) {
        observer({operation: 'prebinding_transport_request', at: Date.now(), bytes,
          bodyHash: createHash('sha256').update(Buffer.concat(chunks)).digest('hex'),
          classification: 'untrusted_transport_only_not_payment', forwarded: false});
        status = 200; return reply(status);
      }
      const result = await fetch(`http://127.0.0.1:${port}/ipn`, {method: 'POST',
        headers: {'content-type': request.headers['content-type'] ?? '', 'x-forwarded-for': 'callback-gateway'},
        body: Buffer.concat(chunks), signal: AbortSignal.timeout(10000), redirect: 'error'});
      await result.body?.cancel(); status = result.status;
      reply(status);
    } catch (error) {
      status = error.code === 'coinremitter_request_size' ? 413 : 502;
      if (!response.destroyed) reply(status);
    } finally {
      active--;
      observer({operation: 'callback_gateway', at: Date.now(), status, bytes,
        multipart: (request.headers['content-type'] ?? '').startsWith('multipart/form-data;')});
    }
  });
  server.requestTimeout = 15000; server.headersTimeout = 10000; server.maxConnections = 8;
  await new Promise((resolve, reject) => {server.once('error', reject); server.listen(listenPort, '127.0.0.1', resolve);});
  return {port: server.address().port, marker, activate: () => {validationProbe = false;}, close: () => new Promise(resolve => {
    server.close(resolve); server.closeAllConnections();
  })};
}

export function tunnelEnvironment(env, home) {
  const clean = {};
  for (const name of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATH', 'Path', 'TEMP', 'TMP']) {
    if (env[name]) clean[name] = env[name];
  }
  return {...clean, HOME: home, USERPROFILE: home};
}

async function publicReady(url, marker, observer, options) {
  const fetcher = options.fetcher ?? ((url) => temporaryProbe(url, {allowStable: options.stable === true}, observer));
  const pause = options.pause ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  for (let attempt = 1; attempt <= 10; attempt++) {
    let check;
    try {
      check = await fetcher(url + '/orders', {headers: {'user-agent': 'Mozilla/5.0 PvPWorld-TCN-Lab'},
        redirect: 'error', signal: AbortSignal.timeout(4000)});
    } catch (error) {
      const code = error.cause?.code ?? error.code;
      if (!['ENOTFOUND', 'EAI_AGAIN'].includes(code)) throw error;
      observer({operation: 'webhook_dns_not_ready', at: Date.now(), attempt, code});
      if (attempt === 10) throw error;
      await pause(3000); continue;
    }
    await check.body?.cancel();
    observer({operation: 'webhook_readiness_probe', at: Date.now(), attempt, httpStatus: check.status,
      cloudflareErrorCode: check.cloudflareErrorCode ?? null,
      markerPresent: Boolean(check.headers.get('x-pvp-tcn-gateway')),
      markerMatched: check.headers.get('x-pvp-tcn-gateway') === marker});
    const connectorStarting = options.stable === true && check.status === 530 && check.cloudflareErrorCode === '1033';
    if (([502, 503, 504].includes(check.status) || connectorStarting) && !check.headers.get('x-pvp-tcn-gateway') && attempt < 10) {
      observer({operation: 'webhook_edge_not_ready', at: Date.now(), attempt, httpStatus: check.status,
        cloudflareErrorCode: check.cloudflareErrorCode ?? null});
      await pause(3000); continue;
    }
    requireValue(check.status === 404, 'public_operator_isolation');
    requireValue(check.headers.get('x-pvp-tcn-gateway') === marker, 'public_gateway_identity');
    return check.status;
  }
}

export function stableTunnelToken(token, expectedId) {
  requireValue(typeof expectedId === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(expectedId), 'test_tunnel_identity');
  if (typeof token === 'string') token = token.trim();
  requireValue(typeof token === 'string' && /^[a-zA-Z0-9+/_=-]{80,4096}$/.test(token), 'test_tunnel_token');
  let decoded;
  try {decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));} catch {requireValue(false, 'test_tunnel_token');}
  requireValue(decoded?.t === expectedId && typeof decoded.s === 'string' && decoded.s.length > 0, 'test_tunnel_identity');
  return token;
}

export async function startWebhookTunnel(port, executable, observer, options = {}) {
  requireValue(path.isAbsolute(executable ?? ''), 'tunnel_executable');
  const stable = options.stable === true;
  const token = stable ? stableTunnelToken(options.stableToken, options.expectedTunnelId) : null;
  const gateway = await callbackGateway(port, observer, {validationProbe: true, listenPort: stable ? 18491 : 0});
  let child, closed = false;
  const close = async () => {
    if (closed) return; closed = true;
    try {
      if (child?.pid && child.exitCode === null && child.signalCode === null) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Temporary tunnel cleanup not confirmed')), 3000);
          child.once('exit', () => {clearTimeout(timer); resolve();}); child.kill();
        });
      }
    } finally {await gateway.close();}
  };
  try {
    // Dedicated empty config/home prevent ambient named-tunnel configuration.
    // No wallet/ambient tunnel credentials; stable mode injects only its pinned test token.
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-tcn-webhook-'));
    const config = path.join(home, 'config.yml');
    await fs.writeFile(config, '{}\n', {mode: 0o600});
    const launch = options.spawn ?? spawn;
    const args = stable ? ['tunnel', '--config', config, '--no-autoupdate', '--protocol', 'http2', 'run'] :
      ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${gateway.port}`, '--protocol', 'http2'];
    const env = tunnelEnvironment(process.env, home);
    if (stable) env.TUNNEL_TOKEN = token;
    child = launch(executable, args,
      {env, cwd: home, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    const url = await new Promise((resolve, reject) => {
      let tail = '', address = stable ? 'https://payments-test.pvpworld.online' : undefined;
      let connected = false, configured = false, settled = false;
      const timer = setTimeout(() => finish(Object.assign(Error('Temporary webhook tunnel readiness timeout'), {code: 'tunnel_timeout'})), options.timeoutMs ?? 45000);
      function finish(error) {
        if (settled) return; settled = true; clearTimeout(timer);
        if (error) reject(error); else resolve(address);
      }
      function output(bytes) {
        tail = (tail + bytes.toString()).slice(-8192);
        address ??= /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/.exec(tail)?.[0];
        const previousConnected = connected, previousConfigured = configured;
        connected ||= tail.includes('Registered tunnel connection');
        configured ||= tail.includes('Updated to new configuration');
        if (connected !== previousConnected || configured !== previousConfigured) {
          observer({operation: 'webhook_connector_state', at: Date.now(), connected, configurationObserved: configured});
        }
        if (address && connected && (!stable || configured)) finish();
      }
      child.stdout.on('data', output); child.stderr.on('data', output);
      child.once('error', () => finish(Object.assign(Error('Temporary webhook tunnel launch failed'), {code: 'tunnel_spawn'})));
      child.once('exit', () => {finish(Object.assign(Error('Temporary webhook tunnel exited'), {code: 'tunnel_exit'})); options.onExit?.();});
    });
    const status = await publicReady(url, gateway.marker, observer, options);
    observer({operation: 'webhook_tunnel_ready', at: Date.now(), publicOperatorStatus: status,
      productionRoutingChanged: false});
    return {notifyURL: url + '/ipn', activate: gateway.activate, close};
  } catch (error) {await close(); throw error;}
}
