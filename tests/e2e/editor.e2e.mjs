// 선택 영역 캡처와 편집기(v0.46.1~v0.46.3).
// v0.46.3: 앱이 있으면 선택 영역은 늘 앱이 화면 전체에서 고른다 — 탭 안에서 고르면 그 브라우저 창을 앞으로 올려야 해서, 떠 있는 도크 ·
// 단축키로 찍을 때 찍으려던 다른 창이 가려졌다(사용자 보고, 맥 · 윈도우). ‘편집기에서 꾸미기’ 면 앱에 표를 건네고, 앱이 표와 파일 이름을
// 상태에 남기면 그 그림을 나눠 받아(shot-read) 편집기로 연다. 표를 모르는 옛 앱이면 브라우저가 앞에 있을 때만 탭 안에서 고른다.
// 앱 대신 시험용 가짜 도우미를 이 시험 프로필 안에만 등록한다(user-data-dir/NativeMessagingHosts). 받은 명령을 파일에 적는다.
// 가짜 도우미는 mode.txt 로 새 앱(new) · 그만둠(cancel) · 옛 앱(old) 흉내를 바꾼다. 실제 바탕화면 · 백업 폴더는 건드리지 않는다.
// 사용: node tests/e2e/editor.e2e.mjs   (CHROME_BIN 으로 다른 Chrome 판)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {Chrome, Page, sleep} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ORIGIN = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm';
const PANEL = ORIGIN + '/panel.html';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-editor-'));
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail).slice(0, 300))); if (!cond) failed++; };

// ── 시험 그림: 잡음 PNG(압축이 안 되어 1MB 가까이 — 여러 조각으로 나눠 받는 길을 탄다) ──
function png(width, height) {
  const crcTable = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = bytes => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4, 'ascii'); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data]))); return Buffer.concat([head, data, tail]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = crypto.randomBytes((width * 3 + 1) * height);
  for (let row = 0; row < height; row++) raw[row * (width * 3 + 1)] = 0;   // 줄마다 거르개 없음
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PICTURE = png(560, 420), PICTURE_NAME = '다있쌤-핀-20261129-120000.png';
const folder = path.join(root, '캡처이미지'); fs.mkdirSync(folder);
fs.writeFileSync(path.join(root, 'picture.png'), PICTURE);

// ── 가짜 발표 도우미 ──
const profile = path.join(root, 'p'), log = path.join(root, 'host.log'), modeFile = path.join(root, 'mode.txt'), stateFile = path.join(root, 'state.json');
const hostJs = path.join(root, 'host.mjs'), hostSh = path.join(root, 'host.sh');
fs.writeFileSync(modeFile, 'new');
fs.writeFileSync(hostJs, `import fs from 'node:fs';import path from 'node:path';
const ROOT=${JSON.stringify(root)},FOLDER=${JSON.stringify(folder)},NAME=${JSON.stringify(PICTURE_NAME)};
const mode=()=>fs.readFileSync(ROOT+'/mode.txt','utf8').trim();
const state=()=>{try{return JSON.parse(fs.readFileSync(ROOT+'/state.json','utf8'));}catch{return {ticket:'',file:''};}};
const answer=m=>{
  if(m.type==='presenter'){
    if(m.action==='snip-save'&&m.ticket&&mode()!=='old'){
      // 새 앱: 고른 조각을 저장하고 표와 이름을 상태에 남긴다(그만두면 이름이 빈다).
      if(mode()==='cancel')fs.writeFileSync(ROOT+'/state.json',JSON.stringify({ticket:m.ticket,file:''}));
      else{fs.copyFileSync(ROOT+'/picture.png',path.join(FOLDER,NAME));fs.writeFileSync(ROOT+'/state.json',JSON.stringify({ticket:m.ticket,file:NAME}));}
    }
    const s=state();
    return {kind:'presenter',ok:true,launched:false,running:true,presenting:false,focus:false,pins:0,...(mode()==='old'?{}:{snipTicket:s.ticket,snipFile:s.file})};
  }
  if(m.type==='shot-read'&&mode()!=='old'){
    if(m.name!==state().file||!m.name)return {kind:'shot-read',ok:false,message:'그림 이름이 올바르지 않습니다.'};
    const all=fs.readFileSync(path.join(FOLDER,m.name)),part=all.subarray(m.offset,m.offset+512*1024);
    return {kind:'shot-read',ok:true,name:m.name,offset:m.offset,size:all.length,chunk:part.toString('base64')};
  }
  // 발표 명령 밖(자동 백업 등)은 ‘모른다’ 고 답한다 — 답하지 않으면 확장이 그 답을 기다리며 멈춘다.
  return {kind:'unknown',ok:false};
};
let buf=Buffer.alloc(0);
process.stdin.on('data',d=>{buf=Buffer.concat([buf,d]);
  while(buf.length>=4){const n=buf.readUInt32LE(0);if(buf.length<4+n)break;const m=JSON.parse(buf.subarray(4,4+n).toString());buf=buf.subarray(4+n);
    fs.appendFileSync(${JSON.stringify(log)},JSON.stringify(m)+'\\n');
    const out=Buffer.from(JSON.stringify(answer(m)));
    const head=Buffer.alloc(4);head.writeUInt32LE(out.length);process.stdout.write(Buffer.concat([head,out]));}});
`);
fs.writeFileSync(hostSh, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(hostJs)} "$@"\n`, {mode: 0o755});
fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), {recursive: true});
fs.writeFileSync(path.join(profile, 'NativeMessagingHosts', 'app.browsersheriff.presenter.json'),
  JSON.stringify({name: 'app.browsersheriff.presenter', description: 'e2e', path: hostSh, type: 'stdio', allowed_origins: [ORIGIN + '/']}));
const heard = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const said = () => heard().map(m => m.action || m.type);
const setMode = mode => { fs.writeFileSync(modeFile, mode); fs.rmSync(stateFile, {force: true}); };

const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>시험 페이지</title><body style="margin:0;background:#fff;height:1600px"><h1 style="margin:40px">캡처할 글</h1></body>'); }).listen(0);
await new Promise(r => server.on('listening', r));
const WEB = `http://127.0.0.1:${server.address().port}/`;
const C = new Chrome({ext: EXT, profile, port: 9646, downloads: path.join(root, 'dl'), args: ['--window-size=1280,900']});
await C.start();
try {
  const p = await C.open(PANEL, {width: 400, height: 900});
  await p.waitFor(p.visible('#gate-guest'), 15000, '처음 화면');
  await p.eval(`document.getElementById('gate-guest').click()`);
  await p.waitFor(p.visible('#workspace'), 15000, '작업 화면');
  const pages = async prefix => (await C.send('Target.getTargets')).targetInfos.filter(t => t.type === 'page' && t.url.startsWith(prefix));
  const waitPage = async (prefix, before = [], tries = 60) => { for (let i = 0; i < tries; i++) { const found = (await pages(prefix)).find(t => !before.includes(t.targetId)); if (found) return found; await sleep(150); } return null; };
  const attach = async t => { const {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true}); const page = new Page(C, sessionId, t.targetId); await page.cmd('Runtime.enable'); return page; };
  const sw = async expression => {
    const t = (await C.send('Target.getTargets')).targetInfos.find(t => t.type === 'service_worker' && t.url.startsWith(ORIGIN));
    const {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true});
    return (await C.send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, sessionId)).result.value;
  };

  ok('(준비) 시험 프로필의 가짜 도우미가 확장과 이어진다', (await p.eval(`chrome.runtime.sendMessage({type:'presenter-command',action:'state'})`))?.ok === true && said().includes('state'), said());

  const {targetId: webId} = await C.send('Target.createTarget', {url: WEB});
  const web = await attach({targetId: webId});
  await web.waitFor(`document.readyState==='complete'&&location.href.startsWith('http')`, 10000);
  const front = async () => { await C.send('Target.activateTarget', {targetId: webId}); await sleep(400); };
  await front();
  const setAfter = async value => {
    await p.eval(`(()=>{document.querySelector('nav button[data-page="capture"]').click();const h=document.getElementById('cap-hide-side');if(h.checked){h.click();}const a=document.getElementById('cap-after');a.value='${value}';a.dispatchEvent(new Event('change'));})()`);
    await sleep(700);
    return p.eval(`document.getElementById('cap-area-mode').textContent`);
  };
  const pickInTab = async (ms = 1500) => { const end = Date.now() + ms; while (Date.now() < end) { if (await web.eval(`!!document.getElementById('__dais_pick')`)) return true; await sleep(100); } return false; };
  const drag = async () => { const m = (type, x, y) => C.send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1}, web.sessionId);
    await m('mousePressed', 120, 110); await m('mouseMoved', 300, 200); await m('mouseMoved', 460, 280); await m('mouseReleased', 460, 280); };
  // 편집기가 열렸으면 그 그림의 크기(바이트)를 돌려준다. why= 가 붙은 편집기는 ‘저장하지 못해 대신 연 것’ 이라 치지 않는다.
  const editorBytes = async (before, tries = 60) => {
    const ed = await waitPage(ORIGIN + '/capture.html#', before, tries);
    if (!ed || /#new|why=/.test(ed.url)) return {opened: !!ed, url: ed?.url, bytes: 0};
    const e = await attach(ed);
    await e.waitFor(`document.getElementById('empty').hidden===true`, 15000).catch(() => {});
    const id = ed.url.split('#')[1].split('&')[0];
    const bytes = await e.eval(`import('./lib/shots.js').then(m=>m.getShot(${JSON.stringify(id)})).then(s=>s?.blob?.size||0)`);
    await C.send('Target.closeTarget', {targetId: ed.targetId});
    return {opened: true, url: ed.url, bytes};
  };
  const editors = async () => (await pages(ORIGIN + '/capture.html')).map(t => t.targetId);

  // ── ① 새 앱 + 편집기: 앱이 화면 전체에서 고르고, 고른 그림이 편집기로 열린다 ──
  setMode('new');
  let label = await setAfter('editor');
  ok('새 앱 + 편집기: 안내가 ‘화면 전체에서 · 편집기로 엽니다’', /화면 전체에서/.test(label) && /편집기로/.test(label), label);
  const viaApp = async (name, press) => {
    await front();
    const from = heard().length, open = await editors();
    await press();
    const ed = await editorBytes(open);
    const snip = heard().slice(from).find(m => m.action === 'snip-save');
    ok(`${name}: 앱에 표를 건네 화면 전체에서 고르게 한다`, typeof snip?.ticket === 'string' && snip.ticket.length === 36, heard().slice(from).map(m => m.action || m.type));
    ok(`${name}: 탭 안 고르기를 띄우지 않는다(브라우저를 앞으로 올리지 않는 길)`, !(await web.eval(`!!document.getElementById('__dais_pick')`)));
    ok(`${name}: 앱이 고른 그림이 그대로 편집기로 열린다(나눠 받아 ${PICTURE.length}바이트)`, ed.bytes === PICTURE.length && heard().slice(from).filter(m => m.type === 'shot-read').length >= 2, ed);
  };
  await viaApp('사이드바 캡처 탭 · 선택 영역', () => p.eval(`document.getElementById('cap-area').click()`));
  await viaApp('사이드바 도크 · 선택 영역', () => p.eval(`document.getElementById('dock-cap-area').click()`));
  await p.eval(`chrome.windows.create({url:chrome.runtime.getURL('dock.html'),type:'popup',width:404,height:76}).then(w=>w.id)`);
  const dockT = await waitPage(ORIGIN + '/dock.html');
  const dk = dockT && await attach(dockT);
  if (dk) await dk.waitFor(`document.readyState==='complete'&&!!document.getElementById('d-area')`, 8000);
  ok('따로 띄운 도크 창이 열린다', !!dk);
  if (dk) await viaApp('따로 띄운 도크 · 선택 영역', () => dk.eval(`document.getElementById('d-area').click()`));

  // 그만두면 편집기를 열지 않는다
  setMode('cancel');
  { await front(); const open = await editors(), from = heard().length;
    await p.eval(`document.getElementById('cap-area').click()`);
    const ed = await editorBytes(open, 20);
    ok('새 앱 + 편집기: 고르기를 그만두면 편집기를 열지 않고 그림도 받으러 가지 않는다', !ed.opened && !heard().slice(from).some(m => m.type === 'shot-read'), ed); }
  setMode('new');

  // 스크롤 캡처는 브라우저 페이지를 찍는다 — 설정대로 편집기로 연다
  for (const [name, press] of [['사이드바 도크 · 스크롤 캡처', () => p.eval(`document.getElementById('dock-cap-full').click()`)], ['따로 띄운 도크 · 스크롤 캡처', () => dk.eval(`document.getElementById('d-full').click()`)]]) {
    if (!dk && /따로/.test(name)) continue;
    await front(); const open = await editors();
    await press();
    const ed = await editorBytes(open, 100);
    ok(`${name}: 꾸미기 화면이 그 그림으로 열린다`, ed.bytes > 0, ed);
  }

  // ── ② 저장 · 복사: 앱이 고르고 표는 건네지 않는다 ──
  label = await setAfter('both');
  ok('저장 + 복사면 안내가 ‘화면 전체에서 고릅니다’', /화면 전체에서/.test(label), label);
  { await front(); const from = heard().length, open = await editors();
    await p.eval(`document.getElementById('cap-area').click()`); await sleep(1200);
    const snip = heard().slice(from).find(m => m.action === 'snip-save');
    ok('저장 + 복사 + 앱: 앱에 맡기고 표는 건네지 않는다', !!snip && snip.ticket === undefined, heard().slice(from));
    ok('저장 + 복사 + 앱: 탭 안 고르기도 편집기도 없다', !(await web.eval(`!!document.getElementById('__dais_pick')`)) && !(await waitPage(ORIGIN + '/capture.html#', open, 5))); }

  // ── ③ 표를 모르는 옛 앱 + 편집기: 브라우저가 이미 앞이면 탭 안에서(편집기로), 아니면 앱이 저장 · 복사(브라우저를 올리지 않는다) ──
  setMode('old');
  label = await setAfter('editor');
  ok('옛 앱 + 편집기: 안내가 ‘새 발표 도우미를 설치하면 …’', /이 탭 안에서/.test(label) && /새 발표 도우미/.test(label), label);
  const oldCase = async (name, press) => {
    await front();
    const inFront = await sw(`chrome.windows.getLastFocused().then(w=>w.focused===true&&w.type==='normal')`);
    const from = heard().length, open = await editors();
    await press();
    const tab = await pickInTab();
    if (inFront) {
      ok(`${name}: 브라우저가 앞이면 탭 안에서 고른다`, tab && !heard().slice(from).some(m => m.action === 'snip-save'), heard().slice(from));
      if (tab) await drag();
      ok(`${name}: 고르면 편집기로 열린다`, (await editorBytes(open)).bytes > 0);
    } else {
      const snip = heard().slice(from).find(m => m.action === 'snip-save');
      ok(`${name}: 브라우저가 앞이 아니면 앱이 고른다(표 없이) — 브라우저를 앞으로 올리지 않는다`, !tab && !!snip && snip.ticket === undefined, {tab, heard: heard().slice(from)});
    }
  };
  await oldCase('옛 앱 · 사이드바 캡처 탭', () => p.eval(`document.getElementById('cap-area').click()`));
  if (dk) await oldCase('옛 앱 · 따로 띄운 도크', () => dk.eval(`document.getElementById('d-area').click()`));
  if (dockT) await C.send('Target.closeTarget', {targetId: dockT.targetId}).catch(() => {});

  // ── ④ 유틸리티의 이미지 편집기 ──
  await p.eval(`document.querySelector('nav button[data-page="tools"]').click()`); await sleep(300);
  const card = await p.eval(`(()=>{const d=document.getElementById('tool-editor');return d?{name:d.querySelector('summary').textContent,inTools:document.getElementById('tools').contains(d)}:null;})()`);
  ok('유틸리티에 ‘이미지 편집기’ 칸이 있다', card?.inTools === true && card.name === '이미지 편집기', card);
  const blankBefore = await editors();
  await p.eval(`(()=>{const d=document.getElementById('tool-editor');d.open=true;document.getElementById('editor-open').click();})()`);
  const blank = await waitPage(ORIGIN + '/capture.html#new', blankBefore);
  ok('누르면 빈 편집기가 새 탭으로 열린다', !!blank, blank?.url);
  if (blank) {
    const b = await attach(blank);
    await b.waitFor(`document.getElementById('empty').hidden===false`, 8000).catch(() => {});
    ok('빈 편집기는 그림을 끌어 놓기 · 붙여 넣기 · 파일 고르기로 받는다', await b.eval(`document.getElementById('empty').hidden===false&&!!document.getElementById('file')&&!!document.getElementById('paste')`));
  }
} finally {
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  await C.stop(); server.close();
}
process.exit(failed ? 1 : 0);
