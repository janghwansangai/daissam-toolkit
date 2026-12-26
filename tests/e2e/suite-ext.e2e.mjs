// 다있쌤판서통합앱과 확장이 이어지는 자리(진짜 Chrome): 도크의 ⧉ → 막대, 그동안 책갈피는 쉰다, 막대의 단추 → 크롬의 일, 막대를 닫으면 돌아온다.
// 앱 대신 시험용 가짜 도우미를 이 시험 프로필 안에만 등록한다(user-data-dir/NativeMessagingHosts). 사용자의 Chrome · 앱은 건드리지 않는다.
// 사용: node tests/e2e/suite-ext.e2e.mjs [스크린샷 폴더]   (CHROME_BIN 으로 다른 Chrome 판)
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {Chrome, Page, sleep} from './cdp.mjs';
const EXT = fileURLToPath(new URL('../../extension', import.meta.url)), SHOTS = process.argv[2];
const ORIGIN = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm', PANEL = ORIGIN + '/panel.html', AWAY = PANEL + '?away=1', DOCK = ORIGIN + '/dock.html';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-suite-')), at = name => path.join(root, name), profile = at('profile');
let failed = 0; const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail).slice(0, 700))); if (!cond) failed++; };
// 가짜 도우미: mode 파일이 old 면 통합앱을 모르는 앱, on 파일이 있으면 막대가 떠 있다. press 파일에 적힌 단추를 듣는 통로로 보낸다.
fs.writeFileSync(at('host.js'), `
const fs=require('fs'),at=n=>${JSON.stringify(root + '/')}+n,read=n=>{try{return fs.readFileSync(at(n),'utf8')}catch{return ''}};
const send=o=>{const b=Buffer.from(JSON.stringify(o)),h=Buffer.alloc(4);h.writeUInt32LE(b.length);process.stdout.write(Buffer.concat([h,b]));};
const state=()=>({kind:'presenter',ok:true,running:true,presenting:false,focus:false,pins:0,through:0,camera:false,board:false,boardKey:'',snipTicket:read('ticket'),snipFile:'',...(read('mode')==='old'?{}:{suite:fs.existsSync(at('on'))})});
let watching=false,seen='';
const hear=m=>{fs.appendFileSync(at('log'),JSON.stringify(m)+'\\n');
  if(m.type==='suite-watch'){watching=true;seen=read('press');fs.writeFileSync(at('watch-'+process.pid),'');send({kind:'suite',watching:true});return;}
  if(m.type!=='presenter'){send({kind:'unknown',ok:false});return;}
  if(m.action==='suite'&&read('mode')!=='old')fs.writeFileSync(at('on'),'1');
  if(m.ticket)fs.writeFileSync(at('ticket'),m.ticket);
  send(state());};
setInterval(()=>{if(!watching)return;const now=read('press');if(now&&now!==seen){seen=now;send({kind:'suite',button:now.split(' ')[0]});}},40);
const end=()=>{try{fs.unlinkSync(at('watch-'+process.pid))}catch{}process.exit(0)};
let buf=Buffer.alloc(0);process.stdin.on('data',d=>{buf=Buffer.concat([buf,d]);while(buf.length>=4){const n=buf.readUInt32LE(0);if(buf.length<4+n)break;const m=JSON.parse(buf.subarray(4,4+n));buf=buf.subarray(4+n);hear(m);}});
process.stdin.on('end',end);process.on('SIGTERM',end);
`);
fs.writeFileSync(at('host.sh'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(at('host.js'))} "$@"\n`, {mode: 0o755});
fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), {recursive: true});
fs.writeFileSync(path.join(profile, 'NativeMessagingHosts', 'app.browsersheriff.presenter.json'), JSON.stringify({name: 'app.browsersheriff.presenter', description: 'e2e', path: at('host.sh'), type: 'stdio', allowed_origins: [ORIGIN + '/']}));
const log = () => fs.existsSync(at('log')) ? fs.readFileSync(at('log'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [], said = () => log().map(m => m.action || m.type);
const watchers = () => fs.readdirSync(root).filter(f => f.startsWith('watch-')).length;
let turn = 0; const press = async name => { fs.writeFileSync(at('press'), name + ' ' + ++turn); await sleep(150); };
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>시험</title><body style="height:1500px"><h1>수업</h1>'); }).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r)); const WEB = `http://127.0.0.1:${server.address().port}/`;
const C = new Chrome({ext: EXT, profile, port: Number(process.env.E2E_PORT) || 9861, downloads: at('dl'), args: ['--window-size=1200,800']});
try {
  await C.start();
  const all = async () => (await C.send('Target.getTargets')).targetInfos, count = async url => (await all()).filter(t => t.type === 'page' && t.url === url).length;
  const attach = async t => { const {sessionId} = await C.send('Target.attachToTarget', {targetId: t.targetId, flatten: true}); const page = new Page(C, sessionId, t.targetId); await page.cmd('Runtime.enable'); return page; };
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch {} await sleep(80); } return false; };
  const p = await C.open(PANEL, {width: 400, height: 900}); await p.waitFor(p.visible('#gate-guest')); await p.click('#gate-guest'); await p.waitFor(p.visible('#workspace'));
  await p.eval(`chrome.runtime.sendMessage({type:'side-auto',on:true})`);      // 책갈피는 자동 숨김을 켠 사람에게만 나온다
  const {targetId} = await C.send('Target.createTarget', {url: WEB}), web = await attach({targetId}); await C.send('Target.activateTarget', {targetId});
  const tab = () => web.eval(`(()=>{const h=document.querySelector('[data-dais-sidetab]');return !!h&&getComputedStyle(h).display!=='none'})()`), notice = () => p.eval(`document.body.innerText`);
  ok('(준비) 책갈피가 페이지에 떠 있다', await until(tab)); ok('(준비) 앱에 물었더니 막대가 없다 → 듣는 통로를 열지 않는다', said().includes('state') && watchers() === 0, said());
  if (SHOTS) { fs.mkdirSync(SHOTS, {recursive: true}); await p.shot(path.join(SHOTS, 'panel.png')); }
  ok('⧉ 의 설명이 통합앱을 가리킨다', /다있쌤판서통합앱/.test(await p.eval(`document.getElementById('dock-pop').dataset.tip`)));

  fs.writeFileSync(at('mode'), 'old'); await p.click('#dock-pop');
  ok('옛 앱이면 지금까지의 작은 도크 창이 열린다', await until(async () => await count(DOCK) === 1)); ok('옛 앱에게 모르는 명령을 보내지 않는다', !said().includes('suite'), said());
  const dock = (await all()).find(t => t.url === DOCK); if (SHOTS) await (await attach(dock)).shot(path.join(SHOTS, 'dock.png')); await C.send('Target.closeTarget', {targetId: dock.targetId}); fs.unlinkSync(at('mode'));

  await p.click('#dock-pop');
  ok('앱이 있으면 막대를 띄우라고 한다', await until(() => said().includes('suite')), said()); ok('작은 도크 창은 열지 않는다', await count(DOCK) === 0);
  ok('듣는 통로가 하나 열린다', await until(() => watchers() === 1), watchers()); ok('페이지의 책갈피가 숨는다', await until(async () => !await tab()));
  ok('무엇이 떴는지 알려 준다', await until(async () => /다있쌤판서통합앱을 모니터 끝에 띄웠습니다/.test(await notice())));
  await web.eval(`location.href=${JSON.stringify(WEB + 'next')}`); await until(() => web.eval(`location.pathname==='/next'&&document.readyState==='complete'`)); await sleep(700);
  ok('다른 페이지로 옮겨도 책갈피는 쉰다', !await tab());

  const lines=said().length;for(const name of ['settings','full','lock'])await press(name);await sleep(400);
  ok('막대에 없는 단추 이름은 듣지 않는다',said().length===lines&&await count(AWAY)===0,said());
  await press('area'); ok('막대의 선택 영역 캡처 → 앱이 고르기를 시작한다', await until(() => said().includes('snip-save')), said());

  fs.unlinkSync(at('on')); await press('closed');
  ok('막대를 닫으면 통로를 놓는다', await until(() => watchers() === 0), watchers()); await C.send('Target.activateTarget', {targetId}); ok('책갈피가 돌아온다', await until(tab));
  await p.click('#dock-pop'); ok('다시 띄우면 다시 듣는다', await until(() => watchers() === 1), watchers());
  const pid = fs.readdirSync(root).find(f => f.startsWith('watch-')).slice(6); process.kill(Number(pid), 'SIGKILL'); fs.unlinkSync(at('watch-' + pid));
  ok('도우미가 갑자기 죽으면 책갈피가 돌아온다', await until(tab)); await p.eval(`chrome.runtime.sendMessage({type:'presenter-command',action:'state'})`);
  ok('앱과 다시 말하면 이어진다', await until(() => watchers() === 1) && await until(async () => !await tab()), watchers());
} catch (error) { ok('시험이 끝까지 간다', false, String(error?.stack || error)); }
finally { await C.stop(); server.close(); }
await until0(); console.log(`DONE ${failed} 실패`); process.exit(failed ? 1 : 0);
async function until0() { for (let i = 0; i < 40 && watchers(); i++) await sleep(100); ok('Chrome 이 끝나면 도우미도 끝난다', watchers() === 0, watchers()); }
