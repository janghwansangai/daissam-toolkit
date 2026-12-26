// 확대한 채 마우스를 옮길 때 가장자리가 깜박이지 않는지, 화면에 실제로 나온 프레임을 하나하나 세어 본다(사용자 보고, 2026-12-25).
//   node tests/e2e/zoom-follow.e2e.mjs [그림을 남길 폴더] [다른 Presenter.swift]
// 색 무늬가 화면을 45초쯤 덮는다. 화면 기록 권한이 있어야 하고(없으면 건너뜀), 사용자의 마우스는 움직이지 않는다.
// 멈춘 화면만 재던 예전 시험은 이 깜박임을 보지 못했다. 두 번째 인자로 고치기 전 코드를 주면 실패해야 한다.
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {execFileSync,execFile,spawn} from 'node:child_process';import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
if(process.platform!=='darwin'){console.log('맥에서만 됩니다');process.exit(0);}
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),dir=mkdtempSync(join(tmpdir(),'zoom-follow-')),out=process.argv[2]?resolve(process.argv[2]):dir;
const source=process.argv[3]?resolve(process.argv[3]):join(root,'presenter/macos/Presenter.swift');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function only(text,part){if(text.split(part).length!==2)throw new Error('한 번만 나와야 합니다: '+part.trim().slice(0,60));return text.indexOf(part);}
let watcher,code=1,failed=0;
const check=(name,ok,detail='')=>{if(!ok)failed++;console.log((ok?'PASS ':'FAIL ')+name+(detail?' — '+detail:''));};
try{
  mkdirSync(out,{recursive:true});
  let app=readFileSync(source,'utf8');
  app=app.slice(0,only(app,'if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")})'));
  const state=`        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first?
            .appendingPathComponent("BrowserSheriff/state.json")`;
  only(app,state);app=app.replace(state,()=>`        URL(fileURLWithPath:${JSON.stringify(join(dir,'state.json'))})`);
  // 마우스 자리만 가짜로 바꾼다. 나머지는 앱 코드 그대로다.
  if(app.split('NSEvent.mouseLocation').length<8)throw new Error('마우스 자리를 읽는 곳을 찾지 못했습니다');
  app=app.replaceAll('NSEvent.mouseLocation','TestMouse.at');const at=only(app,'final class LiveView');
  app=app.slice(0,at)+'enum TestMouse { static var at=NSPoint.zero }\n'+app.slice(at);
  const pins=readFileSync(join(root,'tests/fixtures/pin-ink.swift'),'utf8'),head=pins.slice(0,only(pins,'// 1. 원이 핀 위에 있는가'));
  const parts={drive:app+head+readFileSync(join(root,'tests/fixtures/zoom-drive.swift'),'utf8'),watch:readFileSync(join(root,'tests/fixtures/zoom-watch.swift'),'utf8')};
  const sdk=execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim();
  // 실행 파일 이름이 같으면 화면 캡처가 둘을 한 앱으로 보고 무늬까지 확대에서 뺀다. 이름을 다르게 둔다.
  await Promise.all(Object.entries(parts).map(([name,body])=>new Promise((done,fail)=>{
    mkdirSync(join(dir,name));writeFileSync(join(dir,name,'main.swift'),body);
    execFile('swiftc',[join(dir,name,'main.swift'),'-swift-version','5','-O','-sdk',sdk,'-target',`${process.arch==='x64'?'x86_64':'arm64'}-apple-macos13.0`,'-module-cache-path',join(dir,name,'cache'),
      ...['AppKit','Carbon','ScreenCaptureKit','CoreMedia','CoreImage'].flatMap(n=>['-framework',n]),'-o',join(dir,name,'zoom-'+name)],{encoding:'utf8',maxBuffer:1e8},(error,_,text)=>error?fail(new Error(text)):done());
  })));
  let said='';watcher=spawn(join(dir,'watch','zoom-watch'),[out]);watcher.stdout.on('data',d=>said+=d);const gone=new Promise(r=>watcher.on('exit',r));
  for(let i=0;i<60&&!/READY|NO /.test(said);i++)await wait(100);
  if(!said.includes('READY')){console.log('SKIP 화면을 읽지 못해 재지 않음 '+said.trim());code=0;throw null;}
  const drive=await new Promise(done=>execFile(join(dir,'drive','zoom-drive'),[out,String(watcher.pid)],{encoding:'utf8',timeout:80000},(error,text)=>done({error,text})));
  watcher.kill('SIGINT');await gone;
  if(/^SKIP/m.test(drive.text)){console.log(drive.text.trim());code=0;throw null;}
  if(!drive.text.includes('DRIVEN')||!existsSync(join(out,'frames.csv')))throw new Error('움직이는 시험이 끝나지 않았습니다: '+drive.text+(drive.error?.message??''));
  check('확대가 매번 켜진다',!/^FAIL/m.test(drive.text));
  // 프레임: 시각, 왼 · 오른 · 아래 · 위 띠의 폭, 가운데 색 둘, 표의 자리, 필기의 자리, 밝은 넓이(pt²), 오른쪽 한 점의 색 둘
  const frames=readFileSync(join(out,'frames.csv'),'utf8').split('\n').map(l=>l.split(',').map(Number)),radius=Number(drive.text.match(/RADIUS ([\d.]+)/)[1]);
  const size=execFileSync('osascript',['-l','JavaScript','-e','ObjC.import("AppKit");const s=$.NSScreen.screens.objectAtIndex(0).frame.size;s.width+" "+s.height'],{encoding:'utf8'}).split(' ').map(Number);
  const page=[size[0]/2-30,Math.round(size[1]*0.28)],apart=60;let total=0,torn=0,slowest=1e9,drift=0,late=0,pairs=0,off=0,rests=0,hole=1,rings=0;
  console.log('상태     배율  움직임  프레임  띠  가장 넓은 띠(왼/오/아/위)  갱신/초  필기 어긋남  멈춘 자리   CPU');
  for(const line of readFileSync(join(out,'marks.csv'),'utf8').split('\n')){
    const [mode,lv,kind,a,b,cpu,x,y]=line.split(',').map((v,i)=>i===0||i===2?v:Number(v)),mine=frames.filter(f=>f[0]>=a+0.05&&f[0]<=b);
    const bad=mode==='focus'?0:mine.filter(f=>Math.max(...f.slice(1,5))>=2).length,wide=[1,2,3,4].map(i=>Math.max(0,...mine.map(f=>f[i])));
    const rate=mine.filter((f,i)=>i&&(Math.abs(f[5]-mine[i-1][5])>0.02||Math.abs(f[6]-mine[i-1][6])>0.02)).length/(b-a);
    // 필기와 표의 사이는 배율만큼만 벌어져야 한다. 둘이 다른 순간에 그려지면 어긋난다.
    const seen=mine.filter(f=>f[7]>=0&&f[9]>=0),gaps=seen.map(f=>Math.hypot(f[9]-f[7]-apart*lv,f[10]-f[8])),slip=Math.max(0,...gaps);
    // 멈춘 뒤: 마우스 밑의 점은 제자리에 있고 나머지는 그 점에서 배율만큼 멀어진다.
    const last=frames.filter(f=>f[0]<=b+0.19).at(-1),want=[x+(page[0]-x)*lv,y+(page[1]-y)*lv],still=mode!=='focus'&&last[7]>=0?Math.hypot(last[7]-want[0]+0.5,last[8]-want[1]+0.5):null;
    if(mode==='focus'){hole=Math.min(hole,...mine.map(f=>f[11]/(Math.PI*radius*radius)));rings+=mine.length;}
    else if(lv>1){total+=mine.length;torn+=bad;if(kind==='fast')slowest=Math.min(slowest,rate);if(mode!=='solo'){drift=Math.max(drift,slip);late+=gaps.filter(g=>g>2.5).length;pairs+=seen.length;}if(still!==null){off=Math.max(off,still);rests++;}}
    console.log(`${mode.padEnd(8)}${String(lv).padStart(4)}  ${kind.padEnd(7)}${String(mine.length).padStart(5)}${String(bad).padStart(5)}  ${wide.join('/').padStart(20)}${rate.toFixed(0).padStart(10)}${(seen.length&&mode!=='solo'&&mode!=='focus'?slip.toFixed(1):'·').padStart(11)}${(still===null?'·':still.toFixed(1)).padStart(11)}${cpu.toFixed(0).padStart(7)}%`);
  }
  check('움직이는 동안 네 가장자리에 덮이지 않은 띠가 없다',total>600&&torn===0,`프레임 ${total}장 가운데 ${torn}장`);
  check('끊기지 않고 따라온다(1초에 45번 이상)',slowest>=45,`가장 느린 구간 ${slowest.toFixed(0)}번`);
  // 필기와 확대 그림은 다른 창이라 드물게(잰 값 0.7~1.5%) 한 프레임(1/120초) 갈린다.
  check('필기가 화면과 함께 움직인다',pairs>200&&late/pairs<=0.03,`${pairs}장 가운데 ${late}장이 한 박자 갈림, 가장 큰 어긋남 ${drift.toFixed(1)}pt`);
  check('멈추면 마우스 밑의 점이 제자리에 있다',rests>4&&off<=1.5,`${rests}곳에서 가장 큰 어긋남 ${off.toFixed(2)}pt`);
  check('집중 모드의 밝은 원이 비지 않는다',rings>100&&hole>=0.95,`가장 빈 때 ${(hole*100).toFixed(0)}% 채워짐`);
  // 화면이 잇달아 바뀌고 멈춘 뒤의 흐린 배경. 멈추기 전 마지막 화면과 같은 색이어야 한다.
  const calm=drive.text.match(/FLIPS (.+)/)[1].split(',').map(Number).map(t=>frames.filter(f=>f[0]<=t).at(-1)),stale=calm.slice(1).filter(f=>Math.hypot(f[12]-calm[0][12],f[13]-calm[0][13])>12).length;
  check('집중 모드의 흐린 배경이 앞 화면에 머물지 않는다',calm.length===9&&stale===0,`화면을 8번 넘겨 ${stale}번 옛 배경이 남음`);
  code=failed?1:0;console.log(`DONE ${failed} 실패`);
}catch(error){if(error){code=1;console.error(error.message);}}
finally{if(watcher&&watcher.exitCode===null)watcher.kill('SIGKILL');rmSync(dir,{recursive:true,force:true});}
process.exit(code);
