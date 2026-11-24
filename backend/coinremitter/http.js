import {createHash, timingSafeEqual} from 'node:crypto';
import {requireValue} from './values.js';

const tokenHash = value => createHash('sha256').update(value).digest();

// Same direct-loopback/no-forwarding policy as the existing operator endpoint,
// kept here to avoid importing the NOWPayments transport into this lab.
export function operatorAllowed(request, token) {
  if (typeof token !== 'string' || token.length < 32) return false;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket?.remoteAddress)) return false;
  if (['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'cf-connecting-ip', 'origin', 'cookie']
    .some(name => request.headers[name] !== undefined)) return false;
  return timingSafeEqual(tokenHash(request.headers.authorization ?? ''), tokenHash('Bearer ' + token));
}

async function body(request, maxBytes) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length; requireValue(size <= maxBytes, 'request_size', 413); chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function callbackFields(request, {timeoutMs=5000,allowValidation=false}={}) {
  const timer=setTimeout(()=>request.destroy(Object.assign(Error('Callback body deadline'),{status:408})),timeoutMs);
  try {
  const type = request.headers['content-type'] ?? '';
  if(allowValidation&&!type.startsWith('multipart/form-data;')){await body(request,32768);return Object.create(null);}
  requireValue(type.startsWith('multipart/form-data;'), 'content_type', 415);
  const raw = await body(request, 32768);
  const parsed = await new Response(raw, {headers: {'content-type': type}}).formData();
  const values = Object.create(null);
  for (const [key, value] of parsed) {
    requireValue(!Object.hasOwn(values, key), 'duplicate_field', 400);
    requireValue(typeof value === 'string', 'file_forbidden', 400);
    requireValue(Object.keys(values).length < 128, 'field_budget', 400);
    values[key] = value;
  }
  return values;
  } finally {clearTimeout(timer);}
}

function reply(response, status, value) {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'});
  response.end(JSON.stringify(value));
}

async function operator(request, service, player) {
  if (request.method === 'GET' && request.url === '/health') return service.health();
  if (request.method === 'GET' && request.url === '/orders') return service.runtime.enqueue(() => service.status(player));
  requireValue(request.method === 'POST', 'not_found', 404);
  const data = JSON.parse((await body(request, 4096)).toString('utf8'));
  if (request.url === '/checkout') return service.create(player, data.cents, data.requestId);
  if (request.url === '/check') return service.check(data.orderId, data.recoveryInvoice);
  if (request.url === '/review') return service.acknowledgeReview(data.orderId, data.caseId, data.requestId);
  if (request.url === '/stop') { service.stop(); return {stopped: true}; }
  requireValue(false, 'not_found', 404);
}

export function handler(service, {token, player, now = Date.now}) {
  let windowAt = now(), requests = 0, active = 0;
  return async (request, response) => {
    try {
      if (now() - windowAt >= 60000) { windowAt = now(); requests = 0; }
      requireValue(++requests <= 60, 'http_rate', 429);
      requireValue(active < 2, 'http_busy', 503);
      active++;
      try {
        if (request.method === 'POST' && request.url === '/ipn') {
          return reply(response, 200, await service.notification(await callbackFields(request)));
        }
        requireValue(operatorAllowed(request, token), 'not_found', 404);
        return reply(response, 200, await operator(request, service, player));
      } finally { active--; }
    } catch (error) {
      // Never send fetch/SQL/provider response text or credentials to the caller.
      reply(response, error.status ?? 400, {error: 'Запрос тестового платежа отклонён'});
    }
  };
}
