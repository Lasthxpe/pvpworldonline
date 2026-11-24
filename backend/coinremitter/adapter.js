import {failure, requireValue, wireJSON} from './values.js';
import {sanitized, emit} from './evidence.js';

async function readResponse(response) {
  requireValue(response.body, 'response_body', 502);
  const reader = response.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      requireValue(bytes <= 262144, 'response_size', 502);
      chunks.push(Buffer.from(value));
    }
    return wireJSON(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks)));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function retryAfterMs(value,now=Date.now()){
  if(typeof value!=='string'||value.length>128)return 60000;
  const numeric=/^\d+(?:\.\d+)?$/.test(value.trim());
  if(!numeric&&!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value))return 60000;
  const delay=numeric?Number(value)*1000:Date.parse(value)-now;
  return Number.isFinite(delay)&&delay>=0?Math.min(86400000,Math.max(1000,delay)):60000;
}
function checkResponse(response,now) {
  if ([401, 403].includes(response.status)) throw failure('provider_auth', 502);
  if (response.status === 429) throw Object.assign(failure('provider_rate_limit', 503),{retryAfterMs:retryAfterMs(response.headers?.get('retry-after'),now)});
  requireValue(response.ok, 'provider_http', 502);
}

function envelope(body, arrayAllowed = false) {
  if ([body.error_code, body.code].some(value => String(value) === '1003')) throw failure('provider_auth', 502);
  requireValue(body.success === true, 'provider_rejected', 502);
  requireValue(body.data && typeof body.data === 'object' && Array.isArray(body.data) === arrayAllowed, 'provider_shape', 502);
  return body.data;
}

// Wallet-scoped read/create operations only. There is deliberately no generic
// caller-supplied URL or withdrawal/transfer method.
export class CoinremitterAdapter {
  constructor(config, {fetcher = fetch, now = Date.now, timeoutMs = 12000, observer = () => {}, budget = {timestamps: []}} = {}) {
    this.config = config; this.fetcher = fetcher; this.now = now;
    this.timeoutMs = timeoutMs; this.active = false; this.next = 0; this.requests = []; this.observer = observer;this.budget=budget;
  }

  async request(path, fields) {
    this.guardRequest();
    if(this.scheduler)return this.scheduler.run(this.workClass(path),this.walletLane,
      signal=>this.timed(path,fields,signal),{guard:()=>this.guardRequest()});
    requireValue(!this.active && this.now() >= this.next, 'provider_throttled', 503);
    this.requests = this.budget.timestamps.filter(at => at > this.now() - 60000);this.budget.timestamps=this.requests;
    requireValue(this.requests.length < 55, 'provider_throttled', 503);
    this.active = true; this.requests.push(this.now());
    const controller = new AbortController();
    let timer;
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(failure('provider_timeout', 503)); }, this.timeoutMs);
    });
    try {
      return await Promise.race([this.perform(path, fields, controller.signal), expired]);
    } catch (error) {
      if (error.code === 'coinremitter_provider_rate_limit') this.next = this.now() + (error.retryAfterMs??60000);
      if (String(error.code).startsWith('coinremitter_')) throw error;
      throw failure('provider_unavailable', 503);
    } finally {
      clearTimeout(timer); controller.abort(); this.active = false;
    }
  }

  useScheduler(scheduler,walletLane,guard){this.scheduler=scheduler;this.walletLane=walletLane;this.schedulerGuard=guard;return this;}
  guardRequest(){requireValue(process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','tls_verification_required',503);requireValue(!this.config.emergency,'emergency_stop',503);requireValue(this.config.enabled||this.config.settlement,'disabled',503);this.schedulerGuard?.();}
  workClass(path){return path==='/invoice/get'?'verification':path==='/invoice/create'?'creation':this.requestPriority??'quote';}
  async timed(path,fields,signal){
    const controller=new AbortController(),abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});
    let timer;
    try{
      return await Promise.race([this.perform(path,fields,controller.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(failure('provider_timeout',503));},this.timeoutMs);})]);
    }catch(error){if(String(error.code).startsWith('coinremitter_'))throw error;throw failure('provider_unavailable',503);}
    finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
  }

  async perform(path, fields, signal) {
    const publicRequest=['/rate/fiat-to-crypto','/rate/supported-currency'].includes(path);
    requireValue(['/invoice/create', '/invoice/get', '/wallet/balance', '/rate/fiat-to-crypto','/rate/supported-currency'].includes(path), 'operation_forbidden');
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    const response = await this.fetcher('https://api.coinremitter.com/v1' + path, {
      method: 'POST', headers: publicRequest ? {} : {'x-api-key': this.config.key, 'x-api-password': this.config.password},
      body, signal, redirect: 'error'
    });
    if (!response.ok) emit(this.observer, {operation: 'provider_http_failure',
      endpoint: path, at: this.now(), httpStatus: response.status});
    checkResponse(response,this.now());
    const result = envelope(await readResponse(response), publicRequest);
    if (!publicRequest) emit(this.observer, {operation: path, at: this.now(), response: sanitized(result)});
    return result;
  }

  create(fields) { return this.request('/invoice/create', fields); }
  get(invoice,options={}) {
    if(!this.scheduler||!options.priority)return this.request('/invoice/get',{invoice_id:invoice});
    try{this.guardRequest();return this.scheduler.run(options.priority,this.walletLane,signal=>this.timed('/invoice/get',{invoice_id:invoice},signal),{guard:()=>this.guardRequest()});}catch(error){return Promise.reject(error);}
  }
  wallet(options={}) {
    if(!this.scheduler)return this.request('/wallet/balance', {});
    const guard=()=>this.guardRequest();
    try{guard();return this.scheduler.run(options.priority??'verification',this.walletLane,signal=>this.timed('/wallet/balance',{},signal),{guard});}catch(error){return Promise.reject(error);}
  }
  rate(asset) {return this.request('/rate/fiat-to-crypto', {fiat:'USD',fiat_amount:'1',crypto:asset});}
  async metadata(options={}){this.guardRequest();if(this.scheduler)return this.scheduler.run(options.priority??'quote',this.walletLane,signal=>this.timed('/rate/supported-currency',{},signal),{guard:()=>this.guardRequest()});return this.request('/rate/supported-currency',{});}
}
