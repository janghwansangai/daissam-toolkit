import {readFileSync,readdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';
const manifest=JSON.parse(readFileSync('extension/manifest.json','utf8'));
for(const entry of ['extension/background.js','extension/panel.js','extension/guard.js','extension/sidetab.js','extension/locked.js','extension/print.js','extension/offscreen.js','extension/camera.js','extension/recorder.js','extension/capture.js','extension/capture-core.js','extension/record.js',...readdirSync('extension/lib').map(x=>'extension/lib/'+x)])execFileSync(process.execPath,['--check',entry]);
const webAccessible=(manifest.web_accessible_resources||[]).flatMap(entry=>entry.resources);
for(const file of [manifest.background.service_worker,manifest.side_panel.default_path,manifest.options_page,...webAccessible,...Object.values(manifest.icons)])readFileSync('extension/'+file);
if(manifest.permissions.includes('bookmarks')||manifest.permissions.includes('history'))throw Error('Unnecessary data access');
// Chrome 의 다운로드 아이콘(툴바)은 downloads.ui · downloads.shelf 권한을 가진 확장이 setUiOptions · setShelfEnabled 로 끌 때만 사라진다(그 프로필 전체, 파일은 받아짐).
// 다있쌤은 이 길을 쓰지 않는다 — 사용자 보고(2026-12-16 ‘다운로드는 되는데 아이콘이 안 뜬다’)의 원인이 다른 확장임을 가리는 근거이기도 하다.
if([...manifest.permissions,...(manifest.optional_permissions||[])].some(p=>p==='downloads.ui'||p==='downloads.shelf'))throw Error('Download UI permission would let the extension hide Chrome download icon');
for(const file of readdirSync('extension',{recursive:true}).filter(f=>/\.(m?js|html)$/.test(f)))if(/\b(setUiOptions|setShelfEnabled)\b/.test(readFileSync('extension/'+file,'utf8')))throw Error('extension/'+file+' hides Chrome download UI');
console.log('PASS: JavaScript syntax, manifest assets, minimum permissions, download UI untouched');
