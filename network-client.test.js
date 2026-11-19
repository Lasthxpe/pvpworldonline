import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {eventStreamParser} from './assets/network-client.js';
const source=fs.readFileSync(new URL('./assets/network-client.js',import.meta.url),'utf8').replaceAll('export function','function')+'\nglobalThis.connectWorld=connectWorld;';
function setup(){
 let now=0,next=0,zoom=13.5,view=[34,31,35,32];const timers=new Map(),sockets=[],streams=[],frames=[],statuses=[];
 class Socket{static OPEN=1;constructor(url){this.url=url;this.readyState=0;sockets.push(this);}send(data){this.sent=JSON.parse(data);}close(){this.readyState=3;}emit(type,data={}){if(type==='open')this.readyState=1;this['on'+type]?.(data);}}
 class Stream{constructor(url,options){this.url=url;this.options=options;this.body=new ReadableStream({start:c=>this.controller=c,cancel:()=>this.closed=true});options.signal?.addEventListener('abort',()=>{this.closed=true;try{this.controller.error(Error('aborted'));}catch{}});streams.push(this);}emit(type,data){if(type==='message')this.controller.enqueue(new TextEncoder().encode('data: '+data.data+'\n\n'));}}
 const window=new EventTarget(),document=new EventTarget();document.visibilityState='visible';let response=200;
 const env={window,document,navigator:{onLine:true},location:{protocol:'https:',host:'game.test'},AbortController,TextDecoder,WebSocket:Socket,EventSource:Stream,Math:{...Math,random:()=>0,min:Math.min},Date:{now:()=>now},fetch:async(url,options)=>url.startsWith('/api/events')?{status:response,ok:response===200,body:new Stream(url,options).body}:{status:response},setTimeout:(fn,ms)=>{timers.set(++next,{fn,at:now+ms});return next;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source,env);
 const connection=env.connectWorld({getBounds:()=>view,getZoom:()=>zoom,onFrame:f=>frames.push(f),onStatus:s=>statuses.push(s)});
 const tick=ms=>{const end=now+ms;for(;;){const due=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].fn();}now=end;};
 return {connection,sockets,streams,frames,statuses,timers,window,document,tick,env,setView:v=>view=v,setZoom:v=>zoom=v,setResponse:s=>response=s};
}
const message=(socket,sequence)=>socket.emit('message',{data:JSON.stringify({type:'state',frame:{sequence,me:{id:'player'}}})});
test('healthy WebSocket receives frames, sends viewport and needs no fallback',()=>{
 const t=setup();t.sockets[0].emit('open');assert.deepEqual(t.sockets[0].sent.bounds,[34,31,35,32]);message(t.sockets[0],1);message(t.sockets[0],1);message(t.sockets[0],2);
 assert.equal(t.frames.length,2);assert.deepEqual(t.statuses,['connected']);t.tick(5000);assert.equal(t.streams.length,0);t.connection.close();assert.equal(t.timers.size,0);
});
test('two failed upgrades use one credentialed HTTPS stream instead of retrying forever',async()=>{
 const t=setup();t.sockets[0].emit('error');t.tick(250);t.sockets[1].emit('error');t.tick(500);
 assert.equal(t.streams.length,1);assert.ok(t.streams[0].url.startsWith('/api/events?bounds='));assert.equal(t.streams[0].options.credentials,'same-origin');
 t.streams[0].emit('message',{data:JSON.stringify({sequence:1,me:{id:'player'}})});await new Promise(setImmediate);assert.equal(t.frames.length,1);assert.deepEqual(t.statuses,['reconnecting','connected']);t.connection.close();assert.ok(t.streams[0].closed);
});
test('a socket that opens but delivers no initial state has a bounded fallback deadline',async()=>{
 const t=setup();t.sockets[0].emit('open');t.tick(5250);assert.equal(t.streams.length,1);assert.equal(t.sockets[0].readyState,3);await new Promise(setImmediate);t.connection.close();await new Promise(setImmediate);
});
test('stream viewport changes restart its baseline and discard superseded callbacks',async()=>{
 const t=setup();t.tick(5250);const first=t.streams[0];first.emit('message',{data:'{"sequence":7}'});await new Promise(setImmediate);t.setView([30,20,31,21]);t.connection.view();t.tick(250);
 assert.equal(t.streams.length,2);assert.ok(first.closed);assert.equal(t.frames.length,1);
 t.streams[1].emit('message',{data:'{"sequence":1}'});await new Promise(setImmediate);assert.equal(t.frames.length,2);t.connection.close();
});
test('expired authentication exits reconnecting and never creates a new character',async()=>{
 const t=setup();t.setResponse(401);t.sockets[0].emit('error');await new Promise(setImmediate);assert.equal(t.statuses.at(-1),'expired');t.tick(60000);assert.equal(t.sockets.length,1);assert.equal(t.streams.length,0);t.connection.close();
});
test('page restore reconnects once, and a disposed page cannot reconnect again',()=>{
 const t=setup();t.window.dispatchEvent(new Event('pagehide'));assert.equal(t.sockets[0].readyState,3);t.window.dispatchEvent(new Event('pageshow'));assert.equal(t.sockets.length,2);
 t.connection.close();t.window.dispatchEvent(new Event('online'));t.window.dispatchEvent(new Event('pageshow'));t.tick(60000);assert.equal(t.sockets.length,2);assert.equal(t.timers.size,0);
});
test('malformed frames and stale sockets cannot corrupt the reconnect baseline',()=>{
 const t=setup();const callback=t.sockets[0].onmessage;t.sockets[0].emit('message',{data:'bad json'});t.sockets[0].emit('error');t.tick(250);callback({data:'{"type":"state","frame":{"sequence":999}}'});assert.equal(t.frames.length,0);message(t.sockets[1],1);assert.equal(t.frames.length,1);t.connection.close();
});
test('HTTPS event parser handles split UTF-8, heartbeat comments and multiple frames',()=>{
 const frames=[],parse=eventStreamParser(text=>frames.push(JSON.parse(text))),bytes=new TextEncoder().encode(': heartbeat\r\n\r\ndata: {"sequence":1,"name":"Новичок"}\r\n\r\ndata: {"sequence":2}\n\n');
 for(let i=0;i<bytes.length;i+=3)parse(bytes.slice(i,i+3));
 assert.deepEqual(frames,[{sequence:1,name:'Новичок'},{sequence:2}]);
});
test('an oversized incomplete event cannot grow the reconnect buffer without limit',()=>{
 const parse=eventStreamParser(()=>{});assert.throws(()=>parse(new Uint8Array(2*1024*1024+1)),/too large/);
});

test('camera zoom travels through WebSocket and HTTPS fallback, including zoom-only view changes',async()=>{
 const t=setup();t.sockets[0].emit('open');assert.equal(t.sockets[0].sent.zoom,13.5);t.setZoom(9);t.connection.view();assert.equal(t.sockets[0].sent.zoom,9);t.tick(5250);assert.ok(t.streams[0].url.endsWith('&zoom=9'));t.setZoom(11);t.connection.view();t.tick(250);assert.ok(t.streams[1].url.endsWith('&zoom=11'));t.connection.close();await new Promise(setImmediate);
});

test('camera updates remain safe when native WebSocket is unavailable and HTTPS is active',async()=>{
 const t=setup();t.env.WebSocket=undefined;t.sockets[0].emit('error');t.tick(750);assert.equal(t.streams.length,1);assert.doesNotThrow(()=>t.connection.view());t.connection.close();await new Promise(setImmediate);
});
