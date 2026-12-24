// 다있쌤이 켜져 있어도 Chrome 툴바의 다운로드 아이콘이 뜨는지 실제 Chrome 에서 본다(사용자 보고 2026-12-16: 파일은 받아지는데 아이콘이 안 뜬다).
// Chrome 은 downloads.ui(옛 downloads.shelf) 권한을 가진 확장이 setUiOptions({enabled:false})(옛 setShelfEnabled(false))를 부를 때만 그
// 프로필 전체의 다운로드 아이콘 · 말풍선을 숨긴다 — chrome/browser/download/bubble/download_bubble_prefs.cc 의 ShouldShowDownloadBubble
// (158.0.8127.109 에서 확인). 다있쌤에는 그 권한이 없다(npm run check 가 막는다).
// 툴바는 웹 페이지가 아니라 CDP 로 볼 수 없어서 --enable-ui-devtools 로 Chrome 자신의 화면 구조(Views)를 읽는다. 헤드리스에서는 Chrome 이
// 아이콘을 아예 만들지 않으므로(같은 파일) 창을 띄워 돈다. 아이콘은 한 번 뜨면 60분 남으므로 경우마다 새 Chrome(새 프로필)을 쓴다.
// 대조: 다운로드 표시를 끄는 시험용 확장을 함께 올리면 ‘파일은 받아지는데 아이콘은 없음’(사용자 증상)이 나와야 한다 — 이 시험이 안 뜨는 것을
// 실제로 잡아낸다는 증거다. 이 시험은 cdp.mjs 의 Chrome 을 쓰지 않는다 — 그쪽은 다운로드를 CDP 가 맡게 해(setDownloadBehavior) 평소 길이 아니다.
//   node tests/e2e/download-bubble.e2e.mjs        · 고치기 전 코드와 비교: EXT_DIR=<옛 extension 폴더>
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CHROME, sleep, waitFile, Page} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ID = 'ehgodopakibamgeopmelemjmjdjhbdgm';
const PANEL = `chrome-extension://${ID}/panel.html`;
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail))); if (!cond) failed++; };

// 드라이브처럼: 누르면 빈 틀을 만들고 같은 순간 그 안의 <a download> 를 스크립트로 누른다(같은 출처 · 다른 출처 — 드라이브는 drive.usercontent.google.com).
const PAGE = `<!doctype html><meta charset=utf-8><title>다운로드 아이콘 시험</title><body>
<a id=link href="/file?n=link" style="display:block;width:300px;height:50px">그냥 링크</a>
<button id=frame style="display:block;width:300px;height:50px">틀 안의 링크(같은 출처)</button>
<button id=xframe style="display:block;width:300px;height:50px">틀 안의 링크(다른 출처)</button>
<script>
function frame(){const f=document.createElement('iframe');f.style.display='none';document.body.appendChild(f);return f.contentDocument;}
function press(href){const d=frame();const a=d.createElement('a');a.href=href;a.download='';d.body.appendChild(a);a.click();}
document.getElementById('frame').onclick=()=>press('/file?n=frame');
document.getElementById('xframe').onclick=()=>press(XORIGIN+'/file?n=xframe');
</script>`;
let xorigin = '';
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/file') {
    const name = (url.searchParams.get('n') || 'x').replace(/[^a-z]/g, '');
    res.setHeader('content-type', 'application/octet-stream');
    res.setHeader('content-disposition', `attachment; filename="${name}.bin"`);
    res.end('ok ' + name);
    return;
  }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(PAGE.replace('XORIGIN', JSON.stringify(xorigin)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
xorigin = `http://localhost:${server.address().port}`;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-dlbubble-'));
// 다운로드 표시를 끄는 시험용 확장(대조)
const UI_OFF = path.join(root, 'ui-off');
fs.mkdirSync(UI_OFF);
fs.writeFileSync(path.join(UI_OFF, 'manifest.json'), JSON.stringify({manifest_version: 3, name: 'download ui off (test)', version: '1.0', permissions: ['downloads', 'downloads.ui'], background: {service_worker: 'sw.js'}}));
fs.writeFileSync(path.join(UI_OFF, 'sw.js'), 'chrome.downloads.setUiOptions({enabled:false});');

let port = 9660;
// 새 프로필로 창 있는 Chrome 을 띄운다. 내려받기 폴더는 프로필 설정으로 정한다(묻지 않음).
async function launch(exts) {
  const dir = fs.mkdtempSync(path.join(root, 'run-')), downloads = path.join(dir, 'dl'), cdp = port++, ui = port++;
  fs.mkdirSync(path.join(dir, 'p', 'Default'), {recursive: true}); fs.mkdirSync(downloads);
  fs.writeFileSync(path.join(dir, 'p', 'Default', 'Preferences'), JSON.stringify({download: {default_directory: downloads, prompt_for_download: false, directory_upgrade: true}}));
  const proc = spawn(CHROME, [`--user-data-dir=${dir}/p`, `--remote-debugging-port=${cdp}`, `--enable-ui-devtools=${ui}`, `--load-extension=${exts.join(',')}`, `--disable-extensions-except=${exts.join(',')}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--window-size=1100,760', 'about:blank'], {stdio: 'ignore'});
  let version;
  for (let i = 0; i < 150 && !version; i++) { try { version = await (await fetch(`http://127.0.0.1:${cdp}/json/version`)).json(); } catch { await sleep(200); } }
  if (!version) { proc.kill('SIGKILL'); throw new Error('Chrome 이 열리지 않았습니다'); }
  const c = connect(version.webSocketDebuggerUrl); await c.ready;
  c.proc = proc; c.ui = ui; c.downloads = downloads; c.version = version.Browser;
  c.page = async targetId => { const {sessionId} = await c.send('Target.attachToTarget', {targetId, flatten: true}); const page = new Page(c, sessionId, targetId); await page.cmd('Runtime.enable'); return page; };
  c.stop = () => { try { c.ws.close(); } catch {} proc.kill('SIGKILL'); };
  return c;
}
function connect(url) {
  const ws = new WebSocket(url); let n = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; pending.set(id, {res, rej}); ws.send(JSON.stringify({id, method, params, sessionId})); });
  return {ws, send, ready: new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; })};
}
// 툴바에 다운로드 아이콘이 실제로 그려져 있는가(Chrome 156: PinnedActionToolbarButton 안의 DownloadProgressRing, 예전 판: DownloadToolbarButtonView).
async function iconDrawn(c) {
  const u = connect(`ws://127.0.0.1:${c.ui}/0`); await u.ready;
  try {
    const {root: tree} = await u.send('DOM.getDocument', {depth: -1});
    const ids = [];
    const walk = node => { const a = node.attributes || []; if (/^Download(ToolbarButtonView|ProgressRing)$/.test(a[a.indexOf('class') + 1] || '')) ids.push(node.nodeId); for (const child of node.children || []) walk(child); };
    walk(tree);
    for (const nodeId of ids) {
      const {matchedCSSRules} = await u.send('CSS.getMatchedStylesForNode', {nodeId});
      if (matchedCSSRules.some(r => r.rule.style.cssProperties.some(p => p.name === 'IsDrawn' && p.value === 'true'))) return true;
    }
    return false;
  } finally { u.ws.close(); }
}
async function iconWithin(c, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (await iconDrawn(c)) return true; await sleep(250); } return false; }
// 평소처럼 쓰는 상태로: PIN 을 만들고 잠금은 꺼 둔다(풀림).
async function setUp(c, {autoHide = false} = {}) {
  const {targetId} = await c.send('Target.createTarget', {url: PANEL});
  const panel = await c.page(targetId);
  await panel.waitFor(panel.visible('#gate-form'), 15000, '처음 화면');
  const send = (type, data = {}) => panel.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`);
  await send('setup', {pin: '246810', name: '시험'});
  await send('settings', {name: '시험', idleMinutes: 0, startLocked: false, lockOnAway: false, wheelZoom: true});
  if (autoHide) await send('side-auto', {on: true});
  await c.send('Target.closeTarget', {targetId});
}
async function webPage(c) {
  const tab = (await c.send('Target.getTargets')).targetInfos.find(t => t.type === 'page' && t.url === 'about:blank');
  const page = await c.page(tab.targetId);
  await page.cmd('Page.enable');
  await page.cmd('Page.navigate', {url: origin + '/'});
  await page.waitFor(`location.href===${JSON.stringify(origin + '/')}&&document.readyState==='complete'`, 10000, '시험 페이지');
  await page.cmd('Page.bringToFront');
  await sleep(1200);   // 본 틀의 가드가 ‘풀림’ 을 받을 시간
  return page;
}
// 사람이 누른 것과 같은 진짜 마우스 입력(isTrusted=true)
async function press(page, at) { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', {type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1}); }
const center = (page, selector) => page.eval(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
const fetched = async (c, name) => { try { await waitFile(c.downloads, new RegExp('^' + name + '\\.(bin|txt)$'), 8000); return true; } catch { return false; } };
// 책갈피를 눌러 진짜 사이드바를 연다(sidePanel.open 은 누름이 있어야 한다).
async function openSidePanel(c, page) {
  const at = await page.waitFor(`(()=>{const h=document.querySelector('[data-dais-sidetab]');if(!h)return null;const r=h.getBoundingClientRect();return getComputedStyle(h).display!=='none'&&r.width>0?{x:document.documentElement.clientWidth-6,y:r.top+r.height/2}:null})()`, 8000, '책갈피');
  await press(page, at);
  for (let i = 0; i < 50; i++) {
    const t = (await c.send('Target.getTargets')).targetInfos.find(t => t.url.startsWith(PANEL));
    if (t) { const side = await c.page(t.targetId); await side.waitFor(side.visible('#workspace'), 15000, '사이드바 작업 화면'); return side; }
    await sleep(200);
  }
  throw new Error('사이드바가 열리지 않았습니다');
}

const CASES = [
  {name: '그냥 링크를 눌러 내려받으면', file: 'link', run: page => center(page, '#link').then(at => press(page, at))},
  {name: '드라이브처럼 새 틀 안의 링크(같은 출처)를 스크립트로 누르면', file: 'frame', run: page => center(page, '#frame').then(at => press(page, at))},
  {name: '드라이브처럼 새 틀 안의 링크(다른 출처)를 스크립트로 누르면', file: 'xframe', run: page => center(page, '#xframe').then(at => press(page, at))},
  {name: '사이드바를 열어 둔 채(자동 숨김 켬) 드라이브식으로 내려받으면', file: 'xframe', autoHide: true,
    run: async (page, c) => { await openSidePanel(c, page); await sleep(600); await press(page, await center(page, '#xframe')); }},
  {name: '사이드바 안에서 내려받으면(메모 내보내기와 같은 길)', file: 'fromside', autoHide: true,
    run: async (page, c) => { const side = await openSidePanel(c, page); await sleep(600); await side.eval(`(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['x'],{type:'text/plain'}));a.download='fromside.txt';a.click();return true})()`); }},
];

try {
  for (const test of CASES) {
    const c = await launch([EXT]);
    try {
      await setUp(c, test);
      const page = await webPage(c);
      const before = await iconDrawn(c);
      await test.run(page, c);
      const got = await fetched(c, test.file);
      ok(`${test.name} 파일이 받아지고 툴바에 다운로드 아이콘이 뜬다 (${c.version})`, !before && got && await iconWithin(c, 5000), {before, got});
    } finally { c.stop(); }
  }
  // 대조: 다운로드 표시를 끄는 확장이 함께 있으면 — 사용자 증상 그대로
  const c = await launch([EXT, UI_OFF]);
  try {
    await setUp(c);
    const page = await webPage(c);
    await press(page, await center(page, '#frame'));
    const got = await fetched(c, 'frame');
    ok('대조: downloads.ui 확장이 표시를 끄면 파일은 받아지는데 아이콘은 뜨지 않는다(이 시험이 ‘안 뜸’ 을 잡아낸다)', got && !(await iconWithin(c, 3000)), {got});
  } finally { c.stop(); }
} finally {
  server.close();
  fs.rmSync(root, {recursive: true, force: true});
}
console.log(failed ? `${failed} FAIL` : 'ALL PASS');
process.exit(failed ? 1 : 0);
