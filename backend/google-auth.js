import {createPublicKey,verify,createHash,randomBytes} from 'node:crypto';
export const pkce=verifier=>createHash('sha256').update(verifier).digest('base64url');
export const randomSecret=()=>randomBytes(32).toString('base64url');
const failure=()=>Object.assign(Error('Не удалось подтвердить Google. Начни вход заново.'),{status:401});
export function validateGoogleToken(token,keys,{clientId,nonce,now=Date.now()}){
 try{
  if(typeof token!=='string'||token.length>20000)throw failure();
  const parts=token.split('.');if(parts.length!==3)throw failure();
  const header=JSON.parse(Buffer.from(parts[0],'base64url')),claims=JSON.parse(Buffer.from(parts[1],'base64url'));
  const jwk=keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));
  if(header.alg!=='RS256'||header.crit||!jwk||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw failure();
  const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||!aud.includes(clientId)||(aud.length>1&&claims.azp!==clientId)||(claims.azp&&claims.azp!==clientId)||claims.nonce!==nonce||!Number.isFinite(claims.exp)||claims.exp*1000<=now||!Number.isFinite(claims.iat)||claims.iat*1000>now+60000||now-claims.iat*1000>600000||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255)throw failure();
  return {provider:'google',subject:claims.sub,label:claims.email_verified===true?String(claims.email||'').slice(0,254):null};
 }catch{throw failure();}
}
export class GoogleAuth{
 constructor(env=process.env,fetcher=fetch){this.clientId=env.GOOGLE_CLIENT_ID;this.secret=env.GOOGLE_CLIENT_SECRET;this.redirect=(env.PUBLIC_ORIGIN||'http://localhost:8770')+'/api/auth/google/callback';this.fetcher=fetcher;this.enabled=!!(this.clientId&&this.secret);}
 authorize(attempt,state){if(!this.enabled)throw Object.assign(Error('Вход с Google ещё не подключён.'),{status:503});return 'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:this.clientId,redirect_uri:this.redirect,response_type:'code',scope:'openid email',state,nonce:attempt.nonce,code_challenge:pkce(attempt.verifier),code_challenge_method:'S256',prompt:'select_account'});}
 async exchange(code,attempt){
  if(!this.enabled||typeof code!=='string'||code.length>4096)throw failure();
  const r=await this.fetcher('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:this.clientId,client_secret:this.secret,redirect_uri:this.redirect,code,code_verifier:attempt.verifier,grant_type:'authorization_code'})});
  if(!r.ok)throw failure();const data=await r.json();
  if(!this.keys||this.keysUntil<Date.now()){const k=await this.fetcher('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});if(!k.ok)throw failure();this.keys=(await k.json()).keys;this.keysUntil=Date.now()+Math.min(3600,Number(/max-age=(\d+)/.exec(k.headers.get('cache-control')||'')?.[1]||300))*1000;}
  // Rotate the cached JWKS when Google presents a previously unseen key.
  const kid=JSON.parse(Buffer.from(String(data.id_token).split('.')[0],'base64url')).kid;
  if(!this.keys.some(k=>k.kid===kid)){this.keysUntil=0;this.keys=null;throw failure();}
  return validateGoogleToken(data.id_token,this.keys,{clientId:this.clientId,nonce:attempt.nonce});
 }
}
