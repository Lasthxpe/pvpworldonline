import fs from 'node:fs/promises';
import {newToken,tokenHash,verifyPassword} from './security.js';
import {appendCookie,privateCookie} from './referral-http.js';
import {marketingCookie} from './marketing.js';
const fail=(message,status)=>Object.assign(Error(message),{status});
export function marketingHTTP({marketing,store,cfg,limits,peer,send,body,allowedOrigin,passwordHash=process.env.ADMIN_PASSWORD_HASH||''}){
 const authenticated=async req=>{const token=marketingCookie(req,'pvp_admin');if(!token||!passwordHash||!store.pool)return false;return (await store.pool.query(`SELECT 1 FROM marketing_admin_sessions WHERE world_id=$1 AND token_hash=$2 AND expires_at>now()`,[store.world,tokenHash(token+passwordHash)])).rowCount>0;};
 return async(req,res,url)=>{
  const route=url.pathname;
  if(route!=='/api/marketing/visit'&&route!=='/admin'&&route!=='/admin/'&&!route.startsWith('/admin/api/'))return false;
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if((route==='/admin'||route==='/admin/')&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(await fs.readFile(new URL('./admin.html',import.meta.url)));return true;}
  if(req.method==='POST'){
   if(!allowedOrigin(req))throw fail('Запрос разрешён только с сайта игры.',403);
   if(route==='/api/marketing/visit'){
    if(!limits.allow('marketing-visit:'+peer(req),90,60000))throw fail('Подожди минуту.',429);
    const data=await body(req);send(res,200,await marketing.visit(req,res,data));return true;
   }
   if(route==='/admin/api/login'){
    if(!limits.allow('marketing-login:'+peer(req),8,15*60000))throw fail('Слишком много попыток. Попробуй через 15 минут.',429);
    if(!passwordHash||!store.pool)throw fail('Вход ещё не настроен.',503);
    const a=await body(req);if(!await verifyPassword(a.password,passwordHash))throw fail('Неверный пароль.',401);
    const token=newToken();await store.pool.query(`INSERT INTO marketing_admin_sessions(world_id,token_hash,expires_at) VALUES($1,$2,now()+interval '8 hours')`,[store.world,tokenHash(token+passwordHash)]);
    appendCookie(res,privateCookie('pvp_admin',token,8*3600,cfg.production).replace('SameSite=Lax','SameSite=Strict'));send(res,200,{ok:true});return true;
   }
   if(route==='/admin/api/logout'){
    const token=marketingCookie(req,'pvp_admin');if(token&&store.pool)await store.pool.query('DELETE FROM marketing_admin_sessions WHERE world_id=$1 AND token_hash=$2',[store.world,tokenHash(token+passwordHash)]);
    appendCookie(res,privateCookie('pvp_admin','',0,cfg.production).replace('SameSite=Lax','SameSite=Strict'));send(res,200,{ok:true});return true;
   }
  }
  if(!limits.allow('marketing-access:'+peer(req),120,60000))throw fail('Слишком много запросов. Подожди минуту.',429);
  if(!await authenticated(req))throw fail('Введи пароль, чтобы открыть статистику.',401);
  if(!limits.allow('marketing-report:'+peer(req),90,60000))throw fail('Слишком много обновлений. Подожди минуту.',429);
  if(route==='/admin/api/stats'&&req.method==='GET'){send(res,200,await marketing.report(url.searchParams));return true;}
  throw fail('Страница не найдена.',404);
 };
}
