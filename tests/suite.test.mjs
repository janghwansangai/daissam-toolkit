// 다있쌤판서통합앱(사용자 요청, 2026-12-26)의 확장 쪽: 도크의 ⧉ 는 앱이 있으면 모니터 끝의 막대로, 없거나 옛 앱이면 지금까지처럼 작은 창으로.
// 막대가 떠 있는 동안에는 페이지의 책갈피가 쉬고, 막대의 단추 가운데 크롬에서 할 일을 받는다.
import test from 'node:test';import assert from 'node:assert/strict';
import {createChrome} from './chrome-mock.mjs';
const mock=createChrome();globalThis.chrome=mock.chrome;
// 앱과의 통로는 20초 쉬면 닫힌다. 시험이 그것까지 기다리지 않게 한다.
const later=globalThis.setTimeout;globalThis.setTimeout=(run,ms,...rest)=>{const timer=later(run,ms,...rest);if(ms>=15000)timer.unref();return timer;};
// 앱 흉내. app 이 null 이면 앱이 없다. 통로에 실려 온 말에 앱처럼 답한다.
let app={presenting:false,focus:false,board:false,boardKey:'ctrl+alt+W',snipTicket:'',snipFile:'',suite:false},said=[],ports=[];
// 고르기를 부탁받으면 곧바로 그만둔 것으로 답한다(표만 돌려준다). 그래야 편집기가 그림을 기다리지 않는다.
const answer=message=>{said.push(message.action);if(message.ticket&&app)app.snipTicket=message.ticket;if(message.action==='suite'&&'suite' in app)app.suite=true;return {kind:'presenter',ok:true,running:true,...app};};
mock.chrome.runtime.connectNative=()=>{
  if(!app)throw new Error('Specified native messaging host not found.');
  const made=createPort();ports.push(made);return made;
};
mock.chrome.runtime.sendNativeMessage=async(name,message)=>{if(!app)throw new Error('Specified native messaging host not found.');return answer(message);};
function createPort(){
  const hears=[],ends=[];
  const port={sent:[],open:true,onMessage:{addListener:f=>hears.push(f)},onDisconnect:{addListener:f=>ends.push(f)},
    postMessage(message){if(!port.open)throw new Error('disconnected');port.sent.push(message);if(message.type==='presenter'){const reply=answer(message);queueMicrotask(()=>hears.forEach(f=>f(reply)));}},
    disconnect(){port.open=false;},say:message=>hears.forEach(f=>f(message)),drop(){port.open=false;ends.forEach(f=>f());}};
  return port;
}
const windows=[];let nextId=70;mock.chrome.windows.create=async info=>{const made={id:nextId++,...info};windows.push(made);return made;};
const baseQuery=mock.chrome.tabs.query;
mock.chrome.tabs.query=async q=>q?.windowId!==undefined||q?.url?[{id:40+(q.windowId??7),windowId:q.windowId??7,url:'https://example.test/'}]:baseQuery(q);
await import('../extension/background.js');
const send=(type,data={},sender)=>mock.send({type,...data},sender),page=windowId=>({tab:{id:40+windowId,windowId},url:'https://example.test/',frameId:0});
const view=windowId=>send('side-tab',{},page(windowId)).then(r=>r.data),rest=(ms=30)=>new Promise(resolve=>setTimeout(resolve,ms));
const room={left:0,top:0,width:1440,height:900},pop=()=>send('dock-pop',{room}),watchers=()=>ports.filter(p=>p.open&&p.sent.some(m=>m.type==='suite-watch'));

test('앱이 없으면 지금까지처럼 작은 도크 창이 열리고, 저장소에 아무것도 남지 않는다',async()=>{
  assert.equal((await send('setup',{guest:true,name:'게스트'})).ok,true);await send('side-auto',{on:true});
  const now=app;app=null;
  const reply=await pop();app=now;
  assert.deepEqual([reply.ok,reply.data],[true,{app:false}]);assert.equal(windows.length,1);assert.match(windows[0].url,/dock\.html$/);
  assert.equal('suite' in mock.data.session,false);assert.equal((await view(7)).show,true,'책갈피도 그대로');
});
test('통합앱을 모르는 옛 앱이면 작은 도크 창이 열린다',async()=>{
  const now=app;app={presenting:false,focus:false,board:false,boardKey:'ctrl+alt+W'};said=[];windows.length=0;
  const reply=await pop();
  assert.deepEqual([reply.data,said,windows.length],[{app:false},['state'],1],'모르는 명령을 보내지 않는다');app=now;
});
test('앱이 있으면 모니터 끝의 막대로 띄운다 · 그동안 책갈피는 쉰다 · 듣는 통로는 하나뿐이다',async()=>{
  said=[];windows.length=0;mock.tabMessages.length=0;
  const reply=await pop();await rest();
  assert.deepEqual([reply.data,said,windows.length],[{app:true},['state','suite'],0]);
  assert.equal(mock.data.session.suite,true);assert.equal(watchers().length,1);
  assert.deepEqual([(await view(7)).on,(await view(7)).show],[true,false],'on 은 남겨 둔다');
  assert.ok(mock.tabMessages.some(m=>m.type==='side-tab'&&m.show===false),'떠 있던 책갈피에게 숨으라고 알린다');
  await send('presenter-command',{action:'state'});await send('side-dock',{action:'pop'},page(8));await rest();
  assert.equal(watchers().length,1,'몇 번을 물어도 하나');
});
test('막대에서 누른 크롬의 일: 선택 영역은 캡처 탭의 설정대로 앱이 고른다 · 모르는 말은 흘린다',async()=>{
  const port=watchers()[0];said=[];windows.length=0;
  port.say({kind:'suite',watching:true});port.say({kind:'suite',button:'evil'});port.say({kind:'recorder',button:'area'});for(const button of ['full','settings','lock'])port.say({kind:'suite',button});await rest(60);
  assert.deepEqual([said,windows.length,(await send('state')).data.locked===true],[[],0,false],'막대에 없는 것은 듣지 않는다');
  port.say({kind:'suite',button:'area'});await rest(400);assert.ok(said.includes('snip-save'),said.join(' '));await rest(1700);      // 고르는 동안 숨긴 책갈피가 풀릴 때까지
});
test('막대를 닫으면 통로를 놓고 책갈피가 돌아온다 · 다시 띄우면 다시 듣는다',async()=>{
  const port=watchers()[0];mock.tabMessages.length=0;app.suite=false;
  port.say({kind:'suite',button:'closed'});await rest();
  assert.equal(port.open,false);assert.equal('suite' in mock.data.session,false);assert.equal((await view(7)).show,true);
  assert.ok(mock.tabMessages.some(m=>m.type==='side-tab'&&m.show===true));
  await pop();await rest();assert.equal(watchers().length,1);
  // 도우미가 저 혼자 끝났다. 앱과 다시 말하면 이어진다
  watchers()[0].drop();await rest();assert.equal(watchers().length,0);assert.equal((await view(7)).show,true);
  await send('presenter-command',{action:'state'});await rest();assert.equal(watchers().length,1);assert.equal((await view(7)).show,false);
  // 판서를 켜면 앱이 막대도 함께 띄운다. 그 답만으로 안다
  watchers()[0].say({kind:'suite',button:'closed'});await rest();app.board=true;app.suite=true;
  await send('presenter-command',{action:'board'});await rest();assert.equal(watchers().length,1,'판서를 켠 답에 실려 온 것');
  // 앱이 꺼졌다고 도우미가 답하면(suite:false) 바로 놓는다
  app.suite=false;await send('presenter-command',{action:'state'});await rest();assert.equal(watchers().length,0);assert.equal((await view(7)).show,true);app.suite=true;await send('presenter-command',{action:'state'});await rest();
});
test('서비스 워커가 쉬었다 깨면 막대에 다시 잇는다',async()=>{
  const before=globalThis.chrome,again=createChrome({local:structuredClone(mock.data.local),session:{suite:true}}),made=[];
  again.chrome.runtime.connectNative=()=>{const port=createPort();made.push(port);return port;};globalThis.chrome=again.chrome;
  try{await import('../extension/background.js?again');await rest(60);assert.ok(made.some(p=>p.sent.some(m=>m.type==='suite-watch')));}finally{globalThis.chrome=before;}
});
test('잠긴 동안에는 막대로 캡처하지 못하고, 까닭을 알린다',async()=>{
  assert.equal((await send('pin-set',{pin:'123456'})).ok,true);
  const port=watchers()[0];await send('lock');
  assert.equal((await send('state')).data.locked,true);
  windows.length=0;said=[];mock.notified.length=0;let shot=0;mock.chrome.tabs.captureVisibleTab=async()=>{shot++;return 'data:,';};
  port.say({kind:'suite',button:'area'});await rest(320);
  assert.equal(windows.length,0);assert.equal(shot,0);assert.ok(!said.includes('snip-save'),said.join(' '));
  assert.equal(mock.notified.length,1);
  assert.equal((await send('side-dock',{action:'pop'},page(8))).ok,false);
});
