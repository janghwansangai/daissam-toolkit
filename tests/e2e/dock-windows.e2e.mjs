// 책갈피는 보통 브라우저 창에만 뜬다(사용자 보고, 2026-12-25: 크롬 ‘앱 창’ 으로 연 프로그램에 다있쌤 막대가 붙었다).
// 앱처럼 연 창(--app) · 사이트가 띄운 작은 창(window.open)에는 없어야 하고, 잠금 화면은 그 창들에도 그대로 있어야 한다.
// 캡처는 지금 보고 있는 그 창을 찍어야 한다(예전에는 뒤의 보통 창을 찍었다). 창마다 바탕색이 달라 찍힌 그림으로 가린다.
// 사용: node tests/e2e/dock-windows.e2e.mjs   (CHROME_BIN 으로 다른 Chrome 판 · EXT_DIR 로 다른 확장)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {Chrome, Page, sleep} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ORIGIN = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm', PANEL = ORIGIN + '/panel.html';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-dockwin-'));
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail).slice(0, 300))); if (!cond) failed++; };
// 오른쪽 끝까지 닿는 단추 하나 — 책갈피가 덮으면 누름을 못 받는다.
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); const back = {normal: '#d01818', app: '#1850d0', popup: '#18a050'}[q.url.slice(1)] || '#ffffff'; r.end('<!doctype html><title>시험</title><body style="margin:0;background:' + back + '"><button style="position:fixed;right:0;top:0;width:60px;height:100vh" onclick="window.hits=(window.hits||0)+1">끝</button></body>'); });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const WEB = `http://127.0.0.1:${server.address().port}/`;
const C = new Chrome({ext: EXT, profile: path.join(root, 'p'), port: Number(process.env.E2E_PORT) || 9652, downloads: path.join(root, 'dl'), args: ['--window-size=1280,900', `--app=${WEB}app`]});
const attach = async targetId => { const {sessionId} = await C.send('Target.attachToTarget', {targetId, flatten: true}); const page = new Page(C, sessionId, targetId); await page.cmd('Runtime.enable'); await page.cmd('Page.enable'); return page; };
const targets = async () => (await C.send('Target.getTargets')).targetInfos;
const findPage = async url => { for (let i = 0; i < 60; i++) { const t = (await targets()).find(t => t.type === 'page' && t.url === url); if (t) return attach(t.targetId); await sleep(150); } throw new Error('창이 열리지 않았습니다: ' + url); };
const shown = page => page.eval(`(()=>{const h=document.querySelector('[data-dais-sidetab]');return !!h&&getComputedStyle(h).display!=='none'&&h.getBoundingClientRect().width>0;})()`);
const waitShown = async (page, want, ms = 6000) => { const end = Date.now() + ms; let now; while (Date.now() < end) { now = await shown(page); if (now === want) return true; await sleep(120); } return false; };
const guarded = page => page.eval(`(()=>{const h=document.querySelector('[data-browser-sheriff-guard]');if(!h)return false;const r=h.getBoundingClientRect();return r.width>=document.documentElement.clientWidth&&r.height>=innerHeight;})()`);
const mouse = (page, type, x, y) => page.cmd('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1});
const press = async (page, x, y) => { await mouse(page, 'mouseMoved', x, y); await sleep(300); await mouse(page, 'mousePressed', x, y); await mouse(page, 'mouseReleased', x, y); await sleep(200); };
// 책갈피가 뜰 수 있는 오른쪽 끝을 위에서 아래까지 눌러 페이지가 다 받는지 본다.
const edgeFree = async page => { const [w, h] = await page.eval(`[document.documentElement.clientWidth,innerHeight]`), spots = [.1, .3, .5, .7, .9]; await page.eval(`window.hits=0`); for (const at of spots) await press(page, w - 5, Math.round(h * at)); return await page.eval(`window.hits`) === spots.length; };
await C.start();
try {
  const p = await C.open(PANEL, {width: 400, height: 900});
  await p.waitFor(p.visible('#gate-guest'), 15000, '처음 화면'); await p.eval(`document.getElementById('gate-guest').click()`); await p.waitFor(p.visible('#workspace'), 15000, '작업 화면');
  const send = (type, data = {}) => p.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`), ext = code => p.eval(code);
  const windowOf = url => ext(`chrome.tabs.query({url:${JSON.stringify(url)}}).then(t=>t[0].windowId)`), typeOf = url => ext(`chrome.tabs.query({url:${JSON.stringify(url)}}).then(async t=>(await chrome.windows.getAll({windowTypes:['normal','popup','app']})).find(w=>w.id===t[0].windowId)?.type)`);
  const app = await findPage(WEB + 'app');
  await C.send('Target.createTarget', {url: WEB + 'normal', newWindow: true}); const normal = await findPage(WEB + 'normal'); await sleep(500);
  await normal.eval(`void window.open(${JSON.stringify(WEB + 'popup')},'w','popup,width=460,height=620')`); const popup = await findPage(WEB + 'popup'); await sleep(500);
  const types = [await typeOf(WEB + 'normal'), await typeOf(WEB + 'app'), await typeOf(WEB + 'popup')];
  ok('(대조) 보통 창 · 앱 창 · 작은 창을 만들었다', types.join() === 'normal,app,popup', types);

  await send('side-auto', {on: true});
  ok('보통 창에는 책갈피가 뜬다', await waitShown(normal, true)); await sleep(500);
  ok('앱처럼 연 창에는 뜨지 않는다', !(await shown(app))); ok('사이트의 작은 창에는 뜨지 않는다', !(await shown(popup)));
  ok('앱 창의 오른쪽 끝을 페이지가 그대로 받는다', await edgeFree(app)); ok('작은 창의 오른쪽 끝도 그대로 받는다', await edgeFree(popup));
  for (const page of [app, popup]) await page.cmd('Page.reload'); await sleep(1500);
  ok('새로 고쳐도 뜨지 않는다', !(await shown(app)) && !(await shown(popup)));
  await app.cmd('Emulation.setDeviceMetricsOverride', {width: 1000, height: 700, deviceScaleFactor: 1, mobile: false}); await sleep(4000);
  ok('창 크기를 바꿔도 뜨지 않는다', !(await shown(app))); await app.cmd('Emulation.clearDeviceMetricsOverride');

  // 탭이 다른 종류의 창으로 옮겨 가면 따라 바뀐다
  await C.send('Target.createTarget', {url: WEB + 'moving'}); const moving = await findPage(WEB + 'moving'); ok('(옮기기) 보통 창의 탭에는 뜬다', await waitShown(moving, true));
  await ext(`chrome.tabs.query({url:${JSON.stringify(WEB + 'moving')}}).then(([t])=>chrome.windows.create({tabId:t.id,type:'popup',width:700,height:600}))`);
  ok('(옮기기) 작은 창이 되면 사라진다', await typeOf(WEB + 'moving') === 'popup' && await waitShown(moving, false), await typeOf(WEB + 'moving'));

  // 보통 창에서는 하던 대로
  const [w, h] = await normal.eval(`[document.documentElement.clientWidth,innerHeight]`);
  await C.send('Target.activateTarget', {targetId: normal.targetId}); await sleep(300); await press(normal, w - 5, 8 + (h - 100) / 2 + 42);
  let panels = 0; for (let i = 0; i < 30 && !panels; i++) { panels = await ext(`chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}).then(c=>c.length)`); await sleep(150); }
  ok('보통 창에서 누르면 사이드바가 열린다', panels === 1, panels);

  // 캡처. 화면 없는 Chrome 은 창의 앞뒤를 옮기지 못하므로 ‘앞 창’ 만 정해 주고(질의 한 가지와 초점 알림), 창 · 찍기 · 그림은 진짜다.
  await C.send('Target.activateTarget', {targetId: normal.targetId});
  for (const page of [normal, app, popup]) await page.cmd('Emulation.setFocusEmulationEnabled', {enabled: true});
  const worker = async code => { const t = (await targets()).find(t => t.type === 'service_worker' && t.url.startsWith(ORIGIN)); const {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true});
    const r = await C.send('Runtime.evaluate', {expression: code, awaitPromise: true, returnByValue: true}, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const front = id => worker(`(async()=>{const real=globalThis.__query||=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>{if(!q.lastFocusedWindow)return real(q);const {lastFocusedWindow,...rest}=q;return (await real(rest)).filter(t=>t.windowId===${id});};chrome.windows.onFocusChanged.dispatch(${id});await new Promise(r=>setTimeout(r,300));})()`);
  const NAMES = {'208,24,24': '보통 창', '24,80,208': '앱 창', '24,160,80': '작은 창'};
  const shoot = async command => {
    const old = new Set((await targets()).map(t => t.targetId)); await ext(`chrome.storage.local.remove('lastCapture')`);
    await worker(`chrome.commands.onCommand.dispatch('${command}')`);
    let editor; for (let i = 0; i < 80 && !editor; i++) { await sleep(150); editor = (await targets()).find(t => t.url.startsWith(ORIGIN + '/capture.html#') && !old.has(t.targetId)); if (!editor && i > 20) { const said = await ext(`chrome.storage.local.get('lastCapture').then(r=>r.lastCapture?.text||'')`); if (said && !/편집기/.test(said)) return said; } }
    if (!editor) return '편집기가 열리지 않음';
    const id = editor.url.split('#')[1].split('&')[0]; await sleep(300);
    const color = await ext(`(async()=>{const s=await (await import('./lib/shots.js')).getShot('${id}'),b=await createImageBitmap(s.blob),c=new OffscreenCanvas(b.width,b.height),g=c.getContext('2d');g.drawImage(b,0,0);return [...g.getImageData(120,120,1,1).data].slice(0,3).join();})()`);
    await C.send('Target.closeTarget', {targetId: editor.targetId}); await C.send('Target.activateTarget', {targetId: normal.targetId}); await sleep(200); return NAMES[color] || color;
  };
  const ids = {normal: await windowOf(WEB + 'normal'), app: await windowOf(WEB + 'app'), popup: await windowOf(WEB + 'popup')};
  let got;
  await front(ids.normal); ok('(캡처) 보통 창이 앞이면 보통 창을 찍는다', (got = await shoot('capture-visible')) === '보통 창', got);
  await front(ids.app); ok('(캡처) 앱 창이 앞이면 앱 창을 찍는다', (got = await shoot('capture-visible')) === '앱 창', got);
  ok('(캡처) 스크롤 캡처도 앱 창을 찍는다', (got = await shoot('capture-full')) === '앱 창', got);
  const told = await app.eval(`document.getElementById('dais-toast')?.textContent||''`); ok('(캡처) 앱 창에는 없는 사이드바를 다시 열라고 하지 않는다', !/사이드바/.test(told), told);
  await front(ids.popup); ok('(캡처) 작은 창이 앞이면 작은 창을 찍는다', (got = await shoot('capture-visible')) === '작은 창', got);
  // 따로 띄운 도크에서 누르면 도크가 앞이다. 그 직전에 보던 창을 찍는다.
  const dock = await worker(`chrome.windows.create({url:chrome.runtime.getURL('dock.html'),type:'popup',width:437,height:76}).then(w=>w.id)`); await sleep(900);
  await front(ids.app); await front(dock); ok('(캡처) 앱 창을 보다가 도크에서 누르면 앱 창을 찍는다', (got = await shoot('capture-visible')) === '앱 창', got);
  await front(ids.normal); await front(dock); ok('(캡처) 보통 창을 보다가 도크에서 누르면 보통 창을 찍는다', (got = await shoot('capture-visible')) === '보통 창', got);
  await worker(`chrome.windows.remove(${dock})`); await worker(`void(globalThis.__query&&(chrome.tabs.query=globalThis.__query))`);
  for (const page of [normal, app, popup]) await page.cmd('Emulation.setFocusEmulationEnabled', {enabled: false});

  // 잠금은 모든 창에 그대로 있어야 한다
  ok('(잠금) PIN 을 만든다', (await send('pin-make', {pin: '246810'})).ok === true);
  ok('(잠금) 잠그기 전에는 어느 창도 가려져 있지 않다', !(await guarded(normal)) && !(await guarded(app)) && !(await guarded(popup)));
  await send('lock'); await sleep(900);
  ok('(잠금) 보통 창 · 앱 창 · 작은 창이 모두 잠긴다', await guarded(normal) && await guarded(app) && await guarded(popup), [await guarded(normal), await guarded(app), await guarded(popup)]);
  await app.eval(`window.hits=0`); await press(app, 30, 30); await press(app, 600, 5); ok('(잠금) 앱 창의 페이지는 누름을 받지 못한다', await app.eval(`window.hits`) === 0);
} catch (error) { failed++; console.log('FAIL 시험이 멈췄습니다: ' + error.stack); }
await C.stop(); server.close(); await sleep(300);
try { fs.rmSync(root, {recursive: true, force: true, maxRetries: 5}); } catch {}
console.log(failed ? `실패 ${failed}` : '모두 통과'); process.exit(failed ? 1 : 0);
