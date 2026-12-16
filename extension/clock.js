// 떠 있는 스톱워치 · 타이머(v0.47.0).
// 이 팝업 창은 Chrome 의 ‘늘 위에 뜨는 창’(Document Picture-in-Picture)을 여는 주인이다. 그 창은 사이드바에서는 열리지 않고
// (Chrome 156 실측: 약속은 지키는데 창이 생기지 않음), 연 문서가 닫히면 함께 닫힌다. 그래서 사이드바가 이 창을 띄우고, 여기서
// 한 번 더 누르면(Chrome 은 누른 순간에만 연다) 시계가 뜨고 이 창은 내려간다. 이 창을 닫으면 시계도 닫힌다.
//
// 시간은 사이드바와 같은 저장값(watch · timer*)을 읽어 ‘기준 시각 + 지금’ 으로 그린다. 그래서 사이드바를 닫거나 탭을 옮겨도,
// 이 창이 내려가 그리기가 느려져도 틀어지지 않는다. 타이머를 바꾸는 일은 서비스 워커(알람 · 알림 · 소리)가 하고,
// 스톱워치는 사이드바처럼 저장값을 바로 쓴다. 둘 다 바뀌면 storage.onChanged 로 사이드바와 이 창이 함께 다시 그린다.
import {TIMER_KEYS,PRESETS,FLASH_MS,WARN_MS,watchState,watchElapsed,watchText,timerText,timerView,timerFraction} from './lib/clock.js';
const $=id=>document.getElementById(id);
const store={watch:watchState(null),timer:{},mode:'timer',locked:false};
let ui=null,pip=null,dueSent=0,toastTimer=0;
// 밝기는 이 팝업(OS 설정을 따름)에서 읽는다. 늘 위에 뜨는 창 안은 Chrome 이 OS 와 상관없이 ‘어두움’ 으로 알린다(156 실측).
// 내려간(숨은) 창에서는 변화 알림이 늦을 수 있어 그릴 때마다 matches 를 읽는다.
const darkQuery=matchMedia('(prefers-color-scheme: dark)');

async function api(type,data={}){
  let r;
  try{r=await chrome.runtime.sendMessage({type,...data});}
  catch(error){
    // 서비스 워커가 막 꺼지는 순간이면 아직 닿지 않은 것이라 한 번 더 보내도 안전하다(panel.js 와 같은 처리).
    if(!/Receiving end does not exist/i.test(String(error?.message||error)))throw error;
    r=await chrome.runtime.sendMessage({type,...data});
  }
  if(!r?.ok)throw new Error(r?.error||'처리하지 못했습니다.');
  return r.data;
}
async function usable(){
  const s=await api('state');
  store.locked=!!s.locked||!s.configured;
  if(store.locked)throw Error('프로필이 잠겨 있습니다. 사이드바에서 잠금을 풀면 쓸 수 있습니다.');
}

// ── 저장값 ─────────────────────────────────────────────────────────────
async function load(){
  const s=await chrome.storage.local.get(['watch','clockMode',...TIMER_KEYS]);
  store.watch=watchState(s.watch);
  store.timer=Object.fromEntries(TIMER_KEYS.map(k=>[k,Number(s[k])||0]));
  // 가는 타이머 → 가는 스톱워치 → 마지막에 고른 것
  store.mode=store.timer.timerEndsAt>0||store.timer.timerLeft>0?'timer':store.watch.from?'watch':s.clockMode==='watch'?'watch':'timer';
  paint();
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  let touched=false;
  if(changes.watch){
    const next=watchState(changes.watch.newValue);
    if(next.from&&!store.watch.from)store.mode='watch';      // 어디서든 막 시작한 것을 보여 준다
    store.watch=next;touched=true;
  }
  for(const k of TIMER_KEYS)if(changes[k]){
    if(k==='timerEndsAt'&&changes[k].newValue>0&&!(store.timer.timerEndsAt>0))store.mode='timer';
    store.timer[k]=Number(changes[k].newValue)||0;touched=true;
  }
  if(changes.clockMode&&['watch','timer'].includes(changes.clockMode.newValue)){store.mode=changes.clockMode.newValue;touched=true;}
  if(touched)paint();
});
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m?.type==='state-changed'){store.locked=!!m.state?.locked||!m.state?.configured;paint();return;}
  // 사이드바의 ‘떠 있는 창’ 을 다시 눌렀다 — 시계가 떠 있으면 깜빡여 자리를 알리고, 아니면 서비스 워커가 이 창을 앞으로 부른다.
  if(m?.type==='clock-raise'){
    if(pip&&ui){ping();try{pip.focus();}catch{}reply(true);}else reply(false);
  }
});

// ── 하는 일 ────────────────────────────────────────────────────────────
async function go(){
  const now=Date.now();
  if(store.mode==='watch'){
    await usable();
    // 사이드바가 방금 바꿨을 수 있다 — 저장된 값에서 이어 계산한다(기록 목록은 그대로).
    const w=watchState((await chrome.storage.local.get('watch')).watch);
    await chrome.storage.local.set({watch:w.from?{from:0,held:w.held+Math.max(0,now-w.from),laps:w.laps}:{from:now,held:w.held,laps:w.laps}});
    return;
  }
  const v=timerView(store.timer,now);
  if(v.phase==='run')await api('tool-timer-pause');
  else if(v.phase==='pause')await api('tool-timer-resume');
  else await api('tool-timer',{seconds:v.set});
}
async function reset(){
  if(store.mode==='watch'){await usable();await chrome.storage.local.set({watch:{from:0,held:0,laps:[]}});return;}
  await api('tool-timer-stop');
}
function pick(mode){
  if(store.mode===mode)return;
  store.mode=mode;paint();
  chrome.storage.local.set({clockMode:mode}).catch(()=>{});
}
function act(fn){Promise.resolve().then(fn).catch(error=>toast(error.message));}

// ── 그리기 ─────────────────────────────────────────────────────────────
const TEMPLATE=`<div class="top"><div class="seg" role="tablist" aria-label="시계 고르기"><button type="button" role="tab" data-pick="watch">스톱워치</button><button type="button" role="tab" data-pick="timer">타이머</button></div></div>
<div class="face" role="timer"><span class="tag"></span><span class="digits">00:00</span></div>
<div class="bar" aria-hidden="true"><i></i></div>
<div class="presets" role="group" aria-label="타이머 시간 고르기">${PRESETS.map(s=>`<button type="button" data-sec="${s}">${s/60}분</button>`).join('')}</div>
<div class="controls"><button type="button" class="go">▶ 시작</button><button type="button" class="reset" title="초기화 (R)">↺ 초기화</button></div>
<p class="toast" role="status" aria-live="polite"></p>`;
function mount(doc,win,host){
  unmount();
  const root=doc.createElement('div');root.className='clock';root.innerHTML=TEMPLATE;
  host.replaceChildren(root);
  const q=s=>root.querySelector(s);
  ui={doc,win,root,face:q('.face'),digits:q('.digits'),tag:q('.tag'),bar:q('.bar i'),go:q('.go'),reset:q('.reset'),toast:q('.toast'),
    seg:[...root.querySelectorAll('[data-pick]')],presets:[...root.querySelectorAll('[data-sec]')],len:0,tick:0,watcher:null};
  ui.go.addEventListener('click',()=>act(go));
  ui.reset.addEventListener('click',()=>act(reset));
  for(const b of ui.seg)b.addEventListener('click',()=>pick(b.dataset.pick));
  for(const b of ui.presets)b.addEventListener('click',()=>act(()=>api('tool-timer-set',{seconds:Number(b.dataset.sec)})));
  doc.addEventListener('keydown',onKey);
  // 그리는 시계는 시계가 있는 창의 것을 쓴다 — 이 팝업이 내려가(숨은 창) 타이머가 느려져도 떠 있는 창은 제 속도로 그린다.
  ui.tick=win.setInterval(paint,100);
  ui.watcher=new win.ResizeObserver(()=>fit());ui.watcher.observe(ui.face);
  doc.fonts?.ready?.then(()=>fit()).catch(()=>{});
  paint();fit();
}
function unmount(){
  if(!ui)return;
  try{ui.win.clearInterval(ui.tick);ui.watcher?.disconnect();ui.doc.removeEventListener('keydown',onKey);}catch{}
  ui=null;
}
function onKey(e){
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.target?.closest?.('button')&&(e.code==='Space'||e.code==='Enter'))return;   // 단추는 스스로 눌린다
  if(e.code==='Space'){e.preventDefault();act(go);}
  else if(e.code==='KeyR'){e.preventDefault();act(reset);}
}
// 숫자를 칸에 꽉 차게. 같은 폭 숫자라 글자 수가 같으면 폭도 같아 창 크기나 글자 수가 바뀔 때만 다시 잰다.
function fit(){
  if(!ui)return;
  const W=ui.face.clientWidth,H=ui.face.clientHeight-(ui.tag.textContent?ui.tag.offsetHeight+2:0);
  if(W<4||H<4)return;
  const d=ui.digits;d.style.fontSize='100px';
  const w=d.getBoundingClientRect().width||1;
  d.style.fontSize=Math.max(8,Math.min(100*W*0.95/w,H)).toFixed(1)+'px';   // 줄 높이 1 = 칸 높이(숫자 잉크는 그 안 가운데 약 7할)
}
function mark(el,name,on){if(on)el.setAttribute('data-'+name,'');else el.removeAttribute('data-'+name);}
function paint(){
  if(!ui)return;
  const now=Date.now(),r=ui.root;
  let text,phase,warn=false,frac=1,tag='',flash=false;
  if(store.mode==='watch'){
    const ms=watchElapsed(store.watch,now);
    text=watchText(ms);phase=store.watch.from?'run':ms>0?'pause':'idle';
  }else{
    const v=timerView(store.timer,now);
    text=timerText(v.left);phase=v.phase;frac=timerFraction(v);
    warn=phase==='run'&&v.left<=WARN_MS;
    if(phase==='done'){tag='시간 끝!';flash=now-(store.timer.timerDoneAt||now)<FLASH_MS;}
    // 끝나는 순간을 본 쪽이 알린다(알람은 늦을 수 있다). 서비스 워커가 한 번만 울리게 거른다.
    if(v.due&&dueSent!==v.endsAt){dueSent=v.endsAt;api('tool-timer-done',{endsAt:v.endsAt}).catch(()=>{});}
    for(const b of ui.presets)b.setAttribute('aria-pressed',String(v.set===Number(b.dataset.sec)));
  }
  if(phase==='pause')tag='멈춤';
  if(store.locked)tag='잠김';
  r.dataset.mode=store.mode;r.dataset.phase=phase;
  mark(r,'warn',warn);mark(r,'flash',flash);mark(r,'locked',store.locked);
  if(ui.digits.textContent!==text){
    ui.digits.textContent=text;
    if(text.length!==ui.len){ui.len=text.length;fit();}
  }
  if(ui.tag.textContent!==tag){ui.tag.textContent=tag;fit();}
  const theme=darkQuery.matches?'dark':'light';
  if(ui.doc.documentElement.dataset.theme!==theme)ui.doc.documentElement.dataset.theme=theme;
  ui.bar.style.width=(frac*100).toFixed(2)+'%';
  const label=phase==='run'?'❚❚ 멈춤':phase==='pause'?'▶ 이어서':phase==='done'?'▶ 다시':'▶ 시작';
  if(ui.go.textContent!==label)ui.go.textContent=label;
  for(const b of ui.seg)b.setAttribute('aria-selected',String(b.dataset.pick===store.mode));
}
function toast(message){
  if(!ui)return;
  ui.toast.textContent=message;ui.toast.classList.add('on');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui?.toast.classList.remove('on'),3500);
}
function ping(){
  if(!ui)return;
  ui.root.classList.remove('ping');void ui.root.offsetWidth;ui.root.classList.add('ping');
  setTimeout(()=>ui?.root.classList.remove('ping'),1400);
}

// ── 맨 앞에 띄우기 ─────────────────────────────────────────────────────
async function openFloat(){
  if(!window.documentPictureInPicture)throw Error('이 Chrome 은 맨 앞에 뜨는 창을 지원하지 않습니다');
  // 누른 순간이 지나기 전에 먼저 연다(그 사이 await 가 있으면 Chrome 이 거절할 수 있다).
  const w=await documentPictureInPicture.requestWindow({width:380,height:270,disallowReturnToOpener:true});
  pip=w;
  w.document.documentElement.lang='ko';
  w.document.title='다있쌤 시계';
  const link=w.document.createElement('link');link.rel='stylesheet';link.href=chrome.runtime.getURL('clock.css');
  const styled=new Promise(resolve=>{link.onload=link.onerror=resolve;setTimeout(resolve,1500);});
  w.document.head.append(link);
  await styled;
  mount(w.document,w,w.document.body);
  // 시계 창의 ✕ 를 누르면 이 창도 닫는다(남겨 둘 까닭이 없다).
  w.addEventListener('pagehide',()=>{if(pip!==w)return;pip=null;unmount();window.close();},{once:true});
  $('launch').hidden=true;$('holder').hidden=false;
  try{const me=await chrome.windows.getCurrent();await chrome.windows.update(me.id,{state:'minimized'});}catch{}
}
// 맨 앞 창을 못 열면(Chrome 정책 · 옛 판) 이 창 안에 그대로 띄운다. 맨 앞 고정만 빠진다.
function inline(note){
  $('launch').hidden=true;$('holder').hidden=true;
  $('fallback').textContent=note;$('fallback').hidden=false;
  $('here').hidden=false;document.body.classList.add('inline');
  mount(document,window,$('here'));
}
// 두 번 빨리 누르면 맨 앞 창을 두 번 청하게 된다(Chrome 은 앞의 것을 닫고, 그 닫힘이 이 창까지 닫는다) — 한 번만 받는다.
$('float').addEventListener('click',()=>{
  if($('float').disabled)return;
  $('float').disabled=true;
  openFloat().catch(error=>{
    if(pip)return;                       // 시계는 이미 떴다 — 뒷정리에서 난 오류는 버린다
    inline('맨 앞에 띄우지 못해 이 창 안에 시계를 띄웠습니다 — '+(error?.message||error));
  });
});
$('find').addEventListener('click',()=>{ping();try{pip?.focus();}catch{}});
$('close').addEventListener('click',()=>{if(pip)pip.close();else window.close();});
$('float').focus();
load().catch(error=>toast(error.message));
api('state').then(s=>{store.locked=!!s.locked||!s.configured;paint();}).catch(()=>{});
