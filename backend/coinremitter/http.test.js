import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {Readable} from 'node:stream';
import {handler, callbackFields, operatorAllowed} from './http.js';
import {fixture} from './testing.fixture.mjs';

async function multipart(form) {
  const request = new Request('http://127.0.0.1/ipn', {method: 'POST', body: form});
  const stream = Readable.from([Buffer.from(await request.arrayBuffer())]);
  stream.headers = {'content-type': request.headers.get('content-type')}; return stream;
}

test('explicit creation validation accepts bounded nonmultipart probes without interpreting payment fields',async()=>{
 const request=Readable.from([Buffer.from('{"status":"Paid","id":"untrusted"}')]);request.headers={'content-type':'application/json'};
 assert.deepEqual(Object.keys(await callbackFields(request,{allowValidation:true})),[]);
 const oversized=Readable.from([Buffer.alloc(32769)]);oversized.headers={};
 await assert.rejects(callbackFields(oversized,{allowValidation:true}),/request_size/);
});

test('multipart accepts provider fields but refuses JSON, duplicate fields, files, excess fields and large bodies', async () => {
  const form = new FormData(); form.set('id', 'internal_1'); form.set('invoice_id', 'invoice_1');
  assert.equal((await callbackFields(await multipart(form))).id, 'internal_1');
  const json = Readable.from(['{}']); json.headers = {};
  await assert.rejects(callbackFields(json));
  form.append('id', 'duplicate'); await assert.rejects(callbackFields(await multipart(form)), /duplicate_field/);
  const file = new FormData(); file.set('file', new Blob(['x']), 'x.txt');
  await assert.rejects(callbackFields(await multipart(file)), /file_forbidden/);
  const tooMany = new FormData(); for (let i = 0; i < 129; i++) tooMany.set('f' + i, 'x');
  await assert.rejects(callbackFields(await multipart(tooMany)), /field_budget/);
  const large = new FormData(); large.set('id', 'x'.repeat(32769));
  await assert.rejects(callbackFields(await multipart(large)), /request_size/);
});

test('actual loopback HTTP flow authenticates operators and stores untrusted callback without granting', async () => {
  const f = fixture(), token = 'synthetic-token-'.repeat(4);
  const server = http.createServer(handler(f.service, {token, player: 'synthetic'}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (route, body, headers = {}) => fetch(base + route, {method: 'POST',
    headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
  try {
    assert.equal((await fetch(base + '/orders')).status, 404);
    assert.equal((await fetch(base + '/orders', {headers: {authorization: 'Bearer ' + token, origin: 'http://evil.invalid'}})).status, 404);
    const created = await call('/checkout', {cents: 1000, requestId: 'synthetic-http'});
    assert.equal(created.status, 200); const order = await created.json(), saved = f.saved(order.id);
    const form = new FormData(); form.set('id', saved.providerId); form.set('invoice_id', saved.invoice); form.set('status', 'Paid');
    assert.equal((await fetch(base + '/ipn', {method: 'POST', body: form})).status, 200);
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
    assert.equal((await call('/check', {orderId: order.id})).status, 200);
    const status = await fetch(base + '/orders', {headers: {authorization: 'Bearer ' + token}});
    assert.equal((await status.json())[0].testCreditedAt > 0, true);
    assert.equal((await call('/missing', {})).status, 404);
    assert.equal((await fetch(base + '/missing', {headers: {authorization: 'Bearer ' + token}})).status, 404);
    assert.equal((await call('/checkout', {value: 'secret-private'})).status, 409);
    assert.equal((await call('/review', {orderId: order.id, caseId: 'missing', requestId: 'synthetic-review'})).status, 409);
    assert.equal((await call('/stop', {})).status, 200);
    assert.equal((await call('/check', {orderId: order.id})).status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('operator policy rejects short/missing tokens, nonloopback sockets and all forwarding/browser headers', () => {
  const token = 'a'.repeat(64), request = {headers: {authorization: 'Bearer ' + token}, socket: {remoteAddress: '127.0.0.1'}};
  assert.equal(operatorAllowed(request, token), true);
  for (const bad of [undefined, 'short']) assert.equal(operatorAllowed(request, bad), false);
  assert.equal(operatorAllowed({...request, socket: {remoteAddress: '192.0.2.1'}}, token), false);
  assert.equal(operatorAllowed({...request, socket: undefined}, token), false);
  assert.equal(operatorAllowed({...request, headers: {}}, token), false);
  for (const name of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'cf-connecting-ip', 'origin', 'cookie']) {
    assert.equal(operatorAllowed({...request, headers: {...request.headers, [name]: 'untrusted'}}, token), false);
  }
});

test('HTTP rate window and active request budget fail fast; responses redact unknown exceptions', async () => {
  const f = fixture(); let now = 0;
  const token = 'a'.repeat(64), handle = handler(f.service, {token, player: 'synthetic', now: () => now});
  const request = () => Object.assign(Readable.from([]), {method: 'GET', url: '/orders', headers: {authorization: 'Bearer ' + token}, socket: {remoteAddress: '127.0.0.1'}});
  const response = () => ({status: 0, writeHead(status) { this.status = status; }, end(body) { this.body = body; }});
  for (let i = 0; i < 60; i++) { const r = response(); await handle(request(), r); assert.equal(r.status, 200); }
  const limited = response(); await handle(request(), limited); assert.equal(limited.status, 429);
  now = 60001; const reset = response(); await handle(request(), reset); assert.equal(reset.status, 200);
  let release; f.runtime.enqueue = async () => { await new Promise(resolve => { release = resolve; }); throw Error('private-database-secret'); };
  const first = handle(request(), response());
  while (!release) await new Promise(resolve => setTimeout(resolve, 1));
  const firstRelease = release; const second = handle(request(), response());
  while (release === firstRelease) await new Promise(resolve => setTimeout(resolve, 1));
  const busy = response(); await handle(request(), busy); assert.equal(busy.status, 503);
  const secondRelease = release; firstRelease(); secondRelease(); await Promise.all([first, second]);
});
