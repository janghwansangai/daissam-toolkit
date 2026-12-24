// 이미지 편집기의 마우스 누르기(번호 자동 · 번호 없음) · 지우개 · 도장(사용자 요청, 2026-12-24).
// 실제 Chrome 에서 마우스로 눌러 보고 그림의 점(픽셀)과 실제로 쓰인 번호를 본다.
// 사용: node tests/e2e/editor-tools.e2e.mjs [그림을 남길 폴더]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Chrome, sleep} from './cdp.mjs';

const EXT = process.env.EXT_DIR || fileURLToPath(new URL('../../extension', import.meta.url));
const PAGE = 'chrome-extension://ehgodopakibamgeopmelemjmjdjhbdgm/capture.html#new';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-tools-')), shots = process.argv[2];
let failed = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ← ' + JSON.stringify(detail).slice(0, 300))); if (!cond) failed++; };
const C = new Chrome({ext: EXT, profile: path.join(root, 'p'), port: 9651, downloads: path.join(root, 'dl'), args: ['--window-size=1400,900']});
await C.start();
try {
  await sleep(800);
  const p = await C.open(PAGE, {width: 1400, height: 900});
  await p.waitFor(`document.getElementById('empty').hidden===false`, 10000, '빈 편집기');
  // 오류가 하나라도 나면 잡는다. 번호는 실제로 쓴 글자를 적어 둔다(마지막으로 다시 그릴 때의 것만).
  await p.eval(`(()=>{window.errs=[];addEventListener('error',e=>errs.push(e.message));addEventListener('unhandledrejection',e=>errs.push(String(e.reason)));
    window.texts=[];const f=CanvasRenderingContext2D.prototype.fillText,c=CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.fillText=function(t,...r){texts.push(t);return f.call(this,t,...r);};CanvasRenderingContext2D.prototype.clearRect=function(...r){texts.length=0;return c.apply(this,r);};
    window.load=async()=>{const c=new OffscreenCanvas(900,600),g=c.getContext('2d');g.fillStyle='#e8eef5';g.fillRect(0,0,900,600);g.fillStyle='#d01818';g.fillRect(60,60,80,80);g.fillStyle='#1850d0';g.fillRect(100,60,40,40);g.fillStyle='#222';g.font='20px sans-serif';
      g.fillText('로그인을 누릅니다',300,100);const d=new DataTransfer();d.items.add(new File([await c.convertToBlob()],'a.png',{type:'image/png'}));dispatchEvent(new DragEvent('drop',{dataTransfer:d}));};
    window.px=(x,y)=>[...document.getElementById('canvas').getContext('2d').getImageData(x,y,1,1).data].slice(0,3).join();
    window.sum=()=>{const c=document.getElementById('canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]*7+d[i+1]*3+d[i+2])|0;return h;};return 1;})()`);
  const load = async () => { await p.eval(`load()`); await p.waitFor(`document.getElementById('canvas').width===900&&texts.length===0&&!document.getElementById('paper').hidden`, 5000, '그림'); await sleep(120); };
  const at = async (x, y) => p.eval(`(()=>{const c=document.getElementById('canvas'),b=c.getBoundingClientRect();return [b.left+${x}*b.width/c.width,b.top+${y}*b.height/c.height]})()`);
  const mouse = (type, [x, y], mods = 0, buttons = 1) => p.cmd('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : buttons, clickCount: 1, modifiers: mods});
  const hover = async (x, y) => mouse('mouseMoved', await at(x, y), 0, 0);
  const drag = async (list, mods = 0) => { const spots = []; for (const [x, y] of list) spots.push(await at(x, y));
    await mouse('mouseMoved', spots[0], mods, 0); await mouse('mousePressed', spots[0], mods);
    for (let i = 1; i < spots.length; i++) for (let k = 1; k <= 5; k++) await mouse('mouseMoved', [spots[i - 1][0] + (spots[i][0] - spots[i - 1][0]) * k / 5, spots[i - 1][1] + (spots[i][1] - spots[i - 1][1]) * k / 5], mods);
    await mouse('mouseReleased', spots.at(-1), mods); };
  const click = (x, y, mods) => drag([[x, y]], mods);
  const key = async (k, mods = 0) => p.eval(`document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},metaKey:${!!(mods & 4)},shiftKey:${!!(mods & 8)},bubbles:true,cancelable:true}))`);
  const undo = () => key('z', 4), redo = () => key('z', 12), texts = () => p.eval(`texts.join()`), px = (x, y) => p.eval(`px(${x},${y})`), sum = () => p.eval(`sum()`);
  const tool = async name => { await p.click(`[data-tool="${name}"]`); return p.eval(`document.querySelector('[data-tool="${name}"]').classList.contains('on')`); };
  const BACK = '232,238,245', RED = '208,24,24', BLUE = '24,80,208', WHITE = '255,255,255';
  await load(); const blank = await sum();

  // ① 마우스 누르기 + 번호
  ok('번호 손 단추에 작은 a 가 있다', await p.eval(`document.querySelector('[data-tool="tapn"] svg text').textContent`) === 'a' && await p.eval(`!document.querySelector('[data-tool="tap"] svg text')`));
  ok('번호 손을 고른다', await tool('tapn'));
  await click(250, 300); await click(400, 300); await click(550, 300);
  ok('누른 차례대로 1 · 2 · 3', await texts() === '1,2,3', await texts());
  ok('손끝이 누른 자리에 온다', await p.eval(`(()=>{const a=px(400,306);return a})()`) === WHITE, await px(400, 306));
  await tool('tap'); await click(700, 300); ok('번호 없는 손은 번호를 쓰지 않고 차례에도 끼지 않는다', await texts() === '1,2,3' && await px(700, 306) === WHITE, await texts());
  await tool('tapn'); await click(700, 450); ok('이어서 4', await texts() === '1,2,3,4', await texts());
  for (let i = 0; i < 8; i++) await click(100 + i * 90, 540); ok('열 넘어도 이어진다', await texts() === '1,2,3,4,5,6,7,8,9,10,11,12', await texts());
  if (shots) await p.shot(path.join(shots, 'editor-taps.png'));
  for (let i = 0; i < 8; i++) await undo(); ok('되돌리면 번호도 돌아온다', await texts() === '1,2,3,4', await texts());
  await tool('select'); await click(400, 318); await key('Delete'); ok('가운데 것을 지우면 뒤가 당겨진다', await texts() === '1,2,3', await texts());
  await undo(); ok('지운 것을 되돌리면 번호도 제자리', await texts() === '1,2,3,4', await texts());
  await tool('step'); await click(150, 400); await click(200, 400); await click(250, 400); await tool('select'); await click(150, 400); await key('Delete'); await tool('step'); await click(300, 400);
  ok('번호 붙이기(①)도 지운 뒤 같은 번호가 두 번 나오지 않는다', (await texts()).split(',').slice(-3).join() === '1,2,3', await texts());

  // ② 지우개
  await load(); await tool('rect'); await drag([[300, 200], [500, 320]]); await tool('arrow'); await drag([[560, 200], [700, 260]]); const drawn = await sum();
  await tool('erase'); await hover(400, 200); await sleep(60); ok('지울 것을 미리 보여 준다', await sum() !== drawn); await hover(800, 500); await sleep(60); ok('떠나면 표시도 사라진다', await sum() === drawn);
  await click(400, 200); ok('네모 선에 대면 네모만 사라지고 그림은 그대로', await px(300, 260) === BACK && await px(400, 200) === BACK, [await px(300, 260), await px(400, 200)]);
  await undo(); await hover(800, 500); await sleep(60); ok('되돌리면 살아난다', await sum() === drawn);
  await click(400, 260); ok('네모의 빈 속은 그림을 하얗게 지운다', await px(400, 260) === WHITE && await px(300, 260) !== BACK, await px(400, 260)); await undo();
  await drag([[630, 150], [630, 320]]); ok('그림에서 시작해 문지르면 지나간 자리가 하얗다', await px(630, 170) === WHITE && await px(630, 300) === WHITE && await px(560 + 20, 209) !== BACK); await undo();
  await drag([[400, 200], [640, 234]]); ok('그린 것에서 시작하면 닿는 것을 함께 지운다', await sum() === blank || (await hover(800, 500), await sleep(60), await sum()) === blank);
  await undo(); await hover(800, 500); await sleep(60); ok('한 번 문지른 것은 한 번에 되돌아온다', await sum() === drawn);
  await drag([[60, 100], [140, 100]]); ok('그림 속 모양도 지운다', await px(70, 100) === WHITE && await px(130, 100) === WHITE);
  await click(100, 100); await undo(); await undo(); await hover(800, 500); await sleep(60); ok('지운 자리를 또 눌러도 되돌리기가 어긋나지 않는다', await sum() === drawn);
  await tool('select'); await tool('erase'); await drag([[60, 100], [140, 100]]); await tool('select'); await click(100, 100); await key('Delete'); ok('하얗게 지운 자리는 고르기에 잡히지 않는다', await px(100, 100) === WHITE);

  // ③ 도장
  await load(); await tool('stamp'); ok('무엇을 할지 알려 준다', /복사할 곳/.test(await p.text('#stamp-say')) && await p.eval(`document.getElementById('stamp-again').hidden`));
  await drag([[60, 60], [140, 140]]); ok('네모로 고르면 붙일 곳을 묻는다', /붙일 곳/.test(await p.text('#stamp-say')) && !(await p.eval(`document.getElementById('stamp-again').hidden`)), await p.text('#stamp-say'));
  await click(300, 300); await click(500, 300); ok('누를 때마다 통째로 찍힌다', await px(270, 330) === RED && await px(330, 270) === BLUE && await px(470, 330) === RED && await px(530, 270) === BLUE, [await px(270, 330), await px(330, 270), await px(470, 330)]);
  ok('원래 것은 그대로', await px(70, 130) === RED); await hover(700, 300); await sleep(60);
  ok('찍힐 모습이 마우스를 따라온다', await p.eval(`(()=>{const b=document.getElementById('brush');return !b.hidden&&b.classList.contains('tile')&&b.firstChild?.width===80})()`)); if (shots) await p.shot(path.join(shots, 'editor-stamp.png'));
  await undo(); ok('한 번씩 되돌린다', await px(470, 330) === BACK && await px(270, 330) === RED); await redo(); ok('다시 하기', await px(470, 330) === RED);
  await p.click('#stamp-again'); await click(70, 130); ok('다시 골라 한 점', /문지르세요/.test(await p.text('#stamp-say')), await p.text('#stamp-say'));
  await click(700, 200); ok('콕 누르면 붓만큼 찍힌다', await px(700, 200) === RED && await px(700, 230) === BACK, [await px(700, 200), await px(700, 230)]);
  await drag([[700, 400], [760, 400]]); ok('문지르면 그 자리부터 이어서 복사한다', await px(700, 400) === RED && await px(760, 400) === RED && await px(700, 380) !== RED, [await px(700, 400), await px(760, 400)]);
  await click(110, 80, 1); await click(820, 200); ok('Alt 를 누르고 누르면 복사할 곳을 바꾼다', await px(820, 200) === BLUE, await px(820, 200));
  await tool('select'); await drag([[270, 330], [370, 430]]); await tool('stamp'); ok('찍은 조각은 고르기로 옮긴다', await px(370, 430) === RED && await px(265, 335) === BACK, [await px(370, 430), await px(265, 335)]);
  await key('Escape'); ok('Esc 로 고른 곳을 버린다', /복사할 곳/.test(await p.text('#stamp-say')));

  // ④ 옮기기 되돌리기 · 자르기 · 크기 · 내보내기
  await load(); await tool('rect'); await drag([[300, 200], [500, 320]]); await tool('pen'); await drag([[600, 200], [700, 260], [760, 200]]); const before = await sum();
  await tool('select'); await drag([[400, 260], [450, 400]]); await key('Escape'); ok('옮겨진다', await sum() !== before); await undo(); await key('Escape'); ok('네모를 옮긴 뒤 되돌리면 제자리', await sum() === before);
  await tool('tapn'); await click(200, 300); await tool('stamp'); await drag([[60, 60], [140, 140]]); await click(420, 430); await tool('select'); const whole = await sum();   // 도구 표시선이 없을 때 잰다
  await tool('crop'); await drag([[20, 20], [620, 520]]); await key('Enter'); ok('자르면 함께 옮겨진다', await p.eval(`document.getElementById('canvas').width`) === 600 && await px(370, 440) === RED && await texts() === '1', [await px(370, 440), await texts()]);
  await tool('stamp'); ok('그림이 바뀌면 도장은 다시 고른다', /복사할 곳/.test(await p.text('#stamp-say'))); await undo(); await tool('select'); ok('자르기 되돌리기', await sum() === whole);
  await p.eval(`(()=>{document.getElementById('resize').click();const w=document.getElementById('resize-w');w.value=1800;w.dispatchEvent(new Event('input'));document.getElementById('resize-ok').click();})()`); await sleep(200);
  ok('크기를 바꾸면 손 · 도장도 함께 커진다', await p.eval(`document.getElementById('canvas').width`) === 1800 && await px(780, 920) === RED && await px(400, 612) === WHITE, [await px(780, 920), await px(400, 612)]);
  await undo(); await tool('erase'); await hover(200, 306); await sleep(60);
  const out = await p.eval(`(async()=>{const u=URL.createObjectURL;let blob;URL.createObjectURL=b=>{blob=b;return u.call(URL,b);};document.querySelector('[data-as="png"]').click();for(let i=0;i<50&&!blob;i++)await new Promise(r=>setTimeout(r,50));URL.createObjectURL=u;
    const m=await createImageBitmap(blob),c=new OffscreenCanvas(m.width,m.height),g=c.getContext('2d');g.drawImage(m,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]*7+d[i+1]*3+d[i+2])|0;return h;})()`);
  ok('내보낸 그림에는 도구 표시가 섞이지 않는다', out === whole);

  await load(); await tool('erase'); await drag([[60, 60], [140, 60], [140, 90], [60, 90], [60, 120], [140, 120], [140, 140], [60, 140]]); await tool('blur'); await drag([[70, 70], [130, 130]]);
  ok('지운 자리에 모자이크를 씌워도 지운 것이 되살아나지 않는다', await px(100, 90) === WHITE && await px(75, 125) === WHITE, [await px(100, 90), await px(75, 125)]);

  // 문지른 도장은 지나간 자리만 지우개에 닿는다
  await load(); await tool('stamp'); await click(70, 130); await drag([[300, 200], [500, 400]]); await tool('erase'); await click(480, 220); await tool('select');
  ok('도장의 빈 모서리를 눌러도 도장은 남는다', await px(300, 200) === RED && await px(480, 220) === WHITE, [await px(300, 200), await px(480, 220)]);
  await undo(); await tool('erase'); await click(300, 200); await tool('select'); ok('찍힌 자리를 누르면 도장이 지워진다', await sum() === blank);

  // 끄는 도중에 단축키를 눌러도 어긋나지 않는다
  const half = async (name, from, to, act) => { await tool(name); const a = await at(...from), b = await at(...to); await mouse('mouseMoved', a, 0, 0); await mouse('mousePressed', a); await mouse('mouseMoved', b); await act(); await mouse('mouseMoved', [b[0] + 20, b[1]]); await mouse('mouseReleased', [b[0] + 20, b[1]]); };
  await load(); await tool('stamp'); await click(70, 130); await half('stamp', [300, 300], [400, 300], undo); await tool('select'); ok('문지르다 되돌리면 깨끗하다', await sum() === blank); await redo(); ok('다시 하면 찍힌 모습 그대로', await px(300, 300) === RED);
  await tool('crop'); await drag([[200, 200], [600, 500]]); await key('Enter'); ok('그 뒤에 잘라도 함께 옮겨진다', await px(100, 100) === RED, await px(100, 100));
  await load(); await tool('rect'); await drag([[300, 200], [500, 320]]); await half('select', [400, 260], [420, 300], () => key('Delete')); await tool('select'); ok('옮기다 지워도 오류가 없다', await sum() === blank && (await p.eval(`errs.length`)) === 0, await p.eval(`errs`));
  await half('tapn', [300, 300], [320, 300], () => key('e')); await tool('select'); ok('놓기 전에 도구를 바꿔도 손은 하나만 남는다', await texts() === '1' && (await p.eval(`errs.length`)) === 0, await texts());

  // ⑤ 큰 그림을 줄여 볼 때도 붓은 화면에서 같은 크기
  await p.cmd('Emulation.setDeviceMetricsOverride', {width: 700, height: 900, deviceScaleFactor: 1, mobile: false}); await sleep(200); await p.click('#fit'); await tool('erase'); await hover(600, 500); await sleep(60);
  ok('줄여 보아도 지우개 크기가 그대로', Math.abs(await p.eval(`document.getElementById('brush').getBoundingClientRect().width`) - 24) < 4, await p.eval(`document.getElementById('brush').getBoundingClientRect().width`));
  await p.cmd('Emulation.setDeviceMetricsOverride', {width: 1400, height: 900, deviceScaleFactor: 1, mobile: false}); await p.click('#fit');

  const tall = `document.querySelector('.bar').offsetHeight`, jumps = [];
  for (const width of [900, 1100, 1280, 1366, 1440, 1536, 1700, 1920]) {
    await p.cmd('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: false}); await tool('pen'); const was = await p.eval(tall);
    await tool('stamp'); const first = await p.eval(tall); await key('Escape'); await click(70, 130); if (await p.eval(tall) !== was || first !== was) jumps.push(width); await key('Escape');
  }
  ok('도장을 골라도 도구 줄 높이가 그대로라 그림이 밀리지 않는다', !jumps.length, jumps);
  await p.cmd('Emulation.setDeviceMetricsOverride', {width: 1400, height: 900, deviceScaleFactor: 1, mobile: false}); await p.click('#fit');

  // ⑥ 마구 누르기
  let seed = 20261224; const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const names = ['select', 'rect', 'ellipse', 'arrow', 'line', 'pen', 'mark', 'blur', 'step', 'tapn', 'tap', 'erase', 'stamp'];
  await load();
  for (let i = 0; i < 260; i++) {
    const what = rnd(10);
    if (what < 3) await tool(names[rnd(names.length)]);
    else if (what < 7) await drag([[rnd(900), rnd(600)], [rnd(900), rnd(600)]], rnd(8) ? 0 : 1);
    else if (what === 7) await click(rnd(900), rnd(600)); else if (what === 8) await (rnd(3) ? undo() : redo()); else await (rnd(4) ? p.click(`[data-size="${[2, 4, 8][rnd(3)]}"]`) : key('Delete'));
  }
  const nums = (await texts()).split(',').filter(Boolean).map(Number), runs = nums.filter(n => n === 1).length;
  ok('무작위 260걸음 뒤에도 오류가 없다', (await p.eval(`errs.length`)) === 0, await p.eval(`errs.slice(0,3)`));
  ok('번호는 언제나 1 부터 빈틈없이', runs <= 2 && nums.every(n => n >= 1 && n <= nums.length), nums);
  for (let i = 0; i < 80; i++) await undo(); ok('끝까지 되돌려도 멀쩡', (await p.eval(`errs.length`)) === 0);
} catch (error) { ok('끝까지 돈다', false, String(error.stack || error)); }
finally { console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과'); await C.stop(); await sleep(400); fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); }
process.exit(failed ? 1 : 0);
