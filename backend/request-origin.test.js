import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedRequestOrigin,canonicalRedirect} from './request-origin.js';
const cfg={production:true,origin:'https://pvpworld.online',trustProxy:true};
const req=(headers={},url='/')=>({url,headers:{host:'pvpworld.online','x-forwarded-proto':'https',...headers},socket:{}});
test('HTTP visitors are redirected to the fixed HTTPS origin with path/query intact',()=>{
 assert.equal(canonicalRedirect(req({'x-forwarded-proto':'http'},'/assets/mobile-preview.html?a=1'),cfg),'https://pvpworld.online/assets/mobile-preview.html?a=1');
 assert.equal(canonicalRedirect(req(),cfg),null);
 assert.equal(canonicalRedirect(req({'x-forwarded-proto':'http',host:'evil.example'},'//evil.example/a'),cfg),'https://pvpworld.online//evil.example/a');
 assert.equal(canonicalRedirect(req({'x-forwarded-proto':'https'}),{...cfg,trustProxy:false}),'https://pvpworld.online/');
});
test('ordinary HTTPS browser Origin is accepted for POST and WebSocket',()=>{
 assert.equal(allowedRequestOrigin(req({origin:cfg.origin}),cfg),true);
 assert.equal(allowedRequestOrigin(req({origin:cfg.origin}),cfg,{websocket:true}),true);
});
test('in-app browsers without Origin need a canonical HTTPS Referer or same-origin metadata',()=>{
 assert.equal(allowedRequestOrigin(req({referer:cfg.origin+'/'}),cfg),true);
 assert.equal(allowedRequestOrigin(req({'sec-fetch-site':'same-origin'}),cfg),true);
 assert.equal(allowedRequestOrigin(req(),cfg),false);
 assert.equal(allowedRequestOrigin(req({referer:cfg.origin+'/',host:'evil.example'}),cfg),false);
 assert.equal(allowedRequestOrigin(req({referer:cfg.origin+'/','x-forwarded-proto':'http'}),cfg),false);
 assert.equal(allowedRequestOrigin(req({referer:cfg.origin+'/'}),cfg,{websocket:true}),false);
});
test('foreign, opaque, forged suffixes and malformed origins stay blocked',()=>{
 for(const origin of ['null','http://pvpworld.online','https://www.pvpworld.online','https://evil.example','https://pvpworld.online.evil.example',cfg.origin+'/',cfg.origin+', https://evil.example','']){
  assert.equal(allowedRequestOrigin(req({origin,referer:cfg.origin+'/','sec-fetch-site':'same-origin'}),cfg),false,origin);
 }
 for(const referer of ['https://evil.example/','https://pvpworld.online.evil.example/','http://pvpworld.online/','null','invalid'])assert.equal(allowedRequestOrigin(req({referer}),cfg),false,referer);
 for(const site of ['cross-site','same-site','none'])assert.equal(allowedRequestOrigin(req({referer:cfg.origin+'/','sec-fetch-site':site}),cfg),false,site);
});
test('local development keeps its existing origin and no-origin API behavior',()=>{
 const dev={production:false,trustProxy:false,origin:'http://localhost:8770'},local=req({host:'localhost:8791'});
 assert.equal(canonicalRedirect(local,dev),null);
 assert.equal(allowedRequestOrigin(local,dev),true);
 assert.equal(allowedRequestOrigin(req({host:'localhost:8791',origin:'http://localhost:8791'}),dev),true);
 assert.equal(allowedRequestOrigin(req({host:'localhost:8791',origin:'http://evil.example'}),dev),false);
});
