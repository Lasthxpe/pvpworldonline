import test from 'node:test';import assert from 'node:assert/strict';import {chatMessageMarkup,chatMessagesMarkup,chatDateLabel} from './assets/chat-message-view.js';
const now=new Date(2026,10,18,15,0).getTime(),message=(id,sender,at=now)=>({id,sender,at,name:sender,level:20,text:'Привет!'});
test('conversation groups only consecutive messages by one sender within five minutes and one calendar day',()=>{
 const rows=[message('1','a'),message('2','a',now+60000),message('3','b',now+90000),message('4','a',now+100000),message('5','a',now+500000)];const html=chatMessagesMarkup(rows,'a',now);
 assert.equal((html.match(/is-joined/g)||[]).length,1);assert.equal((html.match(/is-group-end/g)||[]).length,4);assert.equal((html.match(/chat-date-divider/g)||[]).length,1);assert.equal((html.match(/data-chat-profile=/g)||[]).length,5);
});
test('day separators follow local calendar boundaries, including the previous month',()=>{
 const end=new Date(2026,9,31,23,59).getTime(),start=new Date(2026,10,1,0,1).getTime();assert.equal(chatDateLabel(end,start),'Вчера');assert.equal(chatDateLabel(start,start),'Сегодня');const html=chatMessagesMarkup([message('1','a',end),message('2','a',start)],'a',start);assert.equal((html.match(/chat-date-divider/g)||[]).length,2);assert.ok(!html.includes('is-joined'));
});
test('messages and reply previews escape user text and retain accessible reply/profile targets',()=>{
 const html=chatMessageMarkup({...message('safe','a'),name:'<img onerror=bad>',text:'<script>bad()</script>\nВторая строка',reply:{id:'target',name:'<b>Имя</b>',text:'<img src=x>'}},'b');assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('data-chat-jump="target"'));assert.ok(html.includes('&lt;b&gt;Имя'));assert.ok(html.includes('data-chat-reply="safe"'));assert.ok(!html.includes('chat-sent'));
});
test('outgoing messages keep their sender and show only a sent acknowledgement, never a fictitious read receipt',()=>{
 const html=chatMessageMarkup(message('safe','a'),'a');assert.ok(html.includes('data-chat-profile="a"'));assert.ok(html.includes('aria-label="Отправлено"'));assert.ok(!html.includes('Прочитано'));assert.ok(html.includes('chat-meta-space'));
});
