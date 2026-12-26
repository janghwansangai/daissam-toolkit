import {seal,unseal,assertPin} from './lib/crypto.js';
import {validateNote,checkQuota,noteKey,parseNoteKey,noteGroups,validateNoteId,validateTitle,autoTitle,LEGACY_NOTE,NOTE_BYTES,cleanOrder,fitZoom} from './lib/data.js';
import {cleanBackup,mergedNotes,planNotes,planMarks,mergeImages,collectBackup,plainBackup,openBackup,IMAGES_PER_NOTE,IMAGES_TOTAL} from './lib/backup.js';
import {backupName,sortBackups,pruneList,fingerprint,worthKeeping,deviceTag,READ_CHUNK,CHANGE_GAP_MINUTES} from './lib/autobackup.js';
import {captureAndDeliver,captureOptions,targetTab,pickTabArea,TAB_BLOCKED} from './capture-core.js';
import {deliver} from './lib/shots.js';
import {cleanRoom,middle,nextMonitor} from './lib/monitors.js';
import {shownKeys} from './lib/keys.js';
const RULE=701;
const HOST='app.browsersheriff.presenter';
// 개발자 모드로 올린 판의 확장 ID. 스토어 판과 함께 깔려 있으면 잠금 화면이 둘 겹칠 수 있어 잠금 화면에 어느 판인지 적는다.
const DEV_ID='ehgodopakibamgeopmelemjmjdjhbdgm';
// 발표 도우미 앱이 없거나 꺼져 있을 때. 무엇을 해야 하는지까지 말한다(사용자 보고: 도크를 눌러도 안내가 없다).
const LOCK_WHY={
  start:'Chrome 을 다시 켰거나 확장이 새로 시작되어 잠겼습니다(설정: 시작할 때 잠그기)',
  away:'화면 잠금·절전에서 돌아와 잠겼습니다(설정: 절전·화면 잠금에서 돌아오면 잠그기)',
  idle:'한동안 쓰지 않아 잠겼습니다(설정: 자리를 비웠을 때 자동 잠금)',
  key:'잠금 단축키를 눌러 잠겼습니다',
  button:'잠금 단추를 눌러 잠겼습니다'
};
const APP_MISSING='발표 도우미 앱이 필요합니다. [발표] 탭 → ‘발표 프로그램 다운로드’에서 앱을 받아 설치한 뒤 Chrome 을 다시 켜 주세요.';
// 앱은 깔려 있는데 그 앱이 이 확장 ID 를 모를 때(Chrome: “…is forbidden”). 예전에는 ‘앱이 필요합니다’ 로만 보여
// 깔려 있는 사람은 무엇을 해야 할지 몰랐다. 사이드바는 앞머리(‘발표 도우미 앱이 필요합니다’)로 안내를 띄운다.
const APP_OLD='발표 도우미 앱이 필요합니다 — 설치된 앱이 옛 버전이라 이 확장(웹 스토어 판)과 연결되지 않습니다. [발표] 탭 → ‘발표 프로그램 다운로드’에서 새 앱을 받아 설치하고, 앱을 한 번 연 뒤 Chrome 을 다시 켜 주세요.';
function appError(error) {
  const reason=String(error?.message||error||'');
  if(/forbidden/i.test(reason))return Error(APP_OLD+` (${reason})`);
  return Error(APP_MISSING+(reason&&!/not found/i.test(reason)?` (${reason})`:''));
}
// 사용자가 연 유튜브 뮤직 탭에서 실행된다. 페이지가 이미 보여 주는 버튼을 누르고 곡 제목을 읽는다.
function controlMusic(action,text){
  const click=selector=>{const button=document.querySelector(selector);if(button){button.click();return true;}return false;};
  if(action==='toggle')click('#play-pause-button');
  if(action==='next')click('.next-button');
  if(action==='prev')click('.previous-button');
  if(action==='search'&&text){
    const box=document.querySelector('ytmusic-search-box input, input#input');
    if(box){
      box.focus();
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(box,text);
      box.dispatchEvent(new Event('input',{bubbles:true}));
      box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true}));
    }
  }
  const title=document.querySelector('.ytmusic-player-bar .title')?.textContent?.trim();
  const artist=document.querySelector('.ytmusic-player-bar .byline')?.textContent?.trim();
  return {now:title?(artist?title+' — '+artist.split('•')[0].trim():title):'재생 중인 곡 없음'};
}
let clipPort=null;
let serial=Promise.resolve();
function exclusive(fn) { const p=serial.then(fn); serial=p.catch(()=>{}); return p; }
async function profile() { return (await chrome.storage.local.get('profile')).profile; }
async function startLocked() {
  const {startLocked=true}=await chrome.storage.local.get('startLocked');
  return startLocked!==false;
}
// 자리를 비웠을 때 잠그는 것과 브라우저를 다시 켰을 때 잠그는 것은 뜻이 다르다.
// 부팅 잠금은 남기고 자동 잠금만 끄고 싶다는 요구가 있어 따로 뒀다. 기본은 켜짐.
async function lockOnAway() {
  const {lockOnAway=true}=await chrome.storage.local.get('lockOnAway');
  return lockOnAway!==false;
}
async function wheelZoom() {
  const {wheelZoom=true}=await chrome.storage.local.get('wheelZoom');
  return wheelZoom!==false;
}
// Chrome 이 Command +/− 로 밟는 배율 그대로. 휠로도 같은 자리에 서야 한다.
const ZOOM_STEPS=[0.25,0.33,0.5,0.67,0.75,0.8,0.9,1,1.1,1.25,1.5,1.75,2,2.5,3,4,5];
async function authorizedNow() {
  const {authorized}=await chrome.storage.session.get('authorized');
  if(authorized!==undefined)return !!authorized;
  if(await startLocked())return false;
  const {keptAuthorized=false}=await chrome.storage.local.get('keptAuthorized');
  return !!keptAuthorized;
}
async function allow(value) {
  await chrome.storage.session.set({authorized:value});
  await chrome.storage.local.set({keptAuthorized:value});
}
async function state() {
  const p=await profile();
  const authorized=await authorizedNow();
  const {stateRevision=0}=await chrome.storage.local.get('stateRevision');
  const guest=!!p&&!p.proof;
  const {lockWhy=''}=await chrome.storage.local.get('lockWhy');
  const locked=!!p&&!guest&&!authorized;
  const why=locked?(lockWhy||'start'):'';
  const edition=chrome.runtime.id===DEV_ID?'dev':'store';
  const lockText=locked?(LOCK_WHY[why]||LOCK_WHY.start)+(edition==='dev'?' · 개발자 모드 판':' · 스토어 판'):'';
  const {secureMarks=false,fitPage=true}=await chrome.storage.local.get(['secureMarks','fitPage']);
  return {secureMarks:secureMarks===true&&!guest,fitPage:fitPage!==false,revision:stateRevision,configured:!!p,guest,locked,lockWhy:why,lockText,edition,name:p?.name||'내 프로필',idleMinutes:p?.idleMinutes||0,startLocked:await startLocked(),lockOnAway:await lockOnAway(),wheelZoom:await wheelZoom()};
}
async function enforce() {
  const {stateRevision=0}=await chrome.storage.local.get('stateRevision');
  await chrome.storage.local.set({stateRevision:stateRevision+1});
  const s=await state();
  // Chrome's own block screen cannot carry our wording, so send the navigation to the extension page.
  await chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds:[RULE],addRules:s.locked?[{
    id:RULE,priority:1,
    action:{type:'redirect',redirect:{regexSubstitution:chrome.runtime.getURL('locked.html')+'#\\0'}},
    condition:{regexFilter:'^https?://.*',resourceTypes:['main_frame']}
  }]:[]});
  if(s.locked)await clipDisconnect(); else await clipConnect();
  await chrome.action.setBadgeText({text:s.locked?'잠금':''});
  await chrome.action.setBadgeBackgroundColor({color:'#dc6453'});
  const tabs=await chrome.tabs.query({});
  await Promise.allSettled(tabs.map(t=>chrome.tabs.sendMessage(t.id,{type:'lock-state',state:s})));
  chrome.runtime.sendMessage({type:'state-changed',state:s}).catch(()=>{});
  return s;
}
// 잠근 까닭을 남긴다. 잠금 화면이 '왜 잠겼는지' 를 보여 주어야 사용자가 설정을 고칠 수 있다(사용자 보고: 잠금을 모두 껐는데 잠긴다).
// PIN 없이 쓰는 게스트 프로필은 잠그지 않는다 — 풀 PIN 이 없다.
async function lock(why='button') {
  const p=await profile();
  if(p&&!p.proof)return enforce();
  await chrome.storage.local.set({lockWhy:why});
  await allow(false); return enforce();
}
// 지금 프로필의 PIN 이 맞는지 본다. 틀리면 횟수를 세고, 다섯 번 틀리면 30초 쉬게 한다.
// 잠금 해제와 ‘백업으로 잠금 PIN 바꾸기’가 같은 횟수를 나눠 쓴다 — 어느 쪽으로든 PIN 을 알아내려는 시도를 막는다.
// 게스트(PIN 없음)가 보안 북마크 · 비밀 메모를 쓰려고 PIN 을 만든다. 그 PIN 이 확장 PIN 이 된다. 게스트 때처럼
// 잠기지는 않게 시작 잠금 · 자리 비움 잠금은 꺼 둔다(사용자가 설정에서 켤 수 있다).
async function makePin(p,pin) {
  assertPin(pin);
  await chrome.storage.local.set({profile:{...p,proof:await seal(pin,{kind:'profile'}),idleMinutes:0},startLocked:false,lockOnAway:false});
  await allow(true);
}
async function checkPin(pin) {
  if(!(await profile())?.proof)throw new Error('PIN 이 없는 게스트 프로필입니다.');
  const {attempts={count:0,until:0}}=await chrome.storage.local.get('attempts');
  if(Date.now()<attempts.until)throw new Error('잠시 후 다시 시도하세요.');
  try {if((await unseal(pin,(await profile()).proof)).kind!=='profile')throw Error();}
  catch {const count=attempts.count+1;await chrome.storage.local.set({attempts:{count,until:count>=5?Date.now()+30000:0}});throw new Error('PIN이 맞지 않습니다.');}
  await chrome.storage.local.remove('attempts');
}
// 확장을 지울 때 Google 로그아웃 페이지를 여는 기능은 뺐다. setUninstallURL 이 여는 주소로는
// Google 계정이 실제로 로그아웃되지 않는다(로그아웃은 단순 GET 으로 되지 않는다). 되지도 않는
// 기능을 켜 두면 지켜 주는 줄 알고 믿게 되므로, 남겨 두는 편이 더 나쁘다. 이전에 켜 두었던
// 주소는 아래에서 한 번 비운다.
async function initialize() {
  // 모든 명령이 ready(= 이 함수) 를 기다린다. 여기서 한 번이라도 예외가 나면 확장이 통째로 멈춘다 — 실제로 Chrome 127 에서
  // setAccessLevel 이 없어 사이드바가 오류 글만 보이고 아무것도 못 했다(최소 지원이 120 인데 130 이상이 필요했다).
  // 그래서 없어도 되는 단계는 실패해도 건너뛰고(경고만 남긴다), 꼭 필요한 것(기기 번호)만 엄격하게 한다.
  const optional=async job=>{ try{ await job(); }catch(error){ console.warn('시작 단계를 건너뜁니다:',error?.message||error); } };
  // Chrome decides which side the panel sits on; the extension cannot force the right edge.
  await optional(()=>chrome.sidePanel?.setPanelBehavior?.({openPanelOnActionClick:true}));
  // 예전 버전이 등록해 둔 제거 주소를 지운다.
  await optional(()=>chrome.runtime.setUninstallURL(''));
  await optional(()=>chrome.storage.local.remove(['logoutOnRemove','safeUntil']));
  await optional(scheduleBells);
  // 저장소를 확장 자신(신뢰된 곳)만 읽게 좁힌다. local·sync 에 이 함수가 생긴 것은 비교적 최근 Chrome 부터라, 없으면 건너뛴다.
  for(const area of [chrome.storage.local,chrome.storage.sync])await optional(()=>area.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'}));
  if (!(await chrome.storage.local.get('device')).device) await chrome.storage.local.set({device:crypto.randomUUID()});
  await optional(migrateNotes);
  const p=await profile();
  if(p?.idleMinutes) chrome.idle.setDetectionInterval(p.idleMinutes*60);
  await optional(settleFlushAlarm);
  await optional(async()=>{ if(!(await chrome.alarms.get('auto-backup-daily')))await chrome.alarms.create('auto-backup-daily',{delayInMinutes:180,periodInMinutes:180}); });
  // 이미 열려 있던 탭에 잠금 화면(guard.js)을 넣는 일은 확장이 켜진 뒤 한 번이면 된다. 새로 여는 페이지에는
  // manifest 의 content_scripts 가 알아서 넣는다. 서비스 워커는 30초 놀면 꺼졌다가 알람(1분)마다 다시 켜지는데,
  // 그때마다 모든 탭에 다시 넣었더니 잠겨 있는 동안 1분 안팎마다 잠금 화면이 지워졌다 다시 그려져 깜박였다(사용자 보고).
  // storage.session 은 확장을 다시 불러오거나 업데이트·끔→켬 할 때, 그리고 브라우저를 다시 켤 때 비워진다 —
  // 곧 ‘다시 넣어야 하는 때’와 같다. 그때의 교체도 guard.js 가 끊김 없이 한다.
  await optional(async()=>{
    const {guardsInjected}=await chrome.storage.session.get('guardsInjected');
    if(guardsInjected)return;
    const existing=await chrome.tabs.query({url:['http://*/*','https://*/*']});
    await Promise.allSettled(existing.map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:['guard.js']})));
    await Promise.allSettled(existing.map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id},files:['sidetab.js']})));
    await chrome.storage.session.set({guardsInjected:true});
  });
  await enforce();
}
const ready=initialize();
// 다있쌤이 켜질 때 오늘의 백업이 없으면 만든다. 시작(ready)은 기다리지 않는다 — 도우미가 늦거나 없어도 확장은 바로 쓸 수 있어야 한다.
ready.then(()=>setTimeout(()=>{dailyBackupIfDue().catch(()=>{});},3000)).catch(()=>{});
// v0.1 kept one note per device under note_<device>; move this device's copy into the multi note layout.
async function migrateNotes() {
  const {device,draftNote,pendingNote,draftNotes={},pendingNotes={}}=await chrome.storage.local.get(['device','draftNote','pendingNote','draftNotes','pendingNotes']);
  const upgrade=value=>({v:2,id:LEGACY_NOTE,title:'빠른 메모',text:value.text,time:value.time||Date.now(),revision:value.revision||crypto.randomUUID(),device:value.device||device});
  if(draftNote?.text!==undefined||pendingNote?.text!==undefined){
    const next={draftNotes:{...draftNotes},pendingNotes:{...pendingNotes}};
    if(draftNote?.text!==undefined&&!next.draftNotes[LEGACY_NOTE])next.draftNotes[LEGACY_NOTE]=upgrade(draftNote);
    if(pendingNote?.text!==undefined&&!next.pendingNotes[LEGACY_NOTE])next.pendingNotes[LEGACY_NOTE]=upgrade(pendingNote);
    await chrome.storage.local.set(next);
    await chrome.storage.local.remove(['draftNote','pendingNote']);
  }
  const legacyKey='note_'+device;
  const stored=(await chrome.storage.sync.get(legacyKey))[legacyKey];
  if(stored?.v!==1||typeof stored.text!=='string')return;
  const value=upgrade(stored);
  try {
    const all=await chrome.storage.sync.get(null);
    checkQuota(all,noteKey(device,LEGACY_NOTE),value);
    await chrome.storage.sync.set({[noteKey(device,LEGACY_NOTE)]:value});
    await chrome.storage.sync.remove(legacyKey);
  } catch(error) { await chrome.storage.local.set({noteSyncError:error.message}); }
}
// 이 메모의 가장 새 사본(이 기기 · 다른 기기 모두). 고정 · 비밀 표시는 여기서 이어받는다 — 예전에는 이 기기의
// 옛 사본만 보아, 다른 컴퓨터에서 켠 표시가 이 컴퓨터에서 글을 고치는 순간 사라질 수 있었다.
async function newestNote(id,local) {
  const all=await chrome.storage.sync.get(null);
  let best=null;
  const newer=value=>value&&typeof value==='object'&&(!best||(Number(value.time)||0)>(Number(best.time)||0));
  for(const [key,value] of Object.entries(all))if(parseNoteKey(key)?.id===id&&newer(value))best=value;
  for(const value of [local.pendingNotes?.[id],local.draftNotes?.[id]])if(newer(value))best=value;
  return best;
}
async function storeNote(rawId,rawTitle,text,pinned,tag,secret) {
  if(typeof text!=='string' || text.length>200000)throw Error('메모가 너무 큽니다. 텍스트 파일로 내보내세요.');
  const id=validateNoteId(rawId);const title=validateTitle(rawTitle);
  const {device,draftNotes={},pendingNotes={}}=await chrome.storage.local.get(['device','draftNotes','pendingNotes']);
  const known=pendingNotes[id]||draftNotes[id];
  const newest=await newestNote(id,{draftNotes,pendingNotes});
  const created=Number(known?.created)||Number(newest?.created)||Date.now();
  const keep=pinned===undefined?newest?.pinned===true:!!pinned;
  // 비밀 메모(v0.43.0): 열 때 PIN 을 묻는 표시. 꺼져 있으면 칸을 두지 않는다(예전 값과 같은 모양).
  const hide=secret===undefined?newest?.secret===true:!!secret;
  const value={v:2,id,title,text,time:Date.now(),created,pinned:keep,...(hide?{secret:true}:{}),revision:crypto.randomUUID(),device};
  await chrome.storage.local.set({draftNotes:{...draftNotes,[id]:value}});
  try {validateNote(text);}
  catch(error){const next={...pendingNotes};delete next[id];await chrome.storage.local.set({pendingNotes:next,noteSyncError:error.message});throw error;}
  // 쓴 창을 함께 남긴다. 사이드바가 제 글을 남의 글로 착각해 덮어쓰지 않게 하는 표다.
  const writer=typeof tag==='string'?tag.slice(0,32):'';
  await chrome.storage.local.set({pendingNotes:{...pendingNotes,[id]:value},lastNoteWriter:writer,noteSyncError:null});
  await chrome.alarms.create('flush-notes',{delayInMinutes:0.5,periodInMinutes:1});
  flushSoon();
  return {id,revision:value.revision};
}

// 백업 파일의 내용을 이 컴퓨터에 합쳐 넣는다. 더하기만 하고 지우지 않는다(규칙은 lib/backup.js 에 있다).
// 파일은 남이 만든 것일 수 있으므로 화면이 이미 걸렀어도 여기서 다시 검사한다. 잠금 PIN 을 바꾸는 일은 가장
// 먼저 현재 PIN 을 확인하고, 틀리면 아무것도 바꾸지 않는다. 부분마다 따로 해서 한 부분이 실패해도 나머지는 넣는다.
async function restoreBackup(m) {
  const before=await state();
  if(before.locked)throw Error('먼저 프로필 잠금을 해제하세요.');
  const data=cleanBackup(m.payload);
  const want={};for(const name of ['notes','bookmarks','settings','tools','lock'])want[name]=!!m.parts?.[name];
  // 복구하기 직전의 모습을 한 벌 남긴다(도우미가 있을 때). 복구가 마음에 들지 않으면 이것으로 되돌린다.
  // 고른 것이 없으면 아무것도 바꾸지 않는다(만들지도 않는다).
  if(before.configured&&Object.values(want).some(Boolean))await autoBackup('before-restore',{force:true}).catch(()=>{});
  const withLock=want.lock&&!!data.lock;
  if(!before.configured&&!withLock)throw Error('이 컴퓨터에는 아직 프로필이 없습니다. 잠금 PIN 이 든 백업을 고르거나, 먼저 PIN 을 만들어 주세요.');
  if(withLock&&before.configured&&!before.guest)await checkPin(m.pin);
  const done={},problems=[];
  const part=async(name,job)=>{try{done[name]=await job();}catch(error){problems.push(name+': '+error.message);}};
  const settings=want.settings?data.settings:null;
  if(withLock)await part('lock',async()=>{
    const p=await profile();
    await chrome.storage.local.set({profile:{name:String(settings?.name||p?.name||'내 프로필').slice(0,40),proof:data.lock.proof,idleMinutes:settings?.idleMinutes??p?.idleMinutes??0}});
    if(!before.configured)await allow(true);
    return true;
  });
  if(settings)await part('settings',async()=>{
    const current=await chrome.storage.local.get(['captureOptions','recordOptions','profile']);
    const next={};
    for(const key of ['startLocked','lockOnAway','wheelZoom','uiFont','uiSize','uiTrack','presentKnobs'])if(settings[key]!==undefined)next[key]=settings[key];
    // 캡처·녹화 옵션은 덮어쓰지 않고 합친다. 이 컴퓨터의 카메라·마이크 번호가 그대로 남는다.
    if(settings.captureOptions)next.captureOptions={...(current.captureOptions||{}),...settings.captureOptions};
    if(settings.recordOptions)next.recordOptions={...(current.recordOptions||{}),...settings.recordOptions};
    if(current.profile&&!withLock)next.profile={...current.profile,name:settings.name||current.profile.name,idleMinutes:settings.idleMinutes??current.profile.idleMinutes};
    await chrome.storage.local.set(next);
    const minutes=(next.profile||current.profile)?.idleMinutes;
    if(minutes)chrome.idle.setDetectionInterval(minutes*60);
    if(data.hotkeys)await chrome.storage.sync.set({hotkeys:data.hotkeys});
    return true;
  });
  if(want.tools&&data.tools)await part('tools',async()=>{
    await chrome.storage.local.set(data.tools);
    await scheduleBells();
    return true;
  });
  if(want.notes&&data.notes.length)await part('notes',async()=>{
    const [all,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(['device','draftNotes','pendingNotes','noteImages'])]);
    const plan=planNotes(noteGroups(mergedNotes(all,local)),data.notes);
    const now=Date.now(),drafts={...(local.draftNotes||{})},pending={...(local.pendingNotes||{})};
    let localOnly=0;
    for(const note of plan.add){
      const value={v:2,id:note.id,title:note.title,text:note.text,time:note.time||now,created:note.created||note.time||now,pinned:note.pinned,...(note.secret?{secret:true}:{}),revision:crypto.randomUUID(),device:local.device};
      drafts[note.id]=value;
      // 5,500바이트를 넘는 글은 동기화되지 않고 이 컴퓨터에만 남는다(사이드바에서 쓸 때와 같다).
      if(new TextEncoder().encode(note.text).length<=NOTE_BYTES)pending[note.id]=value; else localOnly++;
    }
    await chrome.storage.local.set({draftNotes:drafts,pendingNotes:pending,noteImages:mergeImages(local.noteImages||{},data.images,plan.target)});
    await chrome.alarms.create('flush-notes',{delayInMinutes:0.5,periodInMinutes:1});
    await flushNotes();
    // Chrome 동기화는 분당 쓰기 횟수가 정해져 있어 많이 넣으면 일부가 기다린다. 1분마다 다시 올리므로 곧 올라간다.
    const waiting=Object.keys((await chrome.storage.local.get('pendingNotes')).pendingNotes||{}).length;
    return {added:plan.add.length,same:plan.same,copies:plan.copies,revived:plan.revived,localOnly,waiting};
  });
  if(want.bookmarks&&(data.bookmarks.length||Object.keys(data.vault).length))await part('bookmarks',async()=>{
    const {device}=await chrome.storage.local.get('device');
    const all=await chrome.storage.sync.get(null);
    const plan=planMarks(all,device,data.bookmarks);
    if(plan.value)await chrome.storage.sync.set({[plan.key]:plan.value});
    // 예전 방식(PIN 으로 잠근) 보관함이 남아 있었다면 그대로 옮긴다. 사이드바가 PIN 을 물어 북마크로 바꿔 준다.
    let vault=0;
    for(const [key,blob] of Object.entries(data.vault)){
      if(key in all)continue;
      try{checkQuota(all,key,blob);await chrome.storage.sync.set({[key]:blob});all[key]=blob;vault++;}catch{}
    }
    return {added:plan.added,links:plan.links,folders:plan.folders,same:plan.same,left:plan.left,vault};
  });
  // 이름·잠금 옵션이 바뀌었을 수 있다. 상태를 한 번 올려 열려 있는 모든 창이 새 값을 읽게 한다.
  const next=(withLock||settings)?await enforce():await state();
  return {done,problems,skipped:data.skipped,state:next};
}
// The helper app watches the clipboard only while this port is open, so the toggle is the whole switch.
async function clipStatus() {
  const {clipboardImport=false,clipError=''}=await chrome.storage.local.get(['clipboardImport','clipError']);
  return {on:!!clipboardImport,connected:!!clipPort,error:clipError};
}
async function clipDisconnect() {
  if(!clipPort)return;
  const port=clipPort;clipPort=null;
  try{port.postMessage({type:'stop'});port.disconnect();}catch{}
}
async function clipConnect() {
  if(clipPort)return;
  const s=await state();
  const {clipboardImport}=await chrome.storage.local.get('clipboardImport');
  if(!clipboardImport||s.locked||!s.configured)return;
  let port;
  try { port=chrome.runtime.connectNative(HOST); }
  catch { await chrome.storage.local.set({clipboardImport:false,clipError:'발표 도우미 앱에서 클립보드 도우미를 등록한 뒤 다시 켜 주세요.'}); return; }
  clipPort=port;
  port.onDisconnect.addListener(()=>{
    const reason=chrome.runtime.lastError?.message||'';
    if(clipPort===port)clipPort=null;
    chrome.storage.local.set({clipboardImport:false,clipError:clipWhy(reason)});
  });
  port.onMessage.addListener(message=>exclusive(()=>clipReceive(message)));
  port.postMessage({type:'start'});
}
// 연결이 끊어진 까닭을 할 일로 바꿔 적는다. 예전에는 ‘연결 안 됨’ 만 보여 무엇을 해야 할지 몰랐다(사용자 보고, 윈도우).
// Chrome 이 주는 원래 글은 괄호에 남긴다 — 다른 컴퓨터의 문제를 글만 보고 가릴 수 있게.
function clipWhy(reason) {
  const raw=reason?` (${reason})`:'';
  if(/not found/i.test(reason))return '이 컴퓨터에 발표 도우미 앱이 없거나 등록되지 않았습니다. 발표 탭 → 발표 프로그램 다운로드에서 설치하고, 앱을 한 번 연 뒤 Chrome 을 다시 켜 주세요.'+raw;
  if(/forbidden/i.test(reason))return '설치된 발표 도우미 앱이 이 확장(웹 스토어 판)을 아직 모릅니다. 새 발표 도우미 앱을 설치해 한 번 열고 Chrome 을 다시 켜 주세요.'+raw;
  if(/exited|communicating/i.test(reason))return '발표 도우미 앱이 연결하자마자 꺼졌습니다. 새 발표 도우미 앱을 설치해 주세요.'+raw;
  return '도우미 연결이 끊어졌습니다.'+raw;
}
// 메모에 그림 한 장을 더한다. 목록은 새것이 앞(사이드바는 오래된 것부터 아래로 쌓아 보인다). 썸네일은 이 컴퓨터의
// 확장 저장소에 두므로 메모마다 · 전체 한도를 지키고, 넘으면 가장 오래된 것부터 목록에서 뺀다.
async function addNoteImage(id,shot) {
  const {noteImages={}}=await chrome.storage.local.get('noteImages');
  const next={...noteImages,[id]:[shot,...(noteImages[id]||[])].slice(0,IMAGES_PER_NOTE)};
  let total=Object.values(next).reduce((sum,list)=>sum+list.length,0);
  while(total>IMAGES_TOTAL){
    let oldestNote=null,oldestTime=Infinity;
    for(const [note,list] of Object.entries(next)){const last=list[list.length-1];if(last&&last.time<oldestTime){oldestTime=last.time;oldestNote=note;}}
    if(!oldestNote)break;
    next[oldestNote]=next[oldestNote].slice(0,-1);total--;
  }
  await chrome.storage.local.set({noteImages:next});
}
// 자동으로 가져온 그림은 ‘이미지’ 메모 하나에 모은다(v0.43.0, 사용자 요청 — 예전에는 그림마다 새 메모가 생겼다).
// 그 메모를 지웠거나 그림이 가득 찼으면 새 ‘이미지’ 메모를 만든다.
async function imageNote() {
  const local=await chrome.storage.local.get(['imageNoteId','noteImages','draftNotes','pendingNotes']);
  const id=local.imageNoteId;
  if(id){
    const known=await newestNote(id,local);
    if(known&&!known.deleted&&((local.noteImages||{})[id]||[]).length<IMAGES_PER_NOTE)return id;
  }
  const fresh=crypto.randomUUID();
  await storeNote(fresh,'이미지','');
  await chrome.storage.local.set({imageNoteId:fresh});
  return fresh;
}
async function clipReceive(message) {
  if(!message||typeof message!=='object')return;
  if(message.kind==='error'){await chrome.storage.local.set({clipError:String(message.message||'')});return;}
  if(['ready','state','copied'].includes(message.kind)){await chrome.storage.local.set({clipError:''});return;}
  if((await state()).locked){await clipDisconnect();return;}
  if(message.kind==='text'){
    const text=String(message.text||'');
    if(!text)return;
    try { validateNote(text); }
    catch { await chrome.storage.local.set({clipError:'복사한 내용이 한 메모에 담기에 너무 깁니다.'}); return; }
    const fresh=crypto.randomUUID();
    await storeNote(fresh,autoTitle(),text);
    await chrome.storage.local.set({lastImportId:fresh});
    return;
  }
  if(message.kind==='image'){
    if(typeof message.file!=='string'||typeof message.thumb!=='string')return;
    const id=await imageNote();
    const shot={id:crypto.randomUUID(),file:message.file,name:String(message.name||'캡처.png'),
      thumb:message.thumb,width:Number(message.width)||0,height:Number(message.height)||0,time:Date.now()};
    await addNoteImage(id,shot);
    // 같은 메모에 잇달아 들어와도 사이드바가 그 메모를 보이게 시각을 함께 남긴다(값이 같으면 변화 알림이 오지 않는다).
    await chrome.storage.local.set({clipError:'',lastImportId:id,lastImportAt:Date.now()});
  }
}
// 서비스 워커에는 오디오가 없다. 숨은 문서를 잠깐 띄워 소리를 낸다.
async function playTone(kind) {
  const saved=await chrome.storage.local.get(['toneAlarm','volumeAlarm','toneBell','volumeBell']);
  const bell=kind==='bell';
  const tone=bell?(saved.toneBell||'school'):(saved.toneAlarm||'chime');
  const volume=bell?(saved.volumeBell??70):(saved.volumeAlarm??60);
  const url=`offscreen.html?tone=${encodeURIComponent(tone)}&volume=${volume}&repeat=${bell?2:1}&n=${Date.now()}`;
  // 값을 주소에 실어 새로 띄운다. 문서가 준비되기 전에 메시지를 보내면 소리가 나지 않는다.
  try { await chrome.offscreen.closeDocument(); } catch {}
  try { await chrome.offscreen.createDocument({url,reasons:['AUDIO_PLAYBACK'],justification:'타이머와 수업 시보 알림음'}); }
  catch(error) { await chrome.storage.local.set({soundError:String(error?.message||error)}); return false; }
  await chrome.storage.local.set({soundError:''});
  return true;
}
async function announce(title,body,kind) {
  try { await chrome.notifications.create({type:'basic',iconUrl:'icons/128.png',title,message:body,priority:2}); } catch {}
  await playTone(kind);
}
async function scheduleBells() {
  const alarms=await chrome.alarms.getAll();
  for(const alarm of alarms)if(alarm.name.startsWith('bell-'))await chrome.alarms.clear(alarm.name);
  const {bellTimes=[],bellOn=false}=await chrome.storage.local.get(['bellTimes','bellOn']);
  if(!bellOn)return;
  bellTimes.forEach((time,index)=>{
    const [hour,minute]=time.split(':').map(Number);
    const when=new Date();
    when.setHours(hour,minute,0,0);
    if(when.getTime()<=Date.now())when.setDate(when.getDate()+1);
    chrome.alarms.create('bell-'+index,{when:when.getTime(),periodInMinutes:1440});
  });
}
// 동기화를 기다리는 메모가 있을 때만 1분 알람을 둔다. 늘 켜 두었더니 보낼 것이 없어도 확장이 1분마다 깨어났다
// (서비스 워커 시작 + 모든 탭에 상태 전달). 실측: 서비스 워커가 절반 넘게 켜져 있었다.
// 알람이 있어야 하는데 없으면 만들고, 없어도 되는데 있으면(예전 버전이 만든 것 포함) 지운다.
async function settleFlushAlarm() {
  const waiting=async()=>Object.keys((await chrome.storage.local.get('pendingNotes')).pendingNotes||{}).length>0;
  const alarm=await chrome.alarms.get('flush-notes');
  if(await waiting()){
    if(!alarm)await chrome.alarms.create('flush-notes',{delayInMinutes:0.5,periodInMinutes:1});
    return;
  }
  if(!alarm)return;
  await chrome.alarms.clear('flush-notes');
  // 지우는 사이에 메모가 새로 쌓였을 수 있다. 한 번 더 보고, 쌓였으면 다시 만든다.
  if(await waiting())await chrome.alarms.create('flush-notes',{delayInMinutes:0.5,periodInMinutes:1});
}
// 메모를 쓰고 3초 뒤(그 사이 더 쓰면 미룬다) 바로 Chrome 동기화로 올린다. 예전에는 30초 알람만 있어, 쓰고 곧바로
// 노트북을 덮으면 메모가 그 컴퓨터에만 남아 다른 컴퓨터에서 안 보였다(사용자 보고 — 다시 켜면 그때 올라간다).
// 동기화는 1분 120번 · 1시간 1800번까지라 5초에 한 번까지만 올린다.
let flushTimer=0,lastFlushAt=0;
function flushSoon(){
  clearTimeout(flushTimer);
  const wait=Math.max(3000,lastFlushAt+5000-Date.now());
  flushTimer=setTimeout(()=>{flushTimer=0;exclusive(async()=>{await ready;await flushNotes();}).catch(()=>{});},wait);
}
// 이 기기의 동기화 소식(다른 컴퓨터가 ‘마지막으로 언제 올렸는지 · 아직 못 올린 메모가 있는지’ 볼 수 있게). 1분에 한 번까지.
let beatAt=0;
async function heartbeat(pending,error){
  if(Date.now()-beatAt<60000&&pending===0&&!error)return;
  beatAt=Date.now();
  const {device}=await chrome.storage.local.get('device');
  const os=navigator.userAgent.includes('Mac')?'mac':navigator.userAgent.includes('Windows')?'win':'other';
  const value={v:1,os,at:Date.now(),pending,error:error?String(error).slice(0,120):'',version:chrome.runtime.getManifest().version};
  try{ const all=await chrome.storage.sync.get(null); checkQuota(all,'dev_'+device,value); await chrome.storage.sync.set({['dev_'+device]:value}); }catch{}
}
async function syncStatus(){
  const [all,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(['device','pendingNotes','noteSyncError'])]);
  const devices=Object.entries(all).filter(([k,v])=>k.startsWith('dev_')&&v?.v===1).map(([k,v])=>({device:k.slice(4),os:v.os,at:v.at,pending:v.pending||0,error:v.error||'',version:v.version||'',me:k.slice(4)===local.device}))
    .sort((a,b)=>(b.at||0)-(a.at||0));
  return {me:local.device,pending:Object.keys(local.pendingNotes||{}).length,error:local.noteSyncError||'',devices,notes:Object.keys(all).filter(k=>k.startsWith('note_')).length};
}
async function flushNotes() {
  lastFlushAt=Date.now();
  const {pendingNotes={},device}=await chrome.storage.local.get(['pendingNotes','device']);
  const ids=Object.keys(pendingNotes);
  if(!ids.length){await settleFlushAlarm();return;}
  let failure=null;
  for(const id of ids){
    const value=pendingNotes[id];
    const key=noteKey(value.device||device,id);
    try {
      const all=await chrome.storage.sync.get(null);
      // 캡처는 그림만 있고 글은 비어 있는 메모를 만든다. 그림은 이 기기에만 두므로 다른
      // 기기에는 빈 메모만 건너갔다. 한 번도 보낸 적 없는 빈 메모는 보내지 않고 이 기기에만
      // 둔다. 이미 보낸 메모를 비운 것과 지움 표시는 그대로 보낸다.
      if(!value.deleted&&!String(value.text||'').trim()&&!(key in all)){
        const latest=(await chrome.storage.local.get('pendingNotes')).pendingNotes||{};
        if(latest[id]?.revision===value.revision){const next={...latest};delete next[id];await chrome.storage.local.set({pendingNotes:next});}
        continue;
      }
      checkQuota(all,key,value,{allowShrink:true});
      await chrome.storage.sync.set({[key]:value});
      const latest=(await chrome.storage.local.get('pendingNotes')).pendingNotes||{};
      if(latest[id]?.revision===value.revision){const next={...latest};delete next[id];await chrome.storage.local.set({pendingNotes:next});}
    } catch(error) { failure=error.message; }
  }
  await chrome.storage.local.set({noteSyncError:failure});
  const left=Object.keys((await chrome.storage.local.get('pendingNotes')).pendingNotes||{}).length;
  await heartbeat(left,failure);
  // 다 보냈으면 알람을 끄고, 못 보낸 것이 남았으면 그대로 두어 1분마다 다시 시도한다.
  await settleFlushAlarm();
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='flush-notes') exclusive(async()=>{await ready;await flushNotes();});});
// 타이머가 끝나는 길은 둘이다 — 알람, 그리고 그 순간을 화면에서 본 사이드바 · 떠 있는 시계(tool-timer-done).
// 알람은 늦을 수 있다(스토어 판은 30초보다 짧은 알람을 30초에 울린다). 먼저 온 쪽이 끝내고 나중 것은 아무 일도 하지 않는다.
// 끝 시각이 아직 멀었으면 끝내지 않는다 — 다시 시작한 타이머를 옛 알람이 끝내 버리지 않게.
async function timerFinish(expected){
  const {timerEndsAt=0}=await chrome.storage.local.get('timerEndsAt');
  if(!(timerEndsAt>0)||(expected&&expected!==timerEndsAt)||Date.now()<timerEndsAt-1000)return false;
  await chrome.alarms.clear('utility-timer');
  await chrome.storage.local.set({timerEndsAt:0,timerLeft:0,timerDoneAt:Date.now()});
  await announce('타이머','설정한 시간이 끝났습니다.','alarm');
  return true;
}
async function timerState(){
  const s=await chrome.storage.local.get(['timerEndsAt','timerLeft','timerSet','timerDoneAt']);
  return {timerEndsAt:s.timerEndsAt||0,timerLeft:s.timerLeft||0,timerSet:s.timerSet||0,timerDoneAt:s.timerDoneAt||0};
}
// 떠 있는 시계(v0.47.0). Chrome 의 ‘늘 위에 뜨는 창’(Document Picture-in-Picture)은 사이드바에서 열면 약속만 지키고 창이 생기지
// 않고(156 실측), 연 문서가 닫히면 함께 닫힌다(자동 숨김은 사이드바를 닫는다). 그래서 작은 팝업 창(clock.html)이 그 창의 주인이 되고,
// 거기서 한 번 더 누르면(Chrome 은 누른 순간에만 연다) 시계가 뜨고 팝업은 내려간다. 창은 하나만 — 있으면 앞으로 부른다.
async function clockFloat(){
  const {clockWindow}=await chrome.storage.session.get('clockWindow');
  const kept=Number.isInteger(clockWindow)?await chrome.windows.get(clockWindow).catch(()=>null):null;
  if(kept){
    // 시계가 이미 떠 있으면 그 시계가 깜빡여 자리를 알린다. 아직 띄우기 전이면 팝업을 다시 보인다.
    let floating=false;
    try{floating=(await chrome.runtime.sendMessage({type:'clock-raise'}))===true;}catch{}
    if(floating)return {raised:'float'};
    await chrome.windows.update(kept.id,{state:'normal',focused:true});
    return {raised:'window'};
  }
  const width=380,height=300;
  let base=null;
  try{base=await chrome.windows.getLastFocused({windowTypes:['normal']});}catch{}
  const where=base&&Number.isFinite(base.left)&&Number.isFinite(base.width)
    ?{left:Math.round(base.left+(base.width-width)/2),top:Math.round(base.top+Math.max(40,(base.height-height)/3))}:{};
  const win=await chrome.windows.create({url:chrome.runtime.getURL('clock.html'),type:'popup',width,height,focused:true,...where});
  await chrome.storage.session.set({clockWindow:win.id});
  return {opened:true};
}
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name==='utility-timer')exclusive(async()=>{await ready;await timerFinish(0);});
  if(a.name.startsWith('bell-'))exclusive(async()=>{
    await ready;
    await announce('수업 시보',new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' 입니다.','bell');
    // 시보는 24시간 간격으로 예약되어 있어, 서머타임이 있는 곳이나 컴퓨터를 며칠씩 켜 둘 때 시각에서 조금씩 밀린다.
    // 울릴 때마다 ‘다음 시각’ 을 벽시계 기준으로 다시 맞춘다(예전에는 서비스 워커가 1분마다 깨며 저절로 맞췄다).
    try{ await scheduleBells(); }catch{}
  });
});
chrome.runtime.onStartup.addListener(()=>exclusive(async()=>{await ready;if(await startLocked())await lock('start');}));

// ── 자동 백업: 이 컴퓨터의 문서/다있쌤 백업 폴더 (v0.41.0) ─────────────────
// 사용자 요청: 북마크가 사라졌다 나타나는 일을 겪고, 프로그램 오류로 잃을까 걱정. 확장을 지웠다 다시 깔아도 살릴 수 있게
// 확장 밖(문서 폴더)에 파일로 둔다. 확장은 문서 폴더에 쓸 수 없으므로 발표 도우미 앱이 쓴다(host backup-*).
//   하루 1번(다있쌤이 켜질 때 · 3시간마다 확인) · 메모/북마크가 바뀐 뒤(1분 모았다가, 5분에 한 번까지) · 직접(지금 백업) · 복구 직전.
// 내용이 마지막 백업과 같으면 새로 쓰지 않는다. 비어 있는 백업(새로 깐 직후)은 만들지 않는다.
// 보관: 한 달. 오늘 · 어제는 모두, 그 전은 하루에 하나, 가장 최근 3개는 오래돼도 남긴다(lib/autobackup.js pruneList).
const BACKUP_NO_HOST='자동 백업은 발표 도우미 앱이 문서 폴더의 ‘다있쌤 백업’ 에 저장합니다. 발표 탭에서 앱을 받아 설치해 주세요.';
async function hostSay(message){
  let reply;
  try{ reply=await chrome.runtime.sendNativeMessage(HOST,message); }
  catch{ throw Error(BACKUP_NO_HOST); }
  if(reply?.kind==='unknown')throw Error('설치된 발표 도우미가 자동 백업을 모르는 옛 버전입니다. 발표 탭에서 새 앱을 받아 설치해 주세요.');
  if(!reply?.ok)throw Error(reply?.message||'자동 백업에 실패했습니다.');
  return reply;
}
async function autoBackupOn(){ const {autoBackup}=await chrome.storage.local.get('autoBackup'); return autoBackup!==false; }
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
let backupRunning=null;
// 한 번에 하나씩. exclusive() 를 쓰지 않는다 — 윈도우에서 도우미가 뜨는 데 1초 가까이 걸려 다른 명령을 붙잡지 않게.
async function autoBackup(kind,{force=false}={}){
  while(backupRunning)await backupRunning.catch(()=>{});
  const job=runAutoBackup(kind,force);
  backupRunning=job;
  try{ return await job; } finally{ if(backupRunning===job)backupRunning=null; }
}
async function runAutoBackup(kind,force){
  await ready;
  const p=await profile();
  if(!p)return {skipped:'no-profile'};
  const automatic=kind==='daily'||kind==='change';
  if(automatic&&!(await autoBackupOn()))return {skipped:'off'};
  const [sync,local]=await Promise.all([chrome.storage.sync.get(null),chrome.storage.local.get(null)]);
  const state=local.autoBackupState||{};
  const payload=collectBackup({sync,local,version:chrome.runtime.getManifest().version,os:navigator.userAgent.includes('Mac')?'mac':navigator.userAgent.includes('Windows')?'win':'other',includeLock:false});
  if(!worthKeeping(payload)&&kind!=='manual')return {skipped:'empty'};
  const print=await fingerprint(payload);
  if(automatic&&!force&&print===state.lastPrint){
    await chrome.storage.local.set({autoBackupState:{...state,lastDay:today()}});
    return {skipped:'same'};
  }
  const text=plainBackup(payload);
  // 만든 글을 바로 다시 열어 본다. 급할 때 열리지 않는 백업이면 없는 것만 못하다.
  const check=(await openBackup(text)).payload;
  if(check.notes.length!==payload.notes.length||check.bookmarks.length!==payload.bookmarks.length)throw Error('만든 백업을 다시 열어 보니 내용이 맞지 않아 저장하지 않았습니다.');
  // 같은 초에 두 번 만들면 이름이 같아 앞의 것을 덮어쓴다 — 1초씩 밀어 겹치지 않게 한다.
  let stamp=Date.now(),name=backupName(new Date(stamp),kind,local.device);
  while(name===state.lastName||(state.lastAt&&stamp<=state.lastAt&&backupName(new Date(state.lastAt),kind,local.device)===name)){stamp+=1000;name=backupName(new Date(stamp),kind,local.device);}
  try{
    const saved=await hostSay({type:'backup-save',name,text});
    const next={...state,lastAt:Date.now(),lastName:name,lastKind:kind,lastBytes:saved.bytes,lastPrint:print,lastDay:today(),folder:saved.path?saved.path.replace(/[\\/][^\\/]*$/,''):state.folder,error:'',errorAt:0};
    if(kind==='change')next.lastChangeAt=Date.now();
    await chrome.storage.local.set({autoBackupState:next});
    // 오래된 것 정리. 실패해도 백업은 이미 남았다.
    try{ const list=await hostSay({type:'backup-list'}); const old=pruneList(list.files||[],local.device); if(old.length)await hostSay({type:'backup-delete',names:old}); }catch{}
    return {ok:true,name,bytes:saved.bytes,kind};
  }catch(error){
    await chrome.storage.local.set({autoBackupState:{...state,error:String(error?.message||error),errorAt:Date.now()}});
    throw error;
  }
}
async function dailyBackupIfDue(){
  if(!(await autoBackupOn()))return;
  const {autoBackupState={}}=await chrome.storage.local.get('autoBackupState');
  if(autoBackupState.lastDay===today())return;
  // 도우미가 없어 실패한 날은 3시간마다 다시 묻지 않고 하루 한 번만 시도한다.
  if(autoBackupState.errorAt&&new Date(autoBackupState.errorAt).toDateString()===new Date().toDateString())return;
  await autoBackup('daily').catch(()=>{});
}
// 메모 · 북마크가 바뀌면 1분 뒤(그 사이 바뀐 것까지 모아) 백업한다. 5분 안에 다시 쓰지는 않는다.
async function changeBackupSoon(){
  if(!(await autoBackupOn()))return;
  if(await chrome.alarms.get('auto-backup-change'))return;
  const {autoBackupState={}}=await chrome.storage.local.get('autoBackupState');
  const when=Math.max(Date.now()+60000,(autoBackupState.lastChangeAt||0)+CHANGE_GAP_MINUTES*60000);
  await chrome.alarms.create('auto-backup-change',{when});
}
chrome.storage.onChanged.addListener((changes,area)=>{
  const keys=Object.keys(changes);
  const watched=area==='sync'?keys.some(k=>k.startsWith('note_')||k.startsWith('marks_')):area==='local'&&keys.some(k=>k==='pendingNotes'||k==='draftNotes'||k==='noteImages');
  if(watched)changeBackupSoon().catch(()=>{});
  if(area==='sync'&&changes.hotkeys)sideTabTell().catch(()=>{});   // 책갈피 설명의 단축키도 새것으로
});
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name==='auto-backup-change')autoBackup('change').catch(()=>{});
  if(a.name==='auto-backup-daily')dailyBackupIfDue().catch(()=>{});
});
// 사이드바의 자동 백업 칸이 보여 줄 것: 켜짐 · 마지막 백업 · 폴더의 백업 목록(최신 먼저, 다른 컴퓨터 것도).
async function backupInfo(){
  const {autoBackupState={},device}=await chrome.storage.local.get(['autoBackupState','device']);
  const info={on:await autoBackupOn(),state:autoBackupState,files:[],folder:autoBackupState.folder||'',error:''};
  try{
    const list=await hostSay({type:'backup-list'});
    info.folder=list.folder||info.folder;
    const mine=deviceTag(device);
    info.files=sortBackups(list.files||[]).map(f=>({name:f.name,at:f.at,kind:f.kind,device:f.device,mine:f.device===mine,bytes:f.bytes}));
  }catch(error){ info.error=String(error?.message||error); }
  return info;
}
async function backupRead(name){
  let offset=0,size=Infinity;const parts=[];
  while(offset<size){
    const r=await hostSay({type:'backup-read',name,offset,length:READ_CHUNK});
    size=r.size;const bytes=Uint8Array.from(atob(r.chunk||''),c=>c.charCodeAt(0));
    if(!bytes.length)break;
    parts.push(bytes);offset+=bytes.length;
    if(offset>45*1048576)throw Error('백업 파일이 너무 큽니다.');
  }
  return new TextDecoder().decode(new Uint8Array(await new Blob(parts).arrayBuffer()));
}
chrome.commands.onCommand.addListener(c=>{
  if(c==='lock-profile-key'){exclusive(async()=>{await ready;await lock('key');});return;}
  // 캡처 단축키. 사이드바를 열지 않아도 된다. 결과는 알림으로 알린다.
  const mode={'capture-visible':'visible','capture-area':'area','capture-full':'full'}[c];
  if(mode)quickCapture(mode).catch(()=>{});
});
// 잠긴 프로필에서는 캡처하지 않는다(잠금 화면만 찍히고, 남의 화면을 가져가는 길이 된다).
async function capturable(){ await ready; const s=await state(); if(s.locked||!s.configured)throw new Error('먼저 프로필 잠금을 해제하세요.'); }
function captureNotice(result){
  if(result.cancelled)return '';
  const parts=[];
  if(result.after==='editor'||result.after==='ocr')parts.push(result.fallback?('편집기로 열었습니다 — '+result.fallback):'편집기로 열었습니다.');
  else{
    if(result.path)parts.push('바탕화면 ‘캡처이미지’ 폴더에 저장했습니다.');
    if(result.copied)parts.push('클립보드에 복사했습니다 — 붙여넣을 곳에서 ⌘V / Ctrl+V.');
  }
  if(result.truncated)parts.push('페이지가 너무 길어 32,000px 까지만 담았습니다.');
  return parts.join(' ');
}
// 녹화를 못 하는 까닭을 사람 말로 바꾼다. Chrome 이 보호하는 페이지가 가장 흔하다.
function recordWhy(error){
  if(String(error?.message)!=='CHROME_PAGE')return String(error?.message||error);
  return '이 페이지는 Chrome 이 보호해서 ‘이 탭’ 이나 ‘선택 영역’ 으로 녹화할 수 없습니다'
        +'(새 탭·chrome:// 설정·확장 프로그램·웹 스토어). ‘전체 화면’ 으로 녹화하거나 일반 웹페이지로 옮겨 주세요.';
}
function tell(title,message){try{chrome.notifications.create('dais-capture-'+Date.now(),{type:'basic',iconUrl:'icons/128.png',title,message:String(message).slice(0,240)})?.catch?.(()=>{});}catch{}}
// 캡처 한 번. notify 면 결과를 알림으로 알린다(사이드바를 닫고 찍는 경우 알려 줄 곳이 없다).
// widen 이면 사이드바가 닫혀 페이지가 넓어질 때까지 기다렸다 찍는다.
// 사이드바를 닫는 두 가지 길을 다 쓴다. 사이드바 쪽은 스스로 window.close() 를 부르고,
// 여기서는 그 탭에서 사이드바를 잠깐 꺼 둔다. 둘 중 하나만 들어도 페이지가 제 너비로 돌아온다.
async function sidePanelAway(){
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true,windowType:'normal'});
  if(!tab)return {tab:null,back:async()=>false};
  try{ await chrome.sidePanel.setOptions({tabId:tab.id,enabled:false}); }
  catch{ return {tab,back:async()=>false}; }
  // 다시 켜 두지 않으면 그 탭에서 사이드바가 열리지 않는다. reopen 이면 열어 보기까지 한다.
  // sidePanel.open() 은 Chrome 이 '사용자가 누른 직후' 에만 허락해서 여기서는 막힐 수 있다.
  // 그래서 결과 안내는 페이지 위 알림과 알림창으로도 함께 알린다.
  return {tab, back:async reopen=>{
    try{ await chrome.sidePanel.setOptions({tabId:tab.id,enabled:true,path:'panel.html'}); }catch{ return false; }
    if(!reopen)return false;
    try{ await chrome.sidePanel.open({windowId:tab.windowId}); return true; }catch{ return false; }
  }};
}
// 페이지 위에 잠깐 떴다 사라지는 알림. 사이드바가 닫힌 채로 끝났을 때 결과를 알리는 길이다
// (맥·윈도우에서 Chrome 알림을 꺼 둔 사람도 볼 수 있어야 한다). 캡처가 끝난 뒤에만 띄운다.
async function toast(tabId,text){
  if(!tabId||!text)return;
  await chrome.scripting.executeScript({target:{tabId},func:words=>{
    document.getElementById('dais-toast')?.remove();
    const box=document.createElement('div');
    box.id='dais-toast';box.textContent=words;
    Object.assign(box.style,{position:'fixed',left:'50%',bottom:'26px',transform:'translateX(-50%)',zIndex:'2147483647',
      maxWidth:'min(560px,86vw)',padding:'11px 16px',borderRadius:'12px',background:'#173b36',color:'#f6f9e9',
      font:'500 13px/1.5 -apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',\'Segoe UI\',sans-serif',
      boxShadow:'0 10px 24px rgba(0,0,0,.28)',pointerEvents:'none',transition:'opacity .2s'});
    // 보이지 않는 탭에서는 requestAnimationFrame 이 돌지 않는다. 그걸로 나타나게 하면
    // 탭을 다시 열었을 때 투명한 채로 남아 아무것도 안 보인다. 처음부터 보이게 둔다.
    document.documentElement.append(box);
    setTimeout(()=>{box.style.opacity='0';setTimeout(()=>box.remove(),400);},3400);
  },args:[String(text).slice(0,240)]});
}
// 캡처가 끝난 뒤: 닫아 둔 사이드바를 되돌리고(열 수 있으면 열고) 결과를 알린다.
// Chrome 은 sidePanel.open() 을 '사용자가 누른 직후' 에만 허락한다. 캡처가 끝나는 순간은
// 그 직후가 아니라서 대개 막힌다 — 그래서 결과와 '다시 여는 법' 을 페이지 위에 띄워 준다.
async function captureDone(away,text,title,tabId){
  // 자동 숨김을 켜 두었으면 사이드바를 다시 열지 않는다 — 책갈피로 돌아오면 된다.
  const {sideAutoHide}=await chrome.storage.local.get('sideAutoHide');
  const opened=away?await away.back(sideAutoHide!==true):false;
  if(text)await chrome.storage.local.set({lastCapture:{text,at:Date.now()}}).catch(()=>{});
  // 알림은 **찍은 그 탭** 위에 띄운다. 사이드바를 닫은 탭과 다를 수 있다.
  // 보통 창이 앞이 아니었으면(앱 창 · 작은 창) 닫은 사이드바도 없으니 다시 여는 법은 붙이지 않는다.
  if(away&&!opened)await toast(tabId||away.tab?.id,sideAutoHide===true||!away.tab?text:text+' · 사이드바는 확장 아이콘을 눌러 다시 엽니다.').catch(()=>{});
  if(title&&text)tell(title,text);
  chrome.runtime.sendMessage({type:'capture-done',text}).catch(()=>{});
}
// 알림을 누르면 사이드바를 열어 본다. 알림 클릭을 '누름' 으로 쳐 주는 Chrome 에서는 이때 열린다.
chrome.notifications.onClicked.addListener(id=>{
  if(!String(id).startsWith('dais-capture-'))return;
  exclusive(async()=>{
    const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true,windowType:'normal'});
    if(tab)await chrome.sidePanel.open({windowId:tab.windowId}).catch(()=>{});
    chrome.notifications.clear(id);
  });
});
async function runCapture(mode,{after,notify,widen}={}){
  let away=null;
  sideHold++;
  try{
    await capturable();
    await sideTabTell().catch(()=>{});
    if(widen)away=await sidePanelAway();
    const result=await captureAndDeliver(mode,{...(after?{after}:{}),...(widen?{widen:true}:{})});
    const text=captureNotice(result);
    const done=away;away=null;
    await captureDone(done,text||'캡처를 그만두었습니다.',notify&&text?'다있쌤 캡처':'',result.tabId);
    return {...result,message:text};
  }catch(error){
    const done=away;away=null;
    // 확장이 직접 찍지 못하는 화면(주소 없는 창 · 새 탭 · 설정 등). 오류로 끝내지 않고 다른 길로 찍는다.
    if(error?.message===TAB_BLOCKED){
      const text=await blockedCapture(mode,after);
      await captureDone(done,text,notify?'다있쌤 캡처':'');
      return {redirected:true,message:text};
    }
    await captureDone(done,String(error?.message||error),notify?'캡처하지 못했습니다':'');
    throw error;
  }finally{ if(away)await away.back(true); sideHold--; sideTabTell().catch(()=>{}); }
}
// 이 탭은 Chrome 이 확장에게 찍게 두지 않는다. ① 선택 영역이고 발표 도우미 앱이 있으면 앱이 화면에서 직접 고른다
// (다른 앱 · 다른 모니터도 된다). ② 그 밖에는 작은 창을 띄워 '화면 고르기'(Chrome 의 화면 공유 고르기)로 찍는다
// — 그 고르기는 어떤 탭 · 창 · 화면이든 담을 수 있다. 누른 손길이 있어야 열리므로 그 창의 단추로 연다.
async function blockedCapture(mode,after){
  let why='';
  if(mode==='area'){
    try{
      const reply=await presenterSay({type:'presenter',action:'snip-save'});
      if(reply?.ok!==false)return '이 화면은 Chrome 이 확장에게 바로 찍게 두지 않아 발표 도우미로 고릅니다 — 끌어 고르면 ‘캡처이미지’ 폴더에 저장하고 복사합니다.';
      why=String(reply?.message||'');
    }catch(error){why=appError(error).message;}
  }
  // 도우미로 못 고른 까닭을 작은 창에 함께 보인다(사용자 보고: 윈도우에서 Chrome 설정을 ‘찍을 수 없다’ 고만 나왔다).
  const hash=new URLSearchParams({mode,after:after||'',why:why.slice(0,400)}).toString();
  await chrome.windows.create({url:chrome.runtime.getURL('grab.html')+'#'+hash,type:'popup',width:440,height:470,focused:true});
  return '이 화면은 Chrome 이 확장에게 바로 찍게 두지 않습니다. 열린 작은 창에서 ‘화면 고르기’ 를 누르고 찍을 탭이나 화면을 고르세요.';
}
async function quickCapture(mode){
  // 선택 영역은 앱이 있으면 앱이 화면 전체에서 고른다 — 브라우저를 앞으로 올려 찍으려던 창을 가리지 않는다(사용자 보고).
  if(mode==='area'){ const how=await areaPick().catch(()=>({tab:true})); if(!how.tab)return how; }
  return runCapture(mode,{notify:true,widen:true});
}
// ── 선택 영역: 누가 고를지(v0.46.3) ──
// 탭 안에서 고르려면 그 브라우저 창을 앞으로 올려야 해서, 떠 있는 도크 · 단축키로 찍을 때 찍으려던 다른 창이 가려졌다
// (사용자 보고, 맥 · 윈도우). 그래서 앱이 있으면 늘 앱이 화면 전체에서 고르고 브라우저는 그대로 둔다. ‘편집기에서 꾸미기’ 면
// 앱에 표(ticket)를 건네고, 앱이 그 표와 저장한 파일 이름을 상태에 남기면 그림을 받아 편집기로 연다. 표를 모르는 옛 앱이면
// 브라우저가 이미 앞에 있을 때만 탭 안에서 고르고(편집기로), 아니면 앱이 저장 + 복사만 한다(가리지 않는 쪽을 고른다).
// 돌려주는 것: {tab:true} 면 부른 쪽이 탭 안에서 고른다. {app:true,editor} 면 앱이 고르는 중이다.
async function browserInFront(){ const w=await chrome.windows.getLastFocused().catch(()=>null); return w?.focused===true&&w.type==='normal'; }
async function areaPick(){
  await capturable();
  const {after}=await captureOptions();
  let before;
  try{ before=await presenterSay({type:'presenter',action:'state'}); }catch{ return {tab:true}; }   // 앱이 없다
  if(!before||before.ok===false)return {tab:true};
  const hands=typeof before.snipTicket==='string';
  if(after==='editor'&&!hands&&await browserInFront())return {tab:true};
  const ticket=after==='editor'&&hands?crypto.randomUUID():'';
  // 앱이 화면을 멈춰 찍는 순간에 책갈피가 끼지 않게 잠깐 숨긴다.
  sideHold++;setTimeout(()=>{sideHold--;sideTabTell().catch(()=>{});},1500);
  await sideTabTell().catch(()=>{});
  let reply;
  try{ reply=await presenterSay({type:'presenter',action:'snip-save',...(ticket?{ticket}:{})}); }catch{ return {tab:true}; }
  if(reply?.ok===false)return {tab:true};
  if(ticket)snipToEditor(ticket).catch(error=>tell('선택 영역 캡처',String(error?.message||error)));
  return {app:true,editor:!!ticket};
}
// 앱이 표를 돌려줄 때까지 상태를 묻고(최대 5분), 저장된 조각을 나눠 받아 편집기로 연다. 그만두면(파일 이름이 비면) 조용히 끝낸다.
// exclusive 밖에서 돈다 — 고르는 동안 메모 저장 같은 다른 일을 막지 않는다.
async function snipToEditor(ticket){
  const end=Date.now()+5*60*1000;
  let file=null;
  while(Date.now()<end){
    await new Promise(resolve=>setTimeout(resolve,350));
    let now;
    try{ now=await presenterSay({type:'presenter',action:'state'}); }catch{ return; }   // 앱이 꺼졌다
    if(now?.snipTicket===ticket){ file=String(now.snipFile||''); break; }
  }
  if(!file)return;
  const parts=[];let offset=0,size=1;
  while(offset<size&&parts.length<160){
    const part=await presenterSay({type:'shot-read',name:file,offset});
    if(!part?.ok||typeof part.chunk!=='string')throw new Error(String(part?.message||'고른 그림을 읽지 못했습니다.'));
    const bytes=Uint8Array.from(atob(part.chunk),c=>c.charCodeAt(0));
    if(!bytes.length)break;
    parts.push(bytes);offset+=bytes.length;size=Number(part.size)||0;
  }
  if(!parts.length||offset<size)throw new Error('고른 그림을 끝까지 받지 못했습니다. ‘캡처이미지’ 폴더에는 저장되어 있습니다.');
  await deliver(new Blob(parts,{type:'image/png'}),'editor',{title:'화면 캡처',mode:'area'});
}
// 발표 명령을 보내는 '오래 여는 통로'. sendNativeMessage 는 부를 때마다 도우미 프로세스를
// 새로 띄운다 — 윈도우에서는 한 번에 0.8초가 걸리고, 슬라이더를 끄는 0.7초 동안 프로세스가
// 13개까지 쌓여 합쳐 465MB 를 썼다(윈도우 세션 실측). 통로를 하나 열어 두면 프로세스도
// 하나다. 도우미는 받은 순서대로 한 건에 한 번 답하므로 순서대로 짝을 맞춘다.
let cmdPort=null,cmdWaiting=[],cmdIdle=0;
function cmdConnect(){
  if(cmdPort)return cmdPort;
  let port;
  try{ port=chrome.runtime.connectNative(HOST); }catch{ return null; }
  port.onMessage.addListener(message=>{ const waiter=cmdWaiting.shift(); if(waiter)waiter.ok(message); });
  port.onDisconnect.addListener(()=>{
    // 읽지 않으면 도우미가 없을 때마다 ‘Unchecked runtime.lastError’ 가 확장 오류 목록에 쌓인다. 까닭은 안내에 쓴다(appError).
    const reason=chrome.runtime.lastError?.message||'';
    if(cmdPort===port)cmdPort=null;
    const waiting=cmdWaiting; cmdWaiting=[];
    for(const one of waiting)one.no(new Error(reason||'발표 도우미와의 연결이 끊어졌습니다.'));
  });
  cmdPort=port;
  return port;
}
// 한동안 쓰지 않으면 통로를 닫는다(도우미 프로세스를 붙잡아 두지 않는다).
function cmdRest(){
  clearTimeout(cmdIdle);
  cmdIdle=setTimeout(()=>{ try{cmdPort?.disconnect();}catch{} cmdPort=null; },20000);
}
// 앱의 답에는 통합앱(막대)이 떠 있는지도 실려 온다. 어디서 물었든 여기서 맞춘다.
async function presenterSay(payload){
  const reply=await presenterAsk(payload);
  if(typeof reply?.suite==='boolean')suiteSet(reply.suite).catch(()=>{});
  return reply;
}
async function presenterAsk(payload){
  const port=cmdConnect();
  if(!port)return chrome.runtime.sendNativeMessage(HOST,payload);
  return new Promise((ok,no)=>{
    const waiter={ok,no};
    cmdWaiting.push(waiter);
    // 답이 늦으면 통로를 접고 한 번짜리로 다시 해 본다(멈춰 있지 않게).
    const guard=setTimeout(()=>{
      const at=cmdWaiting.indexOf(waiter); if(at>=0)cmdWaiting.splice(at,1);
      try{cmdPort?.disconnect();}catch{} cmdPort=null;
      chrome.runtime.sendNativeMessage(HOST,payload).then(ok,no);
    },4000);
    waiter.ok=value=>{clearTimeout(guard);ok(value);};
    waiter.no=error=>{clearTimeout(guard);no(error);};
    try{ port.postMessage(payload); cmdRest(); }
    catch{ clearTimeout(guard); const at=cmdWaiting.indexOf(waiter); if(at>=0)cmdWaiting.splice(at,1);
           chrome.runtime.sendNativeMessage(HOST,payload).then(ok,no); }
  });
}

// 녹화 중 화면에 뜨는 ‘녹화 표시기’ 는 발표 도우미 앱이 그린다. 그 창은 화면 녹화에 담기지
// 않는다(맥 sharingType=none · 윈도우 WDA_EXCLUDEFROMCAPTURE). 표시기의 단추를 누르면
// 앱이 알려 주므로, 녹화가 도는 동안에만 오래 열어 두는 통로를 하나 잡는다.
// 녹화 창의 창 번호. 이 창이 닫히면(사용자가 ✕ 를 눌렀거나 크롬이 닫았거나) 표시기와
// 카메라 창을 반드시 내린다 — 예전에는 그대로 화면에 남았다(사용자 보고).
let recordWindow=0;
let badgePort=null;
function badgeConnect(){
  if(badgePort)return badgePort;
  let port;
  try{ port=chrome.runtime.connectNative(HOST); }catch{ return null; }
  port.onMessage.addListener(message=>{
    if(message?.kind==='recorder'&&message.button)chrome.runtime.sendMessage({type:'recorder-button',button:String(message.button)}).catch(()=>{});
  });
  port.onDisconnect.addListener(()=>{ void chrome.runtime.lastError; if(badgePort===port)badgePort=null; });
  badgePort=port;
  port.postMessage({type:'recorder-watch'});
  return port;
}
// ── 다있쌤판서통합앱(v0.48.1) ─────────────────────────────────────────────
// 모니터 끝에 붙는 막대는 발표 도우미 앱이 그린다. 막대가 떠 있는 동안에만 통로를 하나 열어 두고, 막대의 단추 가운데
// 선택 영역 캡처(캡처 탭의 ‘캡처 후’ 설정대로 하려고)와 막대가 닫힌 소식을 받는다. 그동안 페이지의 책갈피는 숨는다(sideTabView).
let suitePort=null,suiteTurn=Promise.resolve();
function suiteConnect(){
  if(suitePort)return;
  let port;
  try{ port=chrome.runtime.connectNative(HOST); }catch{ return; }
  suitePort=port;
  port.onMessage.addListener(message=>{ if(message?.kind==='suite'&&message.button)suiteButton(String(message.button)); });
  // 도우미가 저 혼자 끝났다. 막대가 아직 떠 있으면 다음에 앱과 말할 때 다시 잇는다.
  port.onDisconnect.addListener(()=>{ void chrome.runtime.lastError; if(suitePort===port){suitePort=null;suiteSet(false).catch(()=>{});} });
  try{ port.postMessage({type:'suite-watch'}); }catch{ suitePort=null; }
}
// 앱에 아무것도 묻지 않는 사람(앱이 없는 사람)에게는 저장소에 아무것도 남지 않는다.
function suiteSet(on){
  suiteTurn=suiteTurn.catch(()=>{}).then(async()=>{
    if(on)suiteConnect();
    else if(suitePort){const port=suitePort;suitePort=null;try{port.disconnect();}catch{}}
    const {suite}=await chrome.storage.session.get('suite');
    if((suite===true)===on)return;
    if(on)await chrome.storage.session.set({suite:true});else await chrome.storage.session.remove('suite');
    await sideTabTell();
  });
  return suiteTurn;
}
// 여기 적힌 것만 받는다. 잠겨 있으면 하지 않고 까닭을 알린다(sidePick → runCapture 가 본다).
function suiteButton(button){
  if(button==='closed'){suiteSet(false).catch(()=>{});return;}
  if(button==='area')exclusive(async()=>{ await ready; return sidePick('snip-save','',150); }).catch(()=>{});
}
// 도크의 ⧉: 통합앱을 아는 앱이 있으면 모니터 끝의 막대로 띄운다. 앱이 없거나 옛 앱이면 지금까지처럼 작은 도크 창을 연다.
async function suiteOrDock(spot){
  const known=await presenterSay({type:'presenter',action:'state'}).catch(()=>null);
  if(typeof known?.suite==='boolean'&&known.ok!==false){
    const made=await presenterSay({type:'presenter',action:'suite'}).catch(()=>null);
    if(made&&made.ok!==false)return {app:true};
  }
  await dockPop(spot);
  return {app:false};
}
// 서비스 워커가 쉬었다 깨면 통로가 없다. 막대가 떠 있다고 적혀 있으면 다시 잇는다. 그사이 닫혔으면 도우미가 곧 알려 준다.
chrome.storage.session.get('suite').then(({suite})=>{ if(suite===true)suiteConnect(); }).catch(()=>{});
// 마지막으로 쓰던 '보통' 창을 기억한다. 도크 창(팝업)에서 캡처를 부르면 어느 탭을 찍을지
// 알 길이 없어 쓰는 값이다(예전에는 그 자리에서 '탭을 찾지 못했습니다' 로 끝났다).
// lastNormalWindow 는 사이드바를 열 창(도크의 ☰), lastWebWindow 는 찍을 창이다 — 앱처럼 연 창 · 사이트의 작은 창도 웹페이지면 든다.
const SEEN_WINDOWS=['normal','popup','app'];
chrome.windows.onFocusChanged.addListener(id=>{
  if(id===chrome.windows.WINDOW_ID_NONE)return;
  chrome.windows.get(id,{populate:true,windowTypes:SEEN_WINDOWS}).then(one=>{
    const tab=one?.tabs?.find(t=>t.active);
    if(one?.type==='normal')chrome.storage.session.set({lastNormalWindow:id,lastWebWindow:id}).catch(()=>{});
    else if(/^https?:/i.test(tab?.pendingUrl||tab?.url||''))chrome.storage.session.set({lastWebWindow:id}).catch(()=>{});
  }).catch(()=>{});
},{windowTypes:SEEN_WINDOWS});
// 녹화 창이 사라지면 앱의 표시기·카메라 창도 함께 내린다.
chrome.windows.onRemoved.addListener(id=>{
  if(!recordWindow||id!==recordWindow)return;
  recordWindow=0;
  sideTabTell().catch(()=>{});
  const port=badgeConnect();
  if(!port)return;
  try{ port.postMessage({type:'recorder',action:'hide'}); port.disconnect(); }catch{}
  badgePort=null;
});
// ── 자동 숨김 책갈피(v0.45.0) ─────────────────────────────────────────────
// 자동 숨김을 켜면 사이드바는 마우스가 벗어날 때 스스로 닫히고, 페이지 오른쪽 끝에 책갈피(sidetab.js)가 뜬다.
// 책갈피는 그 창에 사이드바가 닫혀 있을 때만 보인다. 어느 창에 열려 있는지는 사이드바가 열릴 때 · 닫힐 때 알려 주고
// (side-panel), Chrome 141+ 는 onOpened / onClosed 로도 안다. 사이드바의 창 번호는 getContexts 가 알려 주지 않는다(-1) —
// 그래서 닫힘 알림이 빠졌을 때(사용자가 ✕ 로 닫음 등)는 ‘사이드바가 하나도 없으면 모두 닫힌 것’ 으로만 바로잡는다.
// 캡처하는 동안과 녹화 창이 떠 있는 동안은 책갈피를 숨긴다(찍힌 그림 · 영상에 들어가지 않게).
const WEB_PAGES=['http://*/*','https://*/*'];
let sideHold=0;
async function sidePanelsOpen(){ return (await chrome.storage.session.get('sidePanels')).sidePanels||{}; }
async function sideMark(windowId,open){
  const map=await sidePanelsOpen();
  if(open)map[windowId]=Date.now(); else delete map[windowId];
  await chrome.storage.session.set({sidePanels:map});
  await sideTabTell(windowId);
}
async function sideTabView(windowId){
  const {sideAutoHide,sideTabSpot,manyScreens}=await chrome.storage.local.get(['sideAutoHide','sideTabSpot','manyScreens']);
  const on=sideAutoHide===true,spot=Number.isFinite(sideTabSpot)?Math.min(1,Math.max(0,sideTabSpot)):.5;
  const s=await state(),{suite}=await chrome.storage.session.get('suite');
  // 모니터 끝에 통합앱이 떠 있으면 같은 단추가 두 벌이 된다. 닫힐 때까지 쉰다.
  if(!on||sideHold>0||recordWindow||s.locked||suite===true)return {on,show:false,spot};
  // 보통 브라우저 창에만 보인다. 앱처럼 연 창(설치한 웹앱 · --app)과 사이트가 띄운 작은 창(로그인 · 결제)도 웹페이지라 이 스크립트가
  // 들어가지만, 거기서는 사이드바가 열리지 않고(sidePanel.open 은 성공이라 답한다 — 156 실측) 캡처는 다른 창을 찍는다(사용자 보고).
  // on 은 그대로 준다: 그 탭이 보통 창으로 옮겨 가면 크기가 바뀔 때 다시 물어 책갈피가 돌아온다. 잠금(guard.js)은 이것과 따로 모든 창에 있다.
  const win=await chrome.windows.get(windowId).catch(()=>null);
  if(win?.type!=='normal')return {on,show:false,spot};
  const map=await sidePanelsOpen();
  let open=!!map[windowId];
  // 연 지 3초가 지났는데 사이드바가 하나도 없으면 닫힌 것이다(갓 연 사이드바는 아직 뜨는 중일 수 있다).
  if(open&&Date.now()-map[windowId]>3000&&chrome.runtime.getContexts){
    const panels=await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}).catch(()=>null);
    if(panels&&!panels.length){await chrome.storage.session.set({sidePanels:{}});open=false;}
  }
  // 설명에 붙일 단축키. 못 읽어도 책갈피는 뜬다.
  const keys=open?undefined:await shownKeys().catch(()=>undefined);
  return {on,show:!open,spot,guest:s.guest,...(manyScreens===true?{many:true}:{}),...(keys?{keys}:{})};
}
// 화면에서 끌어 고르는 일(선택 영역 캡처 · 화면 조각). 사이드바가 다 닫히고 책갈피가 숨은 뒤에 시작해야, 고르는 동안 화면이
// 움직이지 않고 앱이 찍는 멈춘 화면에도 사이드바와 책갈피가 들어가지 않는다. 앱이 없으면 선택 영역은 이 탭 안에서 고른다.
async function sidePick(action,after,wait){
  sideHold++;setTimeout(()=>{sideHold--;sideTabTell().catch(()=>{});},wait+1500);
  await sideTabTell().catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,wait));
  if(action==='snip-save'){
    const how=await areaPick().catch(()=>({tab:true}));
    return how.tab?runCapture('area',{...(after?{after}:{}),notify:true}):how;
  }
  let why=null;
  try{ const reply=await presenterSay({type:'presenter',action}); if(reply?.ok!==false)return {app:true}; why=Error(String(reply.message||'발표 도우미 앱에 명령을 전달하지 못했습니다.')); }
  catch(error){ why=appError(error); }
  if(action==='snip'){ tell('화면 조각',why.message); throw why; }
  return runCapture('area',{...(after?{after}:{}),notify:true});
}
// 화면에 판서하기(앱이 화면 위에 그린다). 옛 앱은 모르는 명령을 조용히 흘려보내 단추가 죽은 것처럼 보인다.
// 판서를 아는 앱은 답에 board 를 싣는다. 없으면 — 방금 켜져 아직 상태를 적지 못했을 수 있으니 한 번 더 묻고 — 새 앱을 받으라고 알린다.
async function boardAnswer(reply){
  if(typeof reply?.board==='boolean')return reply;
  await new Promise(resolve=>setTimeout(resolve,900));
  const again=await presenterSay({type:'presenter',action:'state'}).catch(()=>null);
  if(typeof again?.board==='boolean')return again;
  throw Error('발표 도우미 앱이 옛 버전이라 판서를 할 수 없습니다. 사이드바 ‘발표’ 탭의 ‘발표 프로그램 다운로드’에서 새 앱을 받아 다시 설치해 주세요.');
}
// ── 도크 창 · 다른 모니터로(v0.48.1) ──
// 저장해 둔 자리의 모니터를 뺐으면 Chrome 이 그 자리를 거절한다. 예전에는 거기서 끝나 도크가 아예 열리지 않았다 — 지금 모니터에 다시 연다.
const DOCK_SIZE={width:437,height:76};
async function dockPop(spot){
  const {dockSpot}=await chrome.storage.local.get('dockSpot'),url=chrome.runtime.getURL('dock.html');
  const open=async at=>{
    const made=await chrome.windows.create({url,type:'popup',...DOCK_SIZE,...at,focused:true});
    // 만들 때 준 크기를 Chrome 이 흘려보내는 일이 있다(맥에서 확인). 만든 뒤 한 번 더 맞춘다.
    await chrome.windows.update(made.id,{...at,...DOCK_SIZE}).catch(()=>{});
    return true;
  };
  if(Number.isFinite(dockSpot?.left)&&Number.isFinite(dockSpot?.top))try{return await open({left:dockSpot.left,top:dockSpot.top});}catch{await chrome.storage.local.remove('dockSpot');}
  try{return await open(spot);}catch{return open({});}
}
// 사이드바는 브라우저 창에 붙어 있어 저 혼자 다른 모니터로 가지 못한다. 같은 화면(panel.html)을 따로 창으로 띄우고 붙어 있던 것은 스스로 닫는다.
// 창은 하나만 둔다. 띄운 창과 도크 창에서 부르면(windowId) 새로 만들지 않고 그 창을 옮긴다. 옆 모니터를 찾는 법은 lib/monitors.js.
const AWAY_SIZE={width:420,height:600};
async function otherMonitor(value,size,windowId){
  const room=cleanRoom(value),{monitorTrail,awayWindow}=await chrome.storage.session.get(['monitorTrail','awayWindow']);
  if(windowId===undefined&&Number.isInteger(awayWindow)&&await chrome.windows.update(awayWindow,{state:'normal',focused:true}).then(()=>true,()=>false))return {moved:false};
  const place=(id,spot)=>chrome.windows.update(id,{state:'normal',...spot,...size,focused:true});
  const open=async spot=>{
    const made=await chrome.windows.create({url:chrome.runtime.getURL('panel.html?away=1'),type:'popup',...spot,...size,focused:true});
    // 새 창은 준 자리를 흘려듣고 지금 모니터에 뜨는 일이 있다(156 실측). 한 번 더 놓는다.
    return place(made.id,spot).catch(()=>made);
  };
  const found=await nextMonitor(room,size,Array.isArray(monitorTrail)?monitorTrail:[],spot=>(windowId===undefined?open(spot):place(windowId,spot)).catch(()=>null));
  if(!found)await chrome.storage.local.remove('manyScreens');
  if(!found)throw new Error('다른 모니터를 찾지 못했습니다. 모니터가 연결되어 있고 ‘화면 복제’ 가 아닌지 확인해 주세요.');
  await chrome.storage.session.set({monitorTrail:found.trail,...(windowId===undefined?{awayWindow:found.made.id}:{})});
  return {moved:true};
}
// 책갈피에서 펼친 세로 도크의 단추. 사이드바의 도크와 같은 일을 하고, 여기 적힌 것만 받는다.
const SIDE_DOCK_SAY={stop:'stop',through:'pins-through',pins:'pins-clear'};
async function sideDock(action,tab,room){
  const say=async(command,extra={})=>{
    let reply;
    try{ reply=await presenterSay({type:'presenter',action:command,...extra}); }catch(error){ throw appError(error); }
    if(reply&&reply.ok===false)throw Error(String(reply.message||'발표 도우미 앱에 명령을 전달하지 못했습니다.'));
    return reply;
  };
  if(Object.hasOwn(SIDE_DOCK_SAY,action))return say(SIDE_DOCK_SAY[action]);
  if(action==='start'){
    // 사이드바에서 정한 포인터 크기 · 색 · 어둡기를 함께 보낸다.
    const {presentKnobs:k}=await chrome.storage.local.get('presentKnobs');
    return say('start',k?{dim:String(k.dim/100),blur:String(k.blur),ringSize:String(k.ringSize),ring:String(k.ring)}:{});
  }
  if(action==='board')return boardAnswer(await say('board'));
  if(action==='focus')return say((await say('state'))?.focus?'focus-off':'focus-on');
  if(action==='snip')return sidePick('snip','',150);
  // 캡처는 캡처 탭의 ‘캡처 후’ 설정대로. 편집기면 앱(폴더 저장 + 복사만 한다)에 맡기지 않고 탭 안에서 고른다.
  if(action==='area')return sidePick('snip-save','',150);   // 누가 고를지는 areaPick 이 정한다
  if(action==='full')return runCapture('full',{notify:true});
  if(action==='lock')return lock('button');
  if(action==='pop'){
    const win=await chrome.windows.get(tab.windowId);
    return suiteOrDock({left:Math.round((win.left||0)+((win.width||DOCK_SIZE.width)-DOCK_SIZE.width)/2),top:(win.top||0)+12});
  }
  if(action==='away')return otherMonitor(room,AWAY_SIZE);
  throw new Error('알 수 없는 도크 단추입니다.');
}
// 책갈피들에게 지금 모습을 알린다(windowId 가 없으면 모든 창). 책갈피는 숨을 때 화면에서 실제로 사라진 뒤에 답한다.
// 자동 숨김이 꺼져 있으면 아무 탭도 깨우지 않는다(always: 켬 · 끔 · 자리를 바꿀 때는 꺼져 있어도 모두에게 알린다).
async function sideTabTell(windowId,always=false){
  if(!always&&(await chrome.storage.local.get('sideAutoHide')).sideAutoHide!==true)return;
  const tabs=await chrome.tabs.query(windowId===undefined?{url:WEB_PAGES}:{windowId,url:WEB_PAGES}).catch(()=>[]);
  const views=new Map();
  await Promise.allSettled(tabs.map(async tab=>{
    if(!views.has(tab.windowId))views.set(tab.windowId,sideTabView(tab.windowId));
    await chrome.tabs.sendMessage(tab.id,{type:'side-tab',...await views.get(tab.windowId)},{frameId:0});
  }));
}
chrome.sidePanel?.onOpened?.addListener?.(info=>{ if(Number.isInteger(info?.windowId))exclusive(()=>sideMark(info.windowId,true)).catch(()=>{}); });
chrome.sidePanel?.onClosed?.addListener?.(info=>{ if(Number.isInteger(info?.windowId))exclusive(()=>sideMark(info.windowId,false)).catch(()=>{}); });
chrome.windows.onRemoved.addListener(id=>{
  exclusive(async()=>{const map=await sidePanelsOpen();if(map[id]){delete map[id];await chrome.storage.session.set({sidePanels:map});}}).catch(()=>{});
});
chrome.idle.onStateChanged.addListener(s=>exclusive(async()=>{
  await ready;
  if(s==='active')return;
  // 자리를 비우거나 노트북을 덮으면(화면 잠금) 기다리던 메모부터 올린다.
  await flushNotes().catch(()=>{});
  // 화면 잠금·절전은 '자리를 비움' 설정과 따로 논다. 둘 다 끌 수 있어야 한다.
  if(s==='locked'){ if(await lockOnAway())await lock('away'); return; }
  if((await profile())?.idleMinutes)await lock('idle');
}));
// ── 사이드바를 열면 페이지를 줄여 한 화면에 (v0.42.0) ─────────────────────
// 사용자 요청: 사이드바가 열리면 페이지가 좁아져 가로 스크롤이 생긴다 — 페이지 배율을 줄여 둘 다 보이게.
// 그 탭만(per-tab) 바꾼다 — 같은 사이트의 다른 탭이나 다음 방문에는 남지 않는다. 사이드바를 닫으면 되돌린다
// (사용자가 그 사이 직접 배율을 바꿨으면 손대지 않는다). 계산은 lib/data.js fitZoom.
async function fitOn(){const {fitPage}=await chrome.storage.local.get('fitPage');return fitPage!==false;}
async function fitted(){return (await chrome.storage.session.get('fitted')).fitted||{};}
async function fitPage(tabId){
  if(!Number.isInteger(tabId)||!(await fitOn()))return {changed:false};
  let tab,size;
  try{tab=await chrome.tabs.get(tabId);}catch{return {changed:false};}
  try{[{result:size}]=await chrome.scripting.executeScript({target:{tabId},func:()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})});}
  catch{return {changed:false};}   // Chrome 이 막는 페이지(새 탭 · 설정 등)
  const now=await chrome.tabs.getZoom(tabId);
  const next=fitZoom(now,size?.sw,size?.cw);
  if(!next)return {changed:false,zoom:now};
  const map=await fitted();
  const prev=map[tabId]?.prev??now;
  await chrome.tabs.setZoomSettings(tabId,{mode:'automatic',scope:'per-tab'});
  await chrome.tabs.setZoom(tabId,next);
  map[tabId]={prev,ours:next,windowId:tab.windowId};
  await chrome.storage.session.set({fitted:map});
  return {changed:true,zoom:next,prev};
}
// 사이드바가 닫힐 때(사이드바가 pagehide 에 알린다). 같은 창에 사이드바가 다시 열려 있으면 그대로 둔다.
async function fitRelease(windowId){
  await new Promise(resolve=>setTimeout(resolve,400));
  try{ const open=await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}); if(open.some(c=>c.windowId===windowId))return {restored:0}; }catch{}
  return fitRestoreAll(windowId);
}
async function fitRestoreAll(windowId){
  const map=await fitted();let restored=0;
  for(const [id,info] of Object.entries(map)){
    if(windowId!==undefined&&info.windowId!==windowId)continue;
    const tabId=Number(id);
    try{
      const now=await chrome.tabs.getZoom(tabId);
      if(Math.abs(now-info.ours)<0.005){await chrome.tabs.setZoom(tabId,info.prev);await chrome.tabs.setZoomSettings(tabId,{mode:'automatic',scope:'per-origin'});restored++;}
    }catch{}
    delete map[id];
  }
  await chrome.storage.session.set({fitted:map});
  return {restored};
}
function trusted(sender) { return sender.url?.startsWith(chrome.runtime.getURL('')); }
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!m?.type || ['state-changed','lock-state','play-tone','clock-raise'].includes(m.type))return;
  // 책갈피를 누른 바로 그 순간에 열어야 Chrome 이 허락한다 — 줄 서기(exclusive)나 await 를 거치면 ‘누름’ 이 사라진다.
  if(m.type==='side-open'){
    const windowId=sender.tab?.windowId;
    if(!Number.isInteger(windowId)){reply({ok:false,error:'창을 찾지 못했습니다.'});return;}
    if(m.page==='settings')chrome.storage.session.set({sideOpenPage:'settings'}).catch(()=>{});
    chrome.sidePanel.open({windowId}).then(()=>{
      reply({ok:true,data:true});
      exclusive(()=>sideMark(windowId,true)).catch(()=>{});
    },error=>reply({ok:false,error:error.message}));
    return true;
  }
  exclusive(async()=>{
    await ready;
    if(m.type==='state')return state();
    // 보낸 탭의 배율만 바꾼다. 다른 탭이나 다른 데이터는 건드리지 않는다.
    if(m.type==='page-zoom'){
      const tab=sender.tab?.id;
      if(tab===undefined || !(await wheelZoom()))return false;
      const now=await chrome.tabs.getZoom(tab);
      let at=ZOOM_STEPS.findIndex(step=>step>=now-0.001);
      if(at<0)at=ZOOM_STEPS.indexOf(1);
      at=Math.max(0,Math.min(ZOOM_STEPS.length-1,at+(m.step>0?1:-1)));
      await chrome.tabs.setZoom(tab,ZOOM_STEPS[at]);
      return ZOOM_STEPS[at];
    }
    if(m.type==='side-tab')return Number.isInteger(sender.tab?.windowId)?sideTabView(sender.tab.windowId):{on:false,show:false,spot:.5};
    // 책갈피를 끌어 옮긴 자리(0 = 맨 위 · 1 = 맨 아래). 이 컴퓨터의 모든 탭이 같은 자리를 쓴다.
    // 페이지 쪽 책갈피의 세로 도크. 맨 위 틀에서 온 것만, 잠겨 있지 않을 때만 받는다.
    if(m.type==='side-dock'){
      if(!sender.tab||sender.frameId!==0||(await state()).locked)throw new Error('지금은 쓸 수 없습니다.');
      return sideDock(String(m.action),sender.tab,m.room);
    }
    if(m.type==='side-spot'){
      const spot=Number(m.spot);
      if(!sender.tab||!Number.isFinite(spot)||spot<0||spot>1)throw new Error('책갈피 자리가 맞지 않습니다.');
      await chrome.storage.local.set({sideTabSpot:Math.round(spot*1000)/1000});
      await sideTabTell(undefined,true);
      return true;
    }
    if(m.type==='open-unlock') { if((await state()).locked)await chrome.windows.create({url:chrome.runtime.getURL('panel.html?unlock=1'),type:'popup',width:440,height:660});return true; }
    if(m.type==='close-guard-window' && sender.tab?.windowId!==undefined && (await state()).locked){await chrome.windows.remove(sender.tab.windowId);return true;}
    if(m.type==='guest-window'){
      if(!trusted(sender) && !(await state()).locked)throw new Error('잠금 상태에서만 사용할 수 있습니다.');
      try {
        const reply=await chrome.runtime.sendNativeMessage(HOST,{type:'guest'});
        if(reply?.ok)return {mode:'guest'};
        throw new Error(reply?.message||'게스트 창을 열지 못했습니다.');
      } catch {
        // 도우미가 없으면 확장만으로 가능한 시크릿 창으로 대신한다.
        await chrome.windows.create({incognito:true,url:'about:blank'});
        return {mode:'incognito'};
      }
    }
    if(!trusted(sender))throw new Error('확장 패널에서만 사용할 수 있습니다.');
    if(m.type==='side-auto'){
      await chrome.storage.local.set({sideAutoHide:m.on===true});
      await sideTabTell(undefined,true);
      return m.on===true;
    }
    // 사이드바 · 따로 띄운 도크의 선택 영역. {tab:true} 면 부른 쪽이 탭 안에서 고른다.
    if(m.type==='area-pick')return areaPick();
    if(m.type==='dock-pop'){const room=cleanRoom(m.room);return suiteOrDock({left:middle(room,DOCK_SIZE).left,top:room.top+12});}
    // 사이드바(붙어 있는 것 · 띄운 창)와 도크 창의 ‘다른 모니터로’. 창이 스스로 부르면 그 창을 옮긴다.
    if(m.type==='other-monitor'){
      if((await state()).locked)throw new Error('먼저 프로필 잠금을 해제하세요.');
      const mine=m.move===true?sender.tab?.windowId:undefined;
      if(m.move===true&&!Number.isInteger(mine))throw new Error('창을 찾지 못했습니다.');
      const now=mine===undefined?null:await chrome.windows.get(mine);
      return otherMonitor(m.room,now?{width:now.width,height:Math.min(now.height,AWAY_SIZE.height)}:AWAY_SIZE,mine);
    }
    if(m.type==='side-pick'){if((await state()).locked)throw new Error('먼저 프로필 잠금을 해제하세요.');return sidePick(m.action==='snip'?'snip':'snip-save',m.after&&String(m.after),550);}
    if(m.type==='side-panel'){
      const windowId=Number(m.windowId);
      if(!Number.isInteger(windowId)||windowId<0)throw new Error('창 번호가 맞지 않습니다.');
      await sideMark(windowId,m.open===true);
      return true;
    }
    if(m.type==='setup'){
      if(await profile())throw new Error('이미 설정된 프로필입니다.');
      if(m.guest){
        await chrome.storage.local.set({profile:{name:String(m.name||'게스트').slice(0,40),proof:null,idleMinutes:0}});
        await allow(true);return enforce();
      }
      assertPin(m.pin);
      await chrome.storage.local.set({profile:{name:String(m.name||'내 프로필').slice(0,40),proof:await seal(m.pin,{kind:'profile'}),idleMinutes:0}});
      await allow(true);return enforce();
    }
    if(m.type==='unlock') { await checkPin(m.pin);await allow(true);await chrome.storage.local.remove('lockWhy');return enforce(); }
    // 게스트 → PIN 만들기, PIN 프로필 → PIN 없이 쓰기(지금 PIN 확인이 먼저).
    if(m.type==='pin-set'){
      const p=await profile();
      if(!p)throw new Error('프로필이 없습니다.');
      if(p.proof)await checkPin(m.current);
      assertPin(m.pin);
      await chrome.storage.local.set({profile:{...p,proof:await seal(m.pin,{kind:'profile'})}});
      await allow(true);return enforce();
    }
    if(m.type==='pin-remove'){
      const p=await profile();
      if(!p?.proof)return enforce();
      await checkPin(m.current);
      await chrome.storage.local.set({profile:{...p,proof:null,idleMinutes:0},secureMarks:false});
      await allow(true);await chrome.storage.local.remove('lockWhy');return enforce();
    }
    // 보안 북마크(v0.42.0): 켜면 북마크를 열 때 이 확장의 PIN 을 묻는다. 게스트(PIN 없음)는 켜면서 PIN 을 만든다 —
    // 그 PIN 이 확장 PIN 이 된다. 게스트 때처럼 잠기지는 않게 시작 잠금 · 자리 비움 잠금은 꺼 둔다(사용자가 나중에 켤 수 있다).
    // 끄려면 PIN 이 필요하다(옆 사람이 끄고 열지 못하게).
    if(['secure-marks','pin-check','pin-make','note-secret','note-image-add','order-set','sync-status'].includes(m.type)&&(await state()).locked)throw Error('먼저 프로필 잠금을 해제하세요.');
    if(m.type==='secure-marks'){
      const p=await profile();
      if(!p)throw Error('프로필이 없습니다.');
      if(m.on){
        if(!p.proof)await makePin(p,m.newPin);
        await chrome.storage.local.set({secureMarks:true});
      }else{
        if(p.proof)await checkPin(m.pin);
        await chrome.storage.local.set({secureMarks:false});
      }
      return enforce();
    }
    // 보안 북마크를 열 때의 PIN 확인. 잠금 해제와 같은 틀린 횟수 제한을 쓴다(다섯 번 틀리면 30초).
    if(m.type==='pin-check'){await checkPin(m.pin);return true;}
    // 게스트가 비밀 메모를 열거나 만들려고 PIN 을 만든다. 이미 PIN 이 있으면 바꾸지 않는다(바꾸기는 설정의 pin-set).
    if(m.type==='pin-make'){
      const p=await profile();
      if(!p)throw Error('프로필이 없습니다.');
      if(p.proof)throw Error('이미 PIN 이 있습니다.');
      await makePin(p,m.pin);
      return enforce();
    }
    // 비밀 메모 켜기 · 끄기(v0.43.0). 켜려면 PIN 이 있어야 하고(게스트는 먼저 pin-make), 끄려면 PIN 이 필요하다.
    // 글은 암호화하지 않는다 — 여는 것을 막는 표시다(보안 북마크와 같다).
    if(m.type==='note-secret'){
      const id=validateNoteId(m.id);
      const p=await profile();
      if(!p)throw Error('프로필이 없습니다.');
      const known=await newestNote(id,await chrome.storage.local.get(['draftNotes','pendingNotes']));
      if(!known||known.deleted||typeof known.text!=='string')throw Error('먼저 메모에 내용을 적어 주세요.');
      // 켜든 끄든 이 컴퓨터에 PIN 이 있어야 한다(게스트는 사이드바가 먼저 pin-make). 끌 때는 그 PIN 을 확인한다.
      if(!p.proof)throw Error('먼저 PIN 을 만들어 주세요.');
      if(!m.on)await checkPin(m.pin);
      return storeNote(id,known.title,known.text,undefined,undefined,!!m.on);
    }
    // 끌어서 정한 순서(메모 탭 · 북마크 폴더) — 동기화되어 다른 컴퓨터에서도 같은 순서.
    if(m.type==='order-set'){
      const key={notes:'noteOrder',folders:'folderOrder'}[m.kind];
      if(!key)throw Error('알 수 없는 순서입니다.');
      const value={v:1,ids:cleanOrder(m.ids),time:Date.now()};
      const all=await chrome.storage.sync.get(null);
      checkQuota(all,key,value);
      await chrome.storage.sync.set({[key]:value});
      return value;
    }
    if(m.type==='fit-set'){await chrome.storage.local.set({fitPage:m.on!==false});if(m.on===false)await fitRestoreAll();return enforce();}
    if(m.type==='fit-page')return fitPage(Number(m.tabId));
    if(m.type==='fit-release')return fitRelease(Number(m.windowId));
    if(m.type==='sync-status')return syncStatus();
    if(m.type==='clip-state')return clipStatus();
    if(m.type==='presenter-command'){
      // 한 번짜리 호출이라 도우미가 뜨고 명령을 넘긴 뒤 바로 끝난다.
      const payload={type:'presenter'};
      // 여기 적힌 이름만 앱까지 간다. 'keys'(사용자가 바꾼 단축키)를 빠뜨려서, 사이드바는
      // 제대로 보냈는데 앱은 늘 기본 조합만 듣고 있었다(v0.29.0). 새 값을 넣을 때 여기도 볼 것.
      for(const key of ['action','dim','blur','ring','ringSize','keys'])if(m[key]!==undefined)payload[key]=String(m[key]);
      let reply;
      try { reply=await presenterSay(payload); }
      catch(error) { throw appError(error); }
      // 도우미가 앱에 명령을 넘기지 못한 경우. 예전에는 이 답을 그냥 흘려보내 사이드바가
      // 아무 말도 하지 않았고, 사용자는 버튼이 죽은 것으로만 보였다.
      if(reply&&reply.ok===false)throw Error(String(reply.message||'발표 도우미 앱에 명령을 전달하지 못했습니다.'));
      return m.action==='board'?boardAnswer(reply):reply;
    }
    // 아래 둘은 잠금과 상관없이 받는다. 이미 돌고 있는 녹화의 표시기가 잠금 때문에
    // 사라지거나, 권한 안내 단추가 죽으면 안 된다. 확장 페이지에서만 부를 수 있는 것은 그대로다.
    // 맥에서 Chrome 에 화면 기록 권한을 주는 자리를 연다(도우미 앱이 연다).
    if(m.type==='screen-settings'){
      try{ await chrome.runtime.sendNativeMessage(HOST,{type:'screen-settings'}); return {opened:true}; }
      catch{ throw Error('발표 도우미 앱이 없어 열지 못했습니다. 시스템 설정 → 개인정보 보호 및 보안 → 화면 및 시스템 오디오 녹음에서 Google Chrome 을 켜 주세요.'); }
    }
    // 녹화 표시기(발표 도우미 앱이 그리는 작은 창)에 지금 상태를 보낸다.
    if(m.type==='recorder-badge'){
      const port=badgeConnect();
      if(!port)return {sent:false};
      // cameraName: 전체 화면 녹화에서 앱이 같은 카메라로 동그란 창을 띄우게 한다.
      try{ port.postMessage({type:'recorder',action:String(m.action||'update'),time:String(m.time||''),paused:m.paused?'1':'0',camera:m.camera?'1':'0',cameraView:m.cameraView?'1':'0',cameraName:String(m.cameraName||''),display:String(m.display||'')}); }
      catch{ badgePort=null; return {sent:false}; }
      if(m.action==='hide'){ try{port.disconnect();}catch{} badgePort=null; }
      return {sent:true};
    }
    if(m.type==='lock')return lock('button');
    // 잠금 상태 확인은 함수 안에서 한다. 처음 쓰는 컴퓨터(아직 프로필이 없음)에서도 백업으로 시작할 수 있어야 한다.
    if(m.type==='backup-restore')return restoreBackup(m);
    if(m.type.startsWith('auto-backup-')&&(await state()).locked)throw Error('먼저 프로필 잠금을 해제하세요.');
    if(m.type==='auto-backup-now')return autoBackup('manual');
    if(m.type==='auto-backup-info')return backupInfo();
    if(m.type==='auto-backup-read')return backupRead(String(m.name||''));
    if(m.type==='auto-backup-open')return hostSay({type:'backup-open'});
    if(m.type==='auto-backup-set'){await chrome.storage.local.set({autoBackup:m.on!==false});return backupInfo();}
    if(m.type==='close-window'){const w=await chrome.windows.getCurrent();await chrome.windows.remove(w.id);return true;}
    // 끝난 것을 알리는 일은 잠겨 있어도 한다 — 알람이 울리는 길(잠금을 보지 않음)과 같다. 고르는 것은 없고 끝 시각이 맞을 때만 끝낸다.
    if(m.type==='tool-timer-done')return timerFinish(Number(m.endsAt)||0);
    if((await state()).locked || !(await state()).configured)throw new Error('먼저 프로필 잠금을 해제하세요.');
    // 캡처: mode 는 visible·area·full·delay·ocr. after 를 주면 설정 대신 그것을 쓴다(도크도 v0.46.2 부터 설정대로).
    if(m.type==='capture')return runCapture(String(m.mode||'visible'),{after:m.after&&String(m.after),notify:!!m.notify,widen:!!m.widen});
    // 영상 녹화 창. 작은 창 하나가 곧 컨트롤 바다. 선택 영역은 먼저 페이지에서 고른다.
    // 녹화 전에 '이 탭' 을 찍을 수 있는지만 본다. 사이드바가 닫히기 전에 알려 줘야
    // 까닭을 보여 줄 수 있다(예전에는 조용히 닫히고 아무 일도 안 일어났다 — 사용자 보고).
    if(m.type==='record-check'){
      if(m.mode!=='tab'&&m.mode!=='area')return {ok:true};
      try{ await targetTab({strict:true}); return {ok:true}; }
      catch(error){ throw Error(recordWhy(error)); }
    }
    if(m.type==='record-open'){
      const query=new URLSearchParams();
      for(const [key,value] of Object.entries(m.options||{}))query.set(key,String(value));
      query.set('mode',String(m.mode||'desktop'));
      if(m.mode==='tab'||m.mode==='area'){
        let tab;
        try{ tab=await targetTab({strict:true}); }
        catch(error){
          // 사이드바가 이미 닫혔을 수 있다. 알림으로라도 반드시 알린다.
          const why=recordWhy(error);
          tell('녹화하지 못했습니다',why);
          await chrome.storage.local.set({lastCapture:{text:why,at:Date.now()}}).catch(()=>{});
          throw Error(why);
        }
        query.set('tab',String(tab.id));
        if(m.mode==='area'){
          const rect=await pickTabArea(tab);
          if(!rect)return {cancelled:true};
          query.set('rect',JSON.stringify(rect));
        }
      }
      // 녹화도 사이드바를 닫아 둔다(페이지가 좁아진 채로 담기지 않게).
      // 사이드바가 닫히며 초점이 움직이면 Chrome 의 '화면 고르기' 창이 그대로 취소된다
      // (사용자에게는 '한 번 실패하고 다시 해 보기를 눌러야 되는' 것으로 보였다).
      // 그래서 사이드바가 다 닫히기를 기다린 뒤에 녹화 창을 연다.
      let away=null;
      if(m.options?.hideSide!==false){ away=await sidePanelAway(); await new Promise(r=>setTimeout(r,450)); }
      const control=m.options?.controlBar!==false;
      // 전체 화면 녹화는 Chrome 고르기 창이 이 창 안쪽에 그려진다. 작게 열면 고를 것이
      // 하나도 안 보인다(사용자 보고). 크게 열고, 화면을 고른 뒤 녹화 창이 스스로 줄인다.
      const big=String(m.mode||'desktop')==='desktop';
      const made=await chrome.windows.create({url:chrome.runtime.getURL('record.html?'+query),type:'popup',
        width:big?860:400,height:big?660:(control?214:190),focused:true});
      recordWindow=made.id||0;
      sideTabTell().catch(()=>{});
      // 그 탭에서 사이드바를 다시 켜 둔다(열지는 않는다 — 열면 녹화 화면에 다시 끼어든다).
      if(away)setTimeout(()=>{away.back(false).catch(()=>{});},1500);
      return {opened:true};
    }
    if(m.type==='settings'){
      const p=await profile();const minutes=Number(m.idleMinutes);
      if(![0,1,5,15,30].includes(minutes))throw Error('올바르지 않은 시간입니다.');
      await chrome.storage.local.set({profile:{...p,name:String(m.name||p.name).slice(0,40),idleMinutes:minutes},startLocked:m.startLocked!==false,lockOnAway:m.lockOnAway!==false,wheelZoom:m.wheelZoom!==false});
      if(minutes)chrome.idle.setDetectionInterval(minutes*60);return enforce();
    }
    if(m.type==='note-save')return storeNote(m.id,m.title,m.text,undefined,m.tag);
    if(m.type==='note-pin'){
      const id=validateNoteId(m.id);
      // 가장 새 사본의 글로 고정한다. 예전에는 이 기기의 옛 사본을 써서, 다른 컴퓨터에서 고친 글이 고정하는 순간 옛 글로 돌아갈 수 있었다.
      const known=await newestNote(id,await chrome.storage.local.get(['pendingNotes','draftNotes']));
      if(!known||known.deleted||typeof known.text!=='string')throw Error('먼저 메모에 내용을 적어 주세요.');
      return storeNote(id,known.title,known.text,!!m.pinned);
    }
    if(m.type==='tool-timer'){
      const seconds=Math.max(1,Math.min(10800,Number(m.seconds)||0));
      const endsAt=Date.now()+seconds*1000;
      await chrome.storage.local.set({timerEndsAt:endsAt,timerLeft:0,timerSet:seconds,timerDoneAt:0});
      await chrome.alarms.create('utility-timer',{when:endsAt});
      return {endsAt};
    }
    // 초기화 — 정해 둔 시간(timerSet)은 남긴다. 떠 있는 시계가 그 시간으로 돌아가 다시 시작할 수 있게.
    if(m.type==='tool-timer-stop'){
      await chrome.alarms.clear('utility-timer');
      await chrome.storage.local.set({timerEndsAt:0,timerLeft:0,timerDoneAt:0});
      return true;
    }
    // 멈춤 · 이어서(v0.47.0). 멈추면 남은 ms 를 적어 두고 알람을 거둔다. 이을 때 그만큼 뒤로 새 끝 시각을 잡는다.
    if(m.type==='tool-timer-pause'){
      const {timerEndsAt=0}=await chrome.storage.local.get('timerEndsAt');
      const left=timerEndsAt-Date.now();
      if(timerEndsAt>0&&left>0){
        await chrome.alarms.clear('utility-timer');
        await chrome.storage.local.set({timerEndsAt:0,timerLeft:left});
      }
      return timerState();
    }
    if(m.type==='tool-timer-resume'){
      const {timerLeft=0,timerEndsAt=0}=await chrome.storage.local.get(['timerLeft','timerEndsAt']);
      if(timerLeft>0&&!(timerEndsAt>0)){
        const endsAt=Date.now()+Math.min(timerLeft,10800*1000);
        await chrome.storage.local.set({timerEndsAt:endsAt,timerLeft:0,timerDoneAt:0});
        await chrome.alarms.create('utility-timer',{when:endsAt});
      }
      return timerState();
    }
    // 시간만 정해 둔다(떠 있는 시계의 1·3·5·10분). 흐르는 중에는 바꾸지 않는다 — 먼저 멈추거나 초기화.
    if(m.type==='tool-timer-set'){
      const {timerEndsAt=0}=await chrome.storage.local.get('timerEndsAt');
      if(timerEndsAt>Date.now())throw Error('타이머가 가는 중입니다. 먼저 멈추거나 초기화해 주세요.');
      const seconds=Math.max(1,Math.min(10800,Math.round(Number(m.seconds)||0)));
      await chrome.alarms.clear('utility-timer');
      await chrome.storage.local.set({timerEndsAt:0,timerLeft:0,timerSet:seconds,timerDoneAt:0});
      return timerState();
    }
    // 떠 있는 시계 창(v0.47.0). 이미 있으면 새로 만들지 않고 앞으로 부른다.
    if(m.type==='clock-float')return clockFloat();
    if(m.type==='tool-bells'){
      const times=(Array.isArray(m.times)?m.times:[]).filter(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)).slice(0,16);
      await chrome.storage.local.set({bellTimes:times,bellOn:!!m.on});
      await scheduleBells();
      return {times,on:!!m.on};
    }
    if(m.type==='tool-sound'){
      const bell=m.kind==='bell';
      await chrome.storage.local.set(bell
        ?{toneBell:String(m.tone||'school'),volumeBell:Number(m.volume)||70}
        :{toneAlarm:String(m.tone||'chime'),volumeAlarm:Number(m.volume)||60});
      if(m.preview){
        const ok=await playTone(m.kind);
        const {soundError=''}=await chrome.storage.local.get('soundError');
        if(!ok)throw Error('소리를 낼 수 없습니다. '+soundError);
      }
      return true;
    }
    if(m.type==='tool-teams'){
      const teams=(Array.isArray(m.teams)?m.teams:[]).slice(0,12).map(team=>({
        name:String(team?.name||'').slice(0,20),
        score:Math.max(-999,Math.min(9999,Math.round(Number(team?.score)||0)))
      }));
      await chrome.storage.local.set({teams});
      return {teams};
    }
    if(m.type==='note-new-title')return {title:autoTitle()};
    if(m.type==='clip-toggle'){
      await chrome.storage.local.set({clipboardImport:!!m.on,clipError:''});
      if(m.on)await clipConnect(); else await clipDisconnect();
      return clipStatus();
    }
    if(m.type==='clip-copy'){
      const file=String(m.file||'');
      // 자동 가져오기가 켜져 있으면 그 통로로 — 도우미가 제가 올린 것을 다시 가져가지 않는다.
      if(clipPort){clipPort.postMessage({type:'copy-file',file});return true;}
      let reply=null;
      try{reply=await chrome.runtime.sendNativeMessage(HOST,{type:'copy-file',file});}catch{}
      if(reply?.kind==='copied')return true;
      throw Error(reply?.message||'이 그림의 원본 복사는 발표 도우미 앱이 합니다. 앱을 설치해 주세요.');
    }
    // 사이드바가 클립보드에 그림을 올리는 동안 자동 가져오기를 잠깐 멈춘다. 다시 켜면(start) 도우미는 그때의
    // 클립보드를 기준으로 삼으므로, 방금 올린 그림을 새 캡처로 가져가지 않는다.
    if(m.type==='clip-hold'){
      if(!clipPort)return false;
      if(m.on){clipPort.postMessage({type:'stop'});await new Promise(r=>setTimeout(r,250));}
      else clipPort.postMessage({type:'start'});
      return true;
    }
    // 사이드바에서 붙여 넣은 그림(v0.43.0). 원본은 사이드바가 이 컴퓨터의 확장 저장소(IndexedDB)에 두고, 여기에는 목록과 작은 미리보기만 둔다.
    if(m.type==='note-image-add'){
      const note=validateNoteId(m.note);
      const s=m.shot||{};
      if(typeof s.thumb!=='string'||!s.thumb||s.thumb.length>250000||!/^[A-Za-z0-9+/]*={0,2}$/.test(s.thumb))throw Error('그림을 읽지 못했습니다.');
      const {noteImages={}}=await chrome.storage.local.get('noteImages');
      if((noteImages[note]||[]).length>=IMAGES_PER_NOTE)throw Error(`한 메모에는 그림을 ${IMAGES_PER_NOTE}장까지 넣을 수 있습니다. 새 메모를 만들어 붙여 넣으세요.`);
      const size=v=>Math.max(0,Math.min(20000,Math.floor(Number(v)||0)));
      const shot={id:/^[A-Za-z0-9-]{1,64}$/.test(String(s.id))?String(s.id):crypto.randomUUID(),file:'',name:String(s.name||'붙여넣은 그림.png').slice(0,200),
        thumb:s.thumb,width:size(s.width),height:size(s.height),time:Date.now()};
      await addNoteImage(note,shot);
      return {id:shot.id};
    }
    if(m.type==='clip-remove'){
      const note=validateNoteId(m.note);
      const {noteImages={}}=await chrome.storage.local.get('noteImages');
      const next={...noteImages,[note]:(noteImages[note]||[]).filter(item=>item.id!==m.id)};
      await chrome.storage.local.set({noteImages:next});
      return true;
    }
    if(m.type==='music-control'){
      const [tab]=await chrome.tabs.query({url:'https://music.youtube.com/*'});
      if(!tab){await chrome.tabs.create({url:'https://music.youtube.com/'});return {opened:true,now:'탭을 여는 중'};}
      const [run]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[String(m.action||''),String(m.text||'')],func:controlMusic});
      if(m.action==='search')await chrome.tabs.update(tab.id,{active:true});
      return run?.result||{now:'곡 정보를 읽지 못했습니다.'};
    }
    if(m.type==='note-active'){await chrome.storage.local.set({activeNoteId:validateNoteId(m.id)});return true;}
    if(m.type==='note-delete'){
      const id=validateNoteId(m.id);
      const {device,draftNotes={},pendingNotes={}}=await chrome.storage.local.get(['device','draftNotes','pendingNotes']);
      const drafts={...draftNotes};delete drafts[id];
      // Keep a tombstone so the other devices drop the note instead of syncing it back.
      const value={v:2,id,title:'',text:'',time:Date.now(),revision:crypto.randomUUID(),device,deleted:true};
      // 그 메모의 그림 목록도 뺀다(예전에는 남아서 전체 40장 한도를 차지했다). 바탕화면의 파일은 지우지 않는다.
      const {noteImages={}}=await chrome.storage.local.get('noteImages');
      const images={...noteImages};delete images[id];
      await chrome.storage.local.set({draftNotes:drafts,pendingNotes:{...pendingNotes,[id]:value},noteImages:images});
      await flushNotes();
      return true;
    }
    if(m.type==='marks-commit'){
      const {device}=await chrome.storage.local.get('device');const key='marks_'+device;
      const all=await chrome.storage.sync.get(null);
      if(JSON.stringify(all[key]||null)!==JSON.stringify(m.expected||null))throw Error('다른 창에서 북마크를 바꿨습니다. 다시 열고 저장하세요.');
      if(m.value?.kind!=='bookmarks'||!Array.isArray(m.value.items))throw Error('북마크 형식이 올바르지 않습니다.');
      checkQuota(all,key,m.value);await chrome.storage.sync.set({[key]:m.value});return true;
    }
    if(m.type==='marks-drop-legacy'){
      const all=await chrome.storage.sync.get(null);
      const stale=Object.keys(all).filter(key=>key.startsWith('vault_'));
      if(stale.length)await chrome.storage.sync.remove(stale);
      return stale.length;
    }
    if(m.type==='vault-commit'){
      const {device}=await chrome.storage.local.get('device');const key='vault_'+device;
      const all=await chrome.storage.sync.get(null);
      if(JSON.stringify(all[key]||null)!==JSON.stringify(m.expected||null))throw Error('다른 창에서 보관함을 수정했습니다. 다시 열고 저장하세요.');
      if(m.blob?.v!==1 || typeof m.blob.c!=='string')throw Error('암호화 데이터가 필요합니다.');
      checkQuota(all,key,m.blob);await chrome.storage.sync.set({[key]:m.blob});return true;
    }
    if(m.type==='note-flush'){await flushNotes();return true;}
    throw new Error('알 수 없는 요청입니다.');
  }).then(data=>reply({ok:true,data}),error=>reply({ok:false,error:error.message}));return true;
});
