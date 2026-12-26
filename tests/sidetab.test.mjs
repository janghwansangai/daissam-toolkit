// v0.45.0 자동 숨김: 책갈피가 보일지(창마다) · 사이드바가 알린 열림/닫힘 · 닫힘 알림이 빠졌을 때 바로잡기 · 누른 순간에 열기 ·
// 잠기면 숨기 · 책갈피 스크립트는 꺼져 있으면 서비스 워커를 깨우지 않고 스크롤을 막는 듣는 쪽도 없다.
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {createChrome} from './chrome-mock.mjs';
const mock=createChrome();globalThis.chrome=mock.chrome;
const opened=[];let contexts=[{contextType:'SIDE_PANEL',windowId:-1,tabId:-1}];
mock.chrome.sidePanel.open=async info=>{opened.push(info);};
mock.chrome.runtime.getContexts=async()=>contexts;
const baseQuery=mock.chrome.tabs.query;
mock.chrome.tabs.query=async q=>q?.windowId!==undefined||q?.url?[{id:40+(q.windowId??7),windowId:q.windowId??7,url:'https://example.test/'}]:baseQuery(q);
await import('../extension/background.js');
const send=(type,data={},sender)=>mock.send({type,...data},sender);
const page=windowId=>({tab:{id:40+windowId,windowId},url:'https://example.test/'});
const view=windowId=>send('side-tab',{},page(windowId)).then(r=>r.data);

test('자동 숨김이 꺼져 있으면 책갈피는 없다',async()=>{
  assert.equal((await send('setup',{guest:true,name:'게스트'})).ok,true);
  assert.deepEqual(await view(7),{on:false,show:false,spot:.5});
});
test('켜면 사이드바가 닫힌 창에만 책갈피가 보인다 — 사이드바가 열림 · 닫힘을 알린다',async()=>{
  mock.tabMessages.length=0;
  assert.equal((await send('side-auto',{on:true})).ok,true);
  assert.equal(mock.data.local.sideAutoHide,true);
  assert.ok(mock.tabMessages.some(m=>m.type==='side-tab'&&m.on===true),'켜면 모든 탭의 책갈피에 알린다');
  assert.equal((await send('side-auto',{on:true},page(7))).ok,false,'페이지는 켜고 끄지 못한다');
  assert.equal((await send('side-spot',{spot:.2},page(7))).ok,true,'책갈피가 옮긴 자리');
  assert.equal((await send('side-spot',{spot:3},page(7))).ok,false,'자리는 0~1');
  assert.equal((await send('side-spot',{spot:.4})).ok,false,'탭이 아닌 곳은 자리를 보내지 않는다');
  const {keys,...shown}=await view(7);
  assert.deepEqual(shown,{on:true,show:true,spot:.2,guest:true});assert.match(keys.focus,/F$/,'설명에 붙일 단축키도 함께');
  assert.equal((await send('side-panel',{open:true,windowId:7})).ok,true);
  assert.equal((await view(7)).show,false,'사이드바가 열린 창');
  assert.equal((await view(8)).show,true,'다른 창에는 보인다');
  assert.ok(mock.tabMessages.some(m=>m.type==='side-tab'&&m.show===false),'열린 창의 책갈피에게 숨으라고 알린다');
  assert.equal((await send('side-panel',{open:false,windowId:7})).ok,true);
  assert.equal((await view(7)).show,true);
});
test('보통 브라우저 창에만 보인다 — 앱처럼 연 창 · 사이트의 작은 창 · 알 수 없는 창에는 없다',async()=>{
  const get=mock.chrome.windows.get,types={21:'app',22:'popup'};
  mock.chrome.windows.get=async id=>{if(id===23)throw new Error('No window with id: 23.');return {id,type:types[id]||'normal'};};
  try{
    for(const id of [21,22,23])assert.deepEqual(await view(id),{on:true,show:false,spot:.2},'창 '+id+' — on 은 남겨 보통 창으로 옮기면 다시 묻게 한다');
    assert.equal((await view(8)).show,true,'보통 창은 그대로');
    mock.tabMessages.length=0;
    assert.equal((await send('side-panel',{open:false,windowId:21})).ok,true);
    assert.deepEqual(mock.tabMessages.filter(m=>m.type==='side-tab').map(m=>m.show),[false],'알릴 때도 같은 답');
    types[21]='normal';
    assert.equal((await view(21)).show,true,'보통 창이 되면 보인다');
  }finally{mock.chrome.windows.get=get;}
});
test('사이드바가 아닌 곳(페이지)은 열림 · 닫힘을 알리지 못한다',async()=>{
  const refused=await send('side-panel',{open:true,windowId:7},page(7));
  assert.equal(refused.ok,false);
  assert.equal((await view(7)).show,true);
  assert.equal((await send('side-panel',{open:true,windowId:-1})).ok,false,'이상한 창 번호는 거절');
});
test('닫힘 알림이 빠졌어도, 연 지 3초가 지나 사이드바가 하나도 없으면 책갈피를 다시 보인다',async()=>{
  await send('side-panel',{open:true,windowId:7});
  contexts=[];
  assert.equal((await view(7)).show,false,'갓 연 사이드바는 아직 뜨는 중일 수 있다');
  await mock.chrome.storage.session.set({sidePanels:{7:Date.now()-5000}});
  assert.equal((await view(7)).show,true);
  contexts=[{contextType:'SIDE_PANEL',windowId:-1,tabId:-1}];
  await mock.chrome.storage.session.set({sidePanels:{7:Date.now()-5000}});
  assert.equal((await view(7)).show,false,'사이드바가 하나라도 있으면 알린 대로 둔다');
  await send('side-panel',{open:false,windowId:7});
});
test('책갈피를 누르면 기다리지 않고 바로 그 창에서 연다(Chrome 은 누른 순간에만 허락한다)',async()=>{
  opened.length=0;
  const pending=send('side-open',{},page(9));
  assert.deepEqual(opened,[{windowId:9}],'메시지를 받은 그 자리에서 sidePanel.open 을 부른다');
  assert.equal((await pending).ok,true);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal((await view(9)).show,false,'연 창의 책갈피는 숨는다');
  assert.equal((await send('side-open',{},{url:'https://example.test/'})).ok,false,'탭이 없으면 거절');
});
test('책갈피의 세로 도크: 맨 위 틀의 탭에서, 정해진 단추만 받는다',async()=>{
  const top={...page(8),frameId:0};
  assert.equal((await send('side-dock',{action:'evil'},top)).ok,false,'모르는 단추는 거절');
  assert.equal((await send('side-dock',{action:'constructor'},top)).ok,false,'이름으로 속일 수 없다');
  assert.equal((await send('side-dock',{action:'stop'},{...page(8),frameId:3})).ok,false,'페이지 안 틀은 거절');
  assert.equal((await send('side-dock',{action:'stop'},{url:'https://example.test/'})).ok,false,'탭이 아닌 곳은 거절');
  assert.equal((await send('side-pick',{action:'snip'},top)).ok,false,'고르기 시작은 사이드바만');
});
test('책갈피의 세로 도크: 사이드바 도크와 같은 명령을 앱에 보낸다 · 앱이 없으면 까닭을 돌려준다',async()=>{
  const top={...page(8),frameId:0},connect=mock.chrome.runtime.connectNative;
  mock.chrome.runtime.connectNative=()=>{throw new Error('no port');};
  const said=()=>mock.nativeMessages.map(one=>one.message.action);
  try{
    mock.nativeMessages.length=0;
    for(const action of ['stop','through','pins'])assert.equal((await send('side-dock',{action},top)).ok,true,action);
    assert.deepEqual(said(),['stop','pins-through','pins-clear']);
    // 판서: 앱이 답에 board 를 실으면 그대로, 옛 앱(모르는 명령을 조용히 흘린다)이면 새 앱을 받으라고 알린다.
    mock.nativeMessages.length=0;mock.native.presenter.board=true;
    const wrote=await send('side-dock',{action:'board'},top);assert.equal(wrote.ok,true);assert.deepEqual(said(),['board']);
    assert.equal((await send('presenter-command',{action:'board'})).data.board,true,'사이드바 · 떠 있는 도크도 같은 길');
    delete mock.native.presenter.board;mock.nativeMessages.length=0;
    const old=await send('presenter-command',{action:'board'});assert.equal(old.ok,false);assert.match(old.error,/옛 버전이라 판서를 할 수 없습니다/);
    assert.deepEqual(said(),['board','state'],'방금 켜진 앱일 수 있으니 한 번 더 묻고 나서 말한다');
    assert.equal((await send('presenter-command',{action:'state'})).ok,true,'다른 명령은 옛 앱에서도 그대로');
    mock.nativeMessages.length=0;mock.native.presenter.focus=false;
    await send('side-dock',{action:'focus'},top);
    assert.deepEqual(said(),['state','focus-on'],'꺼져 있으면 켠다');
    mock.nativeMessages.length=0;mock.native.presenter.focus=true;
    await send('side-dock',{action:'focus'},top);
    assert.deepEqual(said(),['state','focus-off'],'켜져 있으면 끈다');
    mock.native.presenter.focus=false;mock.nativeMessages.length=0;
    await mock.chrome.storage.local.set({presentKnobs:{dim:30,blur:4,ringSize:60,ring:'#ff0000'}});
    await send('side-dock',{action:'start'},top);
    assert.deepEqual(mock.nativeMessages[0].message,{type:'presenter',action:'start',dim:'0.3',blur:'4',ringSize:'60',ring:'#ff0000'},'사이드바에서 정한 값을 함께 보낸다');
    await mock.chrome.storage.local.remove('presentKnobs');
    mock.native.available=false;
    const missing=await send('side-dock',{action:'stop'},top);
    assert.equal(missing.ok,false);assert.match(missing.error,/발표 도우미/);
  }finally{mock.native.available=true;mock.chrome.runtime.connectNative=connect;}
});
test('책갈피 설정 단추는 누른 순간에 열고, 열린 사이드바가 설정으로 가도록 표시를 남긴다',async()=>{
  opened.length=0;
  const pending=send('side-open',{page:'settings'},page(11));
  assert.deepEqual(opened,[{windowId:11}]);
  assert.equal((await pending).ok,true);
  assert.equal(mock.data.session.sideOpenPage,'settings');
  delete mock.data.session.sideOpenPage;
  await send('side-open',{},page(11));
  assert.equal(mock.data.session.sideOpenPage,undefined,'그냥 열 때는 표시가 없다');
  await send('side-panel',{open:false,windowId:11});
});
test('설명의 단축키: 사용자가 바꾸면 책갈피에 새것을 알린다 · Chrome 에서 정한 글쇠도 함께 · 읽지 못해도 책갈피는 뜬다',async()=>{
  const all=mock.chrome.commands.getAll;
  try{
    mock.chrome.commands.getAll=async()=>[{name:'capture-area',shortcut:'Alt+Shift+1'},{name:'lock-profile-key',shortcut:''}];
    mock.tabMessages.length=0;
    const combo={focus:'ctrl+shift+G'};
    await mock.chrome.storage.sync.set({hotkeys:{mac:combo,win:combo}});await new Promise(resolve=>setTimeout(resolve,30));
    const told=mock.tabMessages.filter(m=>m.type==='side-tab'&&m.show);
    assert.ok(told.length&&told.every(m=>/G$/.test(m.keys.focus)),'바꾼 조합을 곧바로 알린다');
    const {keys}=await view(8);assert.equal(keys.area,'Alt+Shift+1');assert.equal('lock' in keys,false,'정하지 않은 글쇠는 싣지 않는다');
    mock.chrome.commands.getAll=async()=>{throw new Error('닫힘');};
    const bare=await view(8);assert.equal(bare.show,true);assert.equal('keys' in bare,false);
  }finally{mock.chrome.commands.getAll=all;await mock.chrome.storage.sync.remove('hotkeys');}
});
test('모니터가 두 대 이상이라고 확장 화면이 남겨 두었으면 책갈피에 함께 알린다',async()=>{
  mock.data.local.manyScreens=true;assert.equal((await view(8)).many,true);
  delete mock.data.local.manyScreens;assert.equal('many' in await view(8),false);
});
test('잠기면 책갈피를 숨긴다',async()=>{
  assert.equal((await send('pin-make',{pin:'246810'})).ok,true);
  assert.equal((await view(8)).show,true);
  await send('lock');
  assert.deepEqual(await view(8),{on:true,show:false,spot:.2});
  assert.equal((await send('side-dock',{action:'full'},{...page(8),frameId:0})).ok,false,'잠겨 있으면 도크도 거절');
  assert.equal((await send('side-pick',{action:'snip'})).ok,false,'잠겨 있으면 고르기도 거절');
});

function sideTabEnv({top=true,on=false,extended}={}){
  const listeners=[],sent=[],built=[],all=[],named={};let push;
  const element=()=>({style:{setProperty(){},cssText:''},hears:{},parts:[],offsetTop:0,getBoundingClientRect:()=>({top:0}),setAttribute(k,v){if(k==='data-action')named[v]=this;},append(...more){this.parts.push(...more);},addEventListener(type,fn){this.hears[type]=fn;},attachShadow:()=>({append(){}}),classList:{add(){},remove(){},toggle(){}},isConnected:false});
  const doc={querySelectorAll:()=>[],documentElement:{append(){}},addEventListener:(type,fn,o={})=>listeners.push({type,fn,passive:o.passive===true}),removeEventListener(){},hidden:false,
    createElement:tag=>{built.push(tag);const made=element();all.push(made);return made;},createElementNS:()=>element()};
  const win={addEventListener:(type,fn,o={})=>listeners.push({type,fn,passive:o.passive===true}),removeEventListener(){}};
  win.top=top?win:{};
  const chrome={runtime:{id:'x',sendMessage:async m=>{sent.push(m);return {ok:true,data:{on,show:on,spot:.5}};},onMessage:{addListener:f=>{push=f;},removeListener(){}}}};
  const context=vm.createContext({window:win,document:doc,chrome,innerHeight:800,screen:{isExtended:extended},requestAnimationFrame:f=>setTimeout(f,0),setTimeout,clearTimeout});
  context.globalThis=context;
  vm.runInContext(readFileSync('extension/sidetab.js','utf8'),context);
  return {listeners,sent,built,all,named,push:(m,reply=()=>{})=>push(m,{},reply),fire:type=>listeners.filter(l=>l.type===type).forEach(l=>l.fn({}))};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
test('책갈피 스크립트: 열 때 한 번만 묻고, 꺼져 있으면 크기가 바뀌어도 다시 묻지 않는다 · 켜졌다는 알림을 받으면 그린다',async()=>{
  const env=sideTabEnv();
  await tick();
  assert.deepEqual(env.sent.map(m=>m.type),['side-tab']);
  env.fire('resize');env.fire('visibilitychange');await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal(env.sent.length,1,'꺼져 있으면 서비스 워커를 다시 깨우지 않는다');
  assert.equal(env.built.length,0,'꺼져 있으면 아무것도 그리지 않는다');
  assert.equal(env.listeners.filter(l=>['wheel','touchstart','touchmove','scroll'].includes(l.type)).length,0,'스크롤을 막거나 느리게 하는 듣는 쪽이 없다');
  let answer;env.push({type:'side-tab-ping'},value=>{answer=value;});
  assert.equal(answer,false,'꺼져 있으면 ‘책갈피가 뜰 수 없다’ 고 답한다');
  env.push({type:'side-tab',on:true,show:true,spot:.3});
  assert.ok(env.built.includes('button'),'켜졌다는 알림을 받으면 책갈피를 그린다');
  env.push({type:'side-tab-ping'},value=>{answer=value;});
  assert.equal(answer,true);
});
test('책갈피의 ‘다른 모니터’ 단추: 두 대 이상일 때만. http 페이지(모니터 수를 모른다)는 사이드바가 본 것을 따른다',async()=>{
  for(const [extended,many,shown] of [[true,false,true],[false,true,false],[undefined,true,true],[undefined,undefined,false]]){
    const env=sideTabEnv({extended});await tick();env.push({type:'side-tab',on:true,show:true,spot:.3,many});
    assert.equal(env.named.away.style.display!=='none',shown,JSON.stringify([extended,many]));
  }
});
test('책갈피 단추에 마우스를 올리면 설명 옆에 단축키가 나온다 · 없는 단추는 설명만',async()=>{
  const env=sideTabEnv();await tick();env.push({type:'side-tab',on:true,show:true,spot:.3,keys:{focus:'⌃⌥F'}});
  const tip=env.all.find(one=>one.className==='tip');
  const over=action=>{tip.parts.length=0;env.named[action].hears.pointerenter();return [tip.textContent,...tip.parts.map(part=>part.textContent??part)];};
  assert.deepEqual(over('focus'),['집중 모드 켜기 · 끄기',' ','⌃⌥F']);
  assert.deepEqual(over('settings'),['프로필 설정']);
  env.push({type:'side-tab',on:true,show:true,spot:.3,keys:{focus:'Ctrl+Shift+G'}});assert.equal(over('focus')[2],'Ctrl+Shift+G','바뀐 것을 바로 쓴다');
});
test('책갈피 스크립트: 숨으라는 알림에는 화면에서 사라진 뒤에 답한다 · 페이지 안 틀(iframe)에서는 아무것도 하지 않는다',async()=>{
  const env=sideTabEnv({on:true});await tick();
  let replied=false;
  const keep=env.push({type:'side-tab',on:true,show:false,spot:.5},()=>{replied=true;});
  assert.equal(keep,true,'답을 미룬다');
  assert.equal(replied,false);
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.equal(replied,true);
  const framed=sideTabEnv({top:false,on:true});await tick();
  assert.equal(framed.sent.length,0);assert.equal(framed.listeners.length,0);
});
