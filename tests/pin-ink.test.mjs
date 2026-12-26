// 핀 위에 그리기(화살표 · 사각형 · 클릭 표시 · 지우개)와 포인터 원의 겹침 순서(사용자 요청, 2026-12-24).
// 윈도우는 맥에서 켜 볼 수 없으므로 Presenter.cs 의 코드를 그대로 떼어 가짜 창 위에서 돌려 본다(dotnet 이 있을 때).
// 맥 앱은 tests/e2e/pin-ink.e2e.mjs 가 실제 창으로 검사한다. 여기서는 두 앱의 숫자가 같은지를 함께 본다.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';import {tmpdir,homedir} from 'node:os';import {join} from 'node:path';

const cs=readFileSync('presenter/windows/Presenter.cs','utf8'),swift=readFileSync('presenter/macos/Presenter.swift','utf8');
function block(text,from){let depth=0;for(let i=from;i<text.length;i++){if(text[i]==='{')depth++;else if(text[i]==='}'){depth--;if(!depth)return text.slice(from,i+1);}}throw new Error('괄호가 맞지 않습니다');}
function take(sig,text=cs){const at=text.indexOf(sig);assert.ok(at>=0,'찾지 못함: '+sig);return sig+block(text,text.indexOf('{',at+sig.length-1)).slice(sig.endsWith('{')?1:0);}
const between=(text,a,b)=>{const at=text.indexOf(a);assert.ok(at>=0,'찾지 못함: '+a);return text.slice(at,text.indexOf(b,at));};
const numbers=text=>(text.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);

test('클릭 표시와 화살표는 맥과 윈도우가 같은 숫자로 그린다',()=>{
  for(const [mac,win] of [['static let hand:[[CGFloat]]=','float[][] Hand='],['static let folds:[[CGFloat]]=','float[][] Folds='],['static let rays:[[CGFloat]]=','float[][] Rays=']]){
    const a=swift.slice(swift.indexOf(mac)+mac.length),b=cs.slice(cs.indexOf(win)+win.length);
    const left=numbers(a.slice(0,a.indexOf(']]'))),right=numbers(b.slice(0,b.indexOf('};')));
    assert.ok(left.length>=12);assert.deepEqual(left,right,mac);
  }
  // 번호 자리는 이미지 편집기(hand.js)와도 같다
  const badge=numbers(between(readFileSync('extension/lib/hand.js','utf8'),'BADGE = [',']').split('[')[1]);assert.deepEqual(badge,[76,99,25]);
  assert.deepEqual(numbers(between(swift,'static let badge:[CGFloat]=[',']\n').split('=[')[1]),badge);assert.deepEqual(numbers(between(cs,'float[] Badge={','}').split('{')[1]),badge);
  assert.match(swift,/size\*0\.024/);assert.match(cs,/size\*\.024f/);
  assert.match(swift,/8\+width\*2\.6/);assert.match(cs,/8\+width\*2\.6f/);
  assert.match(swift,/strip = NSSize\(width:392,height:72\)/);assert.match(cs,/StripWide=392,StripTall=72/);
  assert.match(swift,/rub: CGFloat = 9/);assert.match(cs,/Rub=9/);
});

test('두 앱 모두 같은 글쇠로 도구를 고른다',()=>{
  const code={v:9,p:35,l:37,a:0,o:31,r:15,m:46,t:17,c:8,e:14},kind={p:0,o:1,l:2,m:3,t:4,a:5,r:6,c:7,e:8};
  const name={p:'pen',o:'ellipse',l:'line',m:'mosaic',t:'text',a:'arrow',r:'rect',c:'stamp',e:'eraser'};
  for(const k of Object.keys(kind)){
    assert.match(swift,new RegExp(`case ${code[k]}: pin\\.inkTap\\(\\.tool\\(\\.${name[k]}\\)\\)`),'맥 '+k);
    assert.ok(cs.includes(`key==Keys.${k.toUpperCase()})InkTap("t${kind[k]}")`),'윈도우 '+k);
  }
  assert.match(swift,/case 9: pin\.inkTap\(\.pick\)/);assert.ok(cs.includes('key==Keys.V)InkTap("pick")'));
});

test('집중 모드 > 화면 조각 > 판서의 차례로 위에 보이고, 포인터 원은 그 위다',()=>{
  // 사용자 결정(2026-12-26). 발표 화면 < 판서(+2) < 핀(+3) < 집중 덮개(+4) < 포인터 원(+5) < 도구 상자 · 조각 내기 덮개(+6)
  const level=name=>Number(new RegExp(`static var ${name}: NSWindow\\.Level \\{ NSWindow\\.Level\\(rawValue: NSWindow\\.Level\\.screenSaver\\.rawValue\\+(\\d)\\)`).exec(swift)[1]);
  assert.deepEqual(['boardLevel','level','veilLevel','ringLevel','snipLevel'].map(level),[2,3,4,5,6]);
  assert.match(swift,/level=Pin\.ringLevel/);assert.match(take('final class VeilWindow',swift),/level=Pin\.veilLevel/);
  // 윈도우의 층: 판서 0 · 핀 1 · 덮개 2 · 원 3
  const layer=take('int LayerOf(IntPtr window){');
  for(const [form,at] of [['board',0],['spot',2],['pointer',3]])assert.match(layer,new RegExp(`${form}\\.Handle==window\\)return ${at};`));
  assert.match(layer,/pin\.Handle==window\)return 1;/);
  // 덮개는 자기 자신을 다시 찍으면 끝없이 어두워진다. 읽는 화면에서 빠졌는지 확인한 뒤에만 켠다.
  assert.match(take('final class UnderFeed',swift),/guard must\.isSubset\(of:/);
  assert.doesNotMatch(take('final class LiveView: NSView',swift),/ringColor|pointerSize/,'발표 화면 안에 원을 그리면 핀 뒤로 숨는다');
  const update=take('void UpdateView(){');
  assert.doesNotMatch(update,/pointer\.Hide\(\)|RaisePins|BringToFront/,'집중 모드에서 원을 숨기거나 핀을 끌어올리지 않는다');
  assert.match(update,/KeepLenses\(\);KeepOrder\(\);/);
  assert.match(update,/pointer\.Wear\(focus\?focusRadius\*2\+PointerWindow\.Frame:ringSpan,focus\)/);
});

test('판서 도구 상자는 맥과 윈도우가 같은 도구 · 글 · 자리 · 그림을 쓴다',()=>{
  const mac=take('enum BoxKit {',swift),win=take('static class BoardKit {'),tools=between(take('enum Board {',swift),'static let tools: [(Mark.Kind,String,String)] = [','\n    static let prefix');
  const kinds={pen:0,ellipse:1,line:2,mosaic:3,text:4,arrow:5,rect:6,stamp:7,eraser:8,marker:9,star:10,under:11,fade:12,count:13};
  const list=[...tools.matchAll(/\(\.(\w+),"[^"]*","([^"]+)"\)/g)].map(m=>[kinds[m[1]],m[2]]);assert.equal(list.length,14);
  const order=numbers(between(win,'Order={','}').slice(6)),hints=[...between(win,'Hints={','};').matchAll(/"([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(list.map(x=>x[0]),order,'도구의 차례');for(const [kind,hint] of list)assert.equal(hints[kind],hint);
  assert.deepEqual([...mac.matchAll(/case \.(undo|redo|clear|mouse|wipe|save|fix|close|pick)(?:\([^)]*\))?: return ([^\n]+)/g)].filter(m=>m[2].includes('"')&&!m[2].startsWith('[')).map(m=>[...m[2].matchAll(/"([^"]+)"/g)].map(q=>q[1])).flat().filter(text=>!win.includes('"'+text.replaceAll('\\(key)','"+combo+"')+'"')),[],'단추 이름');
  // 글쇠: 단축키는 오가고(Switch), 도크는 켜고 끈다(Toggle). 켤 때의 안내 글도 같다
  assert.match(swift,/case 6,7: boardSwitch\(\)/);assert.match(swift,/case "board": boardAction\(\)/);assert.match(cs,/name=="board"\)SwitchBoard\(\)/);assert.match(cs,/case "board": ToggleBoard\(\)/);assert.match(cs,/Dispatch\(SwitchBoard\)/);
  for(const text of [swift,cs])assert.ok(text.includes(': 마우스 ↔ 쓰기 · "+('));
  // 짧은 글쇠(사용자 요청, 2026-12-26): 두 앱과 사이드바가 같은 것을 말하고, 판서를 켜고 끌 때만 얻고 돌려준다
  const swap=swift.match(/static let swap=\["alt\+([A-Z])"/)[1];assert.equal(swap.charCodeAt(0),Number(cs.match(/SwapKeys=\{(0x\w+)/)[1]));assert.equal(swap,'A');
  assert.match(readFileSync('extension/panel.js','utf8'),/boardSwap\|\|'alt\+A'/);assert.ok(!take('func moveBoard(',swift).includes('syncSwap')&&!take('func boardSwitch(',swift).includes('syncSwap'));
  assert.equal(swift.match(/ syncSwap\(\)/g).length,3);assert.equal(cs.match(/SyncSwap\(\)/g).length,3);
  for(const text of ['↶: 지난 판서','Esc: 끝내기','누르면 다시 씁니다 ('])assert.ok(swift.includes('"'+text)&&cs.includes('"'+text),text);
  for(const text of ['화면 위에 쓰기','흰 칠판','모눈 칠판','초록 칠판'])assert.ok(win.includes(`"${text}"`)&&swift.includes(`"${text}"`),text);
  // 숨었을 때의 연필: 두 앱이 같은 꼭짓점 · 빛깔을 쓰고, 다있쌤 책갈피의 초록 · 연두로 돌아가지 않는다(사용자 보고: 구분이 안 된다)
  const table=[...between(mac,'static let pencil: [(Int,[CGFloat])] = [','static let rim').matchAll(/\((0x\w{6}),\[([^\]]+)\]\)/g)];assert.equal(table.length,9);
  assert.deepEqual(table.map(m=>m[1]),between(win,'PencilInk={','}').match(/0x\w{6}/g));
  assert.deepEqual(table.map(m=>numbers(m[2])),[...between(win,'float[][] Pencil={','};').matchAll(/new float\[\]\{([^}]*)\}/g)].map(m=>numbers(m[1].replace(/f/g,''))));
  assert.deepEqual(numbers(between(mac,'static let rim: [CGFloat] = [',']\n').split('= [')[1]),numbers(between(win,'float[] Rim={','}').split('{')[1].replace(/f/g,'')));
  for(const name of ['navy','night','sun','paper','milk','scrawl'])assert.equal(mac.match(new RegExp(name+'=(0x\\w{6})'))[1],win.match(new RegExp(name[0].toUpperCase()+name.slice(1)+'=(0x\\w{6})'))[1],name);
  // 넓은 단추 둘의 글 · 쉬는 연필의 빛깔 · 자리 셈
  for(const word of ['마우스','다시 쓰기','지우고 마우스','새로 쓰기'])assert.ok(between(mac,'static func label(','\n').includes(`"${word}"`)&&between(win,'string Label(','\n').includes(`"${word}"`),word);
  // 머리와 접힌 연필은 누르면 할 일이 아니라 지금 상태를 적는다(사용자 요청, 2026-12-26). 맥의 다시 그리기 신호는 켠 값을 되읽지 않는다(27.2 에서 늘 거짓)
  assert.match(mac,/static func mode\(writing: Bool\) -> String \{ writing \? "판서" : "마우스" \}/);assert.match(win,/string Mode\(bool writing\)\{return writing\?"판서":"마우스";\}/);
  assert.equal(swift.match(/BoxKit\.mode\(writing:board\.writing\)/g).length,2);assert.equal(cs.match(/BoardKit\.Mode\(board\.Writing\)/g).length,2);
  assert.doesNotMatch(swift,/needsDisplay: Bool \{ didSet/);assert.match(swift,/if newValue \{ board\?\.kit\?\.face\.needsDisplay=true \}/);
  assert.deepEqual(between(mac,'faded: [Int] = [','\n').match(/0x\w{6}/g),between(win,'Faded={','}').match(/0x\w{6}/g));
  assert.match(mac,/room-99\)\/rows\(more\)/);assert.match(win,/room-99\)\/Rows\(more\)/);assert.match(mac,/34\*rows\(more\)\+99/);assert.match(win,/34\*Rows\(more\)\+99/);assert.match(mac,/more \? 15 : 14/);assert.match(win,/more\?15:14/);
  // ‘다른 모니터’: 이름 · 안내 · 하는 일이 같다
  assert.match(mac,/\.screen \? "다른 모니터"/);assert.match(win,/act=="screen"\?"다른 모니터"/);assert.equal(mac.match(/case \.screen: return "([^"]+)"/)[1],win.match(/act=="screen"\)return "([^"]+)"/)[1]);
  assert.match(mac,/thin: CGFloat = 22/);assert.match(win,/Thin=22/);
  assert.doesNotMatch(take('final class BoxView: NSView {',swift),/Pin\.lime|Pin\.deep/);assert.doesNotMatch(take('sealed class BoxForm:Form {'),/Lime|23,59,54/);
  // 그림의 꼭짓점
  for(const [a,b] of [['marker','t9'],['under','t11'],['fade','t12']])assert.deepEqual(numbers(between(mac,`case .tool(.${a}): return`,']\n')),art(win,b),a);
  for(const a of ['ground','mouse','save','fix'])assert.deepEqual(numbers(between(mac,`case .${a}: return [(`,'\n')),art(win,a),a);
  assert.deepEqual(numbers(between(take('enum Board {',swift),'static let hefts: [(CGFloat,CGFloat)] = [(3,','\n').split('=')[1]),numbers(between(win,'Hefts={','};').slice(6)));
  // 확대 줄의 자리 · 글, 그리고 확대의 자리 셈
  assert.deepEqual(numbers(between(mac,'x:[6,28,56]',',height').replace('y:y+1','')),numbers([...win.matchAll(/new float\[\]\{(6,28,56|21,27,22)\}/g)].map(m=>m[1]).join(',')));
  assert.match(mac,/zooms: \[BoxHit\] = \[\.smaller,\.actual,\.larger\]/);assert.match(win,/Zooms=\{"smaller","actual","larger"\}/);
  assert.equal(mac.match(/slate = "([^"]+)"/)[1],win.match(/Slate="([^"]+)"/)[1]);
  for(const act of ['smaller','actual','larger'])assert.equal(mac.match(new RegExp('case \\.'+act+': return slated \\? slate : "([^"]+)"'))[1].replace('⌃⌥','Ctrl + Alt'),win.match(new RegExp('act=="'+act+'"\\)return "([^"]+)"'))[1],act);
  const near=text=>text.replace(/CGFloat|float|Math\.|static|func|public|return|Double|\(double\)|[\s;_]/g,'').toLowerCase();
  const loupe=take('enum Loupe {',swift),glass=take('static class Loupe {');
  for(const line of ['level*2+','level*2-'])assert.ok(near(loupe).includes(line)&&near(glass).includes(line),line);
  assert.ok(near(loupe).includes('corner(held,from)+mouse/from-mouse/to))/(1-1/to)')&&near(glass).includes('corner(held,from)+mouse/from-mouse/to))/(1-1/to)'));
  assert.match(loupe,/most: CGFloat = 4/);assert.match(glass,/Most=4/);
  // 판서로 켠 확대는 ‘발표 중’ 으로 알리지 않는다
  assert.match(swift,/"presenting":active && !quiet/);assert.match(cs,/presenting=active&&!quiet/);
  assert.match(swift,/hold = 1\.2, fade = 0\.6/);assert.match(win,/Hold=1\.2,Fade=0\.6/);
  assert.match(swift,/w\*2\+10|width\*2\+10/);assert.match(cs,/width\*2\+10/);assert.match(swift,/size\*0\.7/);assert.match(cs,/size\*\.7f/);
});
function art(win,act){return [...between(win,`if(act=="${act}")return new float`,'\n').matchAll(/new float\[\]\{([^}]*)\}/g)].flatMap(m=>numbers(m[1].replace(/f/g,'')).slice(1));}

test('판서 단축키는 확장이 견주는 글에 섞이지 않고 따로 실린다',()=>{
  assert.match(cs,/Order=\{"present","focus","snip","clip","clear","unlock"\}/);assert.match(cs,/All=\{"present","focus","snip","clip","clear","unlock","board"\}/);
  assert.match(cs,/\{"board","ctrl\+alt\+W"\}/);assert.match(swift,/"board":"ctrl\+alt\+W"/);
  assert.match(cs,/boardKey=combos\["board"\]\.Text\(\)/);assert.match(cs,/case "board": ToggleBoard\(\); break;/);assert.match(swift,/case "board"/);
  assert.doesNotMatch(take('static string Text(System.Collections.Generic.Dictionary<string,Combo> set){'),/All/);
});

test('화면을 찍는 동안 단축키가 또 눌려도 덮개를 두 벌 만들지 않는다',()=>{
  assert.match(swift,/guard snip==nil, !snipping else \{ reportSnip\(ticket,""\); return \}/);
  assert.match(cs,/if\(snipper!=null\|\|snipping\)\{ReportSnip\(ticket,""\);return;\}/);
});

const dotnet=[process.env.DOTNET,join(homedir(),'.dotnet','dotnet'),'/usr/local/share/dotnet/dotnet','/usr/local/bin/dotnet'].find(p=>p&&existsSync(p));
test('윈도우 핀 그리기를 가짜 창 위에서 돌린다(실제 C# 코드)',{skip:dotnet?false:'dotnet 이 없어 건너뜀'},()=>{
  const from=cs.indexOf('  partial class PinForm:Form {'),to=cs.indexOf('  sealed class SnipForm:Form {');
  const pin=cs.slice(from,to)+take('  sealed class SnipForm:Form {')+'\n';
  const order=['IntPtr[] OverlayWindows(bool withLenses){','int LayerOf(IntPtr window){','void Stacked(out List<IntPtr> windows,out List<int> layers){','IntPtr RaiseOurs(){','void KeepOrder(){','void TuckLens(ZoomLens lens,IntPtr lowest){','void TuckLenses(){'].map(sig=>take(sig)).join('\n')+'\n'+cs.match(/const uint Quietly=0x\w+;/)[0];
  const zoom=['void StartTimer(){','void Promote(){','bool StartQuiet(){','public float LevelOf(Rectangle stage){','public void BoardWheel(int delta){','public void BoardZoom(float wanted,bool aim){','public void Grip(Point at){','public void BoardLeaving(){','void SyncBoard(){','void Wheel(short delta,bool shift){','float LevelAt(Screen where){','bool AnyZoom(){','void SetLevel(Screen where,float level,Point cursor){','void ShowLens(ZoomLens lens){','void ClearZooms(){','void SyncLensLeave(){','void EscapeKey(){','void UpdateView(){','void Stop(){'].map(sig=>take(sig)).join('\n');
  const run=readFileSync('tests/fixtures/pin-ink.cs','utf8')
    .replace('/*KIT*/',[take('sealed class Mark {'),take('static class InkShape {'),take('static class InkKit {'),take('static class InkPaint {')].join('\n'))
    .replace('/*PIN*/',()=>pin).replace('/*GLASS*/',()=>take('sealed class Glass:IDisposable {'))
    .replace('/*LOOK*/',()=>take('public Point Corner {')+'\n'+take('public bool Look(float level,Point cursor){'))
    .replace('/*ZOOM*/',()=>zoom).replace('/*WHEEL*/',()=>['PinForm.BoardForm RestingBoard {','public void SyncWheelHook(){','IntPtr WheelHook(int code,IntPtr message,IntPtr data){','bool boardHeld=false;      //','IntPtr KeyHook(int code,IntPtr message,IntPtr data){'].map(sig=>sig.startsWith('bool board')?'bool boardHeld=false;':take(sig)).join('\n'))
    .replace('/*HOST*/',()=>cs.slice(cs.indexOf('    PinForm.BoardForm board;'),cs.indexOf('    static float ScaleOf(Point at){')).replace('PinForm.BoardForm board;List<PinForm.BoardForm.Kept> boardLeft','public PinForm.BoardForm board;public List<PinForm.BoardForm.Kept> boardLeft').replace('void OpenBoard()','public void OpenBoard()')).replace('/*ORDER*/',()=>'long orderAgain=0;\n'+order);
  const dir=mkdtempSync(join(tmpdir(),'pin-ink-'));
  try{
    writeFileSync(join(dir,'run.cs'),run);writeFileSync(join(dir,'board.cs'),readFileSync('tests/fixtures/board.cs','utf8'));
    writeFileSync(join(dir,'ink.csproj'),'<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><Nullable>disable</Nullable><ImplicitUsings>disable</ImplicitUsings><NoWarn>CS0067;CS0649;CS0169;CS0414;CS0109;CS0108</NoWarn><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="run.cs" /><Compile Include="board.cs" /></ItemGroup></Project>');
    let out;
    try{ out=execFileSync(dotnet,['run','-v','q','-nologo'],{cwd:dir,encoding:'utf8',timeout:Number(process.env.LIMIT||180000),env:{...process.env,DOTNET_CLI_TELEMETRY_OPTOUT:'1',DOTNET_NOLOGO:'1'}}); }
    catch(error){ assert.fail(String(error.stdout||'')+String(error.stderr||error.message)); }
    if(process.env.SHOW)console.log(out);
    assert.match(out,/ALL PASS/,out);assert.doesNotMatch(out,/^FAIL/m,out);
  }finally{ if(!process.env.KEEP)rmSync(dir,{recursive:true,force:true});else console.log('남겨 둔 폴더',dir); }
});
