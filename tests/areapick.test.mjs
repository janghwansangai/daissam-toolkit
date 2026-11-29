// v0.46.3 선택 영역을 누가 고를지(areaPick). 앱이 있으면 앱이 화면 전체에서 고르고 브라우저를 앞으로 올리지 않는다 — 탭 안에서 고르면
// 그 창을 앞으로 올려야 해서, 떠 있는 도크 · 단축키로 찍을 때 찍으려던 다른 창이 가려졌다(사용자 보고, 맥 · 윈도우).
// ‘편집기에서 꾸미기’ 면 앱에 표를 건네고, 앱이 표와 파일 이름을 상태에 남기면 그림을 나눠 받아 편집기로 연다.
import test from 'node:test';import assert from 'node:assert/strict';
import {createChrome} from './chrome-mock.mjs';
const mock=createChrome();globalThis.chrome=mock.chrome;
mock.chrome.runtime.connectNative=()=>{throw new Error('no port');};   // 한 번짜리 통로만 쓰게 한다(답을 직접 준다)
let front={focused:false,type:'normal'};
mock.chrome.windows.getLastFocused=async()=>front;
// 가짜 발표 도우미: hands 면 표를 아는 새 앱, 아니면 옛 앱. app=false 면 도우미가 없다.
const helper={app:true,hands:true,state:{ticket:'',file:''},said:[],file:new Uint8Array(0)};
mock.chrome.runtime.sendNativeMessage=async(name,message)=>{
  if(!helper.app)throw new Error('Specified native messaging host not found.');
  helper.said.push(message);
  if(message.type==='shot-read'){
    if(message.name!==helper.state.file)return {kind:'shot-read',ok:false,message:'그림 이름이 올바르지 않습니다.'};
    const part=helper.file.subarray(message.offset,message.offset+512*1024);
    return {kind:'shot-read',ok:true,name:message.name,offset:message.offset,size:helper.file.length,chunk:Buffer.from(part).toString('base64')};
  }
  if(message.action==='snip-save'&&message.ticket)setTimeout(()=>{helper.state={ticket:message.ticket,file:helper.pick??''};},50);
  return {kind:'presenter',ok:true,running:true,...(helper.hands?{snipTicket:helper.state.ticket,snipFile:helper.state.file}:{})};
};
await import('../extension/background.js');
const send=(type,data={},sender)=>mock.send({type,...data},sender);
const pick=()=>send('area-pick').then(r=>{assert.equal(r.ok,true,r.error);return r.data;});
const snips=()=>helper.said.filter(m=>m.action==='snip-save');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('준비: 프로필',async()=>{ assert.equal((await send('setup',{guest:true,name:'게스트'})).ok,true); });
test('앱이 없으면 부른 쪽이 탭 안에서 고른다',async()=>{
  helper.app=false;
  assert.deepEqual(await pick(),{tab:true});
  helper.app=true;
});
test('앱이 있고 저장 · 복사면 앱이 화면 전체에서 고른다 — 표는 건네지 않는다',async()=>{
  await mock.chrome.storage.local.set({captureOptions:{after:'both'}});
  helper.said.length=0;front={focused:true,type:'normal'};
  assert.deepEqual(await pick(),{app:true,editor:false});
  assert.equal(snips().length,1);assert.equal(snips()[0].ticket,undefined);
});
test('편집기면 표를 건네고, 앱이 표를 남기면 그림을 나눠 받는다(브라우저가 앞에 있어도 앱이 고른다)',async()=>{
  await mock.chrome.storage.local.set({captureOptions:{after:'editor'}});
  helper.said.length=0;helper.pick='다있쌤-핀-20261129-120000.png';
  helper.file=new Uint8Array(1300*1024).map((_,i)=>i%251);
  assert.deepEqual(await pick(),{app:true,editor:true});
  const ticket=snips()[0]?.ticket;
  assert.match(String(ticket),/^[0-9a-f-]{36}$/,'표는 UUID');
  for(let i=0;i<40&&helper.said.filter(m=>m.type==='shot-read').length<3;i++)await wait(100);
  const reads=helper.said.filter(m=>m.type==='shot-read');
  assert.deepEqual(reads.map(m=>[m.name,m.offset]),[[helper.pick,0],[helper.pick,512*1024],[helper.pick,1024*1024]],'끝까지 차례로 받는다');
  // 이 시험 환경에는 IndexedDB 가 없어 편집기로 넘기는 마지막 걸음은 실제 Chrome 시험(editor.e2e)에서 본다.
});
test('그만두면(파일 이름이 비면) 그림을 받으러 가지 않는다',async()=>{
  helper.said.length=0;helper.pick='';
  assert.deepEqual(await pick(),{app:true,editor:true});
  await wait(1200);
  assert.equal(helper.said.filter(m=>m.type==='shot-read').length,0);
});
test('표를 모르는 옛 앱 + 편집기: 브라우저가 앞에 있으면 탭 안에서(편집기로), 아니면 앱이 저장 · 복사 — 브라우저를 올리지 않는다',async()=>{
  helper.hands=false;
  helper.said.length=0;front={focused:true,type:'normal'};
  assert.deepEqual(await pick(),{tab:true});
  assert.equal(snips().length,0);
  front={focused:false,type:'normal'};
  assert.deepEqual(await pick(),{app:true,editor:false},'다른 앱이 앞(전역 단축키)');
  front={focused:true,type:'popup'};
  assert.deepEqual(await pick(),{app:true,editor:false},'따로 띄운 도크가 앞');
  assert.equal(snips().length,2);assert.ok(snips().every(m=>m.ticket===undefined));
  helper.hands=true;
});
test('페이지는 부를 수 없고, 잠기면 거절한다',async()=>{
  assert.equal((await send('area-pick',{},{tab:{id:3,windowId:1},url:'https://example.test/'})).ok,false);
  assert.equal((await send('pin-make',{pin:'246810'})).ok,true);
  await send('lock');
  helper.said.length=0;
  assert.equal((await send('area-pick')).ok,false);
  assert.equal(snips().length,0);
});
