// v0.47.1 녹음 음질: Chrome 은 getDisplayMedia 로 받은 화면 · 탭 소리에도 통화용 처리(에코 제거 · 잡음 제거 ·
// 자동 크기)를 기본으로 켜고 모노로 준다(159 실측). 유튜브 · 음악이 깎이고 깨져 듣기 어려웠다(사용자 보고).
// 소리를 받는 getDisplayMedia 는 셋 다 꺼야 한다. 실제 음질은 tests/e2e/recorder-audio.e2e.mjs 가 잰다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// getDisplayMedia( 다음의 괄호 안을 짝을 맞춰 꺼낸다.
function calls(src) {
  const out = [];
  for (let at = src.indexOf('getDisplayMedia('); at >= 0; at = src.indexOf('getDisplayMedia(', at + 1)) {
    let depth = 0, i = at + 'getDisplayMedia'.length;
    for (; i < src.length; i++) { if (src[i] === '(') depth++; else if (src[i] === ')' && --depth === 0) break; }
    out.push(src.slice(at + 'getDisplayMedia('.length, i).replace(/\s+/g, ''));
  }
  return out;
}

test('소리를 받는 getDisplayMedia 는 통화용 처리를 모두 끈다(녹음기 · 별도 창 녹음기 · 화면 녹화)', () => {
  const files = fs.readdirSync('extension').filter(name => name.endsWith('.js')).map(name => path.join('extension', name));
  const withSound = {};
  for (const file of files) {
    for (const args of calls(fs.readFileSync(file, 'utf8'))) {
      if (/audio:false[,}]/.test(args)) continue;            // 소리를 받지 않는 캡처(화면 찍기 등)
      withSound[file] = (withSound[file] || 0) + 1;
      for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl'])
        assert.match(args, new RegExp(key + ':false'), `${file}: getDisplayMedia(${args.slice(0, 120)}…) 에 ${key}:false 가 없다`);
      assert.doesNotMatch(args, /audio:true/, `${file}: audio:true 는 통화용 처리를 켠다`);
    }
  }
  // 시스템 소리를 받는 세 곳이 실제로 검사됐는지
  for (const file of ['extension/panel.js', 'extension/recorder.js', 'extension/record.js'])
    assert.ok(withSound[file] >= 1, file + ' 에서 소리를 받는 getDisplayMedia 를 찾지 못했다');
});

test('유튜브만 녹음할 때 마이크를 끄라는 안내가 두 녹음기에 있다', () => {
  for (const file of ['extension/panel.html', 'extension/recorder.html'])
    assert.match(fs.readFileSync(file, 'utf8'), /유튜브 같은 컴퓨터 소리만<\/b> 녹음하려면/);
});
