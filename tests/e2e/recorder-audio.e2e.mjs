// 녹음기의 ‘시스템 소리’ 음질을 실제 Chrome 에서 잰다(v0.47.1 사용자 보고: 유튜브를 시스템 소리로 녹음하면 듣기 어려움).
// 탭 하나가 알려진 신호를 틀고, 사이드바 녹음기(panel.html)와 별도 창 녹음기(recorder.html)가 실제 단추로
// 그 탭 소리를 받아 녹음한다. 녹음 파일을 풀어 원본과 비교한다.
//   신호(48k 스테레오): 왼쪽 440Hz + 3000Hz, 오른쪽 660Hz + 5000Hz(각 0.2, 음악의 지속음처럼 꾸준함),
//   4~6초에 양쪽 1kHz 0.45 짧은 켜짐/꺼짐(말소리처럼). 처리가 켜져 있으면 지속음이 0.03 으로 깎이고 모노가 되고
//   짧은 소리는 0.49 로 커져 잘린다(159 실측). 고친 뒤에는 원본 그대로여야 한다.
// 공유 고르기는 --auto-select-tab-capture-source-by-title 로 신호 탭을 고르고, --disable-audio-output 으로
// 스피커에는 아무 소리도 내지 않는다(--mute-audio 는 캡처까지 조용하게 만든다 — 159 확인). 창 없이 돈다.
//   node tests/e2e/recorder-audio.e2e.mjs        · 다른 Chrome: CHROME_BIN=<경로> · 다른 확장 폴더: EXT_DIR=<경로>
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CHROME, sleep, Page} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const ID = 'ehgodopakibamgeopmelemjmjdjhbdgm';
const PANEL = `chrome-extension://${ID}/panel.html`, POPUP = `chrome-extension://${ID}/recorder.html`;
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail))); if (!cond) failed++; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-recaudio-'));

const RATE = 48000, SEC = 10, N = RATE * SEC;
const wav = Buffer.alloc(44 + N * 4);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 4, 4); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  const t = i / RATE;
  let L = 0.2 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * 3000 * t);
  let R = 0.2 * Math.sin(2 * Math.PI * 660 * t) + 0.2 * Math.sin(2 * Math.PI * 5000 * t);
  if (t >= 4 && t < 6 && Math.floor(t * 4) % 2 === 0) { const b = 0.45 * Math.sin(2 * Math.PI * 1000 * t); L += b; R += b; }
  wav.writeInt16LE(Math.round(L * 32767), 44 + i * 4); wav.writeInt16LE(Math.round(R * 32767), 46 + i * 4);
}
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/signal.wav')) { res.setHeader('content-type', 'audio/wav'); return res.end(wav); }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end('<!doctype html><meta charset=utf-8><title>rec-signal</title><audio id=a src="/signal.wav" preload=auto></audio>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

function connect(url) {
  const ws = new WebSocket(url); let n = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; pending.set(id, {res, rej}); ws.send(JSON.stringify({id, method, params, sessionId})); });
  return {ws, send, ready: new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; })};
}
const BIN = process.env.CHROME_BIN || CHROME;
const proc = spawn(BIN, [`--user-data-dir=${root}/p`, '--remote-debugging-port=9673', '--headless=new',
  '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain',
  '--disable-audio-output', '--auto-select-tab-capture-source-by-title=rec-signal', '--autoplay-policy=no-user-gesture-required', 'about:blank'], {stdio: 'ignore'});
process.on('exit', () => { try { proc.kill('SIGKILL'); } catch {} });
let version;
for (let i = 0; i < 150 && !version; i++) { try { version = await (await fetch('http://127.0.0.1:9673/json/version')).json(); } catch { await sleep(200); } }
if (!version) throw new Error('Chrome 이 열리지 않았습니다');
const c = connect(version.webSocketDebuggerUrl); await c.ready;
{
  const r = await c.send('Extensions.loadUnpacked', {path: EXT});
  if (r.id !== ID) throw new Error('확장을 올리지 못했습니다: ' + JSON.stringify(r));
  let loaded = false;
  for (let i = 0; i < 50 && !loaded; i++) { loaded = (await c.send('Target.getTargets')).targetInfos.some(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${ID}/`)); if (!loaded) await sleep(200); }
  await sleep(1000);
}
const open = async url => { const {targetId} = await c.send('Target.createTarget', {url}); const {sessionId} = await c.send('Target.attachToTarget', {targetId, flatten: true}); const p = new Page(c, sessionId, targetId); await p.cmd('Runtime.enable'); return Object.assign(p, {targetId}); };

// 녹음 파일(blob: 주소)을 그 페이지 안에서 풀어 0.5초 창마다 성분 세기를 잰다(Goertzel → 사인 진폭).
const MEASURE = `async src => {
  const buf = await new AudioContext().decodeAudioData(await (await fetch(src)).arrayBuffer());
  const rate = buf.sampleRate, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const amp = (x, from, len, f) => { let s1 = 0, s2 = 0; const k = 2 * Math.cos(2 * Math.PI * f / rate); for (let i = from; i < from + len; i++) { const s = x[i] + k * s1 - s2; s2 = s1; s1 = s; } return 2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) / len; };
  const win = Math.round(rate * 0.5), rows = [];
  for (let at = 0; at + win <= L.length; at += win) rows.push({l440: amp(L, at, win, 440), l3000: amp(L, at, win, 3000), r660: amp(R, at, win, 660), r5000: amp(R, at, win, 5000), r440: amp(R, at, win, 440), b: amp(L, at, win, 1000)});
  let peak = 0, clip = 0; for (const ch of [L, R]) for (const s of ch) { const a = Math.abs(s); if (a > peak) peak = a; if (a >= 0.999) clip++; }
  return {channels: buf.numberOfChannels, seconds: buf.duration, peak, clip, rows};
}`;
function judge(label, m) {
  // 신호가 흐르는 창(왼쪽 440Hz 가 조금이라도 있는 곳)만 본다. 처음 · 끝 창은 반쯤 걸쳐 있어 뺀다.
  const live = m.rows.filter(r => r.l440 > 0.01).slice(1, -1);
  const med = key => { const v = live.map(r => r[key]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] ?? 0; };
  const near = (value, want, tol) => Math.abs(value - want) <= want * tol;
  const burst = Math.max(0, ...live.map(r => r.b));
  const show = v => +v.toFixed(3);
  ok(`${label}: 녹음 길이(${m.seconds.toFixed(1)}초)에 신호가 담겼다`, live.length >= 12, {live: live.length});
  ok(`${label}: 꾸준한 음(음악의 지속음)이 깎이지 않는다 — 0.2 그대로`, near(med('l440'), 0.2, 0.1) && near(med('l3000'), 0.2, 0.1) && near(med('r660'), 0.2, 0.1) && near(med('r5000'), 0.2, 0.15),
    {l440: show(med('l440')), l3000: show(med('l3000')), r660: show(med('r660')), r5000: show(med('r5000'))});
  ok(`${label}: 스테레오 그대로(오른쪽에 왼쪽 소리가 섞이지 않음)`, m.channels === 2 && med('r440') < 0.01, {channels: m.channels, r440: show(med('r440'))});
  ok(`${label}: 말소리 같은 짧은 소리가 부풀지 않는다 — 0.225 그대로`, near(burst, 0.225, 0.12), {burst: show(burst)});
  ok(`${label}: 잘림(클리핑) 없음`, m.clip === 0 && m.peak < 0.95, {clip: m.clip, peak: show(m.peak)});
}
async function playSignal(sig) { await sig.eval(`(a.pause(),a.currentTime=0,a.play().then(()=>true))`); }

try {
  const sig = await open(origin + '/');
  await sig.waitFor(`document.readyState==='complete'&&a.readyState>=3`, 10000, '신호 탭');

  // 평소처럼 쓰는 상태: PIN 을 만들고 잠금은 끈다.
  const panel = await open(PANEL);
  await panel.waitFor(panel.visible('#gate-form'), 15000, '처음 화면');
  const msg = (type, data = {}) => panel.eval(`chrome.runtime.sendMessage(${JSON.stringify({type, ...data})})`);
  await msg('setup', {pin: '246810', name: '시험'});
  await msg('settings', {name: '시험', idleMinutes: 0, startLocked: false, lockOnAway: false, wheelZoom: true});
  await panel.reload();
  await panel.waitFor(panel.visible('#workspace'), 15000, '작업 화면');

  // 1) 사이드바 녹음기: 유틸리티 → 녹음기 → 마이크 끄고 시스템 소리 켜기 → 녹음 → 신호 → 끝내기
  await panel.click('[data-page="tools"]');
  await panel.waitFor(panel.visible('#tool-rec'), 5000, '유틸리티 화면');
  await panel.eval(`document.getElementById('tool-rec').open=true`);
  if (await panel.eval(`document.getElementById('rec-mic').checked`)) await panel.click('#rec-mic');
  await panel.click('#rec-sys');
  await panel.waitFor(`document.getElementById('rec-sys').checked&&document.getElementById('rec-warn').hidden`, 8000, '시스템 소리 켜짐');
  await sleep(500);
  ok('사이드바: 시스템 소리를 켜도 경고가 없다', await panel.eval(`document.getElementById('rec-warn').hidden`), await panel.text('#rec-warn'));
  ok('사이드바: 유튜브만 녹음할 때 마이크를 끄라는 안내가 보인다', (await panel.text('#tool-rec')).includes('컴퓨터 소리만'));
  await panel.click('#rec-go');
  await panel.waitFor(`document.getElementById('rec-state').textContent.includes('녹음 중')`, 5000, '녹음 시작');
  await playSignal(sig);
  await sleep(10600);
  await panel.click('#rec-stop');
  const src1 = await panel.waitFor(`document.querySelector('#rec-takes audio')?.src||''`, 10000, '녹음 결과');
  judge('사이드바 녹음기', await panel.eval(`(${MEASURE})(${JSON.stringify(src1)})`));
  await panel.click('#rec-sys');   // 공유를 끝낸다(다음 녹음기가 새로 공유하도록)
  await sleep(800);

  // 2) 별도 창 녹음기(recorder.html): 같은 흐름
  const pop = await open(POPUP);
  await pop.waitFor(pop.visible('#go'), 8000, '별도 창 녹음기');
  if (await pop.eval(`document.getElementById('use-mic').checked`)) await pop.click('#use-mic');
  await pop.click('#use-sys');
  await pop.waitFor(`document.getElementById('use-sys').checked&&!document.getElementById('box-sys').classList.contains('off')`, 8000, '시스템 소리 켜짐');
  await sleep(500);
  await pop.click('#go');
  await pop.waitFor(`document.getElementById('state').textContent.includes('녹음 중')`, 5000, '녹음 시작');
  await playSignal(sig);
  await sleep(10600);
  await pop.click('#stop');
  const src2 = await pop.waitFor(`document.querySelector('#takes audio')?.src||''`, 10000, '녹음 결과');
  judge('별도 창 녹음기', await pop.eval(`(${MEASURE})(${JSON.stringify(src2)})`));
} catch (error) {
  console.log('FAIL 시험 도중 오류: ' + (error?.stack || error));
  failed++;
} finally {
  console.log(`${version.Browser} — ${failed ? failed + ' FAIL' : 'ALL PASS'}`);
  try { proc.kill('SIGKILL'); } catch {}
  server.close();
  process.exitCode = failed ? 1 : 0;
}
