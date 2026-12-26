// 집중 모드가 화면 조각과 판서보다 위에 보이는지, 화면에 실제로 나온 색으로 확인한다(사용자 결정, 2026-12-26).
//   node tests/e2e/focus-order.e2e.mjs [그림을 남길 폴더]      화면이 10초쯤 어두워졌다 돌아온다. 화면 기록 권한이 없으면 건너뛴다. 사용자의 마우스는 움직이지 않는다.
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync,execFile,spawnSync} from 'node:child_process';import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin'){console.log('맥에서만 됩니다');process.exit(0);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),dir=mkdtempSync(join(tmpdir(),'focus-order-')),shots=process.argv[2]?resolve(process.argv[2]):dir;
function only(text,part){if(text.split(part).length!==2)throw new Error('Presenter.swift 에서 한 번만 나와야 합니다: '+part.trim().slice(0,60));return text.indexOf(part);}
let code=1;
try{
  mkdirSync(shots,{recursive:true});
  let app=readFileSync(join(root,'presenter/macos/Presenter.swift'),'utf8');
  app=app.slice(0,only(app,'if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")})'));
  const state=`        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first?
            .appendingPathComponent("BrowserSheriff/state.json")`;
  only(app,state);app=app.replace(state,()=>`        URL(fileURLWithPath:${JSON.stringify(join(dir,'state.json'))})`);
  // 마우스 자리만 가짜로 바꾼다. 나머지는 앱 코드 그대로다.
  app=app.replaceAll('NSEvent.mouseLocation','TestMouse.at');const at=only(app,'final class LiveView');
  app=app.slice(0,at)+'enum TestMouse { static var at=NSPoint.zero }\n'+app.slice(at);
  const pins=readFileSync(join(root,'tests/fixtures/pin-ink.swift'),'utf8'),head=pins.slice(0,only(pins,'// 1. 원이 핀 위에 있는가'));
  const parts={'focus-order':head+readFileSync(join(root,'tests/fixtures/focus-order.swift'),'utf8')};
  const sdk=execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim();
  await Promise.all(Object.entries(parts).map(([name,body])=>new Promise((done,fail)=>{
    mkdirSync(join(dir,name));writeFileSync(join(dir,name,'main.swift'),app+body);
    execFile('swiftc',[join(dir,name,'main.swift'),'-swift-version','5','-O','-sdk',sdk,'-target',`${process.arch==='x64'?'x86_64':'arm64'}-apple-macos13.0`,'-module-cache-path',join(dir,name,'cache'),
      ...['AppKit','Carbon','ScreenCaptureKit','CoreMedia','CoreImage'].flatMap(n=>['-framework',n]),'-o',join(dir,name,'run')],{encoding:'utf8',maxBuffer:1e8},(error,_,text)=>error?fail(new Error(text)):done());
  })));
  code=0;
  for(const name of Object.keys(parts)){
    const run=spawnSync(join(dir,name,'run'),[shots],{encoding:'utf8',timeout:90000});
    console.log('── '+name);process.stdout.write(run.stdout);
    if(!/^SKIP/m.test(run.stdout)&&(run.status!==0||!/DONE 0 실패/.test(run.stdout)))code=1;
    if(run.signal)console.log('FAIL 죽음: '+run.signal);
  }
}catch(error){code=1;console.error(error.message);}
finally{rmSync(dir,{recursive:true,force:true});}
process.exit(code);
