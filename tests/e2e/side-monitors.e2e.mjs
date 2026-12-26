// 모니터가 여러 대일 때의 사이드바 · 도크 창 · 캡처. 새 Chrome(headless=new)은 --screen-info 로 모니터를 흉내 낸다(127 · 150 · 156 실측).
// 127 은 그 스위치를 모르고 컴퓨터에 꽂힌 진짜 모니터를 쓴다 — 두 대면 ‘두 대’ 두 묶음이 진짜 모니터에서 돌고, 나머지는 건너뛴다.
// 150 은 화면 없이는 사이드바를 너비 0 으로 두고 가려진 창을 찍지 못한다(옛 확장 · dock-windows 시험도 같다). 156 과 127 로 본다.
// 창을 만들고 옮기고 거절하는 것, 사이드바가 닫히고 열리는 것, 찍힌 그림은 모두 진짜다. 사용자의 화면은 건드리지 않는다.
// 사용: node tests/e2e/side-monitors.e2e.mjs [스크린샷 폴더]   (CHROME_BIN 으로 다른 Chrome 판 · EXT_DIR 로 다른 확장)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {Chrome, Page, sleep} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url)), SHOTS = process.argv[2];
const ORIGIN = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm', PANEL = ORIGIN + '/panel.html', AWAY = PANEL + '?away=1', DOCK = ORIGIN + '/dock.html';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-sidemon-'));
let failed = 0;
const COLORS = {left: '#d01818', right: '#1850d0', page: '#ffffff'};
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>${q.url.slice(1)}</title><body style="margin:0;height:2600px;background:${COLORS[q.url.slice(1)] || '#ffffff'}">`); });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const PORT = server.address().port, WEB = `http://127.0.0.1:${PORT}/`, PLAIN = `http://school.test:${PORT}/`;
const BASE = Number(process.env.E2E_PORT) || 9740;

const reports = {};
async function world(tag, port, screens, run) {
  if (process.env.ONLY && process.env.ONLY !== tag) return;
  const lines = reports[tag] = [], ok = (name, cond, detail = '') => { lines.push((cond ? 'PASS ' : 'FAIL ') + `[${tag}] ` + name + (cond ? '' : '  ← ' + JSON.stringify(detail).slice(0, 900))); if (!cond) failed++; };
  const C = new Chrome({ext: EXT, profile: path.join(root, 'p' + port), port, downloads: path.join(root, 'd' + port), args: ['--window-size=1100,760', '--window-position=60,40', '--host-resolver-rules=MAP school.test 127.0.0.1', ...(screens ? [`--screen-info=${screens}`] : [])]});
  try {
    await C.start();
    const targets = async () => (await C.send('Target.getTargets')).targetInfos;
    const attach = async t => { const {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true}); const page = new Page(C, sessionId, t.targetId), plain = page.cmd.bind(page);
      // 가려진 창은 누름에 답하지 않아 시험이 끝없이 기다린다. 보이는 것으로 치게 하고, 그래도 답이 없으면 12초에 그만둔다.
      page.cmd = (method, params) => { let timer; return Promise.race([plain(method, params), new Promise((_, no) => { timer = setTimeout(() => no(new Error(method + ' 에 답이 없다: ' + t.url)), 12000); })]).finally(() => clearTimeout(timer)); };
      await page.cmd('Runtime.enable'); await page.cmd('Emulation.setFocusEmulationEnabled', {enabled: true}).catch(() => {}); return page; };
    const find = async (test, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const t = (await targets()).find(t => ['page', 'other', 'tab'].includes(t.type) && t.type !== 'tab' && test(t)); if (t) return attach(t); await sleep(120); } return null; };
    const p = await C.open(PANEL, {width: 400, height: 900});       // 시험이 확장에 말을 거는 탭
    await p.waitFor(p.visible('#gate-guest'), 15000, '처음 화면'); await p.click('#gate-guest'); await p.waitFor(p.visible('#workspace'), 15000, '작업 화면');
    const web = await (async () => { await C.send('Target.createTarget', {url: WEB + 'page', newWindow: true}); return find(t => t.url === WEB + 'page'); })();
    await sleep(400);
    const h = {
      C, ok, p, web, targets, lines: text => lines.push('     [' + tag + '] ' + text), find, attach,
      ext: code => p.eval(code), send: (type, data = {}) => p.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`),
      room: page => page.eval(`({left:screen.availLeft,top:screen.availTop,width:screen.availWidth,height:screen.availHeight,many:screen.isExtended,dpr:devicePixelRatio})`),
      bounds: page => page.eval(`chrome.windows.getCurrent().then(w=>({id:w.id,left:w.left,top:w.top,width:w.width,height:w.height,type:w.type,inner:[innerWidth,innerHeight]}))`),
      panels: () => p.eval(`chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}).then(c=>c.length)`),
      until: async (fn, ms = 6000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch {} await sleep(100); } return false; },
      mouse: (page, type, x, y) => page.cmd('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1}),
      // 진짜 누름(페이지 안에서 isTrusted). 단추 자리는 페이지에서 잰다.
      press: async (page, selector) => { const at = await page.eval(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return r.width?[r.left+r.width/2,r.top+r.height/2]:null})()`); if (!at) return false; await h.mouse(page, 'mouseMoved', ...at); await h.mouse(page, 'mousePressed', ...at); await h.mouse(page, 'mouseReleased', ...at); return true; },
      tab: page => page.eval(`(()=>{const h=document.querySelector('[data-dais-sidetab]');if(!h)return null;const r=h.getBoundingClientRect();return getComputedStyle(h).display==='none'?null:{top:r.top,mid:r.top+r.height/2,vw:document.documentElement.clientWidth,vh:innerHeight,btn:Number(h.getAttribute('data-btn'))};})()`),
      openSide: async () => { await C.send('Target.activateTarget', {targetId: web.targetId}); const b = await h.until(() => h.tab(web)); await h.mouse(web, 'mouseMoved', b.vw - 5, b.mid); await sleep(250); await h.mouse(web, 'mousePressed', b.vw - 5, b.mid); await h.mouse(web, 'mouseReleased', b.vw - 5, b.mid);
        if (!await h.until(async () => await h.panels() === 1)) return null; const side = await find(t => t.url === PANEL && t.targetId !== p.targetId); await side.waitFor(side.visible('#workspace')); return await h.until(() => side.eval('innerWidth>200')) ? side : 0; },
      // 책갈피 세로 도크의 n 번째 단추(가운뎃줄 seps 개를 지난 뒤)
      worker: async code => { const t = (await targets()).find(t => t.type === 'service_worker' && t.url.startsWith(ORIGIN)), {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true}), r = await C.send('Runtime.evaluate', {expression: code, awaitPromise: true, returnByValue: true}, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
      // 어느 창이 앞인지 정해 준 채로 한 가지 일을 시킨다(서비스 워커의 질의 한 가지만 바꾼다).
      fronted: async (url, run) => { await h.worker(`(async()=>{const real=globalThis.__query||=chrome.tabs.query.bind(chrome.tabs),t=(await real({})).find(t=>t.url===${JSON.stringify(url)});chrome.tabs.query=async q=>{if(!q.lastFocusedWindow)return real(q);const {lastFocusedWindow,...rest}=q;return (await real(rest)).filter(x=>x.windowId===t.windowId);};})()`);
        try { return await run(); } finally { await h.worker(`void(chrome.tabs.query=globalThis.__query)`); } },
      pressDock: async (page, n, seps) => { const b = await h.until(() => h.tab(page)); await h.mouse(page, 'mouseMoved', 200, 300); await sleep(400); await h.mouse(page, 'mouseMoved', b.vw - 5, b.mid); await sleep(350); const {btn} = await h.tab(page), y = b.top + 88 + btn * n + 9 * seps + btn / 2;
        await h.mouse(page, 'mouseMoved', b.vw - 22, y); await sleep(180); await h.mouse(page, 'mousePressed', b.vw - 22, y); await h.mouse(page, 'mouseReleased', b.vw - 22, y); }
    };
    await run(h);
  } catch (error) { failed++; lines.push(`FAIL [${tag}] 시험이 멈췄습니다: ` + error.stack); }
  await C.stop().catch(() => {}); console.log(lines.join('\n')); delete reports[tag];
}
// 닫히는 창에 window.close() 를 시키면 답이 오지 않는다. 브라우저 쪽에서 닫는다.
const close = page => page && page.chrome.send('Target.closeTarget', {targetId: page.targetId}).catch(() => {});
// 모니터의 색 프로필에 따라 1~2 만큼 어긋난다(진짜 모니터).
const close3 = (a, b) => [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 4);
const inside = (box, room) => box.left >= room.left - 1 && box.top >= room.top - 1 && box.left + box.width <= room.left + room.width + 1 && box.top + box.height <= room.top + room.height + 1;
const asked = {width: 1512, height: 982};      // 흉내 낸 주 모니터
const apart = (a, b) => a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top;

const pretended = async h => { const now = await h.room(h.web), yes = now.width === asked.width && now.height === asked.height; if (!yes) h.lines('SKIP 이 Chrome 은 모니터를 흉내 내지 못한다'); return yes; };
// ── 두 대(사용자의 맥과 같은 놓임: 주 모니터 2배 · 왼쪽 모니터) ──
const TWO = '{0,0 3024x1964 devicePixelRatio=2}{-1280,0 1280x800}';
const two = world('두 대', BASE, TWO, async h => {
  const {ok, p, web, find, until, press, bounds, room, panels, send, ext, C} = h;
  await send('side-auto', {on: true}); await send('side-spot'); await ext(`chrome.storage.local.set({sideTabSpot:.05})`); await web.cmd('Page.reload'); await sleep(900);
  ok('(대조) 모니터가 두 대다', (await room(web)).many === true, await room(web));
  const MAIN = await room(web); let LEFT;
  let side = await h.openSide(); if (side === 0) return h.lines('SKIP 이 Chrome 은 화면 없이 사이드바를 그리지 않는다(150: 너비 0)'); ok('붙어 있는 사이드바가 열린다', !!side);
  ok('사이드바 머리에 ‘다른 모니터’ 단추가 있고 ‘브라우저에 붙이기’ 는 없다', await side.eval(side.visible('#side-away')) && !await side.eval(side.visible('#side-back')));
  ok('머리줄이 한 줄이고 옆으로 넘치지 않는다', await side.eval(`(()=>{const h=document.querySelector('header');const b=document.getElementById('side-away'),tall=h.offsetHeight;b.hidden=true;const before=h.offsetHeight;b.hidden=false;return h.scrollWidth<=h.clientWidth&&tall===before&&document.documentElement.scrollWidth<=innerWidth})()`), await side.eval(`[innerWidth,document.querySelector('header').scrollWidth,document.querySelector('header').offsetHeight]`));
  if (SHOTS) await side.shot(path.join(SHOTS, 'docked.png'));
  await press(side, '#side-away');
  let away = await find(t => t.url === AWAY); ok('누르면 사이드바가 창으로 뜬다', !!away); await away.waitFor(away.visible('#workspace'));
  ok('붙어 있던 사이드바는 닫힌다', await until(async () => await panels() === 0), await panels());
  await until(async () => apart(await room(away), MAIN)); LEFT = await room(away); ok('다른 모니터로 갔다', apart(LEFT, MAIN), {LEFT, MAIN});
  const standing = async where => until(async () => { const b = await bounds(away); return inside(b, where) && Math.abs(b.left + b.width - where.left - where.width) <= 1 && Math.abs(b.height - where.height) <= 1; });
  ok('왼쪽 모니터의 오른쪽 끝에 위아래로 가득 선다', await standing(LEFT), await bounds(away));
  ok('창에는 ‘다른 모니터’ 와 ‘브라우저에 붙이기’ 가 있고 자동 숨김은 없다', await away.eval(away.visible('#side-away')) && await away.eval(away.visible('#side-back')) && !await away.eval(away.visible('header .auto-hide')));
  if (SHOTS) await away.shot(path.join(SHOTS, 'away.png'));
  await sleep(3500); ok('자동 숨김을 켜 두어도 창은 저절로 닫히지 않는다', !!(await find(t => t.url === AWAY, 300)));
  // 창에서 하는 일은 브라우저 창에 한다
  const mark = await away.eval(`(async()=>{document.querySelector('[data-page=vault]').click();document.getElementById('bookmark-current').click();for(let i=0;i<40;i++){const t=document.getElementById('notice').textContent;if(t)return t;await new Promise(r=>setTimeout(r,100));}return ''})()`);
  ok('지금 페이지 저장은 브라우저 창의 페이지를 저장한다', /page/.test(mark), mark);
  const opened = await away.eval(`chrome.tabs.create({url:${JSON.stringify(WEB + 'from-away')}}).then(async t=>(await chrome.windows.get(t.windowId)).type)`); ok('링크는 브라우저 창에 열린다', opened === 'normal', opened);
  { const t = await find(t => t.url === WEB + 'from-away'); await C.send('Target.closeTarget', {targetId: t.targetId}); }
  // 띄운 창이 앞일 때의 ‘이 탭 녹화’. 화면 없는 Chrome 은 창의 앞뒤를 바꾸지 못하므로 ‘앞 창’ 만 정해 준다.
  const said = await h.fronted(AWAY, () => away.eval(`chrome.runtime.sendMessage({type:'record-check',mode:'tab'})`)); ok('띄운 창에서 ‘이 탭’ 녹화를 눌러도 브라우저 창의 탭을 찾는다', said?.ok === true && said.data?.ok === true, said);
  await press(away, '#side-away'); ok('한 번 더 누르면 주 모니터로 온다', await standing(MAIN), await bounds(away));
  await press(away, '#side-away'); ok('또 누르면 다시 왼쪽 모니터로 간다', await standing(LEFT), await bounds(away));
  await away.eval(`(()=>{document.querySelector('[data-page=notes]').click();const n=document.getElementById('note');n.focus();n.value='모니터를 옮기기 바로 전에 쓴 글';n.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await press(away, '#side-back');
  ok('‘브라우저에 붙이기’ 는 창을 닫고 사이드바를 다시 연다', await until(async () => await panels() === 1 && !(await h.targets()).some(t => t.url === AWAY)), [await panels(), (await h.targets()).map(t => t.url)]);
  const all = await ext(`chrome.storage.local.get(null).then(v=>JSON.stringify(v))`); ok('누르기 바로 전에 쓴 메모가 남아 있다', all.includes('모니터를 옮기기 바로 전에 쓴 글'));
  side = await find(t => t.url === PANEL && t.targetId !== p.targetId); await close(side); await until(async () => await panels() === 0); await sleep(600);

  // 페이지의 책갈피 도크
  await C.send('Target.activateTarget', {targetId: web.targetId});
  await h.pressDock(web, 10, 2); away = await find(t => t.url === AWAY); ok('책갈피 도크의 ‘다른 모니터’ 도 사이드바를 왼쪽 모니터에 띄운다', !!away && await standing(LEFT), away && await bounds(away));
  await h.pressDock(web, 10, 2); await sleep(900); ok('이미 떠 있으면 하나 더 만들지 않는다', (await h.targets()).filter(t => t.url === AWAY).length === 1);
  await close(away); await sleep(500);
  await C.send('Target.createTarget', {url: PLAIN + 'plain'}); const plain = await find(t => t.url === PLAIN + 'plain'); await sleep(900);
  ok('(대조) http 페이지는 모니터 수를 모른다', await plain.eval(`typeof screen.isExtended`) === 'undefined');
  await h.pressDock(plain, 10, 2); away = await find(t => t.url === AWAY); ok('http 페이지에서도 된다', !!away && await standing(LEFT));
  await close(away); await C.send('Target.closeTarget', {targetId: plain.targetId}); await sleep(400);

});
// ── 두 대: 도크 창과 캡처 ──
const pair = world('두 대 · 도크', BASE + 3, TWO, async h => {
  const {ok, p, web, find, until, press, bounds, room, send, ext, C, lines, worker} = h;
  await send('side-auto', {on: true}); await ext(`chrome.storage.local.set({sideTabSpot:.05})`); await web.cmd('Page.reload'); await sleep(900);
  await C.send('Target.activateTarget', {targetId: web.targetId}); await h.pressDock(web, 9, 2);
  let dock = await find(t => t.url === DOCK); await until(async () => (await bounds(dock)).inner[0] >= 468); await sleep(400);
  const MAIN = await room(dock), first = await bounds(dock); ok('도크 창에 ‘다른 모니터로’ 가 있고 단추 줄이 잘리지 않는다', await dock.eval(dock.visible('#d-away')) && await dock.eval(`(()=>{const b=document.querySelector('.bar');return b.scrollWidth<=b.clientWidth&&[...document.querySelectorAll('.btn')].every(e=>e.getBoundingClientRect().right<=innerWidth)})()`), first);
  await press(dock, '#d-away'); await until(async () => apart(await room(dock), MAIN)); const LEFT = await room(dock); ok('누르면 도크가 왼쪽 모니터로 간다', apart(LEFT, MAIN) && await until(async () => inside(await bounds(dock), LEFT)), await bounds(dock)); await sleep(700);
  const moved = await bounds(dock), part = (b, r) => (b.left - r.left) / (r.width - b.width); ok('놓여 있던 자리(가로 비율 · 위쪽)와 크기를 지킨다', Math.abs(part(moved, LEFT) - part(first, MAIN)) < .03 && moved.top - LEFT.top <= first.top - MAIN.top + 2 && moved.width === first.width && moved.height === first.height, {first, moved});
  const spot = await ext(`chrome.storage.local.get('dockSpot').then(v=>v.dockSpot)`); ok('옮긴 자리를 기억한다', spot?.left === moved.left && spot?.top === moved.top, {spot, moved});
  await close(dock); await sleep(400); await h.pressDock(web, 9, 2); dock = await find(t => t.url === DOCK); ok('다음에도 그 모니터에 열린다', await until(async () => inside(await bounds(dock), LEFT)), await bounds(dock));
  await press(dock, '#d-away'); ok('다시 누르면 주 모니터로 돌아온다', await until(async () => inside(await bounds(dock), MAIN)), await bounds(dock)); await close(dock); await sleep(300);
  // 뺀 모니터에 기억해 둔 자리
  await ext(`chrome.storage.local.set({dockSpot:{left:4200,top:300}})`); await h.pressDock(web, 9, 2); dock = await find(t => t.url === DOCK, 4000); ok('기억한 자리의 모니터를 뺐어도 책갈피에서 도크가 열린다', !!dock && await until(async () => inside(await bounds(dock), MAIN)), dock && await bounds(dock)); await close(dock); await sleep(400);
  await ext(`chrome.storage.local.set({dockSpot:{left:4200,top:300}})`); await p.eval(`document.getElementById('dock-pop').click()`); dock = await find(t => t.url === DOCK, 4000); ok('사이드바의 ‘도크 따로 띄우기’ 도 열린다', !!dock && await until(async () => inside(await bounds(dock), MAIN)), dock && await bounds(dock)); await close(dock); await sleep(400);

  // 캡처: 배율이 다른 두 모니터에 브라우저 창을 하나씩
  await C.send('Target.closeTarget', {targetId: web.targetId}).catch(() => {});
  const pages = {};
  for (const [name, left] of [['left', LEFT.left + 80], ['right', MAIN.left + 100]]) { await ext(`chrome.windows.create({url:${JSON.stringify(WEB + name)},left:${left},top:${(name === 'left' ? LEFT : MAIN).top + 60},width:900,height:640}).then(w=>chrome.windows.update(w.id,{left:${left},top:${(name === 'left' ? LEFT : MAIN).top + 60},width:900,height:640})).then(w=>w.id)`); pages[name] = await find(t => t.url === WEB + name); await sleep(500); }
  const seen = {left: await room(pages.left), right: await room(pages.right)}; ok('(대조) 두 창이 서로 다른 모니터에 있다', apart(seen.left, seen.right), seen); lines(`배율: 왼쪽 ${seen.left.dpr} · 주 ${seen.right.dpr}`);
  for (const name of ['left', 'right']) await pages[name].cmd('Emulation.setFocusEmulationEnabled', {enabled: true});
  for (const name of ['left', 'right', 'left']) for (const mode of ['visible', 'full']) {
    // 화면 없는 Chrome 은 창의 앞뒤를 바꾸지 못하므로 ‘앞 창’ 만 정해 준다. 찍는 길과 그림은 진짜다.
    await worker(`(async()=>{const real=globalThis.__query||=chrome.tabs.query.bind(chrome.tabs),[t]=await real({url:${JSON.stringify(WEB + name)}});chrome.tabs.query=async q=>{if(!q.lastFocusedWindow)return real(q);const {lastFocusedWindow,...rest}=q;return (await real(rest)).filter(x=>x.windowId===t.windowId);};})()`);
    const old = new Set((await h.targets()).map(t => t.targetId)); await worker(`chrome.commands.onCommand.dispatch('capture-${mode}')`);
    const editor = await until(async () => (await h.targets()).find(t => t.url.startsWith(ORIGIN + '/capture.html#') && !old.has(t.targetId)), 15000); if (!editor) { ok(`(캡처) ${name} ${mode}`, false, [await ext(`chrome.storage.local.get('lastCapture')`), (await h.targets()).map(t => t.type + ' ' + t.url.slice(0, 70))]); return; }
    const id = editor.url.split('#')[1].split('&')[0]; await sleep(300);
    const got = await ext(`(async()=>{const s=await (await import('./lib/shots.js')).getShot('${id}'),b=await createImageBitmap(s.blob),c=new OffscreenCanvas(b.width,b.height),g=c.getContext('2d');g.drawImage(b,0,0);const at=(x,y)=>'#'+[...g.getImageData(x,y,1,1).data].slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('');return {w:b.width,h:b.height,c:[at(5,5),at(b.width>>1,b.height>>1),at(b.width-40,b.height-5)]}})()`);
    const want = await pages[name].eval(`({w:innerWidth,h:${mode === 'full' ? 'document.documentElement.scrollHeight' : 'innerHeight'},d:devicePixelRatio})`);
    ok(`(캡처) ${name === 'left' ? '왼쪽' : '주'} 모니터의 창 · ${mode === 'full' ? '스크롤' : '보이는 화면'}: 그 창을 그 배율로 찍는다`, got.c.every(c => close3(c, COLORS[name])) && Math.abs(got.w - want.w * want.d) <= 40 * want.d && Math.abs(got.h - want.h * want.d) <= 4 * want.d, {got, want});
    await C.send('Target.closeTarget', {targetId: editor.targetId}); await sleep(200);
  }
  await worker(`void(globalThis.__query&&(chrome.tabs.query=globalThis.__query))`);
});
// ── 세 대: 돌아가며 모두 들른다 ──
const three = world('세 대', BASE + 1, '{0,0 1512x982}{-1280,0 1280x800}{1512,0 1366x768}', async h => {
  if (!await pretended(h)) return;
  const {ok, find, until, press, room, ext} = h;
  await h.send('other-monitor', {room: await room(h.web)}); const away = await find(t => t.url === AWAY); await away.waitFor(away.visible('#workspace')); await sleep(500);
  const went = [(await room(away)).left]; for (let i = 0; i < 5; i++) { const was = went.at(-1); await press(away, '#side-away'); await until(async () => (await room(away)).left !== was, 4000); await sleep(400); went.push((await room(away)).left); }
  ok('세 모니터를 차례로 모두 들르고 같은 차례로 다시 돈다', new Set(went.slice(0, 3)).size === 3 && went.slice(3).join() === went.slice(0, 3).join(), went);
  // 잠그면 창도 잠기고, 잠긴 동안 옮기기 단추는 없다
  await h.send('pin-make', {pin: '246810'}); await h.send('lock'); await sleep(700);
  ok('잠그면 띄운 창도 잠기고 ‘다른 모니터’ 단추가 사라진다', !await away.eval(away.visible('#workspace')) && !await away.eval(away.visible('#side-away')));
  ok('잠긴 동안에는 새 창도 만들 수 없다', (await h.send('other-monitor', {room: await room(h.web)})).ok === false && (await h.send('side-dock', {action: 'away'})).ok === false); void ext;
});
// ── 한 대: 단추가 없고, 뺀 모니터의 도크 자리가 남아 있어도 열린다 ──
const one = world('한 대', BASE + 2, '{0,0 1512x982}', async h => {
  if (!await pretended(h)) return;
  const {ok, p, web, find, until, bounds, room, send, ext} = h;
  await send('side-auto', {on: true}); await ext(`chrome.storage.local.set({sideTabSpot:.05,dockSpot:{left:-900,top:200}})`); await web.cmd('Page.reload'); await sleep(900);
  ok('사이드바에 ‘다른 모니터’ 단추가 없다', !await p.eval(p.visible('#side-away')) && !await p.eval(p.visible('#side-back')));
  const no = await send('other-monitor', {room: {left: 0, top: 0, width: 1512, height: 982}}); ok('억지로 불러도 까닭을 알리고 창을 남기지 않는다', no.ok === false && /다른 모니터를 찾지 못했습니다/.test(no.error) && !(await h.targets()).some(t => t.url === AWAY), no);
  await h.pressDock(web, 9, 2); const dock = await find(t => t.url === DOCK, 4000); ok('빼 버린 모니터에 기억된 도크도 지금 화면에 열린다', !!dock && await until(async () => inside(await bounds(dock), {left: 0, top: 0, ...asked})), dock && await bounds(dock));
  ok('도크 창에도 단추가 없고 크기는 예전 그대로다', !await dock.eval(dock.visible('#d-away')) && (await bounds(dock)).width === 437, await bounds(dock)); await close(dock); await sleep(400);
  await h.pressDock(web, 10, 2); ok('책갈피 도크의 그 자리는 예전처럼 설정이다', await until(async () => await h.panels() === 1), await h.panels()); void room;
});
const limit = setTimeout(() => { for (const lines of Object.values(reports)) console.log(lines.join('\n')); console.log('FAIL 시간 초과'); process.exit(1); }, 90000);
await Promise.all([two, pair, three, one]); clearTimeout(limit); server.close(); await sleep(200);
try { fs.rmSync(root, {recursive: true, force: true, maxRetries: 5}); } catch {}
console.log(failed ? `실패 ${failed}` : '모두 통과'); process.exit(failed ? 1 : 0);
