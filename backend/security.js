import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
export const tokenHash=token=>createHash('sha256').update(token).digest('hex');
export const newToken=()=>randomBytes(32).toString('hex');
export function normalizeUsername(name){const n=String(name||'').trim().toLowerCase();if(!/^[a-z0-9_]{3,24}$/.test(n))throw Error('Логин: 3–24 латинских буквы, цифры или _');return n;}
export async function hashPassword(password){if(typeof password!=='string'||password.length<10||password.length>128)throw Error('Пароль: от 10 до 128 символов');const salt=randomBytes(16).toString('hex');const hash=await derive(password,salt,64);return 'scrypt:'+salt+':'+hash.toString('hex');}
export async function verifyPassword(password,stored){if(typeof password!=='string'||password.length>128)return false;const [type,salt,hash]=String(stored||'').split(':');if(type!=='scrypt'||!salt||!hash)return false;const wanted=Buffer.from(hash,'hex'),actual=await derive(password,salt,64);return wanted.length===actual.length&&timingSafeEqual(wanted,actual);}
export function sessionPlayer(state,token,now=Date.now()){
 if(typeof token!=='string'||token.length>128)return null;
 const session=state.authSessions?.[tokenHash(token)];
 return session&&!session.revokedAt&&session.expiresAt>now&&(!session.absoluteAt||session.absoluteAt>now)&&!state.accountLifecycle?.[session.playerId]?.finalizedAt?state.players[session.playerId]||null:null;
}
export function addSession(state,playerId,ttl=30*86400000,token=newToken()){
 state.authSessions??={};state.authSessions[tokenHash(token)]={playerId,expiresAt:Date.now()+ttl};return token;
}
export function migrateSessions(state){
 state.authSessions??={};
 for(const p of Object.values(state.players||{})){if(p.session){addSession(state,p.id,30*86400000,p.session);delete p.session;}}
 for(const [token,id]of Object.entries(state.sessionAliases||{}))if(state.players[id])addSession(state,id,30*86400000,token);
 delete state.sessionAliases;
}
export class RateLimiter{
 constructor(){this.buckets=new Map();}
 allow(key,limit,ms,now=Date.now()){
  if(this.buckets.size>10000)for(const [k,v]of this.buckets)if(v.until<=now)this.buckets.delete(k);
  let b=this.buckets.get(key);if(!b||b.until<=now){b={count:0,until:now+ms};this.buckets.set(key,b);}return ++b.count<=limit;
 }
}
export const commandSignature=a=>tokenHash(JSON.stringify(Object.fromEntries(Object.entries(a).filter(([k])=>k!=='requestId').sort(([a],[b])=>a.localeCompare(b)))));
