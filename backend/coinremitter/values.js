import {createHash} from 'node:crypto';

export const failure = (code, status = 409) => Object.assign(
  new Error('Coinremitter: ' + code), {code: 'coinremitter_' + code, status});

export function requireValue(condition, code, status) {
  if (!condition) throw failure(code, status);
}

export function identifier(value) {
  requireValue(typeof value === 'string', 'identity');
  requireValue(/^[a-zA-Z0-9_-]{1,100}$/.test(value), 'identity');
  return value;
}

export function decimal(value) {
  requireValue(typeof value === 'string', 'decimal');
  requireValue(/^\d{1,40}(?:\.\d{1,40})?$/.test(value), 'decimal');
  const [whole, fraction = ''] = value.split('.');
  return {n: BigInt(whole + fraction), scale: fraction.length};
}

export function compare(a, b) {
  const x = decimal(a), y = decimal(b), scale = Math.max(x.scale, y.scale);
  const left = x.n * 10n ** BigInt(scale - x.scale);
  const right = y.n * 10n ** BigInt(scale - y.scale);
  return left < right ? -1 : Number(left > right);
}

export function sum(values) {
  const parsed = values.map(decimal);
  const scale = parsed.reduce((maximum, x) => Math.max(maximum, x.scale), 0);
  const n = parsed.reduce((total, x) => total + x.n * 10n ** BigInt(scale - x.scale), 0n);
  const digits = n.toString().padStart(scale + 1, '0');
  if (scale === 0) return digits;
  return digits.slice(0, -scale) + '.' + digits.slice(-scale);
}

export function dollars(cents) {
  requireValue(Number.isSafeInteger(cents), 'price');
  requireValue(cents > 0 && cents <= 10000000, 'price');
  return Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
}

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function uniqueKeys(text) {
  const stack = [];
  const tokens = /"(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|[{}\[\]]/g;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token === '{') stack.push(new Set());
    else if (token === '[') stack.push(null);
    else if (token === '}' || token === ']') stack.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1).trimEnd()), keys = stack.at(-1);
      requireValue(!keys.has(key), 'duplicate_json_key', 502); keys.add(key);
    }
  }
}

export function wireJSON(text) {
  requireValue(Buffer.byteLength(text) <= 262144, 'response_size', 502);
  JSON.parse(text);
  uniqueKeys(text);
  // Preserve decimal/numeric lexemes before JavaScript can round them.
  return JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    token => token.startsWith('"') ? token : JSON.stringify(token)));
}

export function checkoutURL(value) {
  const url = new URL(value);
  requireValue(url.origin === 'https://invoice.coinremitter.com', 'checkout_url');
  requireValue(!url.username && !url.password && !url.hash, 'checkout_url');
  requireValue(/^\/view\/(?:view\/)?[a-zA-Z0-9_-]{1,100}$/.test(url.pathname), 'checkout_url');
  requireValue(!url.search, 'checkout_url');
  return url.href;
}
export function requireRange(value,min,max,code){requireValue(Number.isInteger(value)&&value>=min&&value<=max,code);}
