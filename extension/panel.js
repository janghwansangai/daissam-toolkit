import {unseal,assertPin} from './lib/crypto.js';
import {noteList,noteKey,stampTitle,particle,checkQuota,safeURL,mergeBookmarks,readBookmarks,editBookmarks,applyOrder,moveInOrder} from './lib/data.js';
import {HOT_DEFAULTS,HOT_ORDER,HOT_LABEL,hotShow,hotFromEvent,hotCheck,hotText,hotClean,shownKeys} from './lib/keys.js';
import {deliver,toBase64,putShot,editorURL} from './lib/shots.js';
import {KIND_LABEL} from './lib/autobackup.js';
import {collectBackup,sealBackup,plainBackup,openBackup,describeBackup,checkPassphrase,MAX_FILE_BYTES} from './lib/backup.js';
import {roomHere,settled} from './lib/monitors.js';
import {TIMER_KEYS,watchState,watchText,timerText,timerView} from './lib/clock.js';
const $=id=>document.getElementById(id);
let noteOrder=[],folderOrder=[],marksOpenUntil=0;
// 비밀 메모(v0.43.0): 지금 열어 둔 비밀 메모 하나. 다른 메모로 옮기거나 사이드바가 가려지거나 잠기면 비운다.
let secretOpenId=null,currentSecret=false;
let autoHide=false,sideWindow=null;   // 자동 숨김. 캡처 단추가 쓰므로 여기서 먼저 만든다
function secretCovered(){return currentSecret&&secretOpenId!==currentNoteId;}
// 아래 값들은 사이드바가 처음 그려질 때(파일 중간의 `await renderState(first)`) 이미 쓰일 수 있어 여기서 먼저 만든다.
// 파일 끝에 두었더니 그 await 동안 아직 만들어지지 않아 ‘Cannot access … before initialization’ 이 났다(v0.43.0).
const PASTE_DB='dais-note-images',PASTE_STORE='images',MARK_GRACE=5*60*1000;
const STAMP_TITLE=/^\d{1,2}\/\d{1,2} \d{2}:\d{2}(:\d{2})?$/;
let shotURLs=[],sweptAt=0,pinAsk=null;
let profileState,device,editingNote=false,currentNoteId=null,unsavedNote=false,myRevision='',markFolder='',vaultItems=[],vaultEpoch=0,vaultBusy=false;
// 백업 복원 화면이 들고 있는 것. 잠금 상태에서는 비운다(백업 내용이 메모리에 남아 있지 않게).
let openedBackup=null,backupFile=null,gateBackupFile=null;
// 카메라·마이크 목록은 그 화면이 열려 있는 동안만 읽고 지켜본다(pageShown). 목록을 채운 뒤에야 저장할 때 선택값을 믿는다.
let capDevices=null,micDevices=null,captureReady=null,recDevicesListed=false;
// 이 창이 쓴 글인지 가리는 표. 같은 기기의 다른 창이 쓴 것만 글상자를 갈아끼운다.
const windowTag=crypto.randomUUID().slice(0,8);
// 한글·일본어·중국어는 IME 가 한 글자를 조합하는 동안 계속 입력이 온다. 그 사이에
// value 를 다시 넣으면 Windows IME 는 조합을 끊고 머무른 자모를 한 번 더 뱉는다.
// 그게 ‘학ㄱ교에에서서’ 처럼 글자가 겹쳐 보이던 이유다. 조합 중에는 손대지 않는다.
let composing=false;
function watchIME(id){
  const box=$(id);
  box.addEventListener('compositionstart',()=>{composing=true;});
  box.addEventListener('compositionend',()=>{composing=false;saveSoon();});
}
// 손이 올라가 있거나 조합 중인 글상자는 건드리지 않고, 같은 글이면 다시 쓰지도 않는다.
function setBox(box,text){
  if(composing||document.activeElement===box)return;
  if(box.value!==text)box.value=text;
}
async function api(type,data={}) {
  let r;
  try { r=await chrome.runtime.sendMessage({type,...data}); }
  catch(error) {
    // 서비스 워커가 꺼지는 바로 그 순간에 보내면 ‘Receiving end does not exist’ 로 거절될 수 있다(Chrome 의 알려진 경합).
    // 이 오류는 메시지가 아직 닿지 않았다는 뜻이라 어떤 명령이든 한 번 다시 보내도 안전하다(‘응답 전에 포트가 닫힘’ 은 처리됐을 수
    // 있어서 다시 보내지 않는다). 시험에서 서비스 워커를 1,200번 흔들 때 1번 나왔다.
    if(!/Receiving end does not exist/.test(String(error?.message)))throw error;
    await new Promise(resolve=>setTimeout(resolve,200));
    r=await chrome.runtime.sendMessage({type,...data});
  }
  if(!r?.ok)throw new Error(r?.error||'확장에 연결할 수 없습니다.');
  return r.data;
}
function notice(message=''){ $('notice').textContent=message;$('notice').hidden=!message; }
function event(id,type,fn){$(id).addEventListener(type,async e=>{try{notice();await fn(e);}catch(err){notice(err.message);if(/^발표 도우미 앱이 (필요합니다|옛 버전)/.test(err.message))appMissing(err.message);}});}
// 발표 도우미 앱이 없을 때. 안내가 화면 아래에만 뜨면 놓치기 쉬워 도크 위 줄에도 띄우고,
// 발표 탭의 ‘발표 프로그램 다운로드’ 를 펼쳐 바로 받을 수 있게 한다.
let appMissingTimer=0;
function appMissing(message){
  const tip=$('dock-tip');
  tip.textContent=(message.includes('옛 버전')?'⚠ 새 ':'⚠ ')+'발표 도우미 앱이 필요합니다 · 발표 탭에서 받으세요';tip.classList.add('warn');
  clearTimeout(appMissingTimer);
  appMissingTimer=setTimeout(()=>{tip.classList.remove('warn');tip.textContent=DOCK_TIP;},8000);
  const tab=document.querySelector('[data-page="presenter"]');
  if(tab&&!tab.classList.contains('selected'))tab.click();
  notice(message);   // 탭을 옮기면 안내가 지워지므로 다시 띄운다
  const box=$('get-win')?.closest('details');
  if(box){box.open=true;box.scrollIntoView({block:'center',behavior:'smooth'});}
}
// 앱 파일은 60MB가 넘는다. Blob 을 또 감싸면 메모리를 두 배로 쓰므로 그대로 쓴다.
function download(name,data,type){const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
async function renderState(s){
  if(profileState&&s.revision<profileState.revision)return;
  profileState=s;$('workspace').hidden=!s.configured||s.locked;$('gate').hidden=s.configured&&!s.locked;
  $('gate-restore').hidden=s.configured;
  $('name-label').hidden=s.configured;$('confirm-label').hidden=s.configured;$('profile-confirm').required=!s.configured;
  $('gate-title').textContent=s.configured?s.name+'입니다':'내 공간의 작은 문지기';
  $('gate-description').textContent=s.configured?'계속 사용하려면 이 기기의 프로필 PIN을 입력하세요.'+(s.lockText?'\n'+s.lockText+'.':''):'프로필 이름과 PIN을 정해 주세요. 다른 사람이 실수로 내 공간을 사용하는 것을 막아 줍니다. 잠금이 필요 없으면 아래 ‘PIN 없이 바로 쓰기’를 누르세요.';
  $('gate-guest-box').hidden=s.configured;
  $('gate-app').hidden=s.configured;
  showPinBox(s);
  $('gate-submit').textContent=s.configured?'내 프로필 사용하기 →':'내 공간 만들기 →';
  $('owner').textContent=s.name;$('settings-name').value=s.name;$('idle').value=String(s.idleMinutes);$('start-locked').checked=s.startLocked!==false;$('lock-away').checked=s.lockOnAway!==false;$('wheel-zoom').checked=s.wheelZoom!==false;
  $('fit-page').checked=s.fitPage!==false;$('secure-marks').checked=!!s.secureMarks;$('secure-box').hidden=true;
  if(!s.secureMarks)marksOpenUntil=0;
  if(s.locked||!s.configured){secretOpenId=null;clearBackupPlan();backupFile=null;closeVault();$('note').value='';$('note-title').value='';$('note-tabs').replaceChildren();$('note-versions').replaceChildren();$('note-images').replaceChildren();editingNote=false;currentNoteId=null;unsavedNote=false;}
  // 셋을 따로 읽는다. 예전에는 차례로 읽어 메모나 클립보드 칸에서 한 번 실패하면 북마크를 아예 읽지 않았다 —
  // 다음 변화가 올 때까지 북마크가 빈 목록으로 보였다(사용자 보고: 사라졌다 다시 나타남).
  else {
    const results=await Promise.allSettled([loadNotes(),loadClip(),loadMarks()]);
    for(const r of results)if(r.status==='rejected')notice(r.reason?.message||String(r.reason));
    offerAutoRestore().catch(()=>{});
  }
}
// 잠금 해제만 하려고 띄운 창은 할 일이 끝나면 닫는다. 사이드바가 본 화면이다.
const unlockOnly=new URLSearchParams(location.search).get('unlock')==='1';
// 다른 모니터로 띄운 사이드바 창. 브라우저 창에 붙어 있지 않으므로 자동 숨김 · 페이지 맞추기는 없다.
const awayWindow=new URLSearchParams(location.search).get('away')==='1';
event('gate-form','submit',async e=>{e.preventDefault();const pin=$('profile-pin').value;assertPin(pin);
  if(!profileState.configured&&pin!==$('profile-confirm').value)throw Error('두 PIN이 일치하지 않습니다.');
  $('gate-submit').disabled=true;
  try{
    const s=await api(profileState.configured?'unlock':'setup',{pin,name:$('profile-name').value});
    $('profile-pin').value='';$('profile-confirm').value='';
    if(unlockOnly&&!s.locked){window.close();return;}
    await renderState(s);
  }finally{$('gate-submit').disabled=false;}});
event('close-window','click',()=>api('close-window'));
// PIN 없이 쓰는 게스트. 잠금 기능이 모두 빠진다(잠글 PIN 이 없다).
event('gate-guest','click',async()=>{
  const s=await api('setup',{guest:true,name:$('profile-name').value.trim()||'게스트'});
  await renderState(s);
  notice('PIN 없이 시작했습니다. 잠금이 필요해지면 프로필 설정 → 잠금 PIN 에서 만들 수 있습니다.');
});
// 설정의 ‘잠금 PIN’ 칸. 게스트는 PIN 만들기, PIN 이 있으면 바꾸기 · 없애기.
function showPinBox(s){
  const guest=!!s.guest;
  document.querySelectorAll('.lock-only').forEach(node=>{node.hidden=guest;});
  for(const id of ['lock','lock-now'])if($(id))$(id).hidden=guest||!s.configured;
  $('pin-title').textContent=guest?'잠금 PIN — 지금은 게스트(잠금 없음)':'잠금 PIN';
  $('pin-hint').textContent=guest?'PIN 을 만들면 잠금(시작할 때 · 자리를 비웠을 때 · 잠금 단추)을 쓸 수 있습니다.':'PIN 을 바꾸거나, 잠금이 필요 없으면 PIN 없이 쓰기로 바꿀 수 있습니다. 둘 다 지금 PIN 이 필요합니다.';
  $('pin-current-label').hidden=guest;
  $('pin-save').textContent=guest?'PIN 만들기':'PIN 바꾸기';
  $('pin-remove').hidden=guest;
}
function clearPinBox(){for(const id of ['pin-current','pin-new','pin-confirm'])$(id).value='';}
event('pin-form','submit',async e=>{
  e.preventDefault();
  const pin=$('pin-new').value;assertPin(pin);
  if(pin!==$('pin-confirm').value)throw Error('두 PIN이 일치하지 않습니다.');
  const s=await api('pin-set',{pin,current:$('pin-current').value});
  clearPinBox();await renderState(s);
  notice('PIN 을 저장했습니다. 이제 잠금 기능을 쓸 수 있습니다(설정에서 언제 잠글지 고르세요).');
});
event('pin-remove','click',async()=>{
  const current=$('pin-current').value;
  if(!current)throw Error('‘지금 PIN’ 칸에 지금 PIN 을 넣어 주세요.');
  if(!confirm('PIN 을 없애고 잠금 없이 쓸까요? 이 컴퓨터를 다른 사람이 쓰면 내 메모와 북마크가 보입니다.'))return;
  const s=await api('pin-remove',{current});
  clearPinBox();await renderState(s);
  notice('PIN 없이 쓰기로 바꿨습니다. 잠금 기능이 꺼졌습니다.');
});
event('lock','click',async()=>{await api('lock');});
event('lock-now','click',async()=>{await api('lock');});
// ── 늘 보이는 도크 ──────────────────────────────────────────────────────
// 어느 탭에 있든 스크롤 없이 닿아야 한다. 이름과 단축키는 올렸을 때 아래 줄에 뜬다.
const DOCK_TIP='올려 두면 무엇인지 알려 줍니다';
let dockKeys={},dockOn=null;
const dockSay=()=>{$('dock-tip').textContent=dockOn?[dockOn.dataset.tip,dockKeys[dockOn.dataset.key]].filter(Boolean).join(' · '):DOCK_TIP;};
for(const button of document.querySelectorAll('.dockbtn')){
  // 단축키는 올릴 때마다 새로 읽는다. 사이드바를 연 채로 chrome://extensions/shortcuts 에서 바꾼 글쇠는 알림이 오지 않는다.
  const tell=()=>{
    dockOn=button;dockSay();
    shownKeys().then(keys=>{dockKeys=keys;if(dockOn===button)dockSay();}).catch(()=>{});
  };
  const quiet=()=>{dockOn=null;dockSay();};
  button.addEventListener('mouseenter',tell);button.addEventListener('focus',tell);
  button.addEventListener('mouseleave',quiet);button.addEventListener('blur',quiet);
}
function showPage(name){
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('selected',b.dataset.page===name));
  document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==name);
  notice();pageShown(name);
}
let pageBefore='notes';
event('dock-settings','click',()=>{
  if($('settings').hidden){pageBefore=document.querySelector('.page:not([hidden])')?.id||'notes';showPage('settings');}
  else showPage(pageBefore);
});
event('settings-close','click',()=>showPage(pageBefore));

// ── 화면 글꼴 ───────────────────────────────────────────────────────────
// 글꼴은 기기마다 다르게 깔려 있다. 윈도우에만 있는 맑은 고딕을 맥까지 따라가면 안 되므로
// 동기화하지 않고 이 기기에만 저장한다.
const UI_FONTS={
  auto:"-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Pretendard Variable','Segoe UI',sans-serif",
  malgun:"'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo',sans-serif",
  gulim:"'Gulim','굴림','AppleGothic',sans-serif",
  dotum:"'Dotum','돋움','Apple SD Gothic Neo',sans-serif",
  pretendard:"'Pretendard Variable',sans-serif",
  apple:"'Apple SD Gothic Neo','Pretendard Variable',sans-serif"
};
// 굵기가 400·700 둘뿐인 글꼴들. 600 을 흉내 내면 획이 뭉개지므로 700 으로 올린다.
const UI_CRISP=new Set(['malgun','gulim','dotum']);
function trackText(step){return step?((step>0?'+':'')+(step/10).toFixed(1)+'px'):'기본';}
function applyLook(font,size,track){
  const pick=UI_FONTS[font]?font:'auto';
  const root=document.documentElement;
  const step=Math.max(-4,Math.min(12,Math.round(Number(track)||0)));
  root.style.setProperty('--ui-font',UI_FONTS[pick]);
  root.style.setProperty('--ui-size',Math.max(12,Math.min(19,Number(size)||14))+'px');
  root.style.setProperty('--ui-track',(step/10)+'px');
  if(UI_CRISP.has(pick))root.setAttribute('data-crisp','1'); else root.removeAttribute('data-crisp');
  // 또렷한 글꼴은 이미 0 에서 시작하므로 따로 덮어쓸 것이 없다. 그 밖의 글꼴에서 자간을
  // 건드린 때에만, 제목마다 손으로 넣어 둔 음수 자간까지 이 값으로 바꾼다.
  if(step&&!UI_CRISP.has(pick))root.setAttribute('data-track','1'); else root.removeAttribute('data-track');
}
async function loadLook(){
  const saved=await chrome.storage.local.get(['uiFont','uiSize','uiTrack']);
  const font=UI_FONTS[saved.uiFont]?saved.uiFont:'auto';
  const size=Math.max(12,Math.min(19,Number(saved.uiSize)||14));
  const track=Math.max(-4,Math.min(12,Math.round(Number(saved.uiTrack)||0)));
  $('ui-font').value=font;$('ui-size').value=String(size);$('ui-size-out').textContent=size+'px';
  $('ui-track').value=String(track);$('ui-track-out').textContent=trackText(track);
  applyLook(font,size,track);
}
async function saveLook(){
  const font=$('ui-font').value,size=Number($('ui-size').value),track=Number($('ui-track').value);
  $('ui-size-out').textContent=size+'px';$('ui-track-out').textContent=trackText(track);
  applyLook(font,size,track);
  await chrome.storage.local.set({uiFont:font,uiSize:size,uiTrack:track});
}
event('ui-font','change',saveLook);
event('ui-size','input',saveLook);
event('ui-track','input',saveLook);
loadLook().catch(()=>{});
// 도크를 모니터 끝에 붙는 막대(다있쌤판서통합앱)로 띄운다. 앱이 그린다. 앱이 없으면 단추 줄 하나짜리 작은 창을 연다 —
// 처음에는 화면 위쪽 가운데이고, 한 번 옮기면 그 자리를 기억해 다음에도 거기서 열린다.
event('dock-pop','click',async()=>{
  const {app}=await api('dock-pop',{room:roomHere()});
  notice(app?'다있쌤판서통합앱을 모니터 끝에 띄웠습니다. 필통에 마우스를 올리면 펼쳐지고, 화살표를 누르면 그쪽 끝으로 옮겨 갑니다.':'도크 창을 띄웠습니다. 제목 표시줄을 끌어 원하는 자리에 두세요.');
});
event('dock-present','click',async()=>{$('present-start').click();});
event('dock-stop','click',async()=>{$('present-stop').click();});
event('dock-focus','click',()=>{$('present-focus').click();});
event('dock-board','click',()=>{$('present-board').click();});
event('dock-snip','click',()=>{$('pin-snip').click();});
// ‘클립보드를 화면에 붙이기’ 는 도크에서 뺐다(자리가 모자라 단추가 아랫줄로 내려갔다).
// 발표 탭의 같은 단추와 단축키(⌃⌥V · Ctrl+Alt+V)로 그대로 쓸 수 있고, 따로 띄운 도크 창에는 남아 있다.
event('dock-pins','click',()=>{$('pin-clear').click();});
event('dock-through','click',()=>{$('pin-through').click();});
// 설정은 바꾸는 즉시 저장한다. 예전에는 맨 아래 ‘설정 저장’ 을 눌러야만 저장됐는데, 그 사이에
// 상태가 한 번 다시 그려지면(잠금·해제·자리 비움 등) 저장 안 된 체크가 원래대로 돌아갔다.
// ‘잠그기를 껐는데 돌아와 보니 켜져 있다’ 가 이것이다. 이 값들은 chrome.storage.local 이라
// 기기마다 따로이며 다른 컴퓨터와 동기화되지 않는다.
async function saveSettings(){
  const name=$('settings-name').value.trim()||profileState?.name||'내 프로필';
  await renderState(await api('settings',{name,idleMinutes:$('idle').value,startLocked:$('start-locked').checked,lockOnAway:$('lock-away').checked,wheelZoom:$('wheel-zoom').checked}));
}
event('settings-form','submit',async e=>{e.preventDefault();await saveSettings();notice('설정을 저장했습니다.');});
for(const id of ['start-locked','lock-away','wheel-zoom','idle'])event(id,'change',async()=>{await saveSettings();notice('저장했습니다 — 이 컴퓨터에만 적용됩니다.');});
for(const button of document.querySelectorAll('nav button'))button.addEventListener('click',()=>{
  // 예전에는 다른 탭으로 가면 북마크 목록을 비우고(closeVault — 암호 보관함 시절의 동작), 돌아와도 다시 읽지 않아
  // 빈 목록으로 보였다(사용자 보고: 북마크가 사라졌다 다시 나타남 — 실제 Chrome 에서 재현). 비우지 않고, 돌아올 때 새로 읽는다.
  if(button.dataset.page==='vault')loadMarks().catch(error=>notice(error.message));
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('selected',b===button));
  // 설정도 page 로 취급한다. 탭을 고르면 같이 닫힌다.
  document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==button.dataset.page);notice();pageShown(button.dataset.page);
  if(button.dataset.page==='presenter')refreshPresenter();
});
function updateCount(){const count=new TextEncoder().encode($('note').value).length;$('note-count').textContent=count.toLocaleString()+' / 5,500 B';}
function startNote(){secretOpenId=null;currentSecret=false;coverNote(false);currentNoteId=crypto.randomUUID();unsavedNote=true;editingNote=false;$('note').value='';$('note-title').value=stampTitle();updateCount();}
// 탭을 눌러 고른 비밀 메모는 바로 PIN 을 묻는다(사이드바를 열 때 저절로 묻지는 않는다).
async function pickNote(id,ask=false){
  if(id!==currentNoteId)secretOpenId=null;
  currentNoteId=id;unsavedNote=false;editingNote=false;await loadNotes();await loadClip();
  if(ask&&secretCovered())await openSecret();
}
// One click per note: the strip scrolls sideways once more notes exist than fit.
let shownTab=null;
function renderTabs(list){
  const strip=$('note-tabs');strip.replaceChildren();
  const entries=[...list.map(note=>({id:note.id,label:note.current.title,secret:note.current.secret}))];
  if(unsavedNote&&currentNoteId)entries.unshift({id:currentNoteId,label:$('note-title').value||'새 메모'});
  for(const entry of entries){
    const tab=document.createElement('button');
    tab.type='button';tab.className='note-tab';tab.textContent=entry.label;tab.title=entry.label;
    tab.setAttribute('role','tab');tab.dataset.id=entry.id;tab.draggable=true;tab.classList.toggle('secret',!!entry.secret);
    const chosen=entry.id===currentNoteId;
    tab.setAttribute('aria-selected',String(chosen));
    tab.classList.toggle('selected',chosen);
    tab.onclick=()=>{if(entry.id!==currentNoteId||secretCovered())pickNote(entry.id,true).catch(error=>notice(error.message));};
    strip.append(tab);
    // 글자를 칠 때마다 스크롤하면 Windows IME 의 조합이 끊긴다. 고른 메모가 바뀐 때만 옮긴다.
    if(chosen&&shownTab!==entry.id){shownTab=entry.id;requestAnimationFrame(()=>tab.scrollIntoView({block:'nearest',inline:'nearest'}));}
  }
}
async function loadNotes(){
  if(!profileState?.configured||profileState.locked)return;
  const [all,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(['draftNotes','pendingNotes','noteSyncError'])]);
  if(profileState.locked)return;
  const pending=local.pendingNotes||{},drafts=local.draftNotes||{},syncError=local.noteSyncError||'';
  // Writes waiting to sync are this device's newest copy, and a draft too large to sync must stay listed.
  const merged={...all};
  for(const [id,value] of Object.entries(pending))merged[noteKey(value.device||device,id)]=value;
  for(const [id,value] of Object.entries(drafts))if(!merged[noteKey(value.device||device,id)])merged[noteKey(value.device||device,id)]=value;
  const list=noteList(merged);
  if(!unsavedNote&&!list.some(note=>note.id===currentNoteId))currentNoteId=list[0]?.id||null;
  if(!currentNoteId)startNote();
  noteOrder=all.noteOrder?.ids||[];
  renderTabs(applyOrder(list,noteOrder));renderPins(list);showPin(list);
  const note=list.find(item=>item.id===currentNoteId);
  const shown=(syncError&&drafts[currentNoteId])||note?.current||null;
  currentSecret=!unsavedNote&&!!(shown?.secret||note?.current.secret);
  $('note-secret').checked=currentSecret;
  // 잠긴 비밀 메모는 글을 화면(DOM)에 아예 넣지 않는다. 저장도 막는다(빈 글상자가 메모를 덮어쓰지 않게 — saveNote).
  if(secretCovered()){
    editingNote=false;coverNote(true);
    $('note').value='';setBox($('note-title'),shown?.title||'비밀 메모');$('note-count').textContent='🔒';
    $('note-versions').replaceChildren();$('version-count').textContent='';
    $('note-status').textContent='비밀 메모 · 잠김';
    return;
  }
  coverNote(false);
  if(!editingNote){setBox($('note'),shown?.text||'');setBox($('note-title'),shown?.title||$('note-title').value||'새 메모');updateCount();}
  $('note-status').textContent=syncError?'로컬 보관 · 동기화 오류':Object.keys(pending).length?'이 기기에 저장 · 동기화 대기':'Chrome 동기화 저장소 사용';
  if(syncError)notice(syncError);
  const others=(note?.versions||[]).filter(v=>!v.deleted&&v.key!==shown?.key);
  $('note-versions').replaceChildren();$('version-count').textContent=`(${others.length})`;
  for(const v of others){
    const div=document.createElement('div');div.className='version';
    const title=document.createElement('small');title.textContent=(v.device===device?'이 기기':'기기 '+v.device?.slice(0,6))+' · '+new Date(v.time).toLocaleString();
    const p=document.createElement('p');p.textContent=v.text||'(빈 메모)';
    const b=document.createElement('button');b.className='secondary';b.textContent='이 내용을 편집';b.onclick=async()=>{if(editingNote&&$('note').value!==v.text){download('메모-편집사본.txt',$('note').value,'text/plain;charset=utf-8');}editingNote=true;$('note').value=v.text;updateCount();await saveNote().catch(e=>notice(e.message));};
    div.append(title,p,b);$('note-versions').append(div);
  }
}
async function loadClip(){
  const local=await chrome.storage.local.get(['clipboardImport','clipError','noteImages']);
  const on=!!local.clipboardImport,error=local.clipError||'';
  $('clip-toggle').checked=on;
  // 켜 두었는데 도우미가 오류를 알렸으면 ‘오류’, 연결이 끊겨 꺼졌으면 ‘연결 안 됨’. 까닭은 바로 아래 줄에 남긴다
  // (예전에는 잠깐 뜨는 알림에만 있어 무엇을 해야 할지 몰랐다 — 사용자 보고, 윈도우).
  $('clip-state').textContent=error?(on?'오류':'연결 안 됨'):on?'가져오는 중':'꺼짐';
  $('clip-state').classList.toggle('on',on&&!error);
  $('clip-toggle').closest('.opt').classList.toggle('bad',!!error);
  $('clip-why').textContent=error;$('clip-why').hidden=!error;
  const note=currentNoteId;
  const shots=[...((local.noteImages||{})[note]||[])].sort((a,b)=>(a.time||0)-(b.time||0));
  $('shots').hidden=!shots.length||secretCovered();
  $('image-count').textContent=shots.length?`(${shots.length})`:'';
  const box=$('note-images');
  if(secretCovered()){box.replaceChildren();return;}
  const blobs=await pastedBlobs(shots.map(shot=>shot.id)).catch(()=>new Map());
  // 원본을 읽는 사이 다른 메모로 옮겼거나 잠겼으면 그리지 않는다(그 뒤의 loadClip 이 그린다).
  if(note!==currentNoteId||secretCovered())return;
  for(const url of shotURLs)URL.revokeObjectURL(url);
  shotURLs=[];
  box.replaceChildren();
  // 오래된 그림이 위, 새로 붙인 그림이 아래로 쌓인다(사용자 요청).
  for(const shot of shots){
    const blob=blobs.get(shot.id)||null;
    const card=document.createElement('figure');card.className='shot';
    const image=document.createElement('img');image.alt=shot.name;
    image.onerror=()=>{image.removeAttribute('src');image.classList.add('missing');};
    if(blob){const url=URL.createObjectURL(blob);shotURLs.push(url);image.src=url;}
    else if(shot.thumb)image.src='data:image/png;base64,'+shot.thumb; else image.classList.add('missing');
    const caption=document.createElement('figcaption');
    const meta=document.createElement('div');meta.className='shot-meta';
    const name=document.createElement('small');name.textContent=shot.name;
    const size=document.createElement('small');size.textContent=`${shot.width}×${shot.height} · `+(blob?'이 컴퓨터':shot.file?'바탕화면 캡처이미지':'미리보기만');
    meta.append(name,size);
    const copy=document.createElement('button');copy.className='secondary';copy.type='button';copy.textContent='복사';
    copy.onclick=async()=>{
      try{
        notice();
        // 원본이 없으면(백업에서 되살린 그림 등) 미리보기라도 올린다.
        if(blob)await copyImage(blob);
        else if(shot.file)await api('clip-copy',{file:shot.file});
        else await copyImage(await (await fetch('data:image/png;base64,'+shot.thumb)).blob());
        notice('그림을 클립보드에 올렸습니다. 붙여넣을 곳에서 Ctrl+V(Mac은 Command+V) 하세요.');
      }catch(error){notice(error.message);}
    };
    caption.append(meta,copy);
    if(blob){
      const edit=document.createElement('button');edit.className='quiet';edit.type='button';edit.textContent='크게 · 편집';
      edit.onclick=async()=>{try{notice();await chrome.tabs.create({url:editorURL(await putShot(blob,{title:shot.name}))});}catch(error){notice(error.message);}};
      caption.append(edit);
    }
    const drop=document.createElement('button');drop.className='quiet';drop.type='button';drop.textContent='빼기';
    drop.onclick=async()=>{try{notice();await api('clip-remove',{id:shot.id,note});await pastedDrop(shot.id).catch(()=>{});await loadClip();}catch(error){notice(error.message);}};
    caption.append(drop);
    card.append(image,caption);box.append(card);
  }
  sweepPasted(local.noteImages||{});
}
event('clip-toggle','change',async()=>{
  const on=$('clip-toggle').checked;
  try{await api('clip-toggle',{on});}finally{await loadClip();}
  if(on)notice('켠 뒤에 복사하거나 캡처한 내용만 가져옵니다. 비밀번호 같은 민감한 내용이 클립보드에 들어오면 그대로 메모에 남습니다.');
});
// 서비스 워커가 끊긴 순간(꺼지는 중 · 충돌 · 업데이트)에 보낸 저장은 답 없이 실패한다. 화면에는 글이 남아 있어 저장된 줄 알고
// 사이드바를 닫으면 메모가 통째로 사라졌다(사용자 보고, 재현: 저장 순간에 끊으면 40번 중 8번). 같은 글을 다시 보내도 결과가
// 같으므로 곧 다시 보낸다. 다시 보낸 옛 글이 새 글을 덮지 않게 저장은 한 줄로 세우고, 글은 부른 순간의 것을 그대로 보낸다.
const LINK_LOST=/message channel closed|message port closed|Receiving end does not exist|Could not establish connection|확장에 연결할 수 없습니다/i;
let saveChain=Promise.resolve(),saveBroken=false;
async function saveNote(){
  if(!currentNoteId||secretCovered())return;
  if(!$('note-title').value.trim())$('note-title').value=stampTitle();
  const id=currentNoteId,data={id,title:$('note-title').value,text:$('note').value,tag:windowTag};
  const job=saveChain.then(async()=>{
    for(let tries=0;;tries++){
      try{const saved=await api('note-save',data);saveBroken=false;return saved;}
      catch(error){
        if(!LINK_LOST.test(String(error?.message)))throw error;
        if(tries>=3){saveBroken=true;throw new Error('메모를 저장하지 못했습니다. 글은 아직 화면에만 있으니 사이드바를 닫지 말고 잠시 뒤 다시 입력해 주세요.');}
        await new Promise(resolve=>setTimeout(resolve,300));
      }
    }
  });
  saveChain=job.catch(()=>{});
  const saved=await job;
  if(id!==currentNoteId)return;      // 저장을 기다리는 사이 다른 메모로 옮겼다
  myRevision=saved?.revision||'';
  unsavedNote=false;$('note-status').textContent='이 기기에 저장 · 동기화 대기';
}
// 글자마다 저장하면 저장 -> 저장소 변경 -> 다시 그리기가 타건 속도로 돌아 IME 를 덮친다.
// 손이 잠깐 멈추면 한 번만 쓴다. 조합이 끝나거나 글상자를 떠날 때도 바로 밀어 넣는다.
let saveTimer=0;
function saveSoon(){
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>{saveTimer=0;saveNote().catch(e=>notice(e.message));},350);
}
async function saveNow(){clearTimeout(saveTimer);saveTimer=0;await saveNote();}
event('note','input',()=>{editingNote=true;updateCount();saveSoon();});
event('note-title','input',()=>{editingNote=true;saveSoon();});
event('note','blur',async()=>{composing=false;await saveNow();});
event('note-title','blur',async()=>{composing=false;await saveNow();});
watchIME('note');watchIME('note-title');

event('add-note','click',async()=>{startNote();renderTabs(noteList(await chrome.storage.sync.get(null)));$('note-title').select();});
event('delete-note','click',async()=>{
  if(!currentNoteId)return;
  if(unsavedNote){startNote();notice('저장하지 않은 새 메모를 비웠습니다.');return;}
  if(!confirm(`“${$('note-title').value}” 메모를 지울까요? 다른 기기에서도 사라집니다.`))return;
  await api('note-delete',{id:currentNoteId});
  currentNoteId=null;editingNote=false;unsavedNote=false;
  await loadNotes();notice('메모를 지웠습니다.');
});
event('save-note','click',async()=>{await saveNow();await api('note-flush');editingNote=false;await loadNotes();});
event('print-note','click',async()=>{
  const shots=[...$('note-images').querySelectorAll('img')].filter(image=>image.getAttribute('src')).map(image=>image.src);
  await chrome.storage.local.set({printJob:{title:$('note-title').value||'메모',text:$('note').value,shots,time:Date.now()}});
  await chrome.tabs.create({url:chrome.runtime.getURL('print.html')});
});
event('export-note','click',()=>download(($('note-title').value||'빠른-메모')+'.txt',$('note').value,'text/plain;charset=utf-8'));
// 발표 도우미 앱을 확장 안에 넣어 두고 그대로 내려받게 한다. 파일을 따로 주고받지 않아도
// 되니 남에게 건넬 때 ZIP 하나로 끝난다. 설치는 사람이 해야 한다 — 확장은 남의 컴퓨터에
// 프로그램을 설치할 수 없다(브라우저가 그렇게 두지 않는다).
const RELEASES='https://github.com/janghwansangai/daissam-toolkit/releases/latest';
const RELEASE_API='https://api.github.com/repos/janghwansangai/daissam-toolkit/releases/latest';
const SITE='https://daissam-toolkit.janhan97.workers.dev/';
const APPS={
  mac:{file:'presenter/macos.zip',name:'다있쌤-발표도우미-맥.zip',asset:'browser-sheriff-presenter-macos-'},
  win:{file:'presenter/windows.zip',name:'다있쌤-발표도우미-윈도우.zip',asset:'browser-sheriff-presenter-windows-'}
};
async function getApp(which,button){
  const app=APPS[which];
  button.classList.add('busy');button.disabled=true;
  const was=button.textContent;button.textContent='준비 중…';
  try{
    // 스토어 판에는 앱 파일이 들어 있지 않다(스토어는 실행 파일을 받지 않는다). 없는 확장 파일을 fetch 하면
    // 404 가 아니라 예외가 난다 — 예전에는 그 예외가 그대로 ‘Failed to fetch’ 로 보였다(사용자 보고).
    let reply=null;
    try{ reply=await fetch(chrome.runtime.getURL(app.file)); }catch{ reply=null; }
    if(!reply?.ok){
      button.textContent='내려받는 중…';
      try{
        const rel=await (await fetch(RELEASE_API)).json();
        const asset=(rel.assets||[]).find(a=>a.name.startsWith(app.asset));
        if(!asset)throw Error();
        const file=await fetch(asset.browser_download_url);
        if(!file.ok)throw Error();
        download(app.name,await file.blob(),'application/zip');
        notice(`${app.name} 을 내려받았습니다(${rel.tag_name}). 압축을 풀고 위 설명대로 설치하세요.`);
      }catch{
        await chrome.tabs.create({url:SITE+'#download'});
        notice('열린 다있쌤 사이트에서 ‘'+(which==='mac'?'맥용':'윈도우용')+' 받기’를 눌러 내려받으세요.');
      }
      return;
    }
    const blob=await reply.blob();
    if(!blob.size)throw Error('앱 파일이 비어 있습니다.');
    download(app.name,blob,'application/zip');
    notice(`${app.name} 을 내려받았습니다. 압축을 풀고 위 설명대로 설치하세요.`);
  } finally { button.classList.remove('busy');button.disabled=false;button.textContent=was; }
}
event('get-mac','click',e=>getApp('mac',e.currentTarget));
// 처음 화면에서도 바로 받게 한다(스토어로 설치하면 앱이 따로라 처음에 알려야 한다 — 사용자 요청). 이 컴퓨터에 맞는 쪽.
{
  const mac=/Mac/i.test(navigator.platform||navigator.userAgent);
  $('gate-get-app').textContent=mac?'맥용 발표 도우미 앱 받기':'윈도우용 발표 도우미 앱 받기';
  event('gate-get-app','click',e=>getApp(mac?'mac':'win',e.currentTarget));
}
event('get-win','click',e=>getApp('win',e.currentTarget));
// 쓰는 컴퓨터에 맞는 쪽을 먼저 보여 준다.
(()=>{
  const mac=/Mac/i.test(navigator.platform||navigator.userAgent);
  const first=mac?$('get-mac'):$('get-win');
  first.classList.remove('secondary');first.className='primary';
  first.parentElement.prepend(first);
})();
// The async API needs clipboard permission; execCommand still covers the cases where it is refused.
async function copyText(text){
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  const focused=document.activeElement;
  const area=document.createElement('textarea');area.value=text;area.readOnly=true;
  area.style.cssText='position:fixed;top:-1000px;left:-1000px;opacity:0';
  document.body.append(area);area.select();area.setSelectionRange(0,text.length);
  let copied=false;try{copied=document.execCommand('copy');}catch{}
  area.remove();focused?.focus?.({preventScroll:true});
  return copied;
}
event('copy-note','click',async()=>{
  const text=$('note').value;
  if(!text.trim()){notice('복사할 메모 내용이 없습니다.');return;}
  if(!await copyText(text))throw Error('클립보드에 복사하지 못했습니다. 텍스트 내보내기로 파일에 저장하세요.');
  notice('메모를 복사했습니다. 붙여넣을 곳에서 Ctrl+V(Mac은 Command+V) 하세요.');
});
// ── 발표 단축키 ──────────────────────────────────────────────────────────────
// 맥과 윈도우는 운영체제가 미리 가져간 조합이 서로 달라 한 벌로 맞출 수 없다. 두 벌을
// 따로 보관하고, 이 컴퓨터의 운영체제에 맞는 벌만 발표 도우미 앱으로 보낸다. 다른 벌은
// 그 컴퓨터의 사이드바가 같은 저장소에서 읽어 자기 앱에 보낸다.
const THIS_OS=/Mac/i.test(navigator.userAgent)?'mac':'win';
const OS_NAME={mac:'맥',win:'윈도우'};
let hotkeys={mac:{...HOT_DEFAULTS},win:{...HOT_DEFAULTS}};
let hotOS=THIS_OS,hotArmed=null,boardKey='',boardSwap='',boardFresh='';
const OS_RULES={
  mac:'맥이 먼저 가져가는 조합은 고를 수 없게 막아 두었습니다 — Command(⌘) 조합 전체, Option+Shift(특수문자 입력), F1~F12(밝기·미션 컨트롤·VoiceOver), 수정 키 하나만 쓰는 조합. ⌃⌥(Control+Option) 조합이 가장 안전합니다.',
  win:'윈도우가 먼저 가져가는 조합은 고를 수 없게 막아 두었습니다 — Windows(⊞) 키 조합 전체, Alt+Shift(키보드 배열 바꾸기), Alt+Tab·Alt+F4·Ctrl+Alt+Del·Ctrl+Shift+Esc, F1~F12, 수정 키 하나만 쓰는 조합. Ctrl+Shift 조합은 고를 수는 있지만 Chrome과 겹치므로 Ctrl+Alt 조합을 권합니다.'
};
const OS_ENTRY={
  mac:'메뉴 막대의 돋보기 아이콘에서 발표를 시작합니다. 발표 중에는 화면이 메뉴 막대를 덮으므로 Esc로 끝냅니다. 핀 단축키는 앱만 켜져 있으면 발표 전에도 듣습니다.',
  win:'트레이(시계 옆) 아이콘을 오른쪽 클릭해 발표를 시작합니다. 발표 중에는 Esc로 끝냅니다. 단축키는 앱만 켜져 있으면 발표 전에도 듣습니다.'
};
function showHotkeys(){
  const set=hotkeys[hotOS]||HOT_DEFAULTS;
  for(const action of HOT_ORDER){
    const chip=$('key-'+action);
    const armed=hotArmed===action;
    chip.textContent=armed?'누르세요…':hotShow(set[action],hotOS);
    chip.classList.toggle('armed',armed);
    chip.title=HOT_LABEL[action]+' 단축키를 바꾸려면 누르세요';
  }
  $('os-mac').classList.toggle('selected',hotOS==='mac');
  $('os-win').classList.toggle('selected',hotOS==='win');
  // 판서 단축키는 정해져 있다. 같은 조합을 다른 기능에 주면 앱이 비켜 가고, 어디로 비켰는지는 앱이 알려 준다.
  $('key-board').textContent=hotShow(hotOS===THIS_OS&&boardKey||'ctrl+alt+W',hotOS);
  // 켜 둔 동안에만 듣는 짧은 글쇠(v0.48.1). 이것을 모르는 옛 앱이면 앱이 아는 긴 것을 보여 준다.
  $('key-swap').textContent=hotShow(hotOS===THIS_OS&&boardSwap||'alt+A',hotOS);
  // 모두 지우고 새로 쓰기(v0.50.0). 이것을 모르는 옛 앱(null)이면 듣지 않는 글쇠를 알려 주지 않는다.
  $('fresh-say').hidden=hotOS===THIS_OS&&boardFresh===null;
  $('key-fresh').textContent=hotShow(hotOS===THIS_OS&&boardFresh||'alt+D',hotOS);
  $('key-wheel').textContent=(hotOS==='mac'?'⌃⌥':'Ctrl+Alt')+' 휠';
  $('key-wheel-ring').textContent=(hotOS==='mac'?'⌃⌥⇧':'Ctrl+Alt+Shift')+' 휠';
  $('presenter-entry').textContent=hotOS==='mac'?'메뉴 막대에서도':'트레이에서도';
  $('os-note').textContent=hotOS===THIS_OS
    ?'이 컴퓨터('+OS_NAME[hotOS]+')의 단축키입니다. 바꾸면 발표 도우미 앱에 바로 적용됩니다.'
    :OS_NAME[hotOS]+' 컴퓨터용 단축키입니다. 여기서 미리 정해 두면, 그 컴퓨터에서 같은 프로필로 켤 때 그대로 적용됩니다. 이 컴퓨터('+OS_NAME[THIS_OS]+')에는 적용되지 않습니다.';
  $('os-rules').textContent=OS_RULES[hotOS];
  $('presenter-entry-hint').textContent=OS_ENTRY[hotOS];
}
async function loadHotkeys(){
  const saved=(await chrome.storage.sync.get('hotkeys')).hotkeys;
  for(const os of ['mac','win'])hotkeys[os]=hotClean(saved&&saved[os]);
  showHotkeys();
}
async function hotSave(){
  showHotkeys();
  await chrome.storage.sync.set({hotkeys});
  // 앱에는 이 컴퓨터의 벌만 보낸다. 조절값과 같은 길로 실어 보내 따로 오갈 일이 없다.
  keyPush={want:'',tries:0,at:0};
  applyPresenterState(await api('presenter-command',knobPayload()).catch(()=>null));
}
for(const action of HOT_ORDER)event('key-'+action,'click',()=>{
  hotArmed=hotArmed===action?null:action;
  $('key-state').textContent=hotArmed
    ?HOT_LABEL[action]+' — 새 조합을 그대로 눌러 주세요. Esc로 그만둡니다.'
    :'키 칸을 누르고 새 조합을 누르세요.';
  showHotkeys();
});
// 잡는 중에는 이 창의 다른 단축키보다 먼저 가로챈다(capture). 브라우저가 먼저 가져가는
// 조합은 여기까지 오지 않으므로, 그때는 다른 조합을 고르도록 안내만 한다.
document.addEventListener('keydown',e=>{
  if(!hotArmed)return;
  e.preventDefault();e.stopPropagation();
  const action=hotArmed;
  if(e.key==='Escape'){hotArmed=null;showHotkeys();$('key-state').textContent='그만두었습니다. 단축키는 그대로입니다.';return;}
  const combo=hotFromEvent(e);
  if(!combo){$('key-state').textContent='수정 키만 눌렀습니다. 글자나 숫자를 함께 눌러 주세요.';return;}
  const verdict=hotCheck(combo,hotOS,action,hotkeys[hotOS]);
  if(!verdict.ok){$('key-state').textContent=verdict.why;return;}
  hotArmed=null;hotkeys[hotOS][action]=combo;
  $('key-state').textContent=HOT_LABEL[action]+' → '+hotShow(combo,hotOS)+(verdict.warn?' · '+verdict.warn:' 로 바꿨습니다.');
  hotSave().catch(err=>notice(err.message));
},true);
event('os-mac','click',()=>{hotArmed=null;hotOS='mac';showHotkeys();});
event('os-win','click',()=>{hotArmed=null;hotOS='win';showHotkeys();});
event('key-reset','click',async()=>{
  hotArmed=null;hotkeys[hotOS]={...HOT_DEFAULTS};
  $('key-state').textContent=OS_NAME[hotOS]+' 단축키를 기본 조합으로 되돌렸습니다.';
  await hotSave();
});
// Read the live binding so a shortcut the user changed in Chrome is never shown wrong.
async function loadShortcuts(){
  $('key-note').textContent='바꾸려면 키 칸을 누르고 새 조합을 그대로 누르세요. 수정 키(Control·Alt·Shift) 두 개 이상과 글자·숫자 하나를 함께 눌러야 합니다. 브라우저가 먼저 가져가는 조합은 여기서 눌러도 잡히지 않습니다 — 그럴 때는 Control+Alt 조합을 쓰세요.';
  await loadHotkeys().catch(()=>{showHotkeys();});
  try{const lock=(await chrome.commands.getAll()).find(c=>c.name==='lock-profile-key');$('lock-key').textContent=lock?.shortcut||'정하지 않음 (chrome://extensions/shortcuts 에서 정할 수 있습니다)';}
  catch{$('lock-key').textContent='정하지 않음';}
}
event('edit-shortcut','click',()=>chrome.tabs.create({url:'chrome://extensions/shortcuts'}));
const PRESENT_DEFAULTS={dim:45,blur:10,ringSize:44,ring:'#dff39c'};
let presentKnobs={...PRESENT_DEFAULTS};
function showKnobs(){
  $('dim').value=presentKnobs.dim;$('dim-out').textContent=presentKnobs.dim+'%';
  $('blur').value=presentKnobs.blur;$('blur-out').textContent=presentKnobs.blur+'단계';
  $('ring-size').value=presentKnobs.ringSize;$('ring-size-out').textContent=presentKnobs.ringSize+'px';
  $('ring-color').value=presentKnobs.ring;
}
async function loadKnobs(){
  const {presentKnobs:saved}=await chrome.storage.local.get('presentKnobs');
  presentKnobs={...PRESENT_DEFAULTS,...(saved||{})};
  showKnobs();showFocus();
}
// 앱은 소수 배율을 받으므로 어둡기만 백분율에서 바꿔 보낸다.
function knobPayload(){return {dim:presentKnobs.dim/100,blur:presentKnobs.blur,ringSize:presentKnobs.ringSize,ring:presentKnobs.ring,keys:hotText(hotkeys[THIS_OS])};}
async function present(action){return api('presenter-command',{action,...knobPayload()});}
// 조절값은 끄는 동안 input 이 쉼 없이 온다. 그때마다 앱까지 보내면 윈도우에서는 한 건마다
// 도우미 프로세스가 새로 떠 손에 느껴지게 느려졌다(윈도우 세션 실측). 120ms 모아 마지막
// 값만 보낸다 — 눈으로는 바로 따라오고, 보내는 횟수는 크게 줄어든다.
let knobTimer=0;
async function knobChanged(){
  showKnobs();
  await chrome.storage.local.set({presentKnobs});
  clearTimeout(knobTimer);
  knobTimer=setTimeout(()=>{ api('presenter-command',knobPayload()).catch(()=>{}); },120);
}
let focusOn=false,presenting=false,boardOn=false,pinCount=0,throughCount=0;
// 집중 모드는 발표 중에만 뜻이 있다. 앱이 알려 준 상태 그대로 버튼을 맞춘다.
function showFocus(){
  // 어떤 버튼도 잠그지 않는다. 앱이 시작되는 데 시간이 걸려 상태를 늦게 알려 주면
  // 그 버튼이 영영 눌리지 않는 채로 남는다(v0.12.0 과 같은 실수). 안내는 앱이 직접 한다.
  $('present-focus').setAttribute('aria-checked',String(focusOn));
  $('present-board').setAttribute('aria-checked',String(boardOn));
  $('present-focus').title='포인터 둘레만 남기고 바깥을 가립니다. 발표 중에만 듣습니다.';
  $('present-start').classList.toggle('go',!presenting);
  $('present-stop').classList.toggle('go',presenting);
  $('pin-count').textContent=pinCount?(pinCount+'개'):'';
  $('pin-through').setAttribute('aria-checked',String(throughCount>0));
  $('through-count').textContent=throughCount?(throughCount+'개 통과 중'):'';
  // 도크는 모든 탭에서 보인다. 상태를 색으로만 알린다.
  $('dock-present').classList.toggle('on',presenting);
  $('dock-focus').classList.toggle('on',focusOn);
  $('dock-board').classList.toggle('on',boardOn);
  $('dock-pins').classList.toggle('on',pinCount>0);
  $('dock-through').classList.toggle('on',throughCount>0);
}
// 누른 직후 몇 초 동안은 앱이 아직 준비 중이라 옛 상태를 돌려준다. 그 답이 방금 누른 것과
// 어긋나면 버튼이 켜졌다 꺼졌다 한다. 뜻이 이루어질 때까지 어긋나는 답만 흘려보낸다.
let wish=null;
// 앱이 꺼져 있으면 도우미가 앱을 켜고 기다린다. 가상 머신에서는 그게 10초를 넘기기도
// 하므로, 그때까지는 누른 대로 둔 채 기다린다. 그래도 안 되면 정직하게 되돌아간다.
function wishFor(patch){ wish={...patch,until:Date.now()+16000}; }
// 앱이 지금 실제로 듣고 있는 단축키를 사이드바에 알린다. 예전에는 보내기만 하고 닿았는지
// 몰라서, 중간에서 버려져도(background.js·윈도우 도우미의 이름 목록) 아무도 알 수 없었다.
// 어긋나면 이 컴퓨터의 벌을 다시 보낸다 — 다른 기기에서 바꾼 조합이 동기화로만 오고
// 이 컴퓨터의 앱에는 닿지 않던 것도 이것으로 맞춰진다.
let keyPush={want:'',tries:0,at:0};
function checkAppKeys(data){
  const box=$('key-app');
  const say=(text,kind='')=>{box.textContent=text;box.className='app-keys'+(kind?' '+kind:'');};
  if(typeof data.running!=='boolean'){
    say('발표 도우미 앱이 옛 버전이라 바꾼 단축키를 받지 못합니다. ‘발표 프로그램 다운로드’에서 새 앱을 받아 다시 설치해 주세요.','warn');return;
  }
  if(!data.running){say('발표 도우미 앱이 꺼져 있습니다. 단축키는 앱이 켜져 있을 때만 듣습니다 — ‘시작’을 누르면 앱이 켜집니다.');return;}
  const want=hotText(hotkeys[THIS_OS]);
  if(typeof data.keys!=='string'){
    say('발표 도우미 앱이 옛 버전이라 바꾼 단축키를 받지 못합니다. ‘발표 프로그램 다운로드’에서 새 앱을 받아 다시 설치해 주세요.','warn');return;
  }
  if(data.keys===want){keyPush={want,tries:0,at:0};say('✓ 발표 도우미 앱이 이 단축키로 듣고 있습니다.','ok');return;}
  if(keyPush.want!==want)keyPush={want,tries:0,at:0};
  if(keyPush.tries>=3){say('앱에 새 단축키를 세 번 보냈지만 적용되지 않았습니다. 메뉴 막대(윈도우는 트레이)에서 앱을 종료했다가 다시 켜 주세요.','warn');return;}
  if(Date.now()-keyPush.at<3000)return;
  keyPush.tries++;keyPush.at=Date.now();
  say('앱에 새 단축키를 보내는 중…');
  api('presenter-command',knobPayload()).then(applyPresenterState).catch(()=>{});
}
function applyPresenterState(data){
  if(!data||typeof data!=='object')return;
  checkAppKeys(data);
  if(wish&&Date.now()>wish.until)wish=null;
  const stale=(key,value)=>!!wish&&wish[key]!==undefined&&value!==wish[key];
  if(typeof data.presenting==='boolean'&&!stale('presenting',data.presenting))presenting=data.presenting;
  if(typeof data.focus==='boolean'&&!stale('focus',data.focus))focusOn=data.focus;
  boardOn=data.board===true;
  if(typeof data.boardKey==='string'&&data.boardKey!==boardKey){boardKey=data.boardKey;showHotkeys();}
  const swap=typeof data.boardSwap==='string'?data.boardSwap:typeof data.boardKey==='string'?data.boardKey:boardSwap;
  if(swap!==boardSwap){boardSwap=swap;showHotkeys();}
  const fresh=typeof data.boardFresh==='string'?data.boardFresh:typeof data.boardKey==='string'?null:boardFresh;
  if(fresh!==boardFresh){boardFresh=fresh;showHotkeys();}
  if(typeof data.pins==='number')pinCount=data.pins;
  if(typeof data.through==='number')throughCount=data.through;
  if(wish){
    let met=true;
    for(const key of ['focus','presenting'])if(wish[key]!==undefined&&data[key]!==wish[key])met=false;
    if(met)wish=null;
  }
  showFocus();
  showAppNotice(data);
}
// 앱이 사용자에게 건넨 말(저장 실패 · 디스플레이가 바뀌어 발표를 끝냄 등). 윈도우는 알림이 꺼진
// 컴퓨터에서 트레이 풍선이 아무것도 보여 주지 않아(실기기 확인) 그 말이 통째로 사라졌다.
// 도우미가 notice · noticeAtMs 를 실어 주면 1분 안의 새 소식만 한 번 보여 준다. 없으면 아무 일도 안 한다.
let appNoticeSeen='';
function showAppNotice(data){
  const text=typeof data.notice==='string'?data.notice.trim().slice(0,160):'';
  const at=Number(data.noticeAtMs);
  if(!text||!Number.isFinite(at)||at<=0)return;
  const mark=at+'|'+text;
  if(mark===appNoticeSeen||Math.abs(Date.now()-at)>60000)return;
  appNoticeSeen=mark;
  notice('발표 도우미: '+text);
}
async function refreshPresenter(){
  try{applyPresenterState(await api('presenter-command',{action:'state'}));}
  catch{
    presenting=false;focusOn=false;boardOn=false;showFocus();
    const box=$('key-app');box.className='app-keys warn';
    box.textContent='발표 도우미에 연결하지 못했습니다. 앱을 설치하고(맥은 메뉴 막대 → 클립보드 도우미 → 등록) Chrome 을 다시 켜 주세요.';
  }
}
// 앱이 화면을 준비하는 데 2~3초가 걸린다. 도우미는 0.4초 뒤에 답하므로 그 답은 아직 옛 상태다.
// 그 답을 그대로 믿으면 버튼이 눌러도 안 움직이는 것처럼 보인다. 누른 대로 먼저 움직이고,
// 잠시 뒤 몇 번 다시 읽어 실제 상태로 맞춘다.
function settleLater(){ for(const wait of [900,2200,4200,7200,11000,16500])setTimeout(()=>{refreshPresenter().catch(()=>{});},wait); }
event('present-start','click',async()=>{
  wishFor({presenting:true});presenting=true;showFocus();
  await present('start');
  notice('발표를 시작했습니다. 확대는 Control+Option+휠입니다.');
  settleLater();
});
event('present-stop','click',async()=>{
  wishFor({presenting:false,focus:false});
  presenting=false;focusOn=false;showFocus();
  await present('stop');
  notice('발표를 끝냈습니다.');
  settleLater();
});
event('present-focus','click',async()=>{
  const next=!focusOn;
  wishFor(next?{focus:true,presenting:true}:{focus:false});
  focusOn=next; if(next)presenting=true; showFocus();
  await present(next?'focus-on':'focus-off');
  notice(next?'집중 모드를 켭니다. 발표가 함께 켜집니다.':'집중 모드를 껐습니다.');
  settleLater();
});
// 화면에 판서하기. 켜고 끄는 것은 앱이 정하고(도구 상자에서도 끝낼 수 있다) 여기서는 앱이 알려 준 대로만 보여 준다.
event('present-board','click',async()=>{
  applyPresenterState(await present('board'));
  notice(boardOn?'화면에 바로 쓰세요. 화면을 넘기거나 프로그램을 바꿀 때는 오른쪽 상자의 ‘마우스’, 다시 쓸 때는 화면 끝의 연필을 누르세요. '+$('key-swap').textContent+' 로 오가고'+(boardFresh===null?'':', '+$('key-fresh').textContent+' 로 모두 지우고 새로 쓰고')+', 끝낼 때는 Esc 입니다.':'판서를 끝냈습니다. 다시 켜서 ↶ 를 누르면 되살아납니다.');
  settleLater();
});
// 화면 조각 핀. 발표 중이 아니어도 앱만 떠 있으면 쓸 수 있어 상태를 보고 막지 않는다.
event('pin-snip','click',async()=>{if(await hideThenPick('snip',''))return;applyPresenterState(await present('snip'));notice('화면에서 붙일 부분을 끌어 주세요. Esc 또는 오른쪽 클릭으로 취소합니다.');});
event('pin-clip','click',async()=>{applyPresenterState(await present('pin-clip'));notice('클립보드에 있던 그림이나 글을 화면에 붙였습니다.');});
event('pin-through','click',async()=>{
  // 핀 위에서만 켤 수 있으면 켜고 끄는 길이 어긋난다. 여기서 모든 핀을 한 번에 뒤집는다.
  applyPresenterState(await present('pins-through'));
  notice(throughCount?'핀이 클릭을 통과시킵니다. 다시 누르려면 이 스위치를 끄세요.':'핀을 다시 누를 수 있게 했습니다.');
});
event('pin-clear','click',async()=>{applyPresenterState(await present('pins-clear'));notice('붙여 둔 핀을 모두 닫았습니다.');});
event('dim','input',async()=>{presentKnobs.dim=Number($('dim').value);await knobChanged();});
event('blur','input',async()=>{presentKnobs.blur=Number($('blur').value);await knobChanged();});
event('ring-size','input',async()=>{presentKnobs.ringSize=Number($('ring-size').value);await knobChanged();});
event('ring-color','input',async()=>{presentKnobs.ring=$('ring-color').value;await knobChanged();});
function markRecords(all){return Object.entries(all).filter(([k,v])=>k.startsWith('marks_')&&v?.kind==='bookmarks'&&Array.isArray(v.items)).map(([,v])=>v);}
function closeVault(){vaultEpoch++;vaultItems=[];$('bookmarks').replaceChildren();}
async function loadMarks(){
  if(!profileState?.configured||profileState.locked)return;
  const all=await chrome.storage.sync.get(null);
  const snapshots=markRecords(all);
  // 망가진 항목 하나 때문에 목록 전체를 버리지 않는다. 건너뛴 것만 알린다.
  folderOrder=all.folderOrder?.ids||[];
  const read=snapshots.length?readBookmarks(snapshots):{items:[],skipped:0};
  vaultItems=read.items;
  if(read.skipped)notice(`형식이 맞지 않는 북마크 ${read.skipped}개는 보여 주지 않습니다(다른 기기의 옛 기록일 수 있습니다). 나머지는 그대로입니다.`);
  $('legacy-vault').hidden=!Object.keys(all).some(key=>key.startsWith('vault_'));
  renderFolders();renderBookmarks();
}
function folders(){return applyOrder(vaultItems.filter(item=>!item.deleted&&item.type==='folder').sort((a,b)=>a.title.localeCompare(b.title)),folderOrder);}
function renderFolders(){
  const strip=$('folder-tabs');strip.replaceChildren();
  const known=folders();
  if(!known.some(folder=>folder.id===markFolder))markFolder='';
  for(const entry of [{id:'',title:'전체'},...known]){
    const tab=document.createElement('button');
    tab.type='button';tab.className='note-tab';tab.textContent=entry.title;tab.title=entry.title;
    tab.setAttribute('role','tab');
    if(entry.id){tab.dataset.id=entry.id;tab.draggable=true;}
    const chosen=entry.id===markFolder;
    tab.setAttribute('aria-selected',String(chosen));tab.classList.toggle('selected',chosen);
    tab.onclick=()=>{markFolder=entry.id;renderFolders();renderBookmarks();notice();};
    strip.append(tab);
  }
  $('rename-folder').hidden=!markFolder;$('remove-folder').hidden=!markFolder;
}
function renderBookmarks(){
  const box=$('bookmarks');box.replaceChildren();
  const known=folders();
  const links=vaultItems.filter(item=>!item.deleted&&item.type!=='folder')
    .filter(item=>markFolder?item.folder===markFolder:true);
  $('bookmark-count').textContent=links.length+'개'+(markFolder?' · 이 폴더':'');
  if(!links.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='아직 비어 있어요. 보고 있는 페이지를 담아 보세요.';box.append(empty);return;}
  for(const item of links){
    const row=document.createElement('div');row.className='bookmark';
    const link=document.createElement('a');
    if(profileState?.secureMarks){
      link.className='secure';link.tabIndex=0;link.setAttribute('role','link');
      link.onclick=e=>{e.preventDefault();openSecureMark(item).catch(error=>notice(error.message));};
      link.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openSecureMark(item).catch(error=>notice(error.message));}};
    }else{link.href=safeURL(item.url);link.target='_blank';link.rel='noopener noreferrer';}
    const title=document.createElement('strong');title.textContent=item.title;
    const host=document.createElement('small');try{host.textContent=new URL(item.url).hostname;}catch{host.textContent=item.url;}
    link.append(title,host);
    const move=document.createElement('select');move.className='move';move.title='폴더 옮기기';
    for(const entry of [{id:'',title:'폴더 없음'},...known]){
      const option=document.createElement('option');option.value=entry.id;option.textContent=entry.title;
      if(entry.id===(item.folder||''))option.selected=true;
      move.append(option);
    }
    move.onchange=()=>mutateMark(item.id,{...plain(item),folder:move.value}).catch(error=>notice(error.message));
    const remove=document.createElement('button');remove.textContent='삭제';
    remove.onclick=()=>{if(confirm('“'+item.title+'”'+particle(item.title,'을','를')+' 지울까요?'))mutateMark(item.id,{deleted:true}).catch(error=>notice(error.message));};
    row.append(link,move,remove);box.append(row);
  }
}
function plain(item){const {rev,writer,...rest}=item;return rest;}
async function commitMarks(edits){
  if(vaultBusy)throw Error('저장 중입니다. 잠시 후 다시 시도하세요.');
  if(!profileState?.configured||profileState.locked)throw Error('프로필 잠금을 먼저 해제하세요.');
  vaultBusy=true;
  try {
    // Read again before every edit; device specific keys keep offline peers intact.
    const all=await chrome.storage.sync.get(null);
    const snapshots=markRecords(all);
    const current=snapshots.length?readBookmarks(snapshots).items:[];
    const merged=editBookmarks(current,edits,device);
    const value={v:1,kind:'bookmarks',items:merged};
    checkQuota(all,'marks_'+device,value);
    await api('marks-commit',{value,expected:all['marks_'+device]||null});
    vaultItems=merged;renderFolders();renderBookmarks();
  } finally { vaultBusy=false; }
}
function mutateMark(id,fields){return commitMarks([{id,fields}]);}
event('add-folder','click',async()=>{
  const name=(prompt('새 폴더 이름')||'').trim().slice(0,120);
  if(!name)return;
  const id=crypto.randomUUID();
  await mutateMark(id,{type:'folder',title:name,deleted:false});
  markFolder=id;renderFolders();renderBookmarks();
});
event('rename-folder','click',async()=>{
  const folder=folders().find(entry=>entry.id===markFolder);
  if(!folder)return;
  const name=(prompt('폴더 이름',folder.title)||'').trim().slice(0,120);
  if(!name||name===folder.title)return;
  await mutateMark(folder.id,{type:'folder',title:name,deleted:false});
});
event('remove-folder','click',async()=>{
  const folder=folders().find(entry=>entry.id===markFolder);
  if(!folder)return;
  const inside=vaultItems.filter(item=>!item.deleted&&item.type!=='folder'&&item.folder===folder.id);
  if(!confirm('“'+folder.title+'” 폴더를 지울까요? 안에 있던 '+inside.length+'개는 폴더 없음으로 옮겨집니다.'))return;
  await commitMarks([
    {id:folder.id,fields:{deleted:true}},
    ...inside.map(item=>({id:item.id,fields:{...plain(item),folder:''}}))
  ]);
  markFolder='';renderFolders();renderBookmarks();
  notice('폴더를 지웠습니다. 링크는 그대로 남아 있습니다.');
});
event('bookmark-current','click',async()=>{
  const [tab]=await chrome.tabs.query({active:true,...(awayWindow?{windowId:await browserWindow()}:{currentWindow:true})});
  if(!tab)throw Error('현재 탭을 찾을 수 없습니다.');
  if(!tab.url)throw Error('이 페이지의 주소를 읽을 수 없습니다. Chrome 내부 화면은 저장할 수 없습니다.');
  const url=safeURL(tab.url);
  const title=(tab.title||url).trim().slice(0,120);
  if(vaultItems.some(item=>!item.deleted&&item.type!=='folder'&&item.url===url))throw Error('이미 저장된 페이지입니다.');
  await mutateMark(crypto.randomUUID(),{title,url,folder:markFolder,deleted:false});
  notice('“'+title+'”'+particle(title,'을','를')+' 북마크에 넣었습니다.');
});
event('bookmark-form','submit',async e=>{
  e.preventDefault();
  const title=$('bookmark-title').value.trim();
  if(!title)throw Error('이름을 입력하세요.');
  await mutateMark(crypto.randomUUID(),{title:title.slice(0,120),url:safeURL($('bookmark-url').value),folder:markFolder,deleted:false});
  $('bookmark-title').value='';$('bookmark-url').value='';
});
event('legacy-form','submit',async e=>{
  e.preventDefault();
  const pin=$('legacy-pin').value;assertPin(pin);
  const all=await chrome.storage.sync.get(null);
  const old=Object.entries(all).filter(([key])=>key.startsWith('vault_'));
  if(!old.length){$('legacy-vault').hidden=true;return;}
  let carried;
  try { carried=mergeBookmarks(await Promise.all(old.map(([,blob])=>unseal(pin,blob)))); }
  catch { throw Error('PIN이 맞지 않거나 이전 보관함이 손상되었습니다.'); }
  const fresh=carried.filter(item=>!item.deleted);
  if(fresh.length)await commitMarks(fresh.map(item=>({id:item.id,fields:{title:item.title,url:item.url,folder:'',deleted:false}})));
  await api('marks-drop-legacy');
  $('legacy-pin').value='';$('legacy-vault').hidden=true;
  await loadMarks();
  notice(fresh.length+'개를 북마크로 옮기고 이전 보관함을 지웠습니다.');
});
event('vault-export','click',()=>{
  const items=vaultItems.filter(item=>!item.deleted);
  download('북마크-백업.json',JSON.stringify({format:'sheriff-bookmarks-1',items},null,2),'application/json');
});
event('vault-import','change',async()=>{
  const file=$('vault-import').files[0];$('vault-import').value='';
  if(!file)return;
  if(file.size>200000)throw Error('백업 파일이 너무 큽니다.');
  const data=JSON.parse(await file.text());
  if(data.format!=='sheriff-bookmarks-1'||!Array.isArray(data.items))throw Error('북마크 백업 파일이 아닙니다.');
  const edits=data.items.filter(item=>typeof item.id==='string').map(item=>({id:item.id,fields:{
    ...(item.type==='folder'?{type:'folder',title:String(item.title||'').slice(0,120)}
                            :{title:String(item.title||'').slice(0,120),url:safeURL(item.url),folder:typeof item.folder==='string'?item.folder:''}),
    deleted:false}}));
  if(!edits.length)throw Error('가져올 항목이 없습니다.');
  await commitMarks(edits);
  notice(edits.length+'개를 합쳤습니다.');
});
// ── 전체 백업 · 복원 ────────────────────────────────────────────────────
// 파일을 만들고 여는 일(암호 포함)은 이 창이 하고, 저장소에 쓰는 일은 서비스 워커(backup-restore)가 한다.
// 규칙은 lib/backup.js 에 있다: 더하기만 하고 지우지 않으며, 잠금 PIN 은 암호를 건 파일에만 담긴다.
const ymd=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const sizeText=bytes=>bytes>=1048576?(bytes/1048576).toFixed(1)+'MB':Math.max(1,Math.round(bytes/1024))+'KB';
function showSeal(){const sealed=$('bk-seal').checked;$('bk-seal-box').hidden=!sealed;$('bk-plain-hint').hidden=sealed;}
event('bk-seal','change',showSeal);showSeal();
event('bk-make','click',async()=>{
  const sealed=$('bk-seal').checked,pass=$('bk-pass').value;
  if(sealed){checkPassphrase(pass);if(pass!==$('bk-pass2').value)throw Error('두 암호가 같지 않습니다.');}
  const button=$('bk-make'),was=button.textContent;button.disabled=true;button.textContent='만드는 중…';
  try{
    const [sync,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(null)]);
    const payload=collectBackup({sync,local,version:chrome.runtime.getManifest().version,os:THIS_OS,includeLock:sealed});
    const text=sealed?await sealBackup(payload,pass):plainBackup(payload);
    // 만든 파일을 바로 다시 열어 본다. 급할 때 열리지 않는 백업이면 없는 것만 못하다.
    const check=(await openBackup(text,sealed?pass:undefined)).payload;
    if(check.notes.length!==payload.notes.length||check.bookmarks.length!==payload.bookmarks.length)throw Error('만든 백업을 다시 열어 보니 내용이 맞지 않아 저장하지 않았습니다.');
    download(`다있쌤-백업-${ymd()}.json`,text,'application/json');
    $('bk-pass').value='';$('bk-pass2').value='';
    const sum=describeBackup(payload);
    notice(`백업 파일을 내려받았습니다 (${sizeText(text.length)}).\n메모 ${sum.notes}개 · 북마크 ${sum.links}개`+(sealed?' · 잠금 PIN 포함\n암호를 잊으면 열 수 없으니 꼭 적어 두세요.':'\n암호 없는 파일이라 잠금 PIN은 담지 않았습니다.'));
  } finally { button.disabled=false;button.textContent=was; }
});
function clearBackupPlan(){
  openedBackup=null;
  for(const id of ['bk-open','bk-plan','bk-lock-pin'])$(id).hidden=true;
  $('bk-open-pass').value='';$('bk-pin').value='';$('bk-list').replaceChildren();
}
event('bk-cancel','click',()=>{clearBackupPlan();backupFile=null;$('bk-file').value='';});
async function readBackup(file,pass){
  if(!file)throw Error('백업 파일을 고르세요.');
  if(file.size>MAX_FILE_BYTES)throw Error('백업 파일이 너무 큽니다.');
  return openBackup(await file.text(),pass);
}
const needsPass=error=>error?.code==='NEEDS_PASSPHRASE';
event('bk-file','change',async()=>{
  clearBackupPlan();backupFile=$('bk-file').files[0]||null;
  if(!backupFile)return;
  try{showBackupPlan(await readBackup(backupFile));}
  catch(error){if(!needsPass(error))throw error;$('bk-open').hidden=false;$('bk-open-pass').focus();notice('이 백업은 암호로 잠겨 있습니다. 암호를 입력하세요.');}
});
event('bk-open','submit',async e=>{
  e.preventDefault();
  const result=await readBackup(backupFile,$('bk-open-pass').value);
  $('bk-open-pass').value='';$('bk-open').hidden=true;
  showBackupPlan(result);
});
function showBackupPlan(result){
  openedBackup=result;
  const payload=result.payload,sum=describeBackup(payload),made=sum.made;
  const detail=document.createElement('small');
  detail.textContent=[made.profile,made.at?new Date(made.at).toLocaleString()+' 에 만듦':'',made.os==='mac'?'맥':made.os==='win'?'윈도우':'',result.encrypted?'암호로 잠긴 백업':'암호 없는 백업'].filter(Boolean).join(' · ');
  $('bk-title').replaceChildren(document.createTextNode(backupFile?.name||'백업 파일'),detail);
  const rows=[
    ['notes','메모',sum.notes?`${sum.notes}개`+(sum.images?` · 그림 ${sum.images}장(작은 미리보기)`:''):'',sum.notes>0],
    ['bookmarks','북마크',(sum.links||sum.folders)?`북마크 ${sum.links}개 · 폴더 ${sum.folders}개`+(sum.vault?' · 예전 보관함':''):sum.vault?'예전 보관함':'',sum.links+sum.folders+sum.vault>0],
    ['settings','설정','화면 글꼴 · 캡처·녹화 옵션 · 발표 조절값 · 단축키 · 잠금 옵션',sum.settings||sum.hotkeys],
    ['tools','수업 도구','종 알람 · 알람 소리 · 모둠 점수',sum.tools],
    ['lock','잠금 PIN',sum.lock?(profileState?.configured?'이 컴퓨터의 PIN을 백업의 PIN으로 바꿉니다':'새 PIN을 정하지 않고 백업의 PIN을 씁니다'):'이 백업에는 담겨 있지 않습니다'+(result.encrypted?'':' (암호 없는 백업에는 PIN이 담기지 않습니다)'),sum.lock]
  ];
  const list=$('bk-list');list.replaceChildren();
  for(const [part,name,about,has] of rows){
    const item=document.createElement('li');if(!has)item.className='off';
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.dataset.part=part;box.disabled=!has;
    // 이미 PIN 이 있는 컴퓨터에서는 PIN 교체를 기본으로 켜지 않는다. 처음 쓰는 컴퓨터에서는 켠다.
    box.checked=has&&(part!=='lock'||!profileState?.configured);
    const text=document.createElement('span'),small=document.createElement('small');
    small.textContent=about;text.append(document.createTextNode(name),small);
    label.append(box,text);item.append(label);list.append(item);
  }
  if(sum.skipped){const extra=document.createElement('li');extra.className='off';extra.textContent=`형식이 맞지 않는 항목 ${sum.skipped}개는 건너뜁니다.`;list.append(extra);}
  list.onchange=showLockPin;showLockPin();
  $('bk-plan').hidden=false;
}
// 이미 PIN 이 있는 컴퓨터에서 PIN 을 바꾸려면 지금 PIN 을 한 번 더 확인한다.
function showLockPin(){
  const box=$('bk-list').querySelector('input[data-part=lock]');
  $('bk-lock-pin').hidden=!(box&&box.checked&&!box.disabled&&profileState?.configured);
}
function restoreText(r){
  const lines=[],d=r.done||{};
  if(d.lock)lines.push('잠금 PIN을 백업의 것으로 바꿨습니다.');
  if(d.settings)lines.push('설정을 불러왔습니다.');
  if(d.tools)lines.push('수업 도구를 불러왔습니다.');
  if(d.notes){
    const n=d.notes,bits=[];
    if(n.copies)bits.push(`내용이 달라 ‘(백업)’ 사본 ${n.copies}개`);
    if(n.revived)bits.push(`지웠던 메모 ${n.revived}개 되살림`);
    lines.push(n.added?`메모 ${n.added}개를 더했습니다`+(bits.length?' ('+bits.join(' · ')+')':'')+'.':'메모는 모두 이미 있어서 더한 것이 없습니다.');
    if(n.localOnly)lines.push(`긴 메모 ${n.localOnly}개는 동기화되지 않고 이 컴퓨터에만 있습니다.`);
    if(n.waiting)lines.push(`메모 ${n.waiting}개는 Chrome 동기화를 기다립니다. 1분마다 다시 올리니 곧 올라갑니다.`);
  }
  if(d.bookmarks){
    const b=d.bookmarks;
    lines.push(b.added?`북마크 ${b.links}개`+(b.folders?` · 폴더 ${b.folders}개`:'')+'를 더했습니다.':'북마크는 모두 이미 있어서 더한 것이 없습니다.');
    if(b.left)lines.push(`북마크 ${b.left}개는 동기화 보관함(한 칸 약 8KB)이 가득 차 넣지 못했습니다. 안 쓰는 북마크를 정리한 뒤 다시 불러오세요.`);
    if(b.vault)lines.push('예전 방식 보관함이 있어 북마크 탭에서 옮기기를 안내합니다.');
  }
  for(const problem of r.problems||[])lines.push('⚠ 가져오지 못함 — '+problem);
  if(r.skipped)lines.push(`형식이 맞지 않는 항목 ${r.skipped}개는 건너뛰었습니다.`);
  return lines.join('\n')||'가져온 것이 없습니다.';
}
// 저장소가 통째로 바뀌었을 수 있다. 화면을 다시 불러 모든 칸이 새 값을 읽게 하고, 결과는 다시 뜬 화면에서 알린다.
async function runRestore(payload,parts,pin){
  const result=await api('backup-restore',{payload,parts,pin});
  try{sessionStorage.setItem('daissam-restored',restoreText(result));}catch{}
  location.reload();
}
event('bk-go','click',async()=>{
  if(!openedBackup)return;
  const parts={};
  for(const box of $('bk-list').querySelectorAll('input[data-part]'))parts[box.dataset.part]=box.checked&&!box.disabled;
  if(!Object.values(parts).some(Boolean))throw Error('복원할 항목을 하나 이상 고르세요.');
  const pin=$('bk-pin').value;
  if(parts.lock&&profileState?.configured){assertPin(pin);}
  const button=$('bk-go'),was=button.textContent;button.disabled=true;button.textContent='복원하는 중…';
  try{await runRestore(openedBackup.payload,parts,pin);}
  finally{button.disabled=false;button.textContent=was;}
});
// ── 자동 백업 · 이 컴퓨터 (문서/다있쌤 백업) ───────────────────────────────
// 만들기 · 목록 · 읽기는 서비스 워커가 발표 도우미를 거쳐 한다. 복구는 위 ‘전체 백업 · 복원’ 과 같은 미리보기 · 더하기 규칙을 쓴다.
let abFiles=[],abShown=20,abChecked=false;
const abWhen=at=>new Date(at).toLocaleString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const abLabel=f=>KIND_LABEL[f.kind]||f.kind;
function renderAutoBackup(info){
  $('ab-on').checked=info.on!==false;
  const st=info.state||{},lines=[];
  if(st.lastAt)lines.push(`마지막 백업: ${abWhen(st.lastAt)} (${KIND_LABEL[st.lastKind]||''}) · ${sizeText(st.lastBytes||0)}`);
  if(info.folder)lines.push('폴더: '+info.folder);
  if(info.error)lines.push('⚠ '+info.error);
  else if(st.error&&(st.errorAt||0)>(st.lastAt||0))lines.push('⚠ 마지막 시도가 실패했습니다: '+st.error);
  if(!lines.length)lines.push('아직 백업이 없습니다. ‘지금 백업’ 을 누르거나 메모 · 북마크를 쓰면 저절로 만들어집니다.');
  $('ab-status').textContent=lines.join('\n');$('ab-status').classList.toggle('warn',!!info.error);
  abFiles=info.files||[];renderAbList();
}
function renderAbList(){
  const list=$('ab-list');list.replaceChildren();
  if(!abFiles.length){const li=document.createElement('li');li.className='empty';li.textContent='이 폴더에 백업이 아직 없습니다.';list.append(li);}
  for(const f of abFiles.slice(0,abShown)){
    const li=document.createElement('li'),span=document.createElement('span'),small=document.createElement('small');
    span.textContent=abWhen(f.at)+' · '+abLabel(f);
    small.textContent=(f.mine?'이 컴퓨터':'다른 컴퓨터('+f.device+')')+' · '+sizeText(f.bytes||0);
    span.append(small);
    const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='복구';
    b.onclick=()=>openAutoBackup(f).catch(error=>notice(error.message));
    li.append(span,b);list.append(li);
  }
  $('ab-more').hidden=abFiles.length<=abShown;
}
async function refreshAutoBackup(){
  try{renderAutoBackup(await api('auto-backup-info'));}
  catch(error){$('ab-status').textContent='⚠ '+error.message;$('ab-status').classList.add('warn');}
}
event('ab-more','click',()=>{abShown+=20;renderAbList();});
event('ab-on','change',async()=>{
  renderAutoBackup(await api('auto-backup-set',{on:$('ab-on').checked}));
  notice($('ab-on').checked?'자동 백업을 켰습니다.':'자동 백업을 껐습니다. ‘지금 백업’ 과 날짜로 복구는 계속 쓸 수 있습니다.');
});
event('ab-now','click',async()=>{
  const button=$('ab-now'),was=button.textContent;button.disabled=true;button.textContent='저장하는 중…';
  try{const r=await api('auto-backup-now');notice(r?.ok?`백업했습니다 — 문서 → 다있쌤 백업 → ${r.name}`:'백업할 내용이 없습니다.');}
  finally{button.disabled=false;button.textContent=was;await refreshAutoBackup();}
});
event('ab-open','click',async()=>{await api('auto-backup-open');});
async function readAutoBackup(name){ return openBackup(await api('auto-backup-read',{name})); }
async function openAutoBackup(f){
  clearBackupPlan();
  const result=await readAutoBackup(f.name);
  backupFile={name:'자동 백업 · '+abWhen(f.at)+' ('+abLabel(f)+(f.mine?'':' · 다른 컴퓨터')+')'};
  showBackupPlan(result);
  $('bk-plan').scrollIntoView({block:'center',behavior:'smooth'});
  notice('아래에서 가져올 것을 고른 뒤 ‘복원’ 을 누르세요. 지금 있는 메모 · 북마크는 지우지 않습니다.');
}
// 새로 깐 다있쌤(메모도 북마크도 없음)인데 이 컴퓨터에 자동 백업이 있으면 알려 준다 — 확장을 지웠다 다시 깐 경우.
// 여러 컴퓨터의 백업이 같은 폴더에 있으면(동기화되는 문서 폴더) 그중 가장 최근 것을 고른다.
async function offerAutoRestore(){
  if(abChecked||!profileState?.configured||profileState.locked)return;
  abChecked=true;
  const [sync,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(['pendingNotes','draftNotes'])]);
  const hasNotes=noteList(sync).length>0||Object.keys(local.pendingNotes||{}).length>0||Object.keys(local.draftNotes||{}).length>0;
  const hasMarks=markRecords(sync).some(record=>record.items.some(item=>!item.deleted));
  if(hasNotes||hasMarks)return;
  let info;try{info=await api('auto-backup-info');}catch{return;}
  const newest=info.files?.[0];
  if(!newest)return;
  // ‘닫기’ 를 누른 같은 백업은 다시 알리지 않는다(일부러 비워 둔 다있쌤에서 열 때마다 뜨지 않게).
  const {abFoundDismissed}=await chrome.storage.local.get('abFoundDismissed');
  if(abFoundDismissed===newest.name)return;
  $('ab-found-text').textContent=`이 컴퓨터에 다있쌤 자동 백업이 ${info.files.length}개 있습니다.\n가장 최근: ${abWhen(newest.at)} (${abLabel(newest)}${newest.mine?'':' · 다른 컴퓨터'})`;
  $('ab-found').dataset.name=newest.name;$('ab-found').hidden=false;
}
event('ab-found-go','click',async()=>{
  const button=$('ab-found-go');button.disabled=true;button.textContent='복구하는 중…';
  try{
    const result=await readAutoBackup($('ab-found').dataset.name);
    await runRestore(result.payload,{notes:true,bookmarks:true,settings:true,tools:true},'');
  }finally{button.disabled=false;button.textContent='가장 최근 백업으로 복구';}
});
event('ab-found-list','click',()=>{$('ab-found').hidden=true;pageBefore='notes';showPage('settings');$('auto-backup').scrollIntoView({block:'start'});});
event('ab-found-close','click',async()=>{$('ab-found').hidden=true;await chrome.storage.local.set({abFoundDismissed:$('ab-found').dataset.name||''});});
// 처음 쓰는 컴퓨터(프로필 없음)에서 백업으로 시작한다. 잠금 PIN 이 든 백업이라야 새 PIN 없이 시작할 수 있다.
event('gate-restore-open','click',()=>{$('gate-restore-box').hidden=!$('gate-restore-box').hidden;});
async function gateRestore(pass){
  const result=await readBackup(gateBackupFile,pass);
  if(!result.payload.lock)throw Error('이 백업에는 잠금 PIN이 들어 있지 않습니다.\n위에서 PIN을 먼저 만든 뒤, 설정 → 전체 백업 · 복원에서 불러오세요.');
  await runRestore(result.payload,{notes:true,bookmarks:true,settings:true,tools:true,lock:true},'');
}
event('gate-file','change',async()=>{
  gateBackupFile=$('gate-file').files[0]||null;$('gate-restore-form').hidden=true;
  if(!gateBackupFile)return;
  try{await gateRestore();}
  catch(error){if(!needsPass(error))throw error;$('gate-restore-form').hidden=false;$('gate-restore-pass').focus();notice('이 백업은 암호로 잠겨 있습니다. 암호를 입력하세요.');}
});
event('gate-restore-form','submit',async e=>{
  e.preventDefault();
  const pass=$('gate-restore-pass').value;$('gate-restore-pass').value='';
  await gateRestore(pass);
});
chrome.runtime.onMessage.addListener(m=>{if(m.type==='state-changed')renderState(m.state).catch(e=>notice(e.message));});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='sync'){
    if(Object.keys(changes).some(k=>k.startsWith('note_')))loadNotes().catch(e=>notice(e.message));
    if(Object.keys(changes).some(k=>k.startsWith('marks_')||k.startsWith('vault_')||k==='folderOrder')&&!vaultBusy)loadMarks().catch(e=>notice(e.message));
    if(changes.noteOrder&&!editingNote)loadNotes().catch(e=>notice(e.message));
    if(changes.hotkeys&&!hotArmed)loadHotkeys().then(refreshPresenter).catch(()=>{});
  }
  if(area==='local'&&(changes.pendingNotes||changes.noteSyncError)){
    // pendingNotes 는 이 기기만 쓴다. 다른 기기의 글은 sync 로 온다. 방금 내가 쓴 것을
    // 남의 글로 착각해 editingNote 를 내리면, 치는 중인 글상자를 통째로 덮어써 버린다.
    const writer=changes.lastNoteWriter?.newValue;
    const mine=changes.pendingNotes?.newValue?.[currentNoteId]?.revision;
    if(editingNote&&mine&&mine!==myRevision&&writer&&writer!==windowTag)editingNote=false;
    loadNotes().catch(e=>notice(e.message));
  }
  if(area==='local'&&(changes.lastImportId?.newValue||changes.lastImportAt)&&!editingNote){
    chrome.storage.local.get('lastImportId').then(({lastImportId})=>{
      if(!lastImportId)return;
      if(lastImportId!==currentNoteId)secretOpenId=null;
      currentNoteId=lastImportId;unsavedNote=false;
      return loadNotes().then(loadClip);
    }).catch(e=>notice(e.message));
    return;
  }
  if(area==='local'&&(changes.noteImages||changes.clipboardImport||changes.clipError))loadClip().catch(e=>notice(e.message));
});
// 저장을 350ms 미뤘으므로, 사이드바가 닫히거나 가려지면 미뤄 둔 글을 먼저 밀어 넣는다.
function flushNote(){if(!saveTimer)return;clearTimeout(saveTimer);saveTimer=0;saveNote().catch(()=>{});}
document.addEventListener('visibilitychange',()=>{
  // 가려지면 미뤄 둔 글을 먼저 밀어 넣고(flushNote 는 글을 곧바로 읽어 간다), 열어 둔 비밀 메모를 다시 잠근다.
  if(document.hidden){
    flushNote();api('note-flush').catch(()=>{});
    if(secretOpenId){
      secretOpenId=null;
      if(currentSecret){coverNote(true);$('note').value='';$('note-images').replaceChildren();$('shots').hidden=true;$('note-versions').replaceChildren();}
      $('pin-deck').replaceChildren();   // 고정 카드에 열려 있던 글도 치운다. 다시 보이면 loadNotes 가 잠긴 모양으로 그린다.
    }
    return;
  }
  // 다시 보이면 그 사이 다른 컴퓨터에서 온 것까지 새로 읽는다.
  if(profileState?.configured&&!profileState.locked){loadNotes().catch(()=>{});if(!$('vault').hidden)loadMarks().catch(()=>{});}
});
window.addEventListener('pagehide',flushNote);
try{$('version').textContent='v'+chrome.runtime.getManifest().version;}catch{$('version').textContent='';}
// ── 캡처 탭 ─────────────────────────────────────────────────────────────────
// 사진(웹페이지·화면)과 영상(화면 녹화). 무거운 일은 서비스 워커(capture-core.js)와
// 녹화 창(record.js)이 하고, 여기서는 고르고 부르기만 한다.
const CAP_DEFAULTS={after:'editor',format:'png',quality:92,delay:3,hideFixed:true,hideScrollbar:true,hideSide:true};
const REC_DEFAULTS={mode:'desktop',camera:false,cameraId:'',cameraName:'',mic:true,micId:'',controlBar:true,res:'1080',format:'mp4',countdown:3,limit:0,sound:true};
let capOptions={...CAP_DEFAULTS},recOptions={...REC_DEFAULTS};
function capSay(text){$('cap-status').textContent=text||'';}
async function loadCapture(){
  const saved=await chrome.storage.local.get(['captureOptions','recordOptions']);
  capOptions={...CAP_DEFAULTS,...(saved.captureOptions||{})};
  recOptions={...REC_DEFAULTS,...(saved.recordOptions||{})};
  $('cap-after').value=capOptions.after;$('cap-delay-sec').value=String(capOptions.delay);
  $('cap-format').value=capOptions.format;$('cap-quality').value=String(capOptions.quality);$('cap-quality-out').textContent=String(capOptions.quality);
  $('cap-hide-fixed').checked=capOptions.hideFixed!==false;$('cap-hide-bar').checked=capOptions.hideScrollbar!==false;
  $('cap-hide-side').checked=capOptions.hideSide!==false;
  $('rec-cam').checked=!!recOptions.camera;$('rec-mic').checked=recOptions.mic!==false;
  $('rec-control').setAttribute('aria-checked',String(recOptions.controlBar!==false));
  $('rec-res').value=String(recOptions.res);$('rec-format').value=recOptions.format;
  $('rec-count').value=String(recOptions.countdown);$('rec-limit').value=String(recOptions.limit);$('rec-sound').checked=recOptions.sound!==false;
  showRecMode();checkRecFormat();
  // 사이드바를 닫고 찍은 캡처가 방금 끝났다면, 사이드바가 돌아왔을 때 그 결과를 여기서 알린다.
  const {lastCapture}=await chrome.storage.local.get('lastCapture');
  if(lastCapture?.text&&Date.now()-lastCapture.at<30000){
    await chrome.storage.local.remove('lastCapture');
    showPage('capture');capSay(lastCapture.text);
  }
}
async function saveCapture(){
  capOptions={...capOptions,after:$('cap-after').value,delay:Number($('cap-delay-sec').value)||3,format:$('cap-format').value,
    quality:Number($('cap-quality').value)||92,hideFixed:$('cap-hide-fixed').checked,hideScrollbar:$('cap-hide-bar').checked,hideSide:$('cap-hide-side').checked};
  $('cap-quality-out').textContent=String(capOptions.quality);
  await chrome.storage.local.set({captureOptions:capOptions});
}
for(const id of ['cap-after','cap-delay-sec','cap-format','cap-hide-fixed','cap-hide-bar','cap-hide-side'])event(id,'change',saveCapture);
event('cap-quality','input',saveCapture);
// 위의 saveCapture 가 capOptions 를 먼저 고친 뒤에 돈다(같은 change 에 나중에 붙였다).
event('cap-after','change',()=>checkAreaMode());
// 캡처 하나. 오래 걸릴 수 있어(전체 페이지는 장마다 0.6초) 그동안 단추를 잠가 두 번 누르지 않게 한다.
let capturing=false;
async function runCapture(mode,after,hint){
  if(capturing){notice('앞의 캡처가 아직 끝나지 않았습니다.');return;}
  capturing=true;document.body.classList.add('capturing');
  capSay(hint);
  try{
    await saveCapture();
    // 사이드바가 열려 있으면 페이지가 그만큼 좁아져 좁게 찍힌다. 닫고 찍은 뒤 알림으로 알린다.
    // 자동 숨김이면 끌어 고르는 캡처는 설정과 상관없이 사이드바가 먼저 사라진 뒤에 고른다.
    if((capOptions.hideSide||(autoHide&&sideWindow!==null&&(mode==='area'||mode==='ocr')))&&mode!=='delay'){
      chrome.runtime.sendMessage({type:'capture',mode,...(after?{after}:{}),notify:true,widen:true}).catch(()=>{});
      capSay('사이드바를 닫고 찍습니다. 끝나면 사이드바가 돌아옵니다.');
      setTimeout(()=>window.close(),80);
      return;
    }
    const result=await api('capture',after?{mode,after}:{mode});
    if(result?.cancelled){capSay('캡처를 그만두었습니다.');return;}
    capSay(result?.message||'캡처했습니다.');
  }catch(error){capSay('');throw error;}
  finally{capturing=false;document.body.classList.remove('capturing');}
}
event('cap-visible','click',()=>runCapture('visible','','보이는 부분을 찍는 중…'));
event('cap-full','click',()=>runCapture('full','','페이지를 내려가며 찍는 중… 끝날 때까지 페이지를 건드리지 마세요.'));
// 끌어서 고르기는 단추 하나다(예전의 ‘화면 영역 · 다른 앱 · 다른 모니터’ 를 합쳤다 — 사용자와 정한 정리안).
// 발표 도우미 앱이 있으면 화면 전체에서 고르고(다른 앱 · 다른 모니터도, 고른 곳은 폴더 저장 + 복사),
// 없으면 이 탭 안에서 고른다(‘캡처 후’ 설정대로). 앱은 고른 그림을 파일로 저장하므로 편집기로 바로 열 수 없다.
// 선택 영역은 서비스 워커(areaPick)가 누가 고를지 정한다. 앱이 있으면 앱이 화면 전체에서 고르고(브라우저를 앞으로 올리지 않는다),
// ‘편집기에서 꾸미기’ 면 고른 그림을 받아 편집기로 연다(v0.46.3). 앱이 없거나, 그림을 넘기지 못하는 옛 앱이면 이 탭 안에서 고른다.
let areaHands=null;   // 앱이 고른 그림을 편집기로 넘길 수 있는지(마지막으로 물어본 값)
async function areaCapture(){
  if(await hideThenPick('snip-save',''))return;
  const how=await api('area-pick');
  if(how?.app){
    capSay(how.editor?'화면에서 끌어 고르세요 · Esc 로 그만둡니다. 다른 앱·다른 모니터도 됩니다 — 고르면 편집기로 엽니다.'
      :'화면에서 끌어 고르세요 · Esc 로 그만둡니다. 다른 앱·다른 모니터도 됩니다 — 고른 곳은 ‘캡처이미지’ 폴더에 저장하고 복사합니다.');
    return;
  }
  await runCapture('area','',capOptions.after==='editor'?'페이지에서 끌어 고르세요 — 고른 곳을 편집기로 엽니다. Esc 로 그만둡니다.':'페이지에서 끌어 캡처할 곳을 고르세요. Esc 로 그만둡니다.');
}
event('cap-area','click',areaCapture);
// 선택 영역 단추가 지금 어느 방식으로 찍는지 단추 아래에 적는다. 같은 단추가 앱 유무에 따라 달리 움직이므로
// 보여 주지 않으면 헷갈린다(사용자 보고).
function showAreaMode(app){
  $('cap-area-mode').replaceChildren();
  const editor=capOptions.after==='editor',whole=app&&(!editor||areaHands===true);
  const b=document.createElement('b');
  b.textContent=whole?'선택 영역: 화면 전체에서 고릅니다':'선택 영역: 이 탭 안에서 고릅니다';
  let text;
  if(whole)text=editor?' — 다른 앱 · 다른 모니터도. 고른 곳을 편집기로 엽니다.':' — 다른 앱 · 다른 모니터도. 고른 곳은 캡처이미지 폴더 저장 + 복사(발표 도우미).';
  else if(app)text=' — 지금 발표 도우미는 고른 그림을 편집기로 넘기지 못합니다. 새 발표 도우미를 설치하면 화면 전체에서 골라 편집기로 엽니다.';
  else text=(editor?' — 고른 곳을 편집기로 엽니다.':'')+' — 다른 앱 · 다른 모니터까지 고르려면 발표 도우미 앱을 설치하세요(발표 탭).';
  $('cap-area-mode').append(b,text);
}
async function checkAreaMode(){
  try{ const s=await api('presenter-command',{action:'state'}); areaHands=typeof s?.snipTicket==='string'; showAreaMode(true); }catch{ showAreaMode(false); }
}
event('cap-delay','click',()=>runCapture('delay','',`${$('cap-delay-sec').value}초 뒤에 찍습니다. 원하는 화면을 띄워 두세요(확장 아이콘에 남은 초가 보입니다).`));
event('cap-ocr','click',()=>runCapture('ocr','','글자를 뽑을 곳을 페이지에서 끌어 고르세요.'));
// 도크의 캡처 두 개도 캡처 탭의 ‘캡처 후’ 설정대로 한다(사용자 요청 — 예전에는 늘 폴더 저장 + 복사였다).
// 선택 영역은 캡처 탭의 단추와 똑같다: 편집기면 탭 안에서 골라 편집기로, 아니면 앱이 화면 전체에서(없으면 탭 안).
event('dock-cap-area','click',areaCapture);
event('dock-cap-full','click',()=>runCapture('full','','페이지를 내려가며 찍는 중… 끝날 때까지 페이지를 건드리지 마세요.'));
// 바탕화면·다른 앱 창. 사이드바에서 누른 그 손길로 바로 화면 고르기 창을 띄워야 해서
// (getDisplayMedia 는 누른 직후에만 된다) 서비스 워커가 아니라 여기서 찍는다.
event('cap-screen','click',async()=>{
  await saveCapture();
  let stream;
  try{stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'monitor'},audio:false,selfBrowserSurface:'exclude'});}
  catch{capSay('화면 고르기를 그만두었습니다.');return;}
  let blob;
  try{
    const video=document.createElement('video');video.muted=true;video.srcObject=stream;await video.play();
    // 고르기 창이 닫힌 뒤의 화면을 찍는다.
    await new Promise(resolve=>setTimeout(resolve,450));
    const canvas=new OffscreenCanvas(video.videoWidth,video.videoHeight);
    canvas.getContext('2d').drawImage(video,0,0);
    blob=capOptions.format==='jpg'?await canvas.convertToBlob({type:'image/jpeg',quality:capOptions.quality/100}):await canvas.convertToBlob({type:'image/png'});
  }finally{stream.getTracks().forEach(track=>track.stop());}
  const result=await deliver(blob,capOptions.after,{mode:'screen',title:'전체 화면'});
  capSay(result.after==='editor'?(result.fallback?'편집기로 열었습니다 — '+result.fallback:'편집기로 열었습니다.')
    :[result.path?'캡처이미지 폴더에 저장했습니다.':'',result.copied?'클립보드에 복사했습니다.':''].join(' '));
});
event('cap-local','click',()=>chrome.tabs.create({url:chrome.runtime.getURL('capture.html#new')}));
// 유틸리티에서도 같은 빈 편집기를 연다(사용자 요청).
event('editor-open','click',()=>chrome.tabs.create({url:chrome.runtime.getURL('capture.html#new')}));
event('cap-keys','click',()=>chrome.tabs.create({url:'chrome://extensions/shortcuts'}));

// ── 영상 ──
function showRecMode(){
  for(const tile of document.querySelectorAll('.cap-tile.rec')){
    const on=tile.dataset.rec===recOptions.mode;
    tile.classList.toggle('selected',on);tile.setAttribute('aria-checked',String(on));
  }
  // 카메라 칸: 카메라만 녹화일 때는 뜻이 없고, 선택 영역에서는 쓰지 않는다(사용자 요청).
  const camOnly=recOptions.mode==='camera', noCam=recOptions.mode==='area';
  $('rec-cam').disabled=camOnly||noCam;
  $('rec-cam-dev').disabled=camOnly||noCam;
  $('rec-cam').closest('label')?.classList.toggle('off',camOnly||noCam);
  $('rec-note').textContent={
    desktop:'Chrome 이 띄우는 창에서 녹화할 화면(전체 화면·창·탭)을 고릅니다.',
    camera:'카메라 창이 열립니다. 거기서 카메라·마이크를 고르고 녹화합니다.',
    tab:'Chrome 이 띄우는 창에서 이 탭을 고르면 탭 화면과 소리를 녹화합니다.',
    area:'페이지에서 녹화할 곳을 끌어 고른 뒤, Chrome 창에서 이 탭을 고르세요. 고른 곳만 잘라 담습니다. (카메라는 쓰지 않습니다.)'
  }[recOptions.mode]||'';
}
function checkRecFormat(){
  const mp4=typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2');
  $('rec-format').querySelector('option[value=mp4]').textContent=mp4?'MP4':'MP4 (이 Chrome 은 WebM 으로)';
}
async function saveRecord(){
  // 카메라 이름도 함께 둔다. 전체 화면 녹화에서는 발표 도우미 앱이 같은 카메라를 열어야 한다.
  // 칸의 목록은 화면을 열어야 채워진다. 채우기 전의 빈 칸 값으로 저장하면 이미 골라 둔 장치가 지워진다.
  const devices=recDevicesListed?{cameraId:$('rec-cam-dev').value,cameraName:$('rec-cam-dev').selectedOptions[0]?.textContent||'',micId:$('rec-mic-dev').value}:{};
  recOptions={...recOptions,camera:$('rec-cam').checked,...devices,
    mic:$('rec-mic').checked,
    controlBar:$('rec-control').getAttribute('aria-checked')==='true',res:$('rec-res').value,format:$('rec-format').value,
    countdown:Number($('rec-count').value)||0,limit:Number($('rec-limit').value)||0,sound:$('rec-sound').checked};
  await chrome.storage.local.set({recordOptions:recOptions});
}
for(const tile of document.querySelectorAll('.cap-tile.rec'))tile.addEventListener('click',async()=>{recOptions.mode=tile.dataset.rec;showRecMode();await saveRecord();});
for(const id of ['rec-cam','rec-cam-dev','rec-mic','rec-mic-dev','rec-res','rec-format','rec-count','rec-limit','rec-sound'])event(id,'change',saveRecord);
event('rec-control','click',async()=>{const next=$('rec-control').getAttribute('aria-checked')!=='true';$('rec-control').setAttribute('aria-checked',String(next));await saveRecord();});
event('rec-more','click',()=>{const box=$('rec-more-box');box.hidden=!box.hidden;$('rec-more').setAttribute('aria-expanded',String(!box.hidden));$('rec-more').textContent=box.hidden?'더 보기 ›':'접기 ‹';});
// 장치 이름은 한 번이라도 카메라·마이크를 허용한 뒤에만 보인다. 그 전에는 ‘카메라 1’ 처럼 적는다.
async function listRecDevices(){
  let devices=[];try{devices=await navigator.mediaDevices.enumerateDevices();}catch{return;}
  const fill=(select,kind,label,chosen)=>{
    const found=devices.filter(d=>d.kind===kind&&d.deviceId&&d.deviceId!=='default'&&d.deviceId!=='communications');
    select.replaceChildren(new Option(label+' (기본)',''),...found.map((d,i)=>new Option(d.label||(label+' '+(i+1)),d.deviceId)));
    select.value=found.some(d=>d.deviceId===chosen)?chosen:'';
  };
  fill($('rec-cam-dev'),'videoinput','카메라',recOptions.cameraId);
  fill($('rec-mic-dev'),'audioinput','마이크',recOptions.micId);
  recDevicesListed=true;
}
// 카메라·마이크 목록은 그것을 보여 주는 화면이 열려 있는 동안에만 읽고 변화를 지켜본다. 사이드바를 열 때마다 읽으면
// Chrome 이 ‘카메라’와 ‘오디오’ 보조 프로세스를 띄워 그대로 둔다 — 실측 두 개에 약 48MB, 녹화를 한 번도 안 하는 날에도.
// 목록을 안 읽고 devicechange 를 듣기만 해도 뜨므로, 읽기도 듣기도 그 화면이 열린 동안만 한다.
function watchDevices(show,current,load){
  try{
    if(show&&!current){
      const handler=()=>{load().catch(()=>{});};
      navigator.mediaDevices.addEventListener('devicechange',handler);
      handler();
      return handler;
    }
    if(!show&&current){navigator.mediaDevices.removeEventListener('devicechange',current);return null;}
  }catch{}
  return current;
}
function pageShown(name){
  if(name==='settings')refreshAutoBackup();
  if(name==='capture')checkAreaMode();
  capDevices=watchDevices(name==='capture',capDevices,()=>(captureReady||Promise.resolve()).then(listRecDevices));
  micDevices=watchDevices(name==='tools'&&$('tool-rec').open,micDevices,recListMics);
}
event('rec-start','click',async()=>{
  await saveRecord();
  if(recOptions.mode==='camera'){
    await chrome.windows.create({url:chrome.runtime.getURL('camera.html'),type:'popup',width:760,height:680});
    return;
  }
  // '이 탭'·'선택 영역' 은 지금 보고 있는 탭을 찍는다. Chrome 이 보호하는 페이지(새 탭·
  // 설정·확장 프로그램·웹 스토어)면 여기서 막고 까닭을 보여 준다 — 사이드바를 닫아 버리면
  // 아무 말도 못 하고 끝난다(사용자 보고: 버튼이 안 듣는다).
  if(recOptions.mode==='tab'||recOptions.mode==='area'){
    try{ await api('record-check',{mode:recOptions.mode}); }
    catch(error){ capSay(error.message); return; }
  }
  if(recOptions.mode==='area')capSay('페이지에서 녹화할 곳을 끌어 고르세요. Esc 로 그만둡니다.');
  const {mode,...options}=recOptions;
  // 선택 영역은 카메라 없이 녹화한다. 사이드바 설정이 켜져 있어도 보내지 않는다.
  if(mode==='area')options.camera=false;
  if(capOptions.hideSide){
    chrome.runtime.sendMessage({type:'record-open',mode,options:{...options,hideSide:true}}).catch(()=>{});
    capSay('사이드바를 닫고 녹화를 준비합니다…');
    setTimeout(()=>window.close(),80);
    return;
  }
  const result=await api('record-open',{mode,options});
  capSay(result?.cancelled?'녹화를 그만두었습니다.':'녹화 창을 열었습니다. 창을 닫거나 ■ 를 누르면 끝납니다.');
});
captureReady=loadCapture().catch(()=>{});
await loadShortcuts().catch(()=>{});
await loadKnobs().catch(()=>{});
refreshPresenter();
// 처음 상태는 서비스 워커가 막 깨어나는 중이라 한두 번 거절될 수 있다. 바로 포기하면 사이드바가 빈 채로 남는다.
// 또 기기 번호(device)는 화면을 그리기 전에 읽어 둔다 — 그리는 도중 예외가 나도 번호가 비어 있지 않게(비면 북마크가
// ‘marks_undefined’ 처럼 엉뚱한 칸에 쌓인다).
async function firstState(){
  for(let tries=0;;tries++){
    try{return await api('state');}
    catch(error){if(tries>=2)throw error;await new Promise(resolve=>setTimeout(resolve,500));}
  }
}
try{const first=await firstState();device=(await chrome.storage.local.get('device')).device;await renderState(first);await loadNotes();}catch(e){notice(e.message);}

// ── 메모 핀 ─────────────────────────────────────────────────────────────
function renderPins(list){
  const deck=$('pin-deck');deck.replaceChildren();
  for(const note of list.filter(item=>item.current.pinned)){
    const card=document.createElement('div');card.className='pin-card';
    const head=document.createElement('div');head.className='pin-head';
    const title=document.createElement('strong');title.textContent=note.current.title;
    title.style.cursor='pointer';title.title='이 메모 편집하기';
    title.onclick=()=>pickNote(note.id,true).catch(error=>notice(error.message));
    const off=document.createElement('button');off.type='button';off.textContent='고정 해제';
    off.onclick=async()=>{try{notice();await api('note-pin',{id:note.id,pinned:false});await loadNotes();}catch(error){notice(error.message);}};
    head.append(title,off);
    const body=document.createElement('div');body.className='pin-body';
    // 고정한 비밀 메모도 열어 둔 동안에만 글을 보인다.
    body.textContent=note.current.secret&&secretOpenId!==note.id?'🔒 비밀 메모 — 제목을 눌러 PIN 을 넣으면 열립니다.':note.current.text||'(내용 없음)';
    card.append(head,body);deck.append(card);
  }
}
function showPin(list){
  const note=list.find(item=>item.id===currentNoteId);
  const on=!!note?.current.pinned;
  $('pin-note').classList.toggle('on',on);
  $('pin-note').title=on?'고정 해제':'이 메모를 위에 고정';
}
event('pin-note','click',async()=>{
  if(!currentNoteId)return;
  if(unsavedNote){notice('내용을 적으면 고정할 수 있습니다.');return;}
  const on=$('pin-note').classList.contains('on');
  await api('note-pin',{id:currentNoteId,pinned:!on});
  await loadNotes();
  notice(on?'고정을 풀었습니다.':'위에 고정했습니다.');
});

// ── 스톱워치 ────────────────────────────────────────────────────────────
let watchFrom=0,watchHeld=0,watchTick=null,watchLaps=[];
function watchSave(){chrome.storage.local.set({watch:{from:watchFrom,held:watchHeld,laps:watchLaps}}).catch(()=>{});}
function watchRun(){
  clearInterval(watchTick);watchTick=null;
  if(watchFrom)watchTick=setInterval(watchDraw,100);
  $('watch-go').textContent=watchFrom?'멈춤':'시작';
  watchDraw();
}
function watchLapList(){
  $('watch-laps').replaceChildren();
  watchLaps.forEach((value,index)=>{
    const row=document.createElement('div');row.textContent=`${watchLaps.length-index}. ${watchFace(value)}`;
    $('watch-laps').append(row);
  });
}
// 떠 있는 시계(clock.js)와 같은 글자로(lib/clock.js). 한 시간이 안 되면 예전과 같다.
function watchFace(ms){return watchText(ms);}
function watchDraw(){$('watch-face').textContent=watchFace(watchHeld+(watchFrom?Date.now()-watchFrom:0));}
event('watch-go','click',()=>{
  if(watchFrom){watchHeld+=Date.now()-watchFrom;watchFrom=0;}
  else watchFrom=Date.now();
  watchRun();watchSave();
});
event('watch-lap','click',()=>{
  watchLaps.unshift(watchHeld+(watchFrom?Date.now()-watchFrom:0));
  watchLaps=watchLaps.slice(0,40);
  watchLapList();watchSave();
});
event('watch-zero','click',()=>{
  watchFrom=0;watchHeld=0;watchLaps=[];
  watchRun();watchLapList();watchSave();
});

// ── 타이머 (사이드바를 닫아도 서비스 워커의 알람이 지킨다) ──────────────
// v0.47.0: 떠 있는 시계와 같은 저장값(timerEndsAt · timerLeft · timerSet · timerDoneAt)을 그린다. 어느 쪽이 바꿔도 storage 변화로 함께 다시 그린다.
// ‘멈추기’ 는 잠깐 멈춤(남은 시간 보존), 멈춘 뒤 같은 자리의 ‘초기화’ 가 처음으로 돌린다 — 떠 있는 시계의 멈춤 · 초기화와 같은 뜻.
let timerTick=null,timerNow={},timerDue=0;
function timerDraw(){
  clearInterval(timerTick);timerTick=null;
  const paint=()=>{
    const v=timerView(timerNow,Date.now());
    $('timer-go').textContent=v.phase==='run'?`${timerText(v.left)} 남음`:v.phase==='pause'?`${timerText(v.left)} · 이어서`:'타이머 시작';
    $('timer-stop').textContent=v.phase==='run'?'멈추기':'초기화';
    // 끝나는 순간을 본 쪽이 알린다(알람은 늦을 수 있다). 서비스 워커가 한 번만 울리게 거른다.
    if(v.due&&timerDue!==v.endsAt){timerDue=v.endsAt;api('tool-timer-done',{endsAt:v.endsAt}).catch(()=>{});}
    if(v.phase!=='run'&&timerTick){clearInterval(timerTick);timerTick=null;}
    return v.phase;
  };
  if(paint()==='run')timerTick=setInterval(paint,200);
}
// 떠 있는 시계에서 정한 시간(1·3·5·10분)을 입력칸에도 보인다. 고치는 중이면 건드리지 않는다.
function timerInputs(){
  const set=Number(timerNow.timerSet)||0;
  if(!set||[$('timer-min'),$('timer-sec')].includes(document.activeElement))return;
  $('timer-min').value=Math.floor(set/60);$('timer-sec').value=set%60;
}
function timerTake(values){for(const k of TIMER_KEYS)if(k in values)timerNow[k]=Number(values[k])||0;}
event('timer-go','click',async()=>{
  if(timerView(timerNow,Date.now()).phase==='pause'){timerTake(await api('tool-timer-resume'));timerDraw();notice('남은 시간부터 이어서 갑니다.');return;}
  const seconds=Number($('timer-min').value||0)*60+Number($('timer-sec').value||0);
  if(seconds<1){notice('시간을 정해 주세요.');return;}
  const {endsAt}=await api('tool-timer',{seconds});
  timerTake({timerEndsAt:endsAt,timerLeft:0,timerSet:Math.min(10800,seconds),timerDoneAt:0});timerDraw();
  notice('타이머를 맞췄습니다. 사이드바를 닫아도 울립니다.');
});
event('timer-stop','click',async()=>{
  if(timerView(timerNow,Date.now()).phase==='run'){timerTake(await api('tool-timer-pause'));timerDraw();notice('타이머를 멈췄습니다. ‘이어서’ 를 누르면 남은 시간부터 갑니다.');return;}
  await api('tool-timer-stop');timerTake({timerEndsAt:0,timerLeft:0,timerDoneAt:0});timerDraw();notice('타이머를 초기화했습니다.');
});
// 떠 있는 큰 시계(v0.47.0). 서비스 워커가 작은 창을 띄우고(이미 있으면 앞으로 부름), 그 창에서 한 번 더 누르면 맨 앞에 뜬다.
event('clock-float','click',async()=>{
  const r=await api('clock-float');
  notice(r?.raised==='float'?'시계는 이미 화면 맨 앞에 떠 있습니다(테두리가 깜빡이는 창).':'가운데 뜬 작은 창의 ‘시계를 맨 앞에 띄우기’ 를 한 번 더 눌러 주세요.');
});
// 다른 곳(떠 있는 시계 · 다른 창의 사이드바)이 바꾼 스톱워치 · 타이머를 따라 그린다.
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  if(changes.watch){
    const w=watchState(changes.watch.newValue);
    watchFrom=w.from;watchHeld=w.held;watchLaps=w.laps;
    watchRun();watchLapList();
  }
  if(TIMER_KEYS.some(k=>changes[k])){
    for(const k of TIMER_KEYS)if(changes[k])timerNow[k]=Number(changes[k].newValue)||0;
    timerDraw();
    if(changes.timerSet)timerInputs();
  }
});

// ── 수업 시보 ───────────────────────────────────────────────────────────
function bellRow(value){
  const row=document.createElement('div');row.className='pad-row';
  const input=document.createElement('input');input.type='time';input.value=value||'09:00';input.className='bell-time';
  const drop=document.createElement('button');drop.type='button';drop.className='quiet';drop.textContent='빼기';
  drop.onclick=()=>row.remove();
  row.append(input,drop);$('bell-rows').append(row);
}
function bellTimes(){return [...document.querySelectorAll('.bell-time')].map(input=>input.value).filter(Boolean);}
event('bell-add','click',()=>bellRow());
event('bell-save','click',async()=>{
  const saved=await api('tool-bells',{times:bellTimes(),on:$('bell-on').checked});
  notice(saved.on?`${saved.times.length}개 시각에 시보를 맞췄습니다.`:'시보를 껐습니다.');
});
event('bell-on','change',async()=>{await api('tool-bells',{times:bellTimes(),on:$('bell-on').checked});});

// ── 알림 소리 ───────────────────────────────────────────────────────────
async function saveSound(kind,preview){
  const tone=kind==='bell'?$('bell-tone').value:$('alarm-tone').value;
  const volume=Number(kind==='bell'?$('bell-volume').value:$('alarm-volume').value);
  await api('tool-sound',{kind,tone,volume,preview});
}
event('alarm-tone','change',()=>saveSound('alarm',false));
event('alarm-volume','input',()=>{$('vol-out').textContent=$('alarm-volume').value+'%';});
event('alarm-volume','change',()=>saveSound('alarm',false));
event('alarm-test','click',()=>saveSound('alarm',true));
event('bell-tone','change',()=>saveSound('bell',false));
event('bell-volume','input',()=>{$('bell-vol-out').textContent=$('bell-volume').value+'%';});
event('bell-volume','change',()=>saveSound('bell',false));
event('bell-test','click',()=>saveSound('bell',true));

// 3) 팀 포인트 판
let teams=[];
function teamRow(team,index){
  const row=document.createElement('div');row.className='team-row';
  const name=document.createElement('input');name.className='team-name';name.value=team.name;name.maxLength=20;name.placeholder=`${index+1}팀`;
  name.oninput=()=>{teams[index].name=name.value;saveTeams();};
  const down=document.createElement('button');down.type='button';down.textContent='−';
  const score=document.createElement('input');score.className='team-score';score.type='number';score.value=team.score;
  const up=document.createElement('button');up.type='button';up.textContent='+';
  const bump=step=>{teams[index].score=Math.max(-999,Math.min(9999,teams[index].score+step));score.value=teams[index].score;saveTeams();};
  down.onclick=()=>bump(-1);up.onclick=()=>bump(1);
  score.onchange=()=>{teams[index].score=Math.max(-999,Math.min(9999,Math.round(Number(score.value)||0)));score.value=teams[index].score;saveTeams();};
  row.append(name,down,score,up);return row;
}
function drawTeams(){
  $('team-board').replaceChildren(...teams.map(teamRow));
  $('team-count').value=teams.length;
}
async function saveTeams(){await api('tool-teams',{teams}).catch(()=>{});}
event('team-apply','click',async()=>{
  const want=Math.max(1,Math.min(12,Number($('team-count').value)||1));
  while(teams.length<want)teams.push({name:'',score:0});
  teams=teams.slice(0,want);
  drawTeams();await saveTeams();
});
event('team-zero','click',async()=>{teams=teams.map(team=>({...team,score:0}));drawTeams();await saveTeams();});
event('team-clear','click',async()=>{
  if(!confirm('팀 이름과 점수를 모두 지울까요?'))return;
  teams=teams.map(()=>({name:'',score:0}));drawTeams();await saveTeams();
});

// ── 발표자 뽑기 ─────────────────────────────────────────────────────────
let picked=[];
event('pick-go','click',async()=>{
  const from=Number($('pick-from').value||1),to=Number($('pick-to').value||1);
  if(to<from){notice('번호 범위를 확인해 주세요.');return;}
  let pool=[];for(let n=from;n<=to;n++)pool.push(n);
  if($('pick-unique').checked)pool=pool.filter(n=>!picked.includes(n));
  if(!pool.length){$('pick-done').textContent='모두 뽑았습니다. 기록을 지우고 다시 시작하세요.';return;}
  const face=$('pick-number');face.classList.remove('landed');face.classList.add('rolling');
  $('pick-go').disabled=true;
  const spin=setInterval(()=>{face.textContent=pool[Math.floor(Math.random()*pool.length)];},70);
  await new Promise(done=>setTimeout(done,1400));
  clearInterval(spin);
  const chosen=pool[Math.floor(Math.random()*pool.length)];
  picked.push(chosen);
  face.classList.remove('rolling');face.textContent=chosen;face.classList.add('landed');
  $('pick-go').disabled=false;
  $('pick-done').textContent=`지금까지 ${picked.length}명: ${picked.join(', ')}`;
});
event('pick-reset','click',()=>{picked=[];$('pick-done').textContent='';$('pick-number').textContent='?';});

// ── 마이크 권한 ─────────────────────────────────────────────────────────
// 사이드바는 Chrome 의 권한 묻는 창을 띄우지 못한다. 아직 묻지 않은 상태면 getUserMedia 가 곧바로
// 'Permission dismissed' 로 끝나고(Chrome 159 실측: 0~13ms, 묻는 창 없음) 예전 안내는 사이드바에 없는
// ‘주소창 자물쇠’ 를 가리켰다(사용자 보고: 녹음기 · 소음 측정기가 안 됨, 웹캠은 별도 창이라 됨).
// 묻는 일은 작은 창(mic.html)이 맡는다. 거기서 한 번 허용하면 같은 확장인 사이드바도 쓴다.
let micAsked='',micOpened=0;              // 허용 창을 연 곳('noise' · 'rec')과 새로 연 횟수
// 이미 열려 있으면 앞으로 부르고 'focused', 새로 열면 'opened'.
async function micAsk(from){
  micAsked=from;
  const url=chrome.runtime.getURL('mic.html');
  try{
    const [open]=await chrome.runtime.getContexts({contextTypes:['TAB'],documentUrls:[url]});
    if(open&&open.windowId>=0){await chrome.windows.update(open.windowId,{focused:true});return 'focused';}
  }catch{}
  micOpened++;
  await chrome.windows.create({url,type:'popup',width:480,height:600,focused:true}).catch(()=>{});
  return 'opened';
}
// 마이크를 못 열었을 때 할 말. 권한 문제면 허용 창을 열어 주고, 아니면 까닭을 그대로 알린다.
async function micHelp(error,from){
  const name=error?.name||'';
  if(name==='NotFoundError'||name==='OverconstrainedError')return '마이크를 찾지 못했습니다. 마이크를 연결한 뒤 다시 눌러 주세요.';
  if(name==='NotReadableError'||name==='AbortError')return '다른 프로그램(줌 · 팀즈 등)이 마이크를 쓰고 있습니다. 그 프로그램을 닫고 다시 눌러 주세요.';
  if(name!=='NotAllowedError')return '마이크를 열지 못했습니다. '+(error?.message||'');
  const how=await micAsk(from);
  let state='prompt';try{state=(await navigator.permissions.query({name:'microphone'})).state;}catch{}
  if(/system/i.test(String(error?.message||''))||state==='granted')return '컴퓨터 설정에서 Chrome 의 마이크가 꺼져 있습니다. 열린 ‘마이크 허용’ 창의 안내를 따라 주세요.';
  if(state==='denied')return '마이크가 차단되어 있습니다. 열린 ‘마이크 허용’ 창에서 ‘Chrome 설정 열기’를 눌러 허용으로 바꿔 주세요.';
  // 허용 창을 마치고(창이 닫힌 뒤) 또 여기로 왔다면 ‘이번에만’ 허용이었을 가능성이 크다(그 창에만 적용되고 사이드바에는 남지 않는다).
  if(how==='opened'&&micOpened>1)return '사이드바에는 아직 허용되지 않았습니다. 열린 ‘마이크 허용’ 창에서 ‘이번에만’이 아니라 계속 허용하는 쪽을 골라 주세요.';
  return '마이크 허용이 필요합니다. 열린 ‘마이크 허용’ 창에서 Chrome 이 묻는 창의 ‘허용’을 누른 뒤 다시 눌러 주세요.';
}
// 허용되면(이 창에서든 Chrome 설정에서든) 알려 준다. 마이크 목록 이름도 그때부터 보인다.
// 녹음기는 마이크를 못 열면 🎙 체크를 끈다 — 허용되면 다시 켜 둔다(녹음 단추만 다시 누르면 되게).
navigator.permissions?.query({name:'microphone'}).then(status=>status.addEventListener('change',()=>{
  if(status.state!=='granted'||!micAsked)return;
  const from=micAsked;micAsked='';
  if(from==='rec'){
    if(!recRunning)$('rec-mic').checked=true;
    recWarn('');notice('마이크를 쓸 수 있게 되었습니다. 녹음 단추를 다시 눌러 주세요.');
  } else notice('마이크를 쓸 수 있게 되었습니다. 측정 시작을 다시 눌러 주세요.');
  recListMics().catch(()=>{});
})).catch(()=>{});

// ── 소음 측정기 ─────────────────────────────────────────────────────────
let micStream=null,micTick=null;
event('noise-go','click',async()=>{
  if(micStream)return;
  try{micStream=await navigator.mediaDevices.getUserMedia({audio:true});}
  catch(error){notice(await micHelp(error,'noise'));return;}
  const context=new AudioContext();
  const analyser=context.createAnalyser();analyser.fftSize=1024;
  context.createMediaStreamSource(micStream).connect(analyser);
  const buffer=new Float32Array(analyser.fftSize);
  micTick=setInterval(()=>{
    analyser.getFloatTimeDomainData(buffer);
    let sum=0;for(const sample of buffer)sum+=sample*sample;
    const level=Math.min(100,Math.round(Math.sqrt(sum/buffer.length)*400));
    $('noise-bar').style.width=level+'%';
    $('noise-face').textContent=level<25?`조용함 ${level}`:level<60?`보통 ${level}`:`시끄러움 ${level}`;
  },100);
  notice('측정 중입니다. 녹음하지 않습니다.');
});
event('noise-stop','click',()=>{
  clearInterval(micTick);micTick=null;
  if(micStream){micStream.getTracks().forEach(track=>track.stop());micStream=null;}
  $('noise-bar').style.width='0';$('noise-face').textContent='꺼짐';
});

// ── 유튜브 뮤직 조종기 ──────────────────────────────────────────────────
event('music-open','click',()=>chrome.tabs.create({url:'https://music.youtube.com/'}));
event('music-prev','click',()=>musicDo('prev'));
event('music-next','click',()=>musicDo('next'));
event('music-play','click',()=>musicDo('toggle'));
event('music-search','click',()=>musicDo('search',$('music-query').value.trim()));
async function musicDo(action,text){
  const reply=await api('music-control',{action,text});
  $('music-now').textContent=reply?.now||'연결되지 않음';
  if(reply?.opened)notice('유튜브 뮤직 탭을 열었습니다. 곡을 재생한 뒤 다시 눌러 주세요.');
}

// ── 웹캠 ────────────────────────────────────────────────────────────────
// ── 녹음기 ──────────────────────────────────────────────────────────────
// 소리마다 흐름이 같다. stream 은 실제 장치, gain 은 합칠 때의 크기, meter 는 화면 표시용.
const recSources={
  mic:{stream:null,gain:null,meter:null,outlet:null,recorder:null,parts:[],label:'마이크',
       use:'rec-mic',vol:'rec-mic-vol',bar:'rec-mic-level'},
  sys:{stream:null,gain:null,meter:null,outlet:null,recorder:null,parts:[],label:'시스템소리',
       use:'rec-sys',vol:'rec-sys-vol',bar:'rec-sys-level'}
};
let recAudio=null,recMixed=null,recMixRecorder=null,recMixParts=[],recRunning=false,recPaused=false;
let recFrom=0,recHeld=0,recHeldAt=0,recClockTick=null,recPaint=null;
const recWave=[];                       // 최근 소리 크기. 파형처럼 흘러간다.
const recStamp=()=>new Date().toISOString().replace(/[:T]/g,'-').slice(0,19);
// 마이크가 여러 대일 수 있다. 이름은 권한을 준 뒤에야 보이므로 켠 다음에도 다시 채운다.
async function recListMics(){
  const box=$('rec-mic-pick');
  let devices=[];
  try{devices=await navigator.mediaDevices.enumerateDevices();}catch{return;}
  const mics=devices.filter(device=>device.kind==='audioinput');
  const chosen=box.value;
  box.replaceChildren(...[...box.querySelectorAll('option')].filter(option=>!option.dataset.device));
  mics.forEach((device,index)=>{
    const option=document.createElement('option');
    option.value=device.deviceId;option.dataset.device='1';
    option.textContent=device.label||`마이크 ${index+1}`;
    box.append(option);
  });
  if([...box.options].some(option=>option.value===chosen))box.value=chosen;
}
// 녹음기 칸이 접혀 있으면 마이크 목록이 보이지 않는다. 펼칠 때 읽고, 접거나 다른 화면으로 가면 그만 지켜본다.
$('tool-rec').addEventListener('toggle',()=>{micDevices=watchDevices(!$('tools').hidden&&$('tool-rec').open,micDevices,recListMics);});
function recSay(text,busy){$('rec-state').textContent=text;$('rec-state').classList.toggle('on',!!busy);}
function recWarn(text){$('rec-warn').textContent=text||'';$('rec-warn').hidden=!text;}
function recType(){
  for(const type of ['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'])
    if(MediaRecorder.isTypeSupported(type))return type;
  return '';
}
function recClock(){
  const ms=(recPaused?recHeldAt:Date.now())-recFrom-recHeld;
  const total=Math.max(0,Math.floor(ms/1000));
  const h=Math.floor(total/3600),m=Math.floor(total%3600/60),sec=total%60;
  $('rec-clock').textContent=(h?String(h).padStart(2,'0')+':':'')+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');
}
function recLevel(source){
  if(!source.meter)return 0;
  const data=new Uint8Array(source.meter.fftSize);
  source.meter.getByteTimeDomainData(data);
  let sum=0;for(const value of data){const v=(value-128)/128;sum+=v*v;}
  return Math.min(1,Math.sqrt(sum/data.length)*2.6);
}
function recDraw(){
  const canvas=$('rec-wave'),box=canvas.getBoundingClientRect();
  if(box.width>0){const want=Math.round(box.width*devicePixelRatio);if(canvas.width!==want)canvas.width=want;}
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  let loudest=0;
  for(const key of Object.keys(recSources)){
    const source=recSources[key],level=recLevel(source);
    $(source.bar).style.width=Math.round(level*100)+'%';
    if(level>loudest)loudest=level;
  }
  if(!recPaused)recWave.push(loudest);
  const bars=Math.floor(w/5);
  while(recWave.length>bars)recWave.shift();
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle='#16342b';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='rgba(223,243,156,.16)';ctx.fillRect(0,h/2-1,w,2);
  for(let i=0;i<recWave.length;i++){
    const value=recWave[i],tall=Math.max(2,value*(h-14));
    ctx.fillStyle=recRunning&&!recPaused?'#dff39c':'rgba(223,243,156,.42)';
    ctx.fillRect(w-(recWave.length-i)*5,(h-tall)/2,3,tall);
  }
  recPaint=requestAnimationFrame(recDraw);
}
function recWatch(){if(!recPaint)recPaint=requestAnimationFrame(recDraw);}
function recStopWatching(){if(recPaint){cancelAnimationFrame(recPaint);recPaint=null;}}
function recContext(){
  if(!recAudio)recAudio=new AudioContext();
  if(recAudio.state==='suspended')recAudio.resume();
  return recAudio;
}
function recAttach(key,stream){
  const source=recSources[key],ctx=recContext();
  source.stream=stream;
  const node=ctx.createMediaStreamSource(stream);
  source.gain=ctx.createGain();
  source.gain.gain.value=Number($(source.vol).value)/100;
  source.meter=ctx.createAnalyser();source.meter.fftSize=1024;
  node.connect(source.gain);source.gain.connect(source.meter);
  recWatch();
}
function recRelease(key){
  const source=recSources[key];
  if(source.stream)source.stream.getTracks().forEach(track=>track.stop());
  try{source.gain&&source.gain.disconnect();}catch{}
  source.stream=null;source.gain=null;source.meter=null;
  $(source.bar).style.width='0%';
  if(!recSources.mic.stream&&!recSources.sys.stream&&!recRunning)recStopWatching();
}
async function recOpenMic(){
  // 고른 마이크로 연다. 그 장치를 못 열면 기본 마이크로 한 번 더 해 본다.
  const wanted=$('rec-mic-pick').value;
  const shape={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
  let got=null;
  try{ got=await navigator.mediaDevices.getUserMedia({audio:wanted?{...shape,deviceId:{exact:wanted}}:shape}); }
  catch(error){
    if(!wanted||error?.name==='NotAllowedError')throw error;
    recWarn('고른 마이크를 열지 못해 기본 마이크로 켰습니다.');
    got=await navigator.mediaDevices.getUserMedia({audio:shape});
  }
  recAttach('mic',got);
  await recListMics();
}
async function recOpenSystem(){
  // Chrome 은 소리만 달라고 하면 거절한다. 화면 트랙을 함께 받아 두고 쓰지 않는다.
  // 화면 트랙을 끄면 공유 자체가 끝나 소리도 함께 끊긴다.
  // Chrome 은 공유한 화면 · 탭의 소리에도 통화용 처리(에코 제거 · 잡음 제거 · 자동 크기)를 기본으로 켜고
  // 한 채널(모노)로 준다(Chrome 159 실측). 유튜브 · 음악처럼 꾸준한 소리를 잡음으로 보고 깎고(0.20 → 0.03)
  // 말소리 같은 부분은 두 배 넘게 키워 깨져서 듣기 어려웠다(사용자 보고). 셋 다 끄면 원래 소리 그대로 · 스테레오다.
  const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  if(!stream.getAudioTracks().length){
    stream.getTracks().forEach(track=>track.stop());
    throw new Error('소리 없이 화면만 공유되었습니다. 공유 창에서 ‘소리 공유’를 켜고 다시 해 주세요.');
  }
  recAttach('sys',stream);
  stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
    $('rec-sys').checked=false;recRelease('sys');
    if(recRunning)recWarn('화면 공유가 끝나 시스템 소리가 멈췄습니다. 녹음은 계속됩니다.');
  }));
}
function recReady(){
  $('rec-go').classList.toggle('on',recRunning);
  $('rec-go').setAttribute('aria-label',recRunning?'녹음 끝내고 저장':'녹음 시작');
  $('rec-hold').disabled=!recRunning;$('rec-stop').disabled=!recRunning;
  $('rec-mic').disabled=recRunning;$('rec-sys').disabled=recRunning;
  document.querySelectorAll('input[name=rec-mix]').forEach(box=>{box.disabled=recRunning;});
}
for(const key of Object.keys(recSources)){
  const source=recSources[key];
  event(source.use,'change',async()=>{
    recWarn('');
    if(!$(source.use).checked){recRelease(key);return;}
    try{ key==='mic' ? await recOpenMic() : await recOpenSystem(); }
    catch(error){
      $(source.use).checked=false;
      recWarn(key==='mic'?await micHelp(error,'rec')
        :error?.message&&!/Permission denied|NotAllowed/i.test(error.message)?error.message:'화면·소리 공유가 취소되었습니다.');
    }
  });
  event(source.vol,'input',()=>{
    const value=Number($(source.vol).value);
    $(source.vol+'-out').textContent=value+'%';
    if(source.gain)source.gain.gain.value=value/100;
  });
}
function recStart(stream,bucket,type){
  const recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);
  recorder.ondataavailable=e=>{if(e.data.size)bucket.push(e.data);};
  recorder.start(1000);
  return recorder;
}
async function recBegin(){
  recWarn('');
  // 체크는 처음부터 켜져 있지만 소리 장치는 change 가 울릴 때만 열렸다. 그래서 켜자마자
  // 녹음을 누르면 열린 것이 하나도 없어 아무 일도 없었고, 체크를 껐다 켜야 동작했다.
  // 누른 시점에 '켜져 있는데 아직 안 열린' 것을 열어 준다.
  for(const key of Object.keys(recSources)){
    if(!$(recSources[key].use).checked||recSources[key].stream)continue;
    try{
      recSay('소리를 여는 중…');
      key==='mic' ? await recOpenMic() : await recOpenSystem();
    }catch(error){
      $(recSources[key].use).checked=false;
      recWarn(key==='mic'?await micHelp(error,'rec')
        :error?.message&&!/Permission denied|NotAllowed/i.test(error.message)?error.message:'화면·소리 공유가 취소되었습니다.');
    }
  }
  const live=Object.keys(recSources).filter(key=>recSources[key].stream);
  if(!live.length){recSay('꺼짐');if($('rec-warn').hidden)recWarn('녹음할 소리를 먼저 켜 주세요. 마이크나 시스템 소리 중 하나는 있어야 합니다.');return;}
  const type=recType(),together=document.querySelector('input[name=rec-mix]:checked').value==='together';
  recMixParts=[];for(const key of live)recSources[key].parts=[];
  const ctx=recContext();
  if(together){
    recMixed=ctx.createMediaStreamDestination();
    for(const key of live)recSources[key].gain.connect(recMixed);
    recMixRecorder=recStart(recMixed.stream,recMixParts,type);
  } else {
    for(const key of live){
      const out=ctx.createMediaStreamDestination();
      recSources[key].gain.connect(out);recSources[key].outlet=out;
      recSources[key].recorder=recStart(out.stream,recSources[key].parts,type);
    }
  }
  recRunning=true;recPaused=false;recFrom=Date.now();recHeld=0;recWave.length=0;
  recReady();recWatch();recSay('녹음 중',true);recClock();recClockTick=setInterval(recClock,250);
}
// WebM(Opus) 은 작지만 편집 프로그램에서 못 여는 경우가 있다. 브라우저가 이미 갖고 있는
// 디코더로 소리를 풀어 WAV(PCM 16비트)로 다시 쓴다. 바깥으로 나가는 것은 없다.
async function recToWav(blob){
  const bytes=await blob.arrayBuffer();
  const ctx=new (window.AudioContext||window.webkitAudioContext)();
  let sound;
  try{ sound=await ctx.decodeAudioData(bytes); } finally { ctx.close().catch(()=>{}); }
  const channels=sound.numberOfChannels, frames=sound.length, rate=sound.sampleRate;
  const tracks=[];for(let c=0;c<channels;c++)tracks.push(sound.getChannelData(c));
  const body=frames*channels*2;
  const out=new DataView(new ArrayBuffer(44+body));
  const tag=(at,text)=>{for(let i=0;i<text.length;i++)out.setUint8(at+i,text.charCodeAt(i));};
  tag(0,'RIFF');out.setUint32(4,36+body,true);tag(8,'WAVE');
  tag(12,'fmt ');out.setUint32(16,16,true);out.setUint16(20,1,true);      // 1 = PCM
  out.setUint16(22,channels,true);out.setUint32(24,rate,true);
  out.setUint32(28,rate*channels*2,true);out.setUint16(32,channels*2,true);out.setUint16(34,16,true);
  tag(36,'data');out.setUint32(40,body,true);
  let at=44;
  for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){
    const value=Math.max(-1,Math.min(1,tracks[c][i]));
    out.setInt16(at,value<0?value*0x8000:value*0x7fff,true);at+=2;
  }
  return new Blob([out.buffer],{type:'audio/wav'});
}
// 끝내면 바로 내려받지 않는다. 들어 보고 저장을 누를 때 내려받는다.
let recTakes=[];
function recShowTakes(){
  const host=$('rec-takes');host.replaceChildren();
  for(const take of recTakes){
    const card=document.createElement('div');card.className='rec-take';
    const head=document.createElement('div');head.className='rec-take-head';
    const label=document.createElement('span');label.textContent=take.name;
    const keep=document.createElement('button');keep.className='keep';keep.textContent='WebM 저장';
    keep.addEventListener('click',()=>{
      download(take.name,take.blob,take.blob.type||'audio/webm');
      take.kept=true;keep.textContent='저장됨';keep.classList.remove('keep');keep.classList.add('kept');
    });
    const wav=document.createElement('button');wav.className='wav';wav.textContent='WAV 저장';
    wav.addEventListener('click',async()=>{
      const was=wav.textContent;wav.disabled=true;wav.textContent='바꾸는 중…';
      try{
        const made=await recToWav(take.blob);
        download(take.name.replace(/\.webm$/i,'')+'.wav',made,'audio/wav');
        wav.textContent='저장됨';wav.classList.remove('wav');
      }catch{ wav.textContent=was;wav.disabled=false;notice('WAV 로 바꾸지 못했습니다. WebM 으로 저장해 주세요.'); }
    });
    const drop=document.createElement('button');drop.textContent='지우기';
    drop.addEventListener('click',()=>{
      URL.revokeObjectURL(take.url);recTakes=recTakes.filter(one=>one!==take);recShowTakes();
    });
    head.append(label,keep,wav,drop);
    const player=document.createElement('audio');player.controls=true;player.preload='metadata';player.src=take.url;
    card.append(head,player);host.append(card);
  }
}
function recFinish(recorder,bucket,name,type){
  return new Promise(done=>{
    if(!recorder||recorder.state==='inactive'){done(null);return;}
    recorder.onstop=()=>{
      if(!bucket.length){done(null);return;}
      const blob=new Blob(bucket,{type:type||'audio/webm'});
      done({name,blob,url:URL.createObjectURL(blob),kept:false});
    };
    recorder.stop();
  });
}
async function recEnd(){
  if(!recRunning)return;
  recRunning=false;recPaused=false;clearInterval(recClockTick);recClockTick=null;
  $('rec-hold').textContent='❚❚';recReady();recSay('마무리하는 중…');
  const type=recType(),when=recStamp(),made=[];
  const one=await recFinish(recMixRecorder,recMixParts,`녹음-${when}.webm`,type);
  if(one)made.push(one);
  for(const key of Object.keys(recSources)){
    const source=recSources[key];
    const take=await recFinish(source.recorder,source.parts,`녹음-${source.label}-${when}.webm`,type);
    if(take)made.push(take);
    if(source.outlet){try{source.gain&&source.gain.disconnect(source.outlet);}catch{}}
    source.recorder=null;source.outlet=null;source.parts=[];
  }
  if(recMixed)for(const key of Object.keys(recSources)){try{recSources[key].gain&&recSources[key].gain.disconnect(recMixed);}catch{}}
  recMixRecorder=null;recMixParts=[];recMixed=null;
  recTakes=made.concat(recTakes);recShowTakes();
  recSay(made.length?'들어 보고 저장을 누르세요':'녹음된 소리가 없습니다.');
}
event('rec-go','click',async()=>{ recRunning ? await recEnd() : await recBegin(); });
event('rec-stop','click',async()=>{ await recEnd(); });
event('rec-hold','click',()=>{
  const all=[recMixRecorder,...Object.values(recSources).map(s=>s.recorder)].filter(Boolean);
  if(!recPaused){
    all.forEach(r=>{if(r.state==='recording')r.pause();});
    recPaused=true;recHeldAt=Date.now();$('rec-hold').textContent='▶';recSay('잠시 멈춤',true);
  } else {
    recHeld+=Date.now()-recHeldAt;
    all.forEach(r=>{if(r.state==='paused')r.resume();});
    recPaused=false;$('rec-hold').textContent='❚❚';recSay('녹음 중',true);
  }
  recClock();
});
// 사이드바가 닫히면 녹음도 끝난다. 최소한 그때까지의 소리는 건진다.
window.addEventListener('pagehide',()=>{
  if(recRunning)recEnd().catch(()=>{});
  for(const key of Object.keys(recSources))recRelease(key);
  for(const take of recTakes)URL.revokeObjectURL(take.url);
});
event('tool-rec','toggle',()=>{ if($('tool-rec').open)recWatch(); else if(!recRunning)recStopWatching(); });
recReady();
event('rec-open','click',()=>chrome.windows.create({url:chrome.runtime.getURL('recorder.html'),type:'popup',width:520,height:820}));
// 조작 줄·영상·결과 목록이 스크롤 없이 들어가는 크기. 예전 760x620 은 단추가 잘렸다.
event('cam-open','click',()=>chrome.windows.create({url:chrome.runtime.getURL('camera.html'),type:'popup',width:820,height:860}));

async function loadTools(){
  const local=await chrome.storage.local.get(['bellTimes','bellOn','toneBell','volumeBell','toneAlarm','volumeAlarm',...TIMER_KEYS,'teams','watch','soundError']);
  $('bell-rows').replaceChildren();
  for(const time of local.bellTimes||[])bellRow(time);
  if(!(local.bellTimes||[]).length)bellRow('09:00');
  $('bell-on').checked=!!local.bellOn;
  $('bell-tone').value=local.toneBell||'school';
  $('bell-volume').value=local.volumeBell??70;
  $('bell-vol-out').textContent=$('bell-volume').value+'%';
  $('alarm-tone').value=local.toneAlarm||'chime';
  $('alarm-volume').value=local.volumeAlarm??60;
  $('vol-out').textContent=$('alarm-volume').value+'%';
  $('sound-note').textContent=local.soundError?('지난번 소리 재생 오류: '+local.soundError):'';
  timerTake(local);timerDraw();timerInputs();
  teams=Array.isArray(local.teams)&&local.teams.length?local.teams:[{name:'',score:0},{name:'',score:0},{name:'',score:0},{name:'',score:0}];
  drawTeams();
  // 스톱워치는 사이드바를 닫아도 흐른다. 저장해 둔 시점에서 이어 그린다.
  const kept=watchState(local.watch);
  watchFrom=kept.from;watchHeld=kept.held;watchLaps=kept.laps;
  watchRun();watchLapList();
}
loadTools().catch(()=>{});
// 백업을 복원하면 화면이 다시 뜬다. 결과는 여기서 알린다(로딩 중 다른 안내가 덮지 않게 잠시 뒤에).
try{const said=sessionStorage.getItem('daissam-restored');if(said){sessionStorage.removeItem('daissam-restored');setTimeout(()=>notice(said),700);}}catch{}

// ── v0.42.0: 탭 휠 · 끌어서 순서 · 보안 북마크 · 페이지 맞추기 · 동기화 확인 ─────────────
// 메모 탭 · 북마크 폴더 탭 줄 위에서 휠을 굴리면(Shift 없이) 좌우로 넘긴다.
for(const id of ['note-tabs','folder-tabs'])$(id).addEventListener('wheel',e=>{
  const strip=e.currentTarget;
  if(strip.scrollWidth<=strip.clientWidth+1||Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;
  strip.scrollLeft+=e.deltaY;e.preventDefault();
},{passive:false});
// 끌어서 순서 바꾸기. 순서는 동기화 저장소에 남아 다른 컴퓨터에서도 같다.
function dragOrder(strip,kind){
  let dragging=null;
  const clear=()=>{strip.querySelectorAll('.drop-before,.dragging').forEach(node=>node.classList.remove('drop-before','dragging'));};
  strip.addEventListener('dragstart',e=>{
    const tab=e.target.closest?.('[data-id]');if(!tab)return;
    dragging=tab.dataset.id;tab.classList.add('dragging');
    e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragging);
  });
  strip.addEventListener('dragover',e=>{
    if(!dragging)return;e.preventDefault();e.dataTransfer.dropEffect='move';
    const over=e.target.closest?.('[data-id]');
    strip.querySelectorAll('.drop-before').forEach(node=>node.classList.remove('drop-before'));
    if(over&&over.dataset.id!==dragging)over.classList.add('drop-before');
  });
  strip.addEventListener('drop',async e=>{
    e.preventDefault();
    const over=e.target.closest?.('[data-id]'),from=dragging;dragging=null;clear();
    if(!from||!over||over.dataset.id===from)return;
    const ids=[...strip.querySelectorAll('[data-id]')].map(node=>node.dataset.id);
    const next=moveInOrder(ids,from,over.dataset.id);
    try{
      if(kind==='notes'){noteOrder=next;await loadNotes();}else{folderOrder=next;renderFolders();renderBookmarks();}
      await api('order-set',{kind,ids:next});
    }catch(error){notice(error.message);}
  });
  strip.addEventListener('dragend',()=>{dragging=null;clear();});
}
dragOrder($('note-tabs'),'notes');dragOrder($('folder-tabs'),'folders');

// PIN 묻기 창 하나를 보안 북마크 · 비밀 메모가 함께 쓴다. 맞힌 PIN 을 돌려주고, 그만두면 null.
// create: PIN 이 없는 게스트가 새로 만든다(두 번 입력) — 그 PIN 이 확장 PIN 이 되고 잠금은 꺼진 채로 둔다.
function askPin({head,what,go='열기',create=false}){
  pinAsk?.resolve(null);
  $('mark-pin-head').textContent=head;$('mark-pin-what').textContent=what;$('mark-pin-go').textContent=go;
  $('mark-pin-input2').hidden=!create;
  $('mark-pin-input').value='';$('mark-pin-input2').value='';$('mark-pin-error').textContent='';
  return new Promise(resolve=>{pinAsk={resolve,create};$('mark-pin').showModal();$('mark-pin-input').focus();});
}
function endPinAsk(pin){const ask=pinAsk;pinAsk=null;$('mark-pin-input').value='';$('mark-pin-input2').value='';if($('mark-pin').open)$('mark-pin').close();ask?.resolve(pin);}
$('mark-pin-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const pin=$('mark-pin-input').value;
  try{
    if(pinAsk?.create){
      assertPin(pin);
      if(pin!==$('mark-pin-input2').value)throw Error('두 PIN이 일치하지 않습니다.');
      await renderState(await api('pin-make',{pin}));
    }else await api('pin-check',{pin});
    endPinAsk(pin);
  }catch(error){$('mark-pin-error').textContent=error.message;$('mark-pin-input').value='';$('mark-pin-input').focus();}
});
event('mark-pin-cancel','click',()=>endPinAsk(null));
$('mark-pin').addEventListener('close',()=>{if(pinAsk)endPinAsk(null);});
// 보안 북마크: 누르면 PIN 을 묻고, 맞히면 5분 동안은 다시 묻지 않는다(이 사이드바 안에서만).
async function openSecureMark(item){
  const url=safeURL(item.url);
  if(Date.now()<marksOpenUntil){await chrome.tabs.create({url});return;}
  if(await askPin({head:'보안 북마크',what:item.title+' — 열려면 PIN 을 입력하세요.'})===null)return;
  marksOpenUntil=Date.now()+MARK_GRACE;
  await chrome.tabs.create({url});
}
// 설정: 보안 북마크 켜고 끄기. 게스트는 켤 때 PIN 을 만들고, 끌 때는 PIN 이 필요하다.
let secureWant=null;
function secureAsk(on){
  secureWant=on;
  const guest=!!profileState?.guest;
  $('secure-ask').textContent=on?(guest?'게스트는 PIN 이 없습니다. 보안 북마크와 확장에 쓸 PIN(숫자 4~12자리)을 만드세요. 잠금은 지금처럼 꺼진 채로 둡니다.':''):'보안 북마크를 끄려면 지금 PIN 을 입력하세요.';
  $('secure-pin2-label').hidden=!(on&&guest);
  $('secure-pin').value='';$('secure-pin2').value='';
  $('secure-box').hidden=false;$('secure-pin').focus();
}
event('secure-marks','change',async()=>{
  const on=$('secure-marks').checked;
  $('secure-marks').checked=!on;   // 확인을 마칠 때까지 바꾸지 않는다
  if(on&&!profileState?.guest){renderState(await api('secure-marks',{on:true}));notice('보안 북마크를 켰습니다. 북마크를 열 때 PIN 을 묻습니다.');return;}
  secureAsk(on);
});
event('secure-go','click',async()=>{
  const pin=$('secure-pin').value;
  if(secureWant&&profileState?.guest){
    assertPin(pin);
    if(pin!==$('secure-pin2').value)throw Error('두 PIN이 일치하지 않습니다.');
    await renderState(await api('secure-marks',{on:true,newPin:pin}));
    notice('PIN 을 만들고 보안 북마크를 켰습니다. 이 PIN 이 이제 확장 PIN 입니다(잠금은 꺼진 채 — 설정에서 켤 수 있습니다).');
  }else{
    await renderState(await api('secure-marks',{on:false,pin}));
    notice('보안 북마크를 껐습니다.');
  }
  marksOpenUntil=0;renderBookmarks();
});
event('secure-cancel','click',()=>{$('secure-box').hidden=true;$('secure-pin').value='';$('secure-pin2').value='';});

// 페이지 맞추기: 이 사이드바가 붙은 창의 지금 탭을 맞춘다. 사이드바로 열린 때만(탭이나 잠금 해제 창으로 열면 하지 않는다).
let fitWindow=null;
async function fitActive(){
  if(fitWindow===null||!profileState?.fitPage)return;
  const [tab]=await chrome.tabs.query({active:true,windowId:fitWindow});
  if(tab)await api('fit-page',{tabId:tab.id}).catch(()=>{});
}
(async()=>{
  if(await chrome.tabs.getCurrent())return;            // 탭으로 연 사이드바 화면(시험 · 잠금 해제 창)
  fitWindow=(await chrome.windows.getCurrent()).id;
  setTimeout(()=>fitActive().catch(()=>{}),500);        // 사이드바가 자리를 잡고 페이지가 좁아진 뒤
  chrome.tabs.onActivated.addListener(info=>{if(info.windowId===fitWindow)setTimeout(()=>fitActive().catch(()=>{}),300);});
  chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{if(change.status==='complete'&&tab.active&&tab.windowId===fitWindow)fitActive().catch(()=>{});});
  let resized=0;window.addEventListener('resize',()=>{clearTimeout(resized);resized=setTimeout(()=>fitActive().catch(()=>{}),400);});
  window.addEventListener('pagehide',()=>{chrome.runtime.sendMessage({type:'fit-release',windowId:fitWindow}).catch(()=>{});});
})().catch(()=>{});
event('fit-page','change',async()=>{
  await renderState(await api('fit-set',{on:$('fit-page').checked}));
  if($('fit-page').checked)await fitActive();
  notice($('fit-page').checked?'사이드바를 열면 페이지를 줄여 맞춥니다.':'페이지 맞추기를 껐습니다. 줄여 둔 탭은 원래 배율로 돌렸습니다.');
});

// 동기화 확인: 이 컴퓨터에서 기다리던 메모를 바로 올리고, Chrome 동기화에 와 있는 것을 다시 읽는다.
// 다른 컴퓨터가 아직 올리지 못한 메모는 가져올 수 없다 — 그 컴퓨터가 켜져 인터넷에 붙어야 올라온다.
const osName=os=>os==='mac'?'맥':os==='win'?'윈도우':'다른';
event('sync-check','click',async()=>{
  const box=$('sync-box');box.hidden=false;box.textContent='확인하는 중…';
  await saveNow().catch(()=>{});await api('note-flush').catch(()=>{});
  const st=await api('sync-status');
  const lines=[st.pending?`⚠ 이 컴퓨터: 아직 올리지 못한 메모 ${st.pending}개${st.error?' — '+st.error:' — 인터넷 연결을 확인하세요'}`:'✓ 이 컴퓨터: 모든 메모를 Chrome 동기화로 올렸습니다.'];
  for(const d of st.devices.filter(d=>!d.me))
    lines.push(`${osName(d.os)} 컴퓨터(${d.device.slice(0,6)}) · 마지막으로 올림 ${new Date(d.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`+(d.pending?` · 그때 못 올린 메모 ${d.pending}개`:''));
  lines.push('다른 컴퓨터에서 쓴 메모는 그 컴퓨터가 켜져 인터넷에 연결되어야 올라옵니다. Chrome 동기화를 억지로 당겨 올 수는 없어, 여기서는 지금 와 있는 것을 다시 읽습니다.');
  box.textContent=lines.join('\n');
  await loadNotes();
});

// ── 비밀 메모(v0.43.0) ─────────────────────────────────────────────────────
// 메모 칸 바로 위의 체크로 이 메모만 PIN 을 묻는다(확장 PIN 과 같다). 글은 암호화하지 않는다 — 여는 것을 막는 표시다.
// 잠긴 동안은 글 · 그림 · 다른 기기 사본을 화면에 넣지 않고, 저장 · 복사 · 인쇄 · 내보내기 · 지우기 · 고정 단추를 막는다.
function coverNote(on){
  $('secret-cover').hidden=!on;$('note').hidden=on;$('note-title').readOnly=on;
  for(const id of ['save-note','copy-note','print-note','export-note','delete-note','pin-note'])$(id).disabled=on;
}
async function openSecret(){
  const id=currentNoteId,guest=!!profileState?.guest;
  const pin=await askPin(guest
    ?{head:'비밀 메모',what:'이 컴퓨터에는 아직 PIN 이 없습니다. 비밀 메모를 열 PIN(숫자 4~12자리)을 만드세요. 이 PIN 이 확장 PIN 이 되고, 잠금은 지금처럼 꺼진 채로 둡니다.',go:'PIN 만들고 열기',create:true}
    :{head:'비밀 메모',what:$('note-title').value+' — 열려면 PIN 을 입력하세요.'});
  if(pin===null||id!==currentNoteId)return;
  secretOpenId=id;editingNote=false;
  await loadNotes();await loadClip();
}
event('secret-open','click',openSecret);
event('note-secret','change',async()=>{
  const on=$('note-secret').checked;
  $('note-secret').checked=!on;   // 확인을 마칠 때까지 바꾸지 않는다
  if(!currentNoteId)return;
  if(on){
    if(unsavedNote||saveTimer)await saveNow();
    if(profileState?.guest&&await askPin({head:'비밀 메모',what:'게스트는 PIN 이 없습니다. 비밀 메모에 쓸 PIN(숫자 4~12자리)을 만드세요. 이 PIN 이 확장 PIN 이 되고, 잠금은 지금처럼 꺼진 채로 둡니다.',go:'PIN 만들기',create:true})===null)return;
    await api('note-secret',{id:currentNoteId,on:true});
    secretOpenId=currentNoteId;   // 방금 켠 사람에게는 그대로 열어 둔다. 옮기거나 사이드바를 닫으면 잠긴다.
    await loadNotes();
    notice('비밀 메모로 바꿨습니다. 다른 메모로 옮기거나 사이드바를 닫으면 잠기고, 열 때 PIN 을 묻습니다. 글은 암호화되지 않고 여는 것만 막습니다.');
    return;
  }
  // 게스트 컴퓨터(다른 컴퓨터가 비밀로 한 메모)는 확인할 PIN 이 없으므로 먼저 만든다 — 그래야 풀 수 있다.
  const pin=await askPin(profileState?.guest
    ?{head:'비밀 메모 풀기',what:'이 컴퓨터에는 아직 PIN 이 없습니다. PIN(숫자 4~12자리)을 만들면 풀 수 있습니다. 이 PIN 이 확장 PIN 이 되고, 잠금은 꺼진 채로 둡니다.',go:'PIN 만들고 풀기',create:true}
    :{head:'비밀 메모 풀기',what:'비밀 메모를 풀려면 PIN 을 입력하세요.',go:'풀기'});
  if(pin===null)return;
  await api('note-secret',{id:currentNoteId,on:false,pin});
  await loadNotes();await loadClip();
  notice('비밀 메모를 풀었습니다.');
});

// ── 메모에 그림 붙여넣기(v0.43.0) ────────────────────────────────────────────
// Ctrl+V(맥 Command+V)로 붙인 그림을 이 메모 아래에 쌓는다. 발표 도우미 없이도 된다(윈도우 캡처 도구 Win+Shift+S 로 찍고 붙이기).
// 원본은 이 컴퓨터의 확장 저장소(IndexedDB)에만, 목록과 작은 미리보기는 noteImages 에 둔다. 그림 id 로 짝을 맞춘다.
function pasteDB(mode,work){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(PASTE_DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(PASTE_STORE);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction(PASTE_STORE,mode),result=work(tx.objectStore(PASTE_STORE));
      tx.oncomplete=()=>{db.close();resolve(result);};
      tx.onerror=()=>{db.close();reject(tx.error);};
    };
  });
}
async function pastedBlobs(ids){
  if(!ids.length)return new Map();
  const asks=await pasteDB('readonly',store=>ids.map(id=>[id,store.get(id)]));
  return new Map(asks.filter(([,ask])=>ask.result?.blob instanceof Blob).map(([id,ask])=>[id,ask.result.blob]));
}
function pastedDrop(id){return pasteDB('readwrite',store=>{store.delete(id);});}
// 목록에서 빠진 그림(빼기 · 메모 지우기 · 40장 한도)의 원본을 치운다. 막 넣는 중인 것은 2분 동안 건드리지 않는다.
function sweepPasted(images){
  if(Date.now()-sweptAt<60000)return;
  sweptAt=Date.now();
  const keep=new Set(Object.values(images).flat().map(shot=>shot?.id));
  pasteDB('readwrite',store=>{
    const cursor=store.openCursor();
    cursor.onsuccess=()=>{const at=cursor.result;if(!at)return;if(!keep.has(at.key)&&Date.now()-(at.value?.at||0)>120000)at.delete();at.continue();};
  }).catch(()=>{});
}
async function thumbOf(blob){
  const bitmap=await createImageBitmap(blob);
  try{
    const factor=Math.min(1,240/Math.max(bitmap.width,bitmap.height));
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*factor)),Math.max(1,Math.round(bitmap.height*factor)));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return {thumb:await toBase64(await canvas.convertToBlob({type:'image/png'})),width:bitmap.width,height:bitmap.height};
  }finally{bitmap.close();}
}
async function pngOf(blob){
  if(blob.type==='image/png')return blob;
  const bitmap=await createImageBitmap(blob);
  try{const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);canvas.getContext('2d').drawImage(bitmap,0,0);return await canvas.convertToBlob({type:'image/png'});}
  finally{bitmap.close();}
}
// 자동 가져오기가 켜져 있으면 잠깐 멈추고 올린다 — 방금 올린 그림을 도우미가 새 캡처로 다시 가져가지 않게.
async function copyImage(blob){
  const held=await api('clip-hold',{on:true}).catch(()=>false);
  try{await navigator.clipboard.write([new ClipboardItem({'image/png':pngOf(blob)})]);}
  catch{throw Error('그림을 클립보드에 올리지 못했습니다. ‘크게 · 편집’ 에서 복사해 보세요.');}
  finally{if(held)await api('clip-hold',{on:false}).catch(()=>{});}
}
async function pasteImages(files){
  if(secretCovered())throw Error('비밀 메모를 먼저 여세요.');
  const title=$('note-title').value.trim();
  // 그림을 처음 붙인 빈 메모는 이름을 ‘이미지’ 로(사용자 요청). 이름을 직접 정했거나 글이 있으면 그대로 둔다.
  if(!$('note').value.trim()&&(!title||title==='새 메모'||STAMP_TITLE.test(title)))$('note-title').value='이미지';
  if(unsavedNote||saveTimer||$('note-title').value!==title)await saveNow();
  const note=currentNoteId;
  let added=0;
  for(const file of files){
    const {thumb,width,height}=await thumbOf(file);
    const id=crypto.randomUUID();
    await pasteDB('readwrite',store=>{store.put({blob:file,at:Date.now()},id);});
    try{await api('note-image-add',{note,shot:{id,name:'붙여넣은 그림 '+stampTitle(new Date(),true)+'.png',thumb,width,height}});added++;}
    catch(error){await pastedDrop(id).catch(()=>{});if(!added)throw error;notice(error.message);break;}
  }
  if(note===currentNoteId)await loadClip();
  if(added)notice(added>1?`그림 ${added}장을 메모 아래에 넣었습니다.`:'그림을 메모 아래에 넣었습니다.');
}
// 메모 쪽에서 붙여 넣은 것만 받는다. 제목 칸 같은 다른 칸은 그대로 두고, 글이 함께 있으면(엑셀 칸 복사처럼) 글을 붙인다.
document.addEventListener('paste',e=>{
  if($('notes').hidden||!profileState?.configured||profileState.locked)return;
  const target=e.target;
  if(target!==$('note')&&target?.closest?.('input,textarea,select,[contenteditable]'))return;
  const data=e.clipboardData;
  if(!data||(data.getData('text/plain')||'').trim())return;
  const files=[...data.items].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
  if(!files.length)return;
  e.preventDefault();
  notice();
  pasteImages(files).catch(error=>notice(error.message));
});

// ── 오류 신고(v0.44.0) ─────────────────────────────────────────────────────
// 확장은 바깥 스크립트를 불러올 수 없어(MV3 · 웹 스토어 정책) 신고 위젯 대신 신고 페이지를 새 탭으로 연다. 이 확장은
// 아무것도 보내지 않는다 — 주소에는 프로그램 ID · 버전 · 지금 화면 이름만 싣고, 내용은 사람이 그 페이지에서 직접 적어 보낸다.
const REPORT_URL='https://script.google.com/macros/s/AKfycbxsRD7vRlEP9oKlvlDDPww8cYaDadTTIp1KrqYWSVU5qE5_gUh3bNUskBhHDlXH6FskvA/exec';
const PAGE_NAME={notes:'빠른 메모',vault:'북마크',capture:'캡처',presenter:'발표',tools:'유틸리티',settings:'설정'};
function reportURL(){
  const page=[...document.querySelectorAll('.page')].find(node=>!node.hidden)?.id;
  const where=$('workspace').hidden?'사이드바 · 처음 화면':'사이드바 · '+(PAGE_NAME[page]||'');
  const query={app:'daissam-toolkit',v:chrome.runtime.getManifest().version,where};
  return REPORT_URL+'?'+Object.entries(query).map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
}
event('report-bug','click',()=>chrome.tabs.create({url:reportURL()}));
event('report-settings','click',()=>chrome.tabs.create({url:reportURL()}));


// ── 다른 모니터로(v0.48.1) ──
// 붙어 있는 사이드바에서 누르면 옆 모니터에 창으로 띄우고 이것은 닫는다. 띄운 창에서 누르면 그 창이 다음 모니터로 간다(두 대면 오간다).
// 모니터가 한 대면 단추가 없다(screen.isExtended). 띄운 창은 그 모니터의 오른쪽 끝에 위아래로 가득 선다.
async function noteSafe(){
  flushNote();
  await Promise.race([saveChain,new Promise(resolve=>setTimeout(resolve,2500))]);
  if(saveBroken)throw Error('메모를 저장하지 못했습니다. 글이 화면에만 있어 사이드바를 닫지 않았습니다.');
}
async function standHere(){
  const at=await settled();
  if(!at)return;
  const {me,room}=at,width=Math.min(me.width,room.width);
  await chrome.windows.update(me.id,{state:'normal',left:room.left+room.width-width,top:room.top,width,height:room.height}).catch(()=>{});
}
// 따로 띄운 창에서 ‘지금 쓰는 브라우저 창’. 도크 창(dock.js)과 같은 길이다.
async function browserWindow(){
  const {lastNormalWindow}=await chrome.storage.session.get('lastNormalWindow').catch(()=>({}));
  const all=await chrome.windows.getAll({windowTypes:['normal']}),found=all.find(one=>one.id===lastNormalWindow)||all.at(-1);
  if(!found)throw Error('브라우저 창이 없습니다. 창을 하나 열어 주세요.');
  return found.id;
}
let toldMany;
function monitorsChanged(){
  // http 페이지의 책갈피는 모니터 수를 알 수 없어(screen.isExtended 는 https 에만 있다) 여기서 본 것을 남겨 둔다.
  if(toldMany!==screen.isExtended){toldMany=screen.isExtended;chrome.storage.local.set({manyScreens:toldMany===true}).catch(()=>{});}
  $('side-away').hidden=!screen.isExtended||unlockOnly||$('workspace').hidden;$('side-back').hidden=!awayWindow;
}
event('side-away','click',async()=>{
  if(!awayWindow){
    await noteSafe();
    await api('other-monitor',{room:roomHere()});
    // 옵션 화면처럼 탭으로 연 것은 닫지 않는다.
    if(!(await chrome.tabs.getCurrent()))window.close();
    return;
  }
  await api('other-monitor',{room:roomHere(),move:true});
  await standHere();
});
event('side-back','click',async()=>{
  await chrome.sidePanel.open({windowId:await browserWindow()});      // 누른 손길이 살아 있을 때 먼저 연다
  await noteSafe();
  window.close();
});
if(awayWindow){document.title='다있쌤 사이드바';document.documentElement.classList.add('away');
  // 서비스 워커는 부탁을 한 줄로 세워 처리한다. 상태를 물어 답이 오면 이 창을 옆 모니터에 다 놓은 뒤다.
  api('state').then(standHere).catch(()=>{});
}
monitorsChanged();
new MutationObserver(monitorsChanged).observe($('workspace'),{attributes:true,attributeFilter:['hidden']});
for(const type of ['focus','resize','pointerenter'])window.addEventListener(type,monitorsChanged);
screen.addEventListener?.('change',monitorsChanged);

// ── 자동 숨김(v0.45.0) ─────────────────────────────────────────────────────
// 켜 두면 마우스가 사이드바 밖으로 나가고 0.7초가 지나면 사이드바를 닫는다. 페이지 오른쪽 끝의 책갈피(sidetab.js)를 누르면
// 다시 열린다 — Chrome 은 ‘누름’ 없이 사이드바를 열어 주지 않아, 마우스를 올리기만 해서는 열 수 없다.
// 닫지 않는 때: 작은 창(PIN 등)이 떠 있음 · 방금 글을 치는 중(1.5초, 한글 조합도 침으로 본다) · 마우스 단추를 누른 채 · 파일 고르기 창 ·
// 오른쪽 클릭 메뉴 · 처음 화면/잠금 화면 · 지금 탭에 책갈피가 뜰 수 없음(새 탭 · Chrome 설정 · 웹 스토어 등 — 그때 닫으면
// 되돌아올 길이 확장 아이콘뿐이다 — 그 까닭을 알리고, 웹 페이지 탭으로 옮기면 그때 숨는다). 사이드바로 열린 때만 한다(탭이나 잠금 해제 창으로 열면 하지 않는다).
// 한글 조합 중(imeOn)을 ‘바쁨’ 으로 두지 말 것: 맥 한글 입력은 다음 글자를 칠 때까지 마지막 글자를 조합 중으로 두어, 메모에 한글을
// 치고 마우스를 빼면 영영 숨지 않았다(v0.45.0 사용자 보고 · 재현). 조합도 ‘치는 중’ 이므로 typedAt 만 새로 한다.
const HIDE_AFTER=700;
let outside=false,hideTimer=0,typedAt=0,pressed=false,menuOpen=false,holdUntil=0,sideWhyShown='';
function sideBusy(){
  return !!document.querySelector('dialog[open]')||$('workspace').hidden||pressed||menuOpen||Date.now()<holdUntil||Date.now()-typedAt<1500;
}
function sideSchedule(ms=HIDE_AFTER){
  clearTimeout(hideTimer);
  if(autoHide&&sideWindow!==null&&outside)hideTimer=setTimeout(()=>sideHide().catch(()=>{}),ms);
}
// 자동 숨김일 때 화면에서 끌어 고르는 일: 사이드바를 먼저 닫고, 다 닫힌 뒤 서비스 워커가 고르기를 시작한다.
async function hideThenPick(action,after){
  if(!autoHide||sideWindow===null)return false;
  flushNote();
  await Promise.race([saveChain,new Promise(resolve=>setTimeout(resolve,2500))]);
  if(saveBroken)return true;       // 글이 화면에만 있다 — 닫지 않는다(저장 실패 안내가 떠 있다)
  chrome.runtime.sendMessage({type:'side-panel',open:false,windowId:sideWindow}).catch(()=>{});
  chrome.runtime.sendMessage({type:'side-pick',action,after}).catch(()=>{});
  setTimeout(()=>window.close(),80);
  return true;
}
async function sideBookmarkReady(){
  const [tab]=await chrome.tabs.query({active:true,windowId:sideWindow});
  if(!tab?.id)return false;
  try{return (await chrome.tabs.sendMessage(tab.id,{type:'side-tab-ping'},{frameId:0}))===true;}catch{return false;}
}
async function sideHide(){
  if(!autoHide||sideWindow===null||!outside)return;
  if(sideBusy()){sideSchedule(500);return;}          // 바쁜 일이 끝나고도 마우스가 밖에 있으면 그때 숨는다
  if(!(await sideBookmarkReady())){
    const why='이 탭(새 탭 · Chrome 설정 등)에는 책갈피를 띄울 수 없어 사이드바를 숨기지 않습니다. 웹 페이지 탭으로 옮기면 숨습니다.';
    if(outside&&autoHide&&sideWhyShown!==why){sideWhyShown=why;notice(why);}
    return;
  }
  if(!outside||!autoHide)return;
  if(sideWhyShown&&$('notice').textContent===sideWhyShown)notice();
  flushNote();
  // 저장이 끝나기 전에 닫으면 다시 보낼 곳이 없어진다. 끝내 저장하지 못했으면 글을 잃지 않게 숨지 않는다.
  await Promise.race([saveChain,new Promise(resolve=>setTimeout(resolve,2500))]);
  if(saveBroken)return;
  // 서비스 워커가 다른 일로 바빠도 숨기를 미루지 않는다 — 닫힘은 Chrome(onClosed) · pagehide 로도 전해진다.
  await Promise.race([chrome.runtime.sendMessage({type:'side-panel',open:false,windowId:sideWindow}).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,400))]);
  window.close();
}
document.documentElement.addEventListener('mouseleave',e=>{outside=true;pressed=(e.buttons&1)===1;sideSchedule();});
document.documentElement.addEventListener('mouseenter',e=>{outside=false;menuOpen=false;pressed=(e.buttons&1)===1;clearTimeout(hideTimer);});
document.addEventListener('mousedown',()=>{pressed=true;menuOpen=false;},true);
document.addEventListener('mouseup',()=>{pressed=false;},true);
document.addEventListener('keydown',()=>{typedAt=Date.now();menuOpen=false;},true);
for(const type of ['compositionstart','compositionupdate','compositionend'])document.addEventListener(type,()=>{typedAt=Date.now();},true);
document.addEventListener('contextmenu',()=>{menuOpen=true;},true);
document.addEventListener('click',e=>{if(e.target?.closest?.('input[type=file]'))holdUntil=Date.now()+120000;},true);
document.addEventListener('change',e=>{if(e.target?.type==='file')holdUntil=0;},true);
window.addEventListener('focus',()=>{holdUntil=0;});
(async()=>{
  try{autoHide=(await chrome.storage.local.get('sideAutoHide')).sideAutoHide===true;}catch{}
  $('auto-hide').checked=autoHide;
  if(await chrome.tabs.getCurrent())return;            // 탭으로 연 사이드바 화면(시험 · 잠금 해제 창)
  sideWindow=(await chrome.windows.getCurrent()).id;
  // 책갈피를 띄울 수 없는 탭에 있다가 웹 페이지 탭으로 옮기면, 마우스가 밖에 있는 한 그때 숨는다.
  chrome.tabs.onActivated.addListener(info=>{if(info.windowId===sideWindow){sideWhyShown='';sideSchedule();}});
  chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{if(change.status==='complete'&&tab.active&&tab.windowId===sideWindow)sideSchedule();});
  // 이 창에 사이드바가 열렸다고 알린다 — 그 창의 책갈피가 숨는다. 닫힐 때도 알린다(✕ 로 닫아도).
  api('side-panel',{open:true,windowId:sideWindow}).catch(()=>{});
  // 책갈피의 세로 도크에서 설정을 눌러 열린 경우
  const {sideOpenPage}=await chrome.storage.session.get('sideOpenPage');
  if(sideOpenPage){await chrome.storage.session.remove('sideOpenPage');if(!$('workspace').hidden)$('dock-settings').click();}
  window.addEventListener('pagehide',()=>{chrome.runtime.sendMessage({type:'side-panel',open:false,windowId:sideWindow}).catch(()=>{});});
})().catch(()=>{});
event('auto-hide','change',async()=>{
  autoHide=$('auto-hide').checked;
  if(!autoHide)clearTimeout(hideTimer);
  if(sideWindow!==null)await api('side-panel',{open:true,windowId:sideWindow}).catch(()=>{});
  await api('side-auto',{on:autoHide});                 // 저장하고 모든 탭의 책갈피에 알린다
  notice(autoHide?'자동 숨김을 켰습니다. 마우스가 사이드바를 벗어나면 숨고, 화면 오른쪽 끝의 책갈피를 누르면 다시 나옵니다(책갈피는 위아래로 끌어 옮길 수 있어요).':'자동 숨김을 껐습니다.');
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local'||!changes.sideAutoHide)return;
  autoHide=changes.sideAutoHide.newValue===true;$('auto-hide').checked=autoHide;
  if(!autoHide)clearTimeout(hideTimer);
});
