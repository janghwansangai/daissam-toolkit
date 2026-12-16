// v0.47.0 떠 있는 스톱워치 · 타이머: 시간 계산(lib/clock.js) · 서비스 워커의 멈춤/이어서/정하기/끝 알림 · 떠 있는 창 열기.
// 실제 Chrome 에서 맨 앞 창 · 크기 조절 · 사이드바와 맞물림은 tests/e2e/clock-float.e2e.mjs 가 본다.
import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {readFileSync} from 'node:fs';
import {createChrome} from './chrome-mock.mjs';
import {watchText,timerText,timerView,timerFraction,watchElapsed,watchState,clampSeconds,TIMER_DEFAULT,DONE_KEEP_MS} from '../extension/lib/clock.js';

test('스톱워치 글자는 예전 사이드바와 같고, 한 시간이 넘으면 시를 붙인다',()=>{
  assert.equal(watchText(0),'00:00.0');
  assert.equal(watchText(61234),'01:01.2');
  assert.equal(watchText(59*60000+59999),'59:59.9');
  assert.equal(watchText(3600000+5*60000+3000),'1:05:03.0');
  assert.equal(watchText(-5),'00:00.0');
  assert.equal(watchElapsed({from:1000,held:500},4000),3500,'흐르는 중이면 기준 시각부터 지금까지를 더한다');
  assert.equal(watchElapsed({from:0,held:500},9e9),500,'멈춰 있으면 쌓인 것만');
  assert.deepEqual(watchState({from:'x',held:-3,laps:[1,'a',NaN,2]}),{from:0,held:0,laps:[1,2]},'망가진 값은 0 으로');
});
test('타이머는 올림으로 보여 시작하면 05:00, 끝나는 순간 00:00',()=>{
  assert.equal(timerText(300000),'05:00');
  assert.equal(timerText(299001),'05:00');
  assert.equal(timerText(299000),'04:59');
  assert.equal(timerText(1),'00:01');
  assert.equal(timerText(0),'00:00');
  assert.equal(timerText(10800000),'3:00:00');
  assert.equal(clampSeconds(0),1);assert.equal(clampSeconds(99999),10800);
});
test('타이머의 네 상태 — 정해 둠 · 흐름 · 멈춤 · 끝남',()=>{
  const now=1_000_000;
  assert.deepEqual(timerView({},now),{phase:'idle',left:TIMER_DEFAULT*1000,set:TIMER_DEFAULT},'아무것도 없으면 5분');
  assert.equal(timerView({timerSet:60},now).left,60000);
  const run=timerView({timerSet:60,timerEndsAt:now+30000},now);
  assert.equal(run.phase,'run');assert.equal(run.left,30000);assert.equal(timerFraction(run),.5);
  const due=timerView({timerSet:60,timerEndsAt:now-1},now);
  assert.equal(due.phase,'done');assert.equal(due.due,true,'끝 시각이 지났으면 알람을 기다리지 않고 끝으로 보인다');assert.equal(due.endsAt,now-1);
  assert.deepEqual(timerView({timerSet:60,timerLeft:12000},now),{phase:'pause',left:12000,set:60});
  assert.equal(timerView({timerSet:60,timerDoneAt:now-5000},now).phase,'done');
  assert.equal(timerView({timerSet:60,timerDoneAt:now-DONE_KEEP_MS-1},now).phase,'idle','오래전에 끝난 것은 정해 둔 시간으로');
  assert.equal(timerFraction({left:999999,set:60}),1,'비율은 1 을 넘지 않는다');
});
test('떠 있는 시계 화면 스크립트는 문법이 맞고, 팝업 · 맨 앞 창이 같은 스타일을 쓴다',()=>{
  execFileSync(process.execPath,['--check','extension/clock.js']);
  const html=readFileSync('extension/clock.html','utf8');
  assert.match(html,/<script type="module" src="clock\.js"><\/script>/);
  assert.doesNotMatch(html,/<script>(?!<)/,'확장 페이지는 인라인 스크립트를 쓸 수 없다');
  const js=readFileSync('extension/clock.js','utf8');
  assert.match(js,/getURL\('clock\.css'\)/,'맨 앞 창에는 절대 주소로 스타일을 잇는다(글꼴 주소가 풀리게)');
  assert.match(js,/win\.setInterval\(paint/,'그리는 시계는 떠 있는 창의 것을 쓴다(내려간 팝업의 느린 타이머가 아니라)');
  const panel=readFileSync('extension/panel.html','utf8');
  assert.match(panel,/id="tool-clock"[\s\S]*id="clock-float"[\s\S]*id="watch-face"/,'사이드바 스톱워치 · 타이머 칸 맨 위에 띄우기 단추');
});

// ── 서비스 워커 ─────────────────────────────────────────────────────────
const mock=createChrome();globalThis.chrome=mock.chrome;
const created=[],updated=[];let liveWindows=new Set();
mock.chrome.windows.create=async info=>{created.push(info);const id=500+created.length;liveWindows.add(id);return {id,type:'popup'};};
mock.chrome.windows.get=async id=>{if(!liveWindows.has(id))throw new Error('No window with id: '+id);return {id,type:'popup'};};
mock.chrome.windows.update=async(id,info)=>{updated.push({id,...info});return {id};};
await import('../extension/background.js');
const send=(type,data={},sender)=>mock.send({type,...data},sender);
const local=()=>mock.data.local;
const settle=()=>new Promise(r=>setTimeout(r,30));

test('멈추면 남은 시간을 적고 알람을 거두며, 이으면 그만큼 뒤로 새 끝 시각을 잡는다',async()=>{
  assert.equal((await send('setup',{pin:'123456',name:'시험'})).ok,true);
  const t=await send('tool-timer',{seconds:90});
  assert.ok(t.data.endsAt>Date.now());
  assert.equal(local().timerSet,90,'정한 시간을 남긴다(초기화하면 이 시간으로)');
  assert.ok(mock.alarmNames2.has('utility-timer'));
  const p=await send('tool-timer-pause');
  assert.equal(p.ok,true);
  assert.equal(local().timerEndsAt,0);
  assert.ok(local().timerLeft>89000&&local().timerLeft<=90000,'남은 ms');
  assert.ok(!mock.alarmNames2.has('utility-timer'),'멈추면 알람이 없다 — 멈춘 타이머가 울리지 않게');
  const again=await send('tool-timer-pause');
  assert.equal(again.data.timerLeft,p.data.timerLeft,'두 번 멈춰도 그대로');
  const before=Date.now();
  const r=await send('tool-timer-resume');
  assert.ok(r.data.timerEndsAt>=before+p.data.timerLeft-5&&r.data.timerEndsAt<=Date.now()+p.data.timerLeft+5);
  assert.equal(local().timerLeft,0);
  assert.equal(mock.alarmNames2.get('utility-timer').when,r.data.timerEndsAt,'알람이 새 끝 시각에');
  const twice=await send('tool-timer-resume');
  assert.equal(twice.data.timerEndsAt,r.data.timerEndsAt,'흐르는 중에 이어서를 또 눌러도 바뀌지 않는다');
});
test('시간 정하기는 흐르는 중에는 거절하고, 멈춘 뒤에는 멈춘 것을 지우고 새 시간으로',async()=>{
  const busy=await send('tool-timer-set',{seconds:180});
  assert.equal(busy.ok,false);assert.match(busy.error,/가는 중/);
  await send('tool-timer-pause');
  const set=await send('tool-timer-set',{seconds:180});
  assert.equal(set.ok,true);
  assert.deepEqual(set.data,{timerEndsAt:0,timerLeft:0,timerSet:180,timerDoneAt:0});
  assert.equal((await send('tool-timer-set',{seconds:-4})).data.timerSet,1,'1초 ~ 3시간');
  assert.equal((await send('tool-timer-set',{seconds:1e9})).data.timerSet,10800);
  assert.equal((await send('tool-timer-stop')).ok,true);
  assert.equal(local().timerSet,10800,'초기화는 정한 시간을 남긴다');
});
test('끝은 한 번만 — 화면이 본 끝(tool-timer-done)과 늦게 온 알람이 겹쳐도 알림 · 소리는 한 번',async()=>{
  const {data:{endsAt}}=await send('tool-timer',{seconds:5});
  const heard=mock.notified.length;
  assert.equal((await send('tool-timer-done',{endsAt})).data,false,'아직 끝나지 않았으면 끝내지 않는다');
  assert.equal((await send('tool-timer-done',{endsAt:endsAt+777})).data,false,'다른 타이머의 끝은 무시');
  const at=Date.now()-20;
  mock.data.local.timerEndsAt=at;                          // 끝 시각이 막 지났다
  assert.equal((await send('tool-timer-done',{endsAt:at-1})).data,false,'끝 시각이 맞아야 한다');
  assert.equal((await send('tool-timer-done',{endsAt:at})).data,true);
  assert.equal(mock.notified.length,heard+1,'알림');
  assert.equal(mock.notified.at(-1).title,'타이머');
  assert.equal(local().timerEndsAt,0);assert.ok(local().timerDoneAt>0,'끝난 시각 — 떠 있는 시계가 빨갛게 보인다');
  assert.ok(!mock.alarmNames2.has('utility-timer'),'남은 알람을 거둔다');
  mock.events.alarmsEvent.emit({name:'utility-timer'});await settle();
  assert.equal(mock.notified.length,heard+1,'늦게 온 알람은 다시 울리지 않는다');
  assert.equal((await send('tool-timer-done',{endsAt:at})).data,false,'두 번째 화면도 다시 울리지 않는다');
});
test('다시 시작한 타이머를 이미 떠난 옛 알람이 끝내지 않는다',async()=>{
  await send('tool-timer',{seconds:600});
  const heard=mock.notified.length;
  mock.events.alarmsEvent.emit({name:'utility-timer'});await settle();
  assert.equal(mock.notified.length,heard);
  assert.ok(local().timerEndsAt>Date.now(),'그대로 흐른다');
  mock.data.local.timerEndsAt=Date.now()-1;
  mock.events.alarmsEvent.emit({name:'utility-timer'});await settle();
  assert.equal(mock.notified.length,heard+1,'제때 온 알람은 끝낸다(예전과 같이)');
  assert.equal(local().timerEndsAt,0);
});
test('잠겨 있으면 타이머를 바꾸지 못하지만, 끝났다는 알림은 간다',async()=>{
  await send('tool-timer',{seconds:5});
  assert.equal((await send('lock')).data.locked,true);
  assert.equal((await send('tool-timer-pause')).ok,false);
  assert.equal((await send('tool-timer-set',{seconds:60})).ok,false);
  assert.equal((await send('clock-float')).ok,false,'잠겨 있으면 떠 있는 시계도 새로 열지 않는다');
  mock.data.local.timerEndsAt=Date.now()-1;
  const heard=mock.notified.length;
  assert.equal((await send('tool-timer-done',{endsAt:mock.data.local.timerEndsAt})).data,true);
  assert.equal(mock.notified.length,heard+1);
  assert.equal((await send('tool-timer-done',{endsAt:1},{url:'https://example.test',tab:{id:1,windowId:1}})).ok,false,'페이지는 보낼 수 없다');
  assert.equal((await send('unlock',{pin:'123456'})).ok,true);
});
test('떠 있는 시계 창은 하나 — 있으면 새로 만들지 않고 앞으로 부른다',async()=>{
  const first=await send('clock-float');
  assert.deepEqual(first.data,{opened:true});
  assert.equal(created.length,1);
  assert.equal(created[0].url,'chrome-extension://test/clock.html');
  assert.equal(created[0].type,'popup');
  assert.equal(mock.data.session.clockWindow,501);
  const second=await send('clock-float');
  assert.deepEqual(second.data,{raised:'window'},'아직 띄우기 전이면 그 창을 보인다');
  assert.equal(created.length,1,'둘째 창은 없다');
  assert.deepEqual(updated.at(-1),{id:501,state:'normal',focused:true});
  liveWindows.delete(501);                                 // 사용자가 그 창을 닫았다
  assert.deepEqual((await send('clock-float')).data,{opened:true});
  assert.equal(created.length,2);
  assert.equal((await send('clock-float',{},{url:'https://example.test',tab:{id:1,windowId:1}})).ok,false,'페이지는 열 수 없다');
});
