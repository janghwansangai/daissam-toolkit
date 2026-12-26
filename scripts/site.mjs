// 소개·다운로드 사이트(site/)와 나눠 줄 PDF 를 만든다. Cloudflare Pages 가 이 폴더를 그대로 올린다.
// 사용: node scripts/site.mjs   (PDF 는 Chrome for Testing 으로 인쇄 — tests/e2e/cdp.mjs 참고)
// 설치 파일(ZIP)은 Pages 의 파일당 25MB 한도를 넘으므로 올리지 않는다. 다운로드 단추는 공개 GitHub 의
// 최신 릴리스를 가리킨다 — 새 릴리스를 만들면 사이트를 다시 만들지 않아도 최신 파일로 이어진다.
import fs from 'node:fs';
import os from 'node:os';
import {Chrome, sleep} from '../tests/e2e/cdp.mjs';

const version = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8')).version;
const OUT = 'site';
const REPO = 'janghwansangai/daissam-toolkit';
const STORE = 'https://chromewebstore.google.com/detail/penklhfehmfoebmeolplklmjjcjhhnpi';
// 오류 신고(오류 취합 센터 · Google Apps Script). 비밀 키는 없다 — 위젯이 사람이 적어 보낸 신고만 이 주소로 보낸다.
// 사이트 페이지에만 넣는다(PDF 로 인쇄하는 안내문에는 넣지 않는다 — 떠 있는 단추가 인쇄되지 않게).
const REPORT = 'https://script.google.com/macros/s/AKfycbxsRD7vRlEP9oKlvlDDPww8cYaDadTTIp1KrqYWSVU5qE5_gUh3bNUskBhHDlXH6FskvA/exec';
const WIDGET = `<script src="${REPORT}?asset=widget.js" data-app="daissam-toolkit" data-version="${version}" defer></script>`;
// 소개 영상. 누르기 전에는 사이트 안의 표지 그림만 보이고 YouTube 에 연결하지 않는다(쿠키 · 접속 기록이 생기지 않게).
const VIDEO = '3e5YovZ21hM';
const HOME = 'https://daissam-toolkit.janhan97.workers.dev';
// 어느 페이지에서든 소개 사이트로 돌아갈 수 있게 모든 페이지가 같은 메뉴를 쓴다(사용자 요청, 2026-12-26).
// 예전에는 설치 안내와 사용설명서에 메뉴가 없어 들어가면 나올 길이 없었다. PDF 로 인쇄하는 쪽에는 넣지 않는다.
const NAV = `nav.top{background:#0f2921;color:#fff;font-size:15px;line-height:1.7}nav.top .w{max-width:1040px;margin:0 auto;padding:0 20px;display:flex;align-items:center;gap:18px;min-height:60px}
nav.top a{color:#d6e6dc;text-decoration:none;white-space:nowrap;padding:4px 0;border-bottom:2px solid transparent}nav.top a:hover,nav.top a:focus-visible{color:#fff;border-color:#9fd8b8}nav.top a[aria-current]{color:#fff;font-weight:700;border-color:#9fd8b8}
nav.top a.home{margin-right:auto;display:flex;gap:8px;align-items:center;font-size:19px;font-weight:700;color:#fff;border:0}nav.top img{width:26px;height:26px}
@media (min-width:641px){nav.top{position:sticky;top:0;z-index:5}}@media (max-width:640px){nav.top .w{flex-wrap:wrap;padding:10px 16px;gap:2px 16px}nav.top a.home{width:100%}}
@media print{nav.top,.back{display:none}}`;
const nav = here => `<nav class="top" aria-label="다있쌤"><div class="w"><a class="home" href="./"><img src="img/icon-128.png" alt="">다있쌤</a>${[['./', '소개'], ['install.html', '설치 안내'], ['guide.html', '사용설명서'], ['privacy.html', '개인정보']]
  .map(([to, name]) => `<a href="${to}"${name === here ? ' aria-current="page"' : ''}>${name}</a>`).join('')}<a href="${REPORT_PAGE}" id="bug-link" target="_blank" rel="noopener">오류 신고</a></div></nav>`;
const REPORT_PAGE = `${REPORT}?app=daissam-toolkit&v=${encodeURIComponent(version)}&where=${encodeURIComponent('소개 사이트')}`;
// 메뉴의 ‘오류 신고’ 는 위젯이 있으면 위젯 창을, 없으면(막혔거나 느릴 때) 신고 페이지를 새 탭으로 연다.
const REPORT_JS = `<script>
document.getElementById('bug-link').addEventListener('click',e=>{if(window.BugReporter){e.preventDefault();window.BugReporter.open();}});
window.addEventListener('load',()=>{if(window.BugReporter)window.BugReporter.setContext({screen:document.title});});</script>`;
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(OUT + '/img', {recursive: true});

// 안내문 두 개: 웹 페이지 + PDF
const guides = [['install', 'docs/install-guide.html', '다있쌤-설치안내.pdf', '설치 안내', ['guide.html', '사용설명서']], ['guide', 'docs/user-guide.html', '다있쌤-사용설명서.pdf', '사용설명서', ['install.html', '설치 안내']]];
// 안내문의 바탕(body)에는 안쪽 여백이 있다. 메뉴는 그 밖으로 가득 채운다.
const GUIDE = `<link rel="icon" href="img/icon-128.png"><style>${NAV}
body{padding-top:0}nav.top{margin:0 -20px 28px}h2,h3{scroll-margin-top:72px}
.back{display:flex;flex-wrap:wrap;gap:8px 10px;max-width:780px;margin:0 auto 22px}.back.end{margin:34px auto 0}.back a{display:inline-block;padding:7px 14px;border-radius:9px;border:1px solid #cdd8c8;background:#fff;color:#173b36;text-decoration:none;font-size:14.5px;line-height:1.6}.back a:first-child{background:#173b36;border-color:#173b36;color:#f6f9e9;font-weight:700}.back a:hover,.back a:focus-visible{outline:2px solid #7fa05f;outline-offset:1px}</style>`;
function put(page, before, text) { if (page.split(before).length !== 2) throw new Error('안내문에 한 번만 있어야 합니다: ' + before); return page.replace(before, () => text); }
const tmp = fs.mkdtempSync(os.tmpdir() + '/site-');
const C = new Chrome({ext: fs.realpathSync('extension'), profile: tmp + '/profile', port: 9471, downloads: tmp + '/dl'});
await C.start();
for (const [name, src, pdf, here, [to, other]] of guides) {
  const page = fs.readFileSync(src, 'utf8').replaceAll('{{VERSION}}', version);
  const back = end => `<div class="back${end ? ' end' : ''}"><a href="./">← 소개 사이트로</a><a href="${to}">${other}</a><a href="${pdf}" target="_blank" rel="noopener">PDF 로 보기</a></div>`;
  let web = put(page, '</head>', GUIDE + WIDGET + '</head>');
  // 나눠 주는 폴더의 파일 이름(‘0. 먼저 읽어주세요’ 따위)은 사이트에서는 뜻이 없다. 그 페이지로 잇는다.
  for (const [was, page2, word] of name === 'install' ? [['<b>‘1. 사용설명서’</b>', to, other]] : [['<b>‘0. 먼저 읽어주세요’</b>', to, other], ['<b>0. 먼저 읽어주세요</b>', to, other]]) web = put(web, was, `<a href="${page2}">${word}</a>`);
  web = put(web, '<body><div class="wrap">', `<body>${nav(here)}${back(false)}<div class="wrap">`);
  fs.writeFileSync(`${OUT}/${name}.html`, put(web, '</div></body>', `${back(true)}</div>${REPORT_JS}</body>`));
  // PDF 에는 메뉴 대신 소개 사이트의 주소를 적는다
  fs.writeFileSync(`${tmp}/${name}.html`, put(page, '<footer>', `<footer>소개 사이트: <a href="${HOME}">${HOME.replace('https://', '')}</a><br>`));
  const tab = await C.open(`file://${tmp}/${name}.html`, {width: 900, height: 1200}); await sleep(1200);
  const {data} = await tab.cmd('Page.printToPDF', {printBackground: true, preferCSSPageSize: false, paperWidth: 8.27, paperHeight: 11.69,
    marginTop: 0.5, marginBottom: 0.5, marginLeft: 0.45, marginRight: 0.45, displayHeaderFooter: false});
  fs.writeFileSync(`${OUT}/${pdf}`, Buffer.from(data, 'base64'));
  if (fs.statSync(`${OUT}/${pdf}`).size < 10000) throw new Error(pdf + ' 를 만들지 못했습니다');
}
await C.stop();
try { fs.rmSync(tmp, {recursive: true, force: true, maxRetries: 5, retryDelay: 300}); } catch {}

for (const f of ['screenshot-1-memo.png', 'screenshot-2-capture.png', 'screenshot-3-present.png', 'screenshot-4-tools.png', 'screenshot-5-board.png', 'icon-128.png', 'video-poster.jpg'])
  fs.copyFileSync('store/' + f, `${OUT}/img/${f}`);
fs.copyFileSync('extension/fonts/PretendardVariable.woff2', `${OUT}/img/Pretendard.woff2`);

const esc = s => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const policy = fs.readFileSync('store/privacy-policy.txt', 'utf8').trim().split('\n');
const base = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="img/icon-128.png">${WIDGET}
<style>@font-face{font-family:P;src:url(img/Pretendard.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{--bg:#f6f8f5;--card:#fff;--ink:#17241d;--sub:#56665d;--line:#dde5df;--acc:#1d4a3a;--hero:#0f2921;--mint:#9fd8b8}
@media (prefers-color-scheme:dark){:root{--bg:#101612;--card:#18211c;--ink:#e6ede8;--sub:#9fb0a6;--line:#2a3630;--acc:#7fd0a8}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.7 P,-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
a{color:var(--acc)}.w{max-width:1040px;margin:0 auto;padding:0 20px}
${NAV}
kbd{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:1px 7px;font:14px/1.6 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}
.back a{display:inline-block;padding:7px 14px;border-radius:9px;background:var(--acc);color:#fff;text-decoration:none;font-size:15px;font-weight:700}@media (prefers-color-scheme:dark){.back a{color:#0f2921}}
footer{color:var(--sub);font-size:14px;padding:40px 0 60px;text-align:center}</style>`;
const foot = `<footer><a href="./">다있쌤 소개</a> · 만든이 다있쌤 로디 · 서버도 회원가입도 없습니다 · <a href="privacy.html">개인정보처리방침</a> · <a href="https://github.com/${REPO}">GitHub</a></footer>
${REPORT_JS}`;

fs.writeFileSync(`${OUT}/privacy.html`, `<!doctype html><html lang="ko"><title>개인정보처리방침 · 다있쌤</title>${base}<style>main{max-width:760px;margin:40px auto;padding:0 20px}h1{font-size:28px}</style><body>${nav('개인정보')}<main><p class="back"><a href="./">← 소개 사이트로</a></p><h1>${esc(policy[0])}</h1>${policy.slice(1).map(l => l.trim() ? `<p>${esc(l)}</p>` : '').join('')}<p class="back"><a href="./">← 소개 사이트로</a></p></main>${foot}</body></html>`);

const features = [
  ['screenshot-1-memo.png', '빠른 메모 · 북마크', '수업 중 떠오른 것을 바로 적고, 같은 Google 계정의 다른 컴퓨터에서 이어서 봅니다. 메모에 그림을 붙이고, 메모마다 암호를 걸 수 있습니다. 수업 자료 사이트는 폴더로 정리합니다.'],
  ['screenshot-2-capture.png', '캡처 · 녹화 · 이미지 편집기', '선택 영역, 스크롤 전체 페이지, 화면 녹화. 찍은 그림은 편집기에서 번호 붙은 손 표시 · 도장 · 모자이크로 꾸미고, 폴더 저장과 복사를 한 번에 합니다.'],
  ['screenshot-3-present.png', '발표 도구', '화면 확대, 큰 포인터, 집중 모드, 화면에 붙여 두는 조각(핀). 모니터가 여러 대여도 됩니다. 맥 · 윈도우 발표 도우미 앱과 함께 씁니다.'],
  ['screenshot-4-tools.png', '수업 유틸리티 · 잠금 · 백업', '맨 앞에 떠 있는 큰 시계, 수업 시보, 발표자 뽑기, 팀 포인트 판, 소음 측정기, 녹음기. PIN 잠금은 쓰지 않아도 되고(게스트), 메모와 설정은 문서 폴더에 저절로 백업합니다.'],
];
const board = [
  '인터넷 창 · 한글 · 파워포인트, <b>지금 보이는 화면 위에 바로</b> 씁니다. 흰 칠판 · 모눈 칠판 · 초록 칠판도 있습니다.',
  '펜 · 형광펜 · 밑줄 · 도형 · 별표 · 번호 붙는 클릭 표시 · 사라지는 펜 · 모자이크.',
  '<kbd>Alt+A</kbd>(맥 <kbd>⌥A</kbd>)로 쓰기 ↔ 마우스, <kbd>Alt+D</kbd>(맥 <kbd>⌥D</kbd>)로 모두 지우고 새로 쓰기, <kbd>Esc</kbd> 로 끝내기.',
  '화면을 <b>4배까지 키운 채</b> 쓰고, 마우스로 바꿔도 보던 자리가 그대로입니다.',
  '<b>다있쌤판서통합앱</b>은 화면 끝의 필통입니다. 발표 · 핀 · 캡처 · 판서 단추가 한 막대에 있고, 화면의 네 끝이나 다른 모니터로 옮길 수 있습니다.',
];
fs.writeFileSync(`${OUT}/index.html`, `<!doctype html><html lang="ko"><title>다있쌤 — 선생님을 위한 수업 도우미</title>
<meta name="description" content="메모 · 북마크 · 캡처 · 녹화 · 발표 도구 · 화면 판서 · 수업 유틸리티를 한곳에. 무료, 서버 · 회원가입 없음.">${base}
<style>.hero{background:linear-gradient(135deg,#0f2921,#1d4a3a);color:#fff;padding:70px 0 80px}.hero h1{font-size:clamp(34px,6vw,56px);line-height:1.2;margin:0 0 18px}.hero p{font-size:20px;color:#d6e6dc;margin:0 0 30px;max-width:660px}
.btns{display:flex;flex-wrap:wrap;gap:12px}.btn{display:inline-block;padding:14px 22px;border-radius:12px;font-weight:700;text-decoration:none;background:var(--mint);color:#0f2921}.btn.o{background:transparent;color:#fff;border:1.5px solid #6fa58a}
.ver{font-size:14px;color:#9fd8b8;margin-top:14px}h2{font-size:28px;margin:60px 0 20px;scroll-margin-top:72px}
.f{display:grid;grid-template-columns:1fr 1fr;gap:22px}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden}.card img{width:100%;height:auto;display:block}.card div{padding:16px 20px 20px}.card b{font-size:19px}.card p{margin:6px 0 0;color:var(--sub);font-size:15.5px}
.card.wide{grid-column:1/-1;display:grid;grid-template-columns:1.25fr 1fr}.card .pic{padding:0;background:linear-gradient(135deg,#0f2921,#1d4a3a);display:grid;align-items:center}.card.wide h3{margin:0 0 8px;font-size:22px}.card.wide ul{margin:0;padding-left:20px;color:var(--sub);font-size:15.5px}.card.wide li{margin:7px 0}.card.wide li b{font-size:inherit;color:var(--ink)}
.dl{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.box{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px}.box h3{margin:0 0 6px;font-size:19px}.box p{color:var(--sub);font-size:15px;margin:0 0 14px}.box a.btn{background:var(--acc);color:#fff}
@media (prefers-color-scheme:dark){.box a.btn{color:#0f2921}}
.video{position:relative;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#0f2921;border:1px solid var(--line)}.video a,.video iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}.video img{width:100%;height:100%;object-fit:cover;display:block}
.video span{position:absolute;left:50%;top:50%;width:92px;height:92px;margin:-46px 0 0 -46px;border-radius:50%;background:rgba(15,41,33,.86);color:#fff;display:grid;place-content:center;font-size:36px;padding-left:6px;transition:transform .15s}.video a:hover span,.video a:focus-visible span{transform:scale(1.1);background:#1d4a3a}.video a:focus-visible{outline:3px solid var(--mint);outline-offset:-3px}
.vnote,.dnote{color:var(--sub);font-size:15px;margin:10px 0 0}
.steps{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px 20px 10px 44px}.steps li{margin:10px 0}
@media (max-width:760px){.f,.dl,.card.wide{grid-template-columns:1fr}}</style><body>${nav('소개')}
<header class="hero"><div class="w"><h1>수업에 필요한 것,<br>다 있쌤.</h1><p>메모 · 북마크 · 캡처 · 녹화 · 발표 도구 · 화면 판서 · 수업 유틸리티를 한곳에. 무료이고, 서버도 회원가입도 없습니다.</p>
<div class="btns"><a class="btn" href="${STORE}" id="store">Chrome 웹 스토어에서 설치</a><a class="btn o" href="#download">발표 도우미 앱 받기</a><a class="btn o" href="guide.html">사용설명서</a></div><div class="ver" id="ver">최신 버전 ${version}</div></div></header>
<main class="w"><h2 id="video-title">소개 영상</h2><div class="video"><a id="video" href="https://youtu.be/${VIDEO}" aria-label="다있쌤 소개와 사용법 영상 재생"><img src="img/video-poster.jpg" alt="다있쌤 소개와 사용법 영상" loading="lazy"><span aria-hidden="true">▶</span></a></div>
<p class="vnote">설치부터 발표 프로그램, 메모, 캡처, 녹화까지 22분으로 안내합니다. 화면 판서는 영상을 만든 뒤에 생긴 기능이라 <a href="guide.html">사용설명서</a>에 있습니다. <a href="https://youtu.be/${VIDEO}" target="_blank" rel="noopener">YouTube에서 보기</a></p>
<h2>할 수 있는 것</h2><div class="f"><div class="card wide"><div class="pic"><img src="img/screenshot-5-board.png" width="1280" height="800" alt="화면 위에 판서하는 모습과 화면 끝의 다있쌤판서통합앱" loading="lazy"></div><div><h3>화면 판서 · 다있쌤판서통합앱</h3><ul>${board.map(line => `<li>${line}</li>`).join('')}</ul></div></div>
${features.map(([img, t, d]) => `<div class="card"><img src="img/${img}" width="1280" height="800" alt="${esc(t)} 화면" loading="lazy"><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('')}</div>
<h2 id="download">내려받기</h2><div class="dl">
<div class="box"><h3>1. Chrome 확장</h3><p>웹 스토어에서 <b>Chrome에 추가</b>를 누르면 끝입니다. 새 버전은 저절로 받습니다.</p><a class="btn" href="${STORE}">웹 스토어 열기</a></div>
<div class="box"><h3>2. 맥 발표 도우미</h3><p>화면 확대 · 판서 · 화면 조각 핀 · 자동 백업에 씁니다. 확장의 발표 탭에서도 받을 수 있습니다.</p><a class="btn" data-asset="browser-sheriff-presenter-macos-" href="https://github.com/${REPO}/releases/latest">맥용 받기</a></div>
<div class="box"><h3>2. 윈도우 발표 도우미</h3><p>맥용과 같은 기능입니다. 압축을 푼 뒤 <b>Install.cmd</b> 를 실행합니다.</p><a class="btn" data-asset="browser-sheriff-presenter-windows-" href="https://github.com/${REPO}/releases/latest">윈도우용 받기</a></div></div>
<p class="dnote">웹 스토어를 쓸 수 없는 컴퓨터라면 <a data-asset="browser-sheriff-extension-" href="https://github.com/${REPO}/releases/latest">확장 ZIP</a> 을 받아 개발자 모드로 설치합니다(두 앱도 들어 있습니다). 지난 버전은 <a href="https://github.com/${REPO}/releases">모든 릴리스</a>에 있습니다.</p>
<h2>설치는 이렇게</h2><ol class="steps"><li>위 <b>웹 스토어 열기</b> → <b>Chrome에 추가</b>.</li><li>주소창 오른쪽 퍼즐 아이콘에서 다있쌤을 고정하고 누릅니다. 처음 화면에서 이름과 PIN 을 정합니다(잠금이 필요 없으면 <b>PIN 없이 바로 쓰기</b>).</li><li>발표 도구와 판서를 쓰려면 사이드바 <b>발표 → 발표 프로그램 다운로드</b> 에서 앱을 받아 설치합니다.</li><li>Chrome 을 완전히 껐다 켭니다. 사이드바의 <b>✎</b> 를 누르면 화면에 바로 쓸 수 있습니다.</li></ol>
<p>그림과 함께 자세히: <a href="install.html">설치 안내</a> · <a href="다있쌤-설치안내.pdf" target="_blank" rel="noopener">PDF</a> &nbsp;|&nbsp; 기능 설명: <a href="guide.html">사용설명서</a> · <a href="다있쌤-사용설명서.pdf" target="_blank" rel="noopener">PDF</a></p></main>${foot}
<script>
// 누르면 그때 영상을 불러온다. 스크립트가 막히면 링크대로 YouTube 로 간다.
document.getElementById('video').addEventListener('click',e=>{e.preventDefault();const f=document.createElement('iframe');f.src='https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0';f.title='다있쌤 소개와 사용법 영상';f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';e.currentTarget.replaceWith(f);f.focus();});
// 최신 릴리스의 실제 파일 주소로 단추를 바꾼다. 실패하면 릴리스 페이지로 그대로 간다.
fetch('https://api.github.com/repos/${REPO}/releases/latest').then(r=>r.ok?r.json():null).then(rel=>{
  if(!rel||!Array.isArray(rel.assets))return;
  for(const a of document.querySelectorAll('[data-asset]')){const f=rel.assets.find(x=>x.name.startsWith(a.dataset.asset));if(f){a.href=f.browser_download_url;const mb=f.size/1048576;a.textContent+=' ('+(mb<10?mb.toFixed(1):Math.round(mb))+'MB)';}}
  if(rel.tag_name)document.getElementById('ver').textContent='최신 버전 '+rel.tag_name.replace(/^v/,'');
}).catch(()=>{});
</script></body></html>`);
// 보안 머리글: http 로 들어와도 브라우저가 https 로만 쓰게(HSTS), 페이지 안의 http 주소는 https 로 올려 불러오게(upgrade-insecure-requests),
// 불러올 수 있는 곳은 이 사이트 · GitHub 최신 릴리스 조회(api.github.com) · 오류 신고 위젯과 그 전송(script.google.com ·
// script.googleusercontent.com — Apps Script 는 응답을 이 주소로 넘긴다)뿐이다. 소개 영상은 누른 뒤에만 YouTube 개인정보 보호 강화 주소를 틀로 불러온다.
fs.writeFileSync(`${OUT}/_headers`, `/*
  Strict-Transport-Security: max-age=31536000
  Content-Security-Policy: upgrade-insecure-requests; default-src 'self'; frame-src https://www.youtube-nocookie.com; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://script.google.com https://script.googleusercontent.com; connect-src 'self' https://api.github.com https://script.google.com https://script.googleusercontent.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`);
console.log('site/ :', fs.readdirSync(OUT).join(', '));
