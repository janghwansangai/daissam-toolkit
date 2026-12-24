// 맥 발표 도우미의 포인터 원 겹침 순서와 핀 그리기 도구를 실제 창으로 검사한다(사용자 요청, 2026-12-24).
//   node tests/e2e/pin-ink.e2e.mjs [그림을 남길 폴더]      화면에 창이 7초쯤 떴다 사라진다. 화면 기록 권한은 쓰지 않는다.
// 앱 코드(Presenter.swift)를 그대로 컴파일한다. 앱을 켜는 마지막 부분만 떼고, 상태 파일은 임시 폴더로 돌려 켜져 있는 앱과 섞이지 않게 한다.
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin'){console.log('맥에서만 됩니다');process.exit(0);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),dir=mkdtempSync(join(tmpdir(),'pin-ink-mac-')),shots=process.argv[2]?resolve(process.argv[2]):dir;
function only(text,part){if(text.split(part).length!==2)throw new Error('Presenter.swift 에서 한 번만 나와야 합니다: '+part.trim().slice(0,60));return text.indexOf(part);}
let code=1;
try{
  mkdirSync(shots,{recursive:true});
  let app=readFileSync(join(root,'presenter/macos/Presenter.swift'),'utf8');
  app=app.slice(0,only(app,'if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")})'));
  const state=`        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first?
            .appendingPathComponent("BrowserSheriff/state.json")`;
  only(app,state);app=app.replace(state,()=>`        URL(fileURLWithPath:${JSON.stringify(join(dir,'state.json'))})`);
  writeFileSync(join(dir,'main.swift'),app+readFileSync(join(root,'tests/fixtures/pin-ink.swift'),'utf8'));
  const sdk=execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim();
  const made=spawnSync('swiftc',[join(dir,'main.swift'),'-swift-version','5','-O','-sdk',sdk,'-target',`${process.arch==='x64'?'x86_64':'arm64'}-apple-macos13.0`,'-module-cache-path',join(dir,'cache'),
    ...['AppKit','Carbon','ScreenCaptureKit','CoreMedia','CoreImage'].flatMap(n=>['-framework',n]),'-o',join(dir,'pin-ink')],{encoding:'utf8'});
  if(made.status!==0)throw new Error(made.stderr);
  const run=spawnSync(join(dir,'pin-ink'),[shots],{encoding:'utf8',timeout:90000});
  process.stdout.write(run.stdout);
  code=run.status===0&&/DONE 0 실패/.test(run.stdout)?0:1;
  if(run.signal)console.log('FAIL 죽음: '+run.signal);
}catch(error){console.error(error.message);}
finally{rmSync(dir,{recursive:true,force:true});}
process.exit(code);
