// 다있쌤판서통합앱(필통)의 자리 셈과 그림을 맥 앱 코드로 검사한다(사용자 요청, 2026-12-26). 창을 화면에 올리지 않으므로 아무 때나 돌려도 된다.
//   node tests/e2e/suite.e2e.mjs [그림을 남길 폴더]
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin'){console.log('맥에서만 됩니다');process.exit(0);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),dir=mkdtempSync(join(tmpdir(),'suite-mac-')),shots=process.argv[2]?resolve(process.argv[2]):dir;
let code=1;
try{
  mkdirSync(shots,{recursive:true});
  const all=readFileSync(join(root,'presenter/macos/Presenter.swift'),'utf8'),end=all.indexOf('if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")})');
  if(end<0)throw new Error('앱을 켜는 부분을 찾지 못했습니다');
  const state=`.appendingPathComponent("BrowserSheriff/state.json")`;if(all.split(state).length!==2)throw new Error('상태 파일 자리를 찾지 못했습니다');
  writeFileSync(join(dir,'main.swift'),all.slice(0,end).replace(state,()=>`.appendingPathComponent("BrowserSheriff-test-none/none/state.json")`)+readFileSync(join(root,'tests/fixtures/suite.swift'),'utf8'));
  const sdk=execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim();
  execFileSync('swiftc',[join(dir,'main.swift'),'-swift-version','5','-O','-sdk',sdk,'-target',`${process.arch==='x64'?'x86_64':'arm64'}-apple-macos13.0`,'-module-cache-path',join(dir,'cache'),
    ...['AppKit','Carbon','ScreenCaptureKit','CoreMedia','CoreImage'].flatMap(n=>['-framework',n]),'-o',join(dir,'run')],{stdio:['ignore','ignore','pipe'],maxBuffer:1e8});
  const run=spawnSync(join(dir,'run'),[shots],{encoding:'utf8',timeout:60000});process.stdout.write(run.stdout);
  // 단추 자리는 윈도우와 한 글자도 다르지 않아야 한다(tests/pin-ink.test.mjs 가 같은 값을 본다)
  const same=createHash('sha256').update(readFileSync(join(shots,'layout.txt'))).digest('hex')===readFileSync(join(root,'tests/fixtures/suite-layout.sha256'),'utf8').trim();console.log((same?'PASS ':'FAIL ')+'단추 자리가 윈도우와 같다');
  code=run.status===0&&/DONE 0 실패/.test(run.stdout)&&same?0:1;if(run.signal||code)console.log('끝남',run.status,run.signal,run.stderr.slice(-800));
}catch(error){console.error(String(error.stderr||error.message).slice(-3000));}
finally{rmSync(dir,{recursive:true,force:true});}
process.exit(code);
