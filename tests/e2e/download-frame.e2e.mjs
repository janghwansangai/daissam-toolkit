// 다있쌤이 켜져 있으면 구글 드라이브에서 다운로드가 안 되던 것(사용자 보고, v0.46.5)을 실제 Chrome 에서 본다.
// 드라이브는 ‘다운로드’ 를 누르면 빈 틀(iframe)을 새로 만들고 곧바로 그 안의 <a download> 를 스크립트로 누른다(a.click()).
// 새 틀에 들어간 guard.js 는 서비스 워커의 답(몇 ms)이 오기 전까지 모든 클릭을 막았기 때문에 그 클릭이 취소됐다.
// 이 시험은 같은 방식을 이 컴퓨터 안의 시험 서버로 흉내 낸다(외부 사이트에 가지 않는다). 사용법은 cdp.mjs 맨 위를 보세요.
//   node tests/e2e/download-frame.e2e.mjs        · 고치기 전 코드와 비교: EXT_DIR=<옛 extension 폴더>
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Chrome, sleep, waitFile} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const PANEL = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm/panel.html';
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail))); if (!cond) failed++; };

// 새 틀을 만들고 같은 순간(같은 작업 안)에 그 안에서 스크립트로 누른다 — 드라이브가 하는 그대로.
const PAGE = `<!doctype html><meta charset=utf-8><title>다운로드 시험</title><body>
<button id=link style="display:block;width:300px;height:60px">틀 안의 링크</button>
<button id=form style="display:block;width:300px;height:60px">틀 안의 제출 단추</button>
<button id=submit style="display:block;width:300px;height:60px">틀 안의 requestSubmit</button>
<script>
function frame(){const f=document.createElement('iframe');f.style.display='none';document.body.appendChild(f);return f.contentDocument;}
document.getElementById('link').onclick=()=>{const d=frame();const a=d.createElement('a');a.href='/file?n=link';a.download='';d.body.appendChild(a);a.click();};
document.getElementById('form').onclick=()=>{const d=frame();d.body.innerHTML='<form action="/file" method="get"><input name=n value=form><button>보내기</button></form>';d.querySelector('button').click();};
document.getElementById('submit').onclick=()=>{const d=frame();d.body.innerHTML='<form action="/file" method="get"><input name=n value=submit></form>';d.querySelector('form').requestSubmit();};
</script>`;
// 페이지가 열리자마자(가드가 답을 받기 전) 본 틀에서 스크립트로 누르는 경우
const AUTO = `<!doctype html><meta charset=utf-8><title>자동 다운로드</title><body><a id=a href="/file?n=auto" download></a><script>document.getElementById('a').click();</script>`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/file') {
    const name = (url.searchParams.get('n') || 'x').replace(/[^a-z]/g, '');
    res.setHeader('content-type', 'text/plain');
    res.setHeader('content-disposition', `attachment; filename="${name}.txt"`);
    res.end('ok ' + name);
    return;
  }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(url.pathname === '/auto' ? AUTO : PAGE);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const base = os.tmpdir() + '/e2e-dlframe-' + Date.now();
const downloads = base + '/dl';
const chrome = new Chrome({ext: EXT, profile: base + '/p', port: 9531, downloads});
await chrome.start();
const send = (page, type, data = {}) => page.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`);
const got = name => fs.existsSync(downloads) && fs.readdirSync(downloads).some(f => f === name + '.txt');
const fetched = async (name, timeout = 6000) => { try { await waitFile(downloads, new RegExp('^' + name + '\\.txt$'), timeout); return true; } catch { return false; } };
// 사람이 누른 것과 같은 진짜 마우스 입력(isTrusted=true)
const press = async (page, selector) => {
  const at = await page.eval(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', {type, x: at.x, y: at.y, button: 'left', clickCount: 1});
};

try {
  const panel = await chrome.open(PANEL);
  await panel.waitFor(panel.visible('#gate-form'), 15000, '처음 화면');
  await send(panel, 'setup', {pin: '246810', name: '시험'});
  await send(panel, 'settings', {name: '시험', idleMinutes: 0, startLocked: false, lockOnAway: false, wheelZoom: true});

  const page = await chrome.open(origin + '/', {width: 800, height: 600});
  await page.waitFor(`document.readyState==='complete'`, 10000);
  await sleep(1200);   // 본 틀의 가드는 이미 ‘풀림’ 을 안다 — 막히던 것은 새로 생긴 틀이다
  await press(page, '#link');
  ok('누르자마자 만든 틀 안의 <a download>.click() 이 내려받아진다(드라이브 방식)', await fetched('link'));
  await press(page, '#form');
  ok('새 틀 안의 제출 단추를 스크립트로 눌러도 내려받아진다', await fetched('form'));
  await press(page, '#submit');
  ok('새 틀 안의 form.requestSubmit() 도 내려받아진다', await fetched('submit'));

  await chrome.open(origin + '/auto', {width: 800, height: 600});
  ok('페이지가 열리자마자 스크립트가 누른 다운로드 링크도 내려받아진다', await fetched('auto'));

  // 잠긴 것이 확인된 뒤에는 예전처럼 페이지 쪽 클릭을 모두 막는다
  await send(panel, 'lock');
  await page.waitFor(`document.querySelectorAll('[data-browser-sheriff-guard]').length===1`, 10000, '잠금 화면');
  fs.rmSync(downloads + '/link.txt', {force: true});
  await page.eval(`document.getElementById('link').click()`);
  await sleep(2500);
  ok('잠겨 있으면 페이지 스크립트의 클릭도 막혀 내려받지 않는다', !got('link'));
} finally {
  await chrome.stop();
  server.close();
}
console.log(failed ? `${failed} FAIL` : 'ALL PASS');
process.exit(failed ? 1 : 0);
