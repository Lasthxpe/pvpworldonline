export function config(env=process.env){
 const production=env.NODE_ENV==='production',origin=env.PUBLIC_ORIGIN||'http://localhost:8770';
 const url=new URL(origin);
 if(production&&url.protocol!=='https:')throw Error('Production PUBLIC_ORIGIN must use HTTPS');
 if(production&&!env.DATABASE_URL)throw Error('Production requires DATABASE_URL; JSON saves are development-only');
 if(production&&env.ECONOMY_TEST_MODE==='1')throw Error('Development credits cannot be enabled in production');
 return {production,origin:url.origin,trustProxy:env.TRUST_PROXY==='1',port:Number(env.PORT||8770),host:env.HOST||'0.0.0.0',databaseURL:env.DATABASE_URL||null,
  metricsToken:env.METRICS_TOKEN||null,world:env.WORLD_ID||'sandbox',testCredits:!production&&env.ECONOMY_TEST_MODE==='1',
  aiCount:Math.max(0,Math.min(100,Number(env.AI_PLAYERS??5))),sessionMs:180*86400000,
  tickMs:100,broadcastMs:250,persistenceMs:1000,maxConnections:Number(env.MAX_CONNECTIONS||1000),
  tls:env.PG_TLS==='1',tlsCA:env.PG_CA_FILE||null};
}
