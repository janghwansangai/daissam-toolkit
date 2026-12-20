// v0.47.2 마이크 권한: 사이드바는 Chrome 의 권한 묻는 창을 띄우지 못한다(묻기 전이면 곧바로 'Permission dismissed',
// Chrome 159 실측). 사이드바에서 마이크를 못 열면 ‘마이크 허용’ 창(mic.html)을 열어 거기서 묻는다.
// 실제 흐름(묻기 전 · 허용 · 차단 · 설정 화면 · 별도 창 녹음기)은 tests/e2e/mic-permission.e2e.mjs 가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const panel = fs.readFileSync('extension/panel.js', 'utf8');
const mic = fs.readFileSync('extension/mic.js', 'utf8');
const micHtml = fs.readFileSync('extension/mic.html', 'utf8');

test('사이드바에서 마이크를 여는 곳은 모두 실패하면 허용 창 안내(micHelp)로 간다', () => {
  // 사이드바의 getUserMedia({audio...}) 는 소음 측정기 1곳 + 녹음기 마이크 2곳(고른 장치 · 기본 장치)
  const opens = panel.match(/getUserMedia\(\{audio/g) || [];
  assert.equal(opens.length, 3, '사이드바의 마이크 여는 곳 수가 바뀌었다 — 새 곳도 micHelp 로 안내하는지 확인');
  assert.match(panel, /catch\(error\)\{notice\(await micHelp\(error,'noise'\)\);return;\}/);
  assert.equal((panel.match(/recWarn\(key==='mic'\?await micHelp\(error,'rec'\)/g) || []).length, 2);
  // 사이드바에는 주소창이 없다. 예전 안내가 남지 않게.
  assert.doesNotMatch(panel.replace(/\/\/.*$/gm, ''), /주소창/);
  assert.doesNotMatch(panel, /'마이크를 쓸 수 없습니다\. 브라우저 권한을 확인해 주세요\.'/);
});

test('허용 창은 이미 열려 있으면 새로 만들지 않고 앞으로 부른다', () => {
  assert.match(panel, /getContexts\(\{contextTypes:\['TAB'\],documentUrls:\[url\]\}\)/);
  assert.match(panel, /chrome\.windows\.update\(open\.windowId,\{focused:true\}\)/);
});

test('허용 창: 상태마다 안내가 있고, 차단이면 이 확장의 Chrome 권한 화면을 연다', () => {
  for (const id of ['asking', 'ok', 'dismissed', 'blocked', 'system', 'nodevice', 'busy', 'other'])
    assert.match(micHtml, new RegExp(`<section id="${id}"`), id + ' 안내가 없다');
  assert.match(mic, /chrome:\/\/settings\/content\/siteDetails\?site=' \+ encodeURIComponent\(location\.origin\)/);
  // 마이크는 허용만 확인하고 곧바로 끈다
  assert.match(mic, /stream\.getTracks\(\)\.forEach\(track => track\.stop\(\)\);\s*if \(stale\(\)\) return;/);
});
