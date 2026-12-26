// v0.47.0 떠 있는 스톱워치 · 타이머를 실제 Chrome(창 있음)에서 본다:
//   진짜 사이드바의 단추 → 작은 팝업 → 한 번 더 누름 → 늘 위에 뜨는 창(Document Picture-in-Picture)
//   → 맥의 창 층(layer)으로 ‘다른 창들 앞’ 확인 → 크기 바꾸기(숫자가 따라 커짐 · 아주 작게 해도 숫자는 남음)
//   → 사이드바 ↔ 떠 있는 시계 양쪽에서 누른 것이 서로 맞음(스톱워치 · 타이머 멈춤/이어서/정하기) → 타이머 끝(빨간 화면)
//   → 사이드바를 닫아도 시계가 남고 시간이 맞음 → 시계를 닫았다 다시 열어도 이어짐.
// 맨 앞 창은 헤드리스에서 만들어지지 않으므로 늘 창을 띄워 돈다(화면에 잠깐 창들이 뜬다). 알림음은 1% 로 낮춘다.
// 다른 앱 창에 가려지면 맥 Chrome 은 그 페이지를 ‘숨김’ 으로 보고 책갈피가 누름을 받지 못한다 — --disable-backgrounding-occluded-windows.
//   node tests/e2e/clock-float.e2e.mjs          · 화면 사진: SHOTS_DIR=<폴더>  · 다른 Chrome: CHROME_BIN=<경로>(정식 Chrome 도 됨)
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CHROME, sleep, Page} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ID = 'ehgodopakibamgeopmelemjmjdjhbdgm';
const PANEL = `chrome-extension://${ID}/panel.html`, CLOCK = `chrome-extension://${ID}/clock.html`;
const SHOTS = process.env.SHOTS_DIR || '';
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail))); if (!cond) failed++; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-clock-'));
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});

// 맥의 창 목록(앞 → 뒤 차례)과 층. 0 = 보통 창, 3 = 늘 위에 뜨는 창(NSFloatingWindowLevel). 다른 OS 에서는 이 칸만 건너뛴다.
let windowList = null;
if (process.platform === 'darwin') {
  try {
    fs.writeFileSync(path.join(root, 'wins.swift'), `import CoreGraphics
import Foundation
let pid = Int(CommandLine.arguments[1])!
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
var out: [[String: Any]] = []
for (i, w) in list.enumerated() {
  let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
  out.append(["order": i, "mine": (w[kCGWindowOwnerPID as String] as? Int ?? 0) == pid, "layer": w[kCGWindowLayer as String] as? Int ?? -1, "x": b["X"] ?? 0, "y": b["Y"] ?? 0, "w": b["Width"] ?? 0, "h": b["Height"] ?? 0])
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
`);
    execFileSync('swiftc', ['-O', path.join(root, 'wins.swift'), '-o', path.join(root, 'wins')], {stdio: 'ignore'});
    windowList = pid => JSON.parse(execFileSync(path.join(root, 'wins'), [String(pid)]).toString());
  } catch { windowList = null; }
}

const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><meta charset=utf-8><title>수업 자료</title><body style="font:20px sans-serif;padding:40px"><h1>오늘의 수업</h1><p>떠 있는 시계 시험 페이지</p>'); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

function connect(url) {
  const ws = new WebSocket(url); let n = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; pending.set(id, {res, rej}); ws.send(JSON.stringify({id, method, params, sessionId})); });
  return {ws, send, ready: new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; })};
}
const BIN = process.env.CHROME_BIN || CHROME;
const proc = spawn(BIN, [`--user-data-dir=${root}/p`, '--remote-debugging-port=9671',
  '--enable-unsafe-extension-debugging', '--disable-backgrounding-occluded-windows', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', 'about:blank'], {stdio: 'ignore'});
process.on('exit', () => { try { proc.kill('SIGKILL'); } catch {} });
let version;
for (let i = 0; i < 150 && !version; i++) { try { version = await (await fetch('http://127.0.0.1:9671/json/version')).json(); } catch { await sleep(200); } }
if (!version) throw new Error('Chrome 이 열리지 않았습니다');
const c = connect(version.webSocketDebuggerUrl); await c.ready;
// 확장은 CDP 로 올린다(--enable-unsafe-extension-debugging). 정식 Chrome(137+)은 --load-extension 을 듣지 않고,
// --disable-extensions-except 를 함께 주면 CDP 로 올린 것까지 막는다(159 확인). Chrome for Testing 도 같은 길로 된다.
{
  const r = await c.send('Extensions.loadUnpacked', {path: EXT});
  if (r.id !== ID) throw new Error('확장을 올리지 못했습니다: ' + JSON.stringify(r));
  let loaded = false;
  for (let i = 0; i < 50 && !loaded; i++) { loaded = (await c.send('Target.getTargets')).targetInfos.some(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${ID}/`)); if (!loaded) await sleep(200); }
  await sleep(1000);   // 서비스 워커가 처음 설정(저장소 접근 등)을 마칠 시간
}
const page = async targetId => { const {sessionId} = await c.send('Target.attachToTarget', {targetId, flatten: true}); const p = new Page(c, sessionId, targetId); await p.cmd('Runtime.enable'); return p; };
const targets = async () => (await c.send('Target.getTargets')).targetInfos;
async function press(p, at) { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.cmd('Input.dispatchMouseEvent', {type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1}); }
const center = (p, selector) => p.waitFor(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.width?{x:r.x+r.width/2,y:r.y+r.height/2}:null})()`, 8000, selector);
const pressOn = async (p, selector) => press(p, await center(p, selector));
const shot = async (p, name) => { if (SHOTS) await p.shot(path.join(SHOTS, name)); };
async function find(test, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { for (const t of await targets()) if (await test(t)) return t; await sleep(150); }
  return null;
}
// 늘 위에 뜨는 창은 about:blank 문서로 보인다. 그 안에 시계가 그려진 것을 찾는다.
async function findPip(timeout = 10000) {
  const t = await find(async t => { if (t.type !== 'page' || t.url !== 'about:blank') return false; try { const p = await page(t.targetId); return await p.eval(`!!document.querySelector('.clock')`); } catch { return false; } }, timeout);
  return t ? page(t.targetId) : null;
}
async function openSide(web) {
  await web.cmd('Page.bringToFront');
  const at = await web.waitFor(`(()=>{const h=document.querySelector('[data-dais-sidetab]');if(!h)return null;const r=h.getBoundingClientRect();return getComputedStyle(h).display!=='none'&&r.width>0?{x:document.documentElement.clientWidth-6,y:r.top+r.height/2}:null})()`, 10000, '책갈피');
  // 페이지가 막 뜬 순간에는 책갈피가 아직 누름을 받지 못할 수 있다 — 사람이 그러듯 한 번 더 누른다.
  let t = null;
  for (let i = 0; i < 4 && !t; i++) { await press(web, at); t = await find(async t => t.url.startsWith(PANEL), 2500); }
  if (!t) throw new Error('사이드바가 열리지 않았습니다');
  const side = await page(t.targetId);
  await side.waitFor(side.visible('#workspace'), 15000, '사이드바 작업 화면');
  // 책갈피로 열고 나면 자동 숨김을 끈다 — 시험 창 위를 지나는 진짜 마우스가 사이드바를 숨기지 않게(사람이 컴퓨터를 쓰는 중일 수 있다).
  await side.eval(`chrome.runtime.sendMessage({type:'side-auto',on:false}).then(r=>r.ok)`);
  await pressOn(side, '[data-page="tools"]');
  await side.waitFor(side.visible('#clock-float'), 5000, '유틸리티 화면');
  return side;
}
const pipState = pip => pip.eval(`(()=>{const r=document.querySelector('.clock');return {mode:r.dataset.mode,phase:r.dataset.phase,flash:r.hasAttribute('data-flash'),warn:r.hasAttribute('data-warn'),digits:r.querySelector('.digits').textContent,tag:r.querySelector('.tag').textContent,go:r.querySelector('.go').textContent}})()`);
// '01:02.3' · '1:01:02.3' · '04:59' → 초
const seconds = text => text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

try {
  // 평소처럼 쓰는 상태: PIN 을 만들고 잠금은 끄고, 자동 숨김(책갈피로 진짜 사이드바를 열기 위해)을 켜고, 알림음은 1%.
  {
    const {targetId} = await c.send('Target.createTarget', {url: PANEL});
    const p = await page(targetId);
    await p.waitFor(p.visible('#gate-form'), 15000, '처음 화면');
    const send = (type, data = {}) => p.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`);
    await send('setup', {pin: '246810', name: '시험'});
    await send('settings', {name: '시험', idleMinutes: 0, startLocked: false, lockOnAway: false, wheelZoom: true});
    await send('side-auto', {on: true});
    await send('tool-sound', {kind: 'alarm', tone: 'beep', volume: 1});
    await c.send('Target.closeTarget', {targetId});
  }
  const blank = (await targets()).find(t => t.type === 'page' && t.url === 'about:blank');
  const web = await page(blank.targetId);
  await web.cmd('Page.enable');
  await web.cmd('Page.navigate', {url: origin + '/'});
  await web.waitFor(`document.readyState==='complete'&&location.href.startsWith('http')`, 10000, '시험 페이지');
  await sleep(1200);
  let side = await openSide(web);
  ok('사이드바 스톱워치 · 타이머 칸에 ‘맨 앞에 떠 있는 큰 시계로 띄우기’ 단추가 있다', (await side.text('#clock-float')).includes('떠 있는 큰 시계'));
  await shot(side, '1-sidebar.png');

  // 1) 단추 → 작은 팝업
  await pressOn(side, '#clock-float');
  const popT = await find(async t => t.url === CLOCK, 8000);
  ok('사이드바 단추를 누르면 작은 팝업 창이 뜬다', !!popT);
  const pop = await page(popT.targetId);
  await pop.waitFor(pop.visible('#float'), 8000, '팝업 단추');
  const popWin = await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.map(w=>({id:w.id,state:w.state})))`);
  ok('팝업은 하나(type popup)', popWin.length === 1, popWin);
  await shot(pop, '2-popup.png');
  ok('팝업을 다시 불러도 둘째 창이 생기지 않는다', await side.eval(`chrome.runtime.sendMessage({type:'clock-float'}).then(r=>r.data.raised)`) === 'window'
    && (await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.length)`)) === 1);

  // 2) 팝업에서 한 번 더 → 늘 위에 뜨는 창
  const before = windowList ? windowList(proc.pid) : null;
  await pressOn(pop, '#float');
  let pip = await findPip();
  ok('팝업의 큰 단추를 누르면 시계 창(Document Picture-in-Picture)이 열린다', !!pip);
  await pip.waitFor(`getComputedStyle(document.querySelector('.digits')).fontVariantNumeric.includes('tabular')`, 5000, '시계 스타일');
  ok('시계 창에 스타일 · 숫자가 그려진다', /^\d\d:\d\d/.test((await pipState(pip)).digits), await pipState(pip));
  await sleep(800);
  ok('팝업은 내려간다(최소화) — 화면을 가리지 않는다', (await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.map(w=>w.state))`)).includes('minimized'));
  ok('팝업은 ‘시계가 떠 있습니다’ 로 바뀐다', await pop.eval(`!document.getElementById('holder').hidden`));
  // 다른 창 앞 — 브라우저 창을 앞으로 가져와도 시계 창이 그보다 앞에 있고, 층이 ‘늘 위’ 다.
  if (windowList) {
    await web.cmd('Page.bringToFront');
    await side.eval(`chrome.windows.getLastFocused({windowTypes:['normal']}).then(w=>chrome.windows.update(w.id,{focused:true})).then(()=>1)`);
    await sleep(800);
    const bounds = await pip.eval(`({x:screenX,y:screenY,w:outerWidth,h:outerHeight})`);
    const mine = windowList(proc.pid).filter(w => w.mine);
    // 시계 창만 ‘늘 위’ 층이다. (창의 CSS 크기와 맥 점 크기는 시계 창의 배율만큼 다르다 — 크기로 짝짓지 않는다)
    const floating = mine.filter(w => w.layer > 0 && w.w > 150 && w.h > 80).sort((a, b) => b.w * b.h - a.w * a.h)[0];   // 말풍선(툴팁)은 빼고
    const browser = mine.filter(w => w.layer === 0 && w.w > 400).sort((a, b) => a.order - b.order)[0];
    ok(`시계 창은 ‘늘 위’ 층이다(맥 창 층 ${floating?.layer}, 보통 창은 0)`, !!floating && floating.layer >= 3, {bounds, mine});
    ok('브라우저 창을 앞으로 가져와도 시계 창이 그 앞에 있다', !!floating && !!browser && floating.order < browser.order, {floating, browser});
    ok('창이 새로 하나 생겼다', !before || mine.length >= before.filter(w => w.mine).length, {before: before?.length});
  } else console.log('SKIP 맥 창 층 확인(맥이 아니거나 swiftc 없음)');

  // 3) 크기 바꾸기 — 숫자가 창에 맞춰 커지고, 아주 작게 해도 숫자는 남는다
  const font = () => pip.eval(`parseFloat(getComputedStyle(document.querySelector('.digits')).fontSize)`);
  const small = await font();
  const floatingWin = () => windowList(proc.pid).filter(w => w.mine && w.layer > 0 && w.w > 150 && w.h > 80).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const macBefore = windowList ? floatingWin() : null;
  await pip.eval(`resizeTo(720,460),1`); await sleep(700);
  const big = await font();
  // Chrome 은 이 창을 화면 넓이의 4분의 1까지만 키워 준다(1280×800 모니터에서 720×460 을 부르면 633×404, 2026-12-26 잼). 시험용 Chrome 이 어느 모니터에 뜨든 같은 뜻으로 견준다.
  const grown = await pip.eval(`({w:innerWidth,h:innerHeight,ow:outerWidth,oh:outerHeight,room:screen.width*screen.height/4})`);
  ok('시계 창 크기를 키울 수 있다', grown.w > 600 && grown.ow * grown.oh >= Math.min(720 * 460, grown.room) * 0.95, grown);
  ok(`창을 키우면 숫자도 커진다(${small.toFixed(0)}px → ${big.toFixed(0)}px)`, big > small * 1.4, {small, big});
  if (windowList) { const f = floatingWin(); ok('맥 화면의 창 크기도 그만큼 커졌다', !!f && !!macBefore && f.w > macBefore.w * 1.5 && f.h > macBefore.h * 1.3, {macBefore, f}); }
  await pip.eval(`resizeTo(230,140),1`); await sleep(700);
  const tiny = await pip.eval(`(()=>{const d=document.querySelector('.digits').getBoundingClientRect(),c=document.querySelector('.controls');return {w:innerWidth,h:innerHeight,ow:outerWidth,oh:outerHeight,dpr:devicePixelRatio,face:document.querySelector('.face').getBoundingClientRect().height,dw:d.width,dl:d.left,dr:d.right,fs:parseFloat(getComputedStyle(document.querySelector('.digits')).fontSize),top:getComputedStyle(document.querySelector('.top')).display,controls:getComputedStyle(c).opacity}})()`);
  // Chrome 은 시계 창 위에 제 머리줄(약 90px)을 둔다 — 창을 140px 로 줄이면 내용 칸은 50px 남짓. 그 칸을 숫자가 채우는지 본다.
  ok(`아주 작게 줄이면 단추는 숨고 숫자만 남은 칸을 채운다(칸 ${tiny.w}×${tiny.h}, 숫자 ${tiny.fs}px)`, tiny.top === 'none' && tiny.controls === '0' && tiny.dl >= 0 && tiny.dr <= tiny.w + 1 && (tiny.fs >= tiny.face * 0.95 || tiny.dw >= tiny.w * 0.9), tiny);
  await shot(pip, '3-tiny.png');
  await pip.eval(`resizeTo(420,300),1`); await sleep(600);

  // 4) 스톱워치 — 시계 창에서 시작 → 사이드바가 따라감 → 사이드바에서 멈춤 → 시계 창이 따라감
  await pressOn(pip, '[data-pick="watch"]');
  ok('스톱워치로 바꿀 수 있다', (await pipState(pip)).mode === 'watch');
  await pressOn(pip, '.go');
  await side.waitFor(`document.getElementById('watch-go').textContent==='멈춤'`, 3000, '사이드바 스톱워치가 흐름');
  await sleep(1500);
  const a = seconds((await pipState(pip)).digits), b = seconds(await side.text('#watch-face'));
  ok(`시계 창에서 시작한 스톱워치를 사이드바도 같이 센다(${a} · ${b}초)`, a >= 1.3 && Math.abs(a - b) < 0.35, {a, b});
  await pressOn(side, '#watch-go');
  await pip.waitFor(`document.querySelector('.clock').dataset.phase==='pause'`, 3000, '시계 창 멈춤');
  await sleep(300);
  const pa = (await pipState(pip)).digits, pb = await side.text('#watch-face');
  ok(`사이드바에서 멈추면 시계 창도 같은 값에서 멈춘다(${pa} · ${pb})`, pa === pb, {pa, pb});
  ok('멈춘 스톱워치는 ‘이어서’ · ‘멈춤’ 표시', (await pipState(pip)).go.includes('이어서') && (await pipState(pip)).tag === '멈춤');
  await pressOn(pip, '.reset');
  await side.waitFor(`document.getElementById('watch-face').textContent==='00:00.0'`, 3000, '사이드바 초기화');
  ok('시계 창의 초기화가 사이드바에도', true);

  // 5) 타이머 — 빠른 설정 · 시작 · 멈춤 · 이어서
  await pressOn(pip, '[data-pick="timer"]');
  await pressOn(pip, '[data-sec="60"]');
  await side.waitFor(`document.getElementById('timer-min').value==='1'&&document.getElementById('timer-sec').value==='0'`, 3000, '사이드바 입력칸 1:00');
  ok('시계 창의 1분 빠른 설정이 사이드바 입력칸에도 보인다', (await pipState(pip)).digits === '01:00');
  await pressOn(pip, '.go');
  await side.waitFor(`/^0[01]:\\d\\d 남음$/.test(document.getElementById('timer-go').textContent)`, 3000, '사이드바 타이머 흐름');
  ok('시계 창에서 시작한 타이머가 사이드바에서도 흐른다', (await pipState(pip)).phase === 'run' && (await side.text('#timer-stop')) === '멈추기');
  // 밝기: Chrome 은 시계 창 안을 늘 ‘어두움’ 으로 알린다. 시계는 팝업(OS 설정을 따름)의 값을 따른다 — OS 설정이 바뀐 것처럼 팝업만 바꿔 본다.
  const colors = () => pip.eval(`[document.documentElement.dataset.theme,getComputedStyle(document.querySelector('.clock')).backgroundColor,getComputedStyle(document.querySelector('.digits')).color]`);
  const osDark = await pop.eval(`matchMedia('(prefers-color-scheme: dark)').matches`);
  ok(`시계 창 밝기는 OS 설정(지금 ${osDark ? '어두움' : '밝음'})을 따른다`, (await colors())[0] === (osDark ? 'dark' : 'light'), await colors());
  await pop.cmd('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: 'light'}]}); await sleep(400);
  const light = await colors();
  ok('밝은 화면에서는 흰 바탕에 검은 숫자', light[0] === 'light' && light[1] === 'rgb(255, 255, 255)' && light[2] === 'rgb(13, 21, 18)', light);
  await shot(pip, '4-timer-light.png');
  await pop.cmd('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: 'dark'}]}); await sleep(400);
  const dark = await colors();
  ok('어두운 화면에서는 어두운 바탕에 흰 숫자(팝업이 내려가 있어도 바로 바뀜)', dark[0] === 'dark' && dark[2] === 'rgb(255, 255, 255)' && dark[1] === 'rgb(12, 17, 15)', dark);
  await shot(pip, '5-timer-dark.png');
  await pop.cmd('Emulation.setEmulatedMedia', {features: []});
  await pressOn(pip, '.go');                 // 멈춤
  await side.waitFor(`document.getElementById('timer-go').textContent.includes('이어서')`, 3000, '사이드바 멈춤 표시');
  ok('시계 창에서 멈추면 사이드바는 ‘이어서’ 와 ‘초기화’', (await side.text('#timer-stop')) === '초기화');
  const held = (await pipState(pip)).digits; await sleep(1300);
  ok('멈춘 타이머는 줄지 않는다', (await pipState(pip)).digits === held && (await side.text('#timer-go')).startsWith(held));
  await pressOn(side, '#timer-go');          // 사이드바에서 이어서
  await pip.waitFor(`document.querySelector('.clock').dataset.phase==='run'`, 3000, '시계 창 이어서');
  ok('사이드바에서 이으면 시계 창도 남은 시간부터 흐른다', seconds((await pipState(pip)).digits) <= seconds(held));

  // 6) 타이머 끝 — 사이드바에서 2초로 다시 시작 → 시계 창이 빨갛게 · ‘시간 끝!’
  await side.type('#timer-min', '0'); await side.type('#timer-sec', '2');
  await pressOn(side, '#timer-go');
  await pip.waitFor(`document.querySelector('.clock').dataset.phase==='done'`, 6000, '시계 창 끝');
  const done = await pipState(pip);
  ok('타이머가 끝나면 시계 창이 빨간 화면 · ‘시간 끝!’ · 깜빡임', done.digits === '00:00' && done.tag === '시간 끝!' && done.flash, done);
  const red = await pip.eval(`getComputedStyle(document.querySelector('.clock')).getPropertyValue('--done').trim()`);
  ok('끝 화면 바탕색', red === '#cf3428', red);
  const tabInk = await pip.eval(`(()=>{const b=document.querySelector('[data-pick="timer"]'),t=document.querySelector('.tag').getBoundingClientRect(),d=document.querySelector('.digits').getBoundingClientRect();return {bg:getComputedStyle(b).backgroundColor,ink:getComputedStyle(b).color,gap:d.top-t.bottom}})()`);
  ok('끝 화면에서도 고른 탭 글씨가 보이고, ‘시간 끝!’ 이 숫자와 겹치지 않는다', tabInk.bg !== tabInk.ink && tabInk.gap >= 0, tabInk);
  await shot(pip, '6-done.png');
  await sleep(800);
  ok('서비스 워커가 끝을 한 번 받아 적었다(알림 · 소리)', await side.eval(`chrome.storage.local.get(['timerDoneAt','timerEndsAt']).then(s=>s.timerDoneAt>0&&s.timerEndsAt===0)`));
  ok('끝난 뒤 시계 창 단추는 ‘다시’', done.go.includes('다시'));

  // 7) 사이드바를 닫아도 시계는 남고 시간이 맞다
  await pressOn(pip, '[data-pick="watch"]');
  await pressOn(pip, '.go');
  await sleep(400);
  await side.eval(`chrome.runtime.sendMessage({type:'side-auto',on:true}).then(r=>r.ok)`);   // 닫은 뒤 책갈피로 다시 열 수 있게
  await side.eval(`setTimeout(()=>window.close(),10),1`).catch(() => {});
  await sleep(2200);
  ok('사이드바를 닫아도 시계 창은 그대로', !!(await findPip(2000)));
  const afterClose = seconds((await pipState(pip)).digits);
  ok(`사이드바가 닫힌 동안에도 스톱워치가 흐른다(${afterClose}초)`, afterClose >= 2.3, afterClose);
  side = await openSide(web);
  await sleep(300);
  const s1 = seconds(await side.text('#watch-face')), p1 = seconds((await pipState(pip)).digits);
  ok(`다시 연 사이드바와 시계 창이 같은 시간(${s1} · ${p1})`, Math.abs(s1 - p1) < 0.35 && (await side.text('#watch-go')) === '멈춤', {s1, p1});

  // 8) 사이드바 단추를 다시 누르면 새 창 없이 시계가 깜빡여 자리를 알린다
  await pressOn(side, '#clock-float');
  await pip.waitFor(`document.querySelector('.clock').classList.contains('ping')`, 3000, '깜빡임');
  ok('떠 있을 때 다시 누르면 새 창 없이 깜빡여 알린다', (await side.text('#notice')).includes('이미') && (await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.length)`)) === 1);

  // 9) 시계를 닫으면 팝업도 닫히고, 다시 열면 이어진다
  const beforeClose = seconds((await pipState(pip)).digits);
  await pip.eval(`setTimeout(()=>window.close(),10),1`).catch(() => {});
  await sleep(1500);
  ok('시계 창을 닫으면 팝업도 함께 닫힌다', !(await find(async t => t.url === CLOCK, 1500)));
  await pressOn(side, '#clock-float');
  const pop2T = await find(async t => t.url === CLOCK, 8000);
  const pop2 = await page(pop2T.targetId);
  const at2 = await center(pop2, '#float');
  await press(pop2, at2); await press(pop2, at2);             // 두 번 빨리 눌러도
  pip = await findPip();
  await sleep(1200);
  const pips = [];
  for (const t of await targets()) if (t.type === 'page' && t.url === 'about:blank') { try { if (await (await page(t.targetId)).eval(`!!document.querySelector('.clock')`)) pips.push(t); } catch {} }
  ok('두 번 빨리 눌러도 시계 창은 하나이고 팝업은 살아 있다', pips.length === 1 && !!(await find(async t => t.url === CLOCK, 1000)), pips.length);
  const again = await pipState(pip);
  ok(`다시 열면 스톱워치가 이어서 흐르고 있다(${beforeClose} → ${seconds(again.digits)}초)`, again.mode === 'watch' && again.phase === 'run' && seconds(again.digits) > beforeClose, again);
  await shot(pip, '7-watch.png');
  await pressOn(pip, '.go'); await pressOn(pip, '.reset');
} catch (error) {
  failed++;
  console.log('FAIL 시험이 멈췄습니다: ' + error.message);
} finally {
  try { c.ws.close(); } catch {}
  proc.kill('SIGKILL');
  server.close();
  await sleep(300);
  fs.rmSync(root, {recursive: true, force: true});
}
console.log(`${version?.Browser || ''} — ` + (failed ? `${failed} FAIL` : 'ALL PASS'));
process.exit(failed ? 1 : 0);
