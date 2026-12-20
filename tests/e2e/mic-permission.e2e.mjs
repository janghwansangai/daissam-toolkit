// 사이드바의 녹음기 · 소음 측정기 마이크 권한(v0.47.2 사용자 보고: ‘마이크 권한이 없는 것 같다, 작동이 안 된다. 웹캠은 된다’).
// Chrome 은 사이드바 안에서 권한 묻는 창을 띄우지 못한다 — 아직 묻지 않았으면 getUserMedia 가 곧바로 'Permission dismissed'.
// 고친 뒤: 사이드바가 못 열면 ‘마이크 허용’ 창(mic.html)을 열고, 거기서 Chrome 이 묻는다. 한 번 허용하면 사이드바도 쓴다.
// 사람이 묻는 창의 ‘허용’ 을 누르는 것과 Chrome 설정에서 ‘허용’ 으로 바꾸는 것은 CDP Browser.setPermission 으로 대신한다
// (묻는 창은 브라우저 화면이라 페이지 쪽에서 누를 수 없다). 마이크는 Chrome 의 가짜 장치(삐 소리) — 권한 규칙은 진짜 그대로다.
// 사이드바는 창이 있어야 열리므로 창을 띄워 돈다.   node tests/e2e/mic-permission.e2e.mjs   · 다른 Chrome: CHROME_BIN=<경로>
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CHROME, sleep, Page} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ID = 'ehgodopakibamgeopmelemjmjdjhbdgm';
const ORIGIN = `chrome-extension://${ID}`, PANEL = ORIGIN + '/panel.html', MIC = ORIGIN + '/mic.html', POPREC = ORIGIN + '/recorder.html';
const SHOTS = process.env.SHOTS_DIR || '';
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail))); if (!cond) failed++; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-mic-'));
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});

const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><meta charset=utf-8><title>수업 자료</title><body style="font:20px sans-serif;padding:40px"><h1>오늘의 수업</h1><p>마이크 권한 시험 페이지</p>'); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

function connect(url) {
  const ws = new WebSocket(url); let n = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; pending.set(id, {res, rej}); ws.send(JSON.stringify({id, method, params, sessionId})); });
  return {ws, send, ready: new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; })};
}
const BIN = process.env.CHROME_BIN || CHROME;
const proc = spawn(BIN, [`--user-data-dir=${root}/p`, '--remote-debugging-port=9675',
  '--enable-unsafe-extension-debugging', '--disable-backgrounding-occluded-windows', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--use-fake-device-for-media-stream', 'about:blank'], {stdio: 'ignore'});
process.on('exit', () => { try { proc.kill('SIGKILL'); } catch {} });
let version;
for (let i = 0; i < 150 && !version; i++) { try { version = await (await fetch('http://127.0.0.1:9675/json/version')).json(); } catch { await sleep(200); } }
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
  await side.waitFor(`!!document.getElementById('noise-go')`, 5000, '유틸리티 화면');
  return side;
}

const micTarget = () => find(async t => t.url === MIC, 8000);
const micTargets = async () => (await targets()).filter(t => t.url === MIC);
const micState = p => p.eval(`document.body.dataset.state||''`);
const notice = p => p.eval(`document.getElementById('notice').hidden?'':document.getElementById('notice').textContent`);
const setMic = setting => c.send('Browser.setPermission', {permission: {name: 'microphone'}, setting, origin: ORIGIN});
// chrome://settings 는 그림자 DOM 안에 글자가 있다 — 모두 훑는다.
const deepText = `(()=>{let out='';const walk=n=>{if(n.shadowRoot)walk(n.shadowRoot);for(const c of n.childNodes){if(c.nodeType===3)out+=c.textContent+' ';else walk(c);}};walk(document.body||document);return out.replace(/\\s+/g,' ')})()`;

try {
  {
    const {targetId} = await c.send('Target.createTarget', {url: PANEL});
    const p = await page(targetId);
    await p.waitFor(p.visible('#gate-form'), 15000, '처음 화면');
    const send = (type, data = {}) => p.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`);
    await send('setup', {pin: '246810', name: '시험'});
    await send('settings', {name: '시험', idleMinutes: 0, startLocked: false, lockOnAway: false, wheelZoom: true});
    await send('side-auto', {on: true});
    await c.send('Target.closeTarget', {targetId});
  }
  const blank = (await targets()).find(t => t.type === 'page' && t.url === 'about:blank');
  const web = await page(blank.targetId);
  await web.cmd('Page.enable');
  await web.cmd('Page.navigate', {url: origin + '/'});
  await web.waitFor(`document.readyState==='complete'&&location.href.startsWith('http')`, 10000, '시험 페이지');
  await sleep(1200);
  const side = await openSide(web);

  // ── 1) 처음(아직 묻지 않음): 소음 측정기 → 허용 창 → 허용 → 사이드바에서 동작
  ok('처음에는 마이크 권한이 ‘묻기 전’ 이다', await side.eval(`navigator.permissions.query({name:'microphone'}).then(s=>s.state)`) === 'prompt');
  await side.eval(`document.getElementById('tool-noise').open=true`);
  await pressOn(side, '#noise-go');
  const micT = await micTarget();
  ok('측정 시작을 누르면 ‘마이크 허용’ 창이 열린다', !!micT);
  ok('사이드바에 허용 창에서 ‘허용’ 을 누르라는 안내가 뜬다(주소창 자물쇠 안내가 아님)', /마이크 허용이 필요합니다/.test(await side.waitFor(`document.getElementById('notice').textContent`, 3000)) && !/주소창/.test(await notice(side)), await notice(side));
  const mic = await page(micT.targetId);
  await mic.waitFor(`document.readyState==='complete'`);
  ok('허용 창은 Chrome 이 묻는 중이라고 알려 준다(묻는 창이 떠 있음)', await mic.waitFor(`document.body.dataset.state==='asking'&&!document.getElementById('asking').hidden`, 5000));
  const win = await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.length)`);
  ok('허용 창은 작은 팝업 창 하나', win === 1, win);
  await pressOn(side, '#noise-go');
  await sleep(1200);
  ok('다시 눌러도 허용 창이 둘이 되지 않는다', (await micTargets()).length === 1 && (await side.eval(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>ws.length)`)) === 1);
  await shot(mic, 'mic-1-asking.png');
  await setMic('granted');   // 사람이 묻는 창의 ‘허용’ 을 누름
  ok('허용하면 허용 창이 ‘허용되었습니다’ 로 바뀐다', await mic.waitFor(`document.body.dataset.state==='ok'`, 6000).catch(() => false));
  await shot(mic, 'mic-2-ok.png');
  ok('허용 창은 곧 저절로 닫힌다', !!(await (async () => { const end = Date.now() + 6000; while (Date.now() < end) { if (!(await micTargets()).length) return true; await sleep(200); } return false; })()));
  ok('사이드바가 ‘쓸 수 있게 되었습니다 · 측정 시작을 다시’ 라고 알려 준다', /측정 시작을 다시/.test(await side.waitFor(`document.getElementById('notice').textContent.includes('쓸 수 있게')&&document.getElementById('notice').textContent`, 5000).catch(() => '')));
  await pressOn(side, '#noise-go');
  ok('이제 사이드바 소음 측정기가 마이크로 잰다', await side.waitFor(`document.getElementById('noise-face').textContent!=='꺼짐'`, 5000).catch(() => false), await side.text('#noise-face'));
  await pressOn(side, '#noise-stop');

  // ── 2) 차단: 녹음기 → 허용 창(차단 안내) → Chrome 설정 열기 → 허용으로 바꿈 → 녹음됨
  await setMic('denied');
  await side.eval(`document.getElementById('tool-rec').open=true`);
  await side.waitFor(side.visible('#rec-go'), 5000, '녹음기');
  if (!(await side.eval(`document.getElementById('rec-mic').checked`))) await pressOn(side, '#rec-mic');
  if (await side.eval(`document.getElementById('rec-sys').checked`)) await pressOn(side, '#rec-sys');
  await pressOn(side, '#rec-go');
  const warn = await side.waitFor(`!document.getElementById('rec-warn').hidden&&document.getElementById('rec-warn').textContent`, 5000).catch(() => '');
  ok('차단이면 녹음기가 ‘차단되어 있습니다 · Chrome 설정 열기’ 를 안내한다(‘소리를 먼저 켜 주세요’ 로 덮이지 않음)', /차단되어 있습니다/.test(warn) && /Chrome 설정 열기/.test(warn), warn);
  ok('녹음은 시작되지 않는다', !(await side.eval(`document.getElementById('rec-go').classList.contains('on')`)));
  const micT2 = await micTarget();
  ok('차단일 때도 허용 창이 열린다', !!micT2);
  const mic2 = await page(micT2.targetId);
  ok('허용 창은 차단 안내(설정에서 허용으로 바꾸기)를 보여 준다', await mic2.waitFor(`document.body.dataset.state==='blocked'&&!document.getElementById('blocked').hidden`, 5000).catch(() => false), await micState(mic2));
  await shot(mic2, 'mic-3-blocked.png');
  await pressOn(mic2, '#settings');
  const set = await find(async t => t.url.startsWith('chrome://settings/content/siteDetails'), 8000);
  ok('‘Chrome 설정 열기’ 는 다있쌤의 권한 화면을 연다', !!set && decodeURIComponent(set.url).includes(ORIGIN), set?.url);
  if (set) {
    const sp = await page(set.targetId);
    const text = await sp.waitFor(`(${deepText}).match(/마이크|Microphone/)?(${deepText}):''`, 8000).catch(() => '');
    ok('그 화면에 ‘마이크’ 항목이 있다', /마이크|Microphone/.test(text), text.slice(0, 200));
    await c.send('Target.closeTarget', {targetId: set.targetId});
  }
  await setMic('granted');   // 사람이 설정에서 ‘허용’ 으로 바꿈
  ok('설정에서 허용으로 바꾸면 허용 창이 저절로 ‘허용되었습니다’', await mic2.waitFor(`document.body.dataset.state==='ok'`, 6000).catch(() => false), await micState(mic2).catch(() => 'closed'));
  ok('사이드바 녹음기의 경고가 지워지고 ‘녹음 단추를 다시 눌러’ 알림', await side.waitFor(`document.getElementById('rec-warn').hidden&&document.getElementById('notice').textContent.includes('녹음 단추를 다시')`, 5000).catch(() => false), await notice(side));
  ok('못 열 때 꺼졌던 🎙 마이크 체크가 다시 켜진다', await side.eval(`document.getElementById('rec-mic').checked`));
  await pressOn(side, '#rec-go');
  ok('이제 녹음이 시작된다', await side.waitFor(`document.getElementById('rec-state').textContent.includes('녹음 중')`, 5000).catch(() => false), await side.text('#rec-state'));
  await sleep(1500);
  await pressOn(side, '#rec-stop');
  ok('녹음 결과가 생긴다', !!(await side.waitFor(`document.querySelector('#rec-takes audio')?.src||''`, 8000).catch(() => '')));
  await sleep(2800);

  // ── 3) 별도 창 녹음기: 그 창은 Chrome 이 직접 묻는다. 차단이면 허용 창을 연다.
  await setMic('denied');
  const {targetId: popId} = await c.send('Target.createTarget', {url: POPREC});
  const pop = await page(popId);
  await pop.waitFor(pop.visible('#go'), 8000, '별도 창 녹음기');
  if (await pop.eval(`document.getElementById('use-mic').checked`)) await pop.click('#use-mic');
  await pop.click('#use-mic');
  ok('별도 창 녹음기: 차단이면 안내가 뜬다', /허용되지 않았습니다/.test(await pop.waitFor(`document.getElementById('warn').textContent`, 5000).catch(() => '')));
  const micT3 = await micTarget();
  ok('별도 창 녹음기: 차단이면 허용 창이 열린다', !!micT3);
  if (micT3) ok('그 허용 창도 차단 안내', await (await page(micT3.targetId)).waitFor(`document.body.dataset.state==='blocked'`, 5000).catch(() => false));
} catch (error) {
  console.log('FAIL 시험 도중 오류: ' + (error?.stack || error));
  failed++;
} finally {
  console.log(`${version.Browser} — ${failed ? failed + ' FAIL' : 'ALL PASS'}`);
  try { proc.kill('SIGKILL'); } catch {}
  server.close();
  process.exitCode = failed ? 1 : 0;
}
