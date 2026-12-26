// 모니터가 두 대일 때의 조각 내기 · 판서 옮기기 · 확대 · 저장을 연결된 진짜 모니터에서 해 본다(사용자 요청, 2026-12-26).
//   node tests/e2e/monitors.e2e.mjs [다른 Presenter.swift]
// 색 카드와 판서가 두 화면을 30초쯤 덮는다. 모니터가 한 대이거나 화면 기록 권한이 없으면 건너뛴다. 사용자의 마우스는 움직이지 않는다.
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync,execFile,spawn} from 'node:child_process';import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin'){console.log('맥에서만 됩니다');process.exit(0);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),dir=mkdtempSync(join(tmpdir(),'monitors-')),source=process.argv[2]?resolve(process.argv[2]):join(root,'presenter/macos/Presenter.swift');
function only(text,part){if(text.split(part).length!==2)throw new Error('한 번만 나와야 합니다: '+part.trim().slice(0,60));return text.indexOf(part);}
let cards,code=1;
try{
  let app=readFileSync(source,'utf8');
  app=app.slice(0,only(app,'if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")})'));
  const state=`        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first?
            .appendingPathComponent("BrowserSheriff/state.json")`;
  only(app,state);app=app.replace(state,()=>`        URL(fileURLWithPath:${JSON.stringify(join(dir,'state.json'))})`);
  // 마우스 자리와 모니터 목록만 가짜로 바꾼다. 나머지는 앱 코드 그대로다.
  for(const [from,to] of [['NSEvent.mouseLocation','TestMouse.at'],['NSScreen.screens','TestScreens.all']]){if(app.split(from).length<8)throw new Error('찾지 못했습니다: '+from);app=app.replaceAll(from,to);}
  const at=only(app,'final class LiveView');
  app=app.slice(0,at)+`enum TestMouse { static var at=NSPoint.zero }
enum TestScreens { static var gone: CGDirectDisplayID?; static var all: [NSScreen] { NSScreen.screens.filter{ ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value != gone } } }
`+app.slice(at);
  const pins=readFileSync(join(root,'tests/fixtures/pin-ink.swift'),'utf8'),head=pins.slice(0,only(pins,'// 1. 원이 핀 위에 있는가'));
  const parts={drive:app+head+readFileSync(join(root,'tests/fixtures/monitors.swift'),'utf8'),cards:readFileSync(join(root,'tests/fixtures/monitors-cards.swift'),'utf8')};
  const sdk=execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim();
  await Promise.all(Object.entries(parts).map(([name,body])=>new Promise((done,fail)=>{
    mkdirSync(join(dir,name));writeFileSync(join(dir,name,'main.swift'),body);
    execFile('swiftc',[join(dir,name,'main.swift'),'-swift-version','5','-sdk',sdk,'-target',`${process.arch==='x64'?'x86_64':'arm64'}-apple-macos13.0`,'-module-cache-path',join(dir,name,'cache'),
      ...['AppKit','Carbon','ScreenCaptureKit','CoreMedia','CoreImage'].flatMap(n=>['-framework',n]),'-o',join(dir,name,'monitors-'+name)],{encoding:'utf8',maxBuffer:1e8},(error,_,text)=>error?fail(new Error(text.split('\n').filter(l=>/error:/.test(l)).slice(0,8).join('\n')||String(error))):done());
  })));
  let said='';cards=spawn(join(dir,'cards','monitors-cards'));cards.stdout.on('data',d=>said+=d);
  for(let i=0;i<60&&!said.includes('READY');i++)await new Promise(r=>setTimeout(r,100));
  const run=await new Promise(done=>execFile(join(dir,'drive','monitors-drive'),[dir],{encoding:'utf8',timeout:90000},(error,text,wrong)=>done({error,text,wrong})));
  console.log(run.text.trim());if(run.error&&!/DONE/.test(run.text))console.log('끝까지 가지 못했습니다',run.error.message.split('\n')[0],run.wrong.slice(-400));
  code=/^SKIP/m.test(run.text)||(/DONE 0 실패/.test(run.text)&&!/^FAIL/m.test(run.text))?0:1;
}catch(error){console.log('FAIL '+error.message);}
finally{cards?.kill();rmSync(dir,{recursive:true,force:true});}
process.exit(code);
