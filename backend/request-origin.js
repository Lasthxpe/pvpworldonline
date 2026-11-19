// Browser access checks shared by POST and WebSocket entry points.
// Forwarded scheme is trusted only for deployments whose origin is private.
export function requestProtocol(req,cfg){
 if(req.socket?.encrypted)return 'https:';
 const proto=cfg.trustProxy?req.headers['x-forwarded-proto']:null;
 return typeof proto==='string'&&proto.split(',')[0].trim()==='https'?'https:':'http:';
}
export function canonicalRedirect(req,cfg){
 if(!cfg.production)return null;
 if(requestProtocol(req,cfg)!=='https:'){
  // Concatenate the path onto a fixed configured origin. Never trust an incoming
  // host, forwarded host, or a //path as a redirect destination.
  const path=typeof req.url==='string'&&req.url.startsWith('/')?req.url:'/';
  return cfg.origin+path;
 }
 return null;
}
export function allowedRequestOrigin(req,cfg,{websocket=false}={}){
 const expected=cfg.production?cfg.origin:'http://'+req.headers.host;
 const origin=req.headers.origin;
 // An explicitly invalid or opaque Origin must never fall through to Referer.
 if(origin!==undefined)return typeof origin==='string'&&origin===expected;
 if(!cfg.production)return true;
 if(websocket)return false;
 const site=req.headers['sec-fetch-site'];
 if(site!==undefined&&site!=='same-origin')return false;
 const targetMatches=requestProtocol(req,cfg)==='https:'&&req.headers.host===new URL(expected).host;
 if(!targetMatches)return false;
 const referer=req.headers.referer;
 if(referer!==undefined){
  try{return typeof referer==='string'&&new URL(referer).origin===expected;}catch{return false;}
 }
 // Fetch Metadata is browser-controlled and cannot be forged by cross-site JS.
 return site==='same-origin';
}
