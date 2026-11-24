import http from 'node:http';
import assert from 'node:assert/strict';
import {startWebhookTunnel, temporaryProbe} from './coinremitter-webhook-tunnel.mjs';

// Transport-only synthetic probe. No provider requests, invoices or game store.
let calls = 0, tunnel; const diagnostics = [];
const observe = event => {
  if (['webhook_readiness_probe', 'webhook_dns_not_ready'].includes(event.operation)) diagnostics.push(event);
};
const server = http.createServer(async (request, response) => {
  for await (const unused of request) {void unused;}
  assert.equal(request.url, '/ipn'); calls++; response.writeHead(204); response.end();
});
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  tunnel = await startWebhookTunnel(server.address().port, process.argv[2], observe);
  const validation = await temporaryProbe(tunnel.notifyURL, {method: 'POST', body: ''});
  await validation.body?.cancel(); assert.equal(validation.status, 200); assert.equal(calls, 0);
  tunnel.activate();
  const form = new FormData(); form.set('transport_probe', 'synthetic_not_provider_evidence');
  const encoded = new Request('http://127.0.0.1/ipn', {method: 'POST', body: form});
  const response = await temporaryProbe(tunnel.notifyURL, {method: 'POST',
    body: Buffer.from(await encoded.arrayBuffer()), contentType: encoded.headers.get('content-type')});
  await response.body?.cancel(); assert.equal(response.status, 204); assert.equal(calls, 1);
  const blocked = await temporaryProbe(tunnel.notifyURL.replace('/ipn', '/checkout'), {method: 'POST', body: '{}'});
  await blocked.body?.cancel(); assert.equal(blocked.status, 404); assert.equal(calls, 1);
  console.log(JSON.stringify({syntheticTransportProbe: true, publicValidationStatus: 200, publicPOSTStatus: 204,
    publicCheckoutStatus: 404, forwardedProbeCount: calls, providerCalls: 0, credentialsUsed: false, diagnostics}));
} catch (error) {
  const code = error.code ?? error.cause?.code;
  const hostname = error.cause?.hostname;
  if (code === 'ENOTFOUND' && /^[a-z0-9-]+\.trycloudflare\.com$/.test(hostname ?? '')) {
    try {
      const result = await fetch('https://cloudflare-dns.com/dns-query?type=A&name=' + hostname,
        {headers: {accept: 'application/dns-json'}, signal: AbortSignal.timeout(8000)});
      const dns = await result.json();
      console.error(JSON.stringify({phase: 'readonly_dns_attribution', resolverStatus: dns.Status,
        answerPresent: Array.isArray(dns.Answer) && dns.Answer.length > 0}));
    } catch {console.error('Readonly DNS attribution unavailable');}
  }
  console.error(JSON.stringify({phase: 'synthetic_transport_probe',
    diagnostics,
    code: typeof code === 'string' && /^[a-zA-Z0-9_]{1,80}$/.test(code) ? code : 'transport_failure',
    timeout: error.name === 'TimeoutError', assertion: error.code === 'ERR_ASSERTION',
    expected: typeof error.expected === 'number' ? error.expected : undefined,
    actual: typeof error.actual === 'number' ? error.actual : undefined}));
  console.error('Temporary webhook transport probe failed; no provider calls or invoices. No automatic retry.');
  process.exitCode = 1;
} finally {
  await tunnel?.close();
  await new Promise(resolve => {server.close(resolve); server.closeAllConnections();});
}
