// 핀 위에 그리기(화살표 · 사각형 · 클릭 표시 · 지우개)와 포인터 원의 겹침 순서(사용자 요청, 2026-12-24).
// 윈도우는 맥에서 켜 볼 수 없으므로 Presenter.cs 의 코드를 그대로 떼어 가짜 창 위에서 돌려 본다(dotnet 이 있을 때).
// 맥 앱은 tests/e2e/pin-ink.e2e.mjs 가 실제 창으로 검사한다. 여기서는 두 앱의 숫자가 같은지를 함께 본다.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {tmpdir,homedir} from 'node:os';import {join} from 'node:path';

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
  assert.deepEqual([...mac.matchAll(/case \.(undo|redo|clear|mouse|wipe|save|fix|close|pick)(?:\([^)]*\))?: return ([^\n]+)/g)].filter(m=>m[2].includes('"')&&!m[2].startsWith('[')).map(m=>[...m[2].matchAll(/"([^"]+)"/g)].map(q=>q[1])).flat().filter(text=>!win.includes('"'+text.replaceAll('\\(key)','"+combo+"').replaceAll('\\(quick)','"+quick+"')+'"')),[],'단추 이름');
  // 글쇠: 단축키는 오가고(Switch), 도크는 켜고 끈다(Toggle). 켤 때의 안내 글도 같다
  assert.match(swift,/case 6,7: boardSwitch\(\)/);assert.match(swift,/case "board": boardAction\(\)/);assert.match(cs,/name=="board"\)SwitchBoard\(\)/);assert.match(cs,/case "board": ToggleBoard\(\)/);assert.match(cs,/Dispatch\(SwitchBoard\)/);
  for(const text of [swift,cs])assert.ok(text.includes(': 마우스 ↔ 쓰기 · "+('));
  // 짧은 글쇠(사용자 요청, 2026-12-26): 두 앱과 사이드바가 같은 것을 말하고, 판서를 켜고 끌 때만 얻고 돌려준다
  const swap=swift.match(/static let swap=\["alt\+([A-Z])"/)[1];assert.equal(swap.charCodeAt(0),Number(cs.match(/SwapKeys=\{(0x\w+)/)[1]));assert.equal(swap,'A');
  assert.match(readFileSync('extension/panel.js','utf8'),/boardSwap\|\|'alt\+A'/);assert.ok(!take('func moveBoard(',swift).includes('syncSwap')&&!take('func boardSwitch(',swift).includes('syncSwap'));
  // 모두 지우고 새로 쓰기(사용자 요청, 2026-12-26): 같은 때만 듣고, 두 앱과 사이드바가 같은 글쇠를 말한다
  const fresh=[...swift.match(/static let fresh=\["alt\+([A-Z])","ctrl\+([A-Z])"\]/)].slice(1).map(c=>c.charCodeAt(0));assert.deepEqual(fresh,[...cs.match(/FreshKeys=\{(0x\w+),(0x\w+)\}/)].slice(1).map(Number));assert.equal(String.fromCharCode(...fresh),'DE');
  assert.match(swift,/case 9: boardFresh\(\)/);assert.match(cs,/id==FreshId\)\{FreshBoard\(\);return;\}/);assert.match(readFileSync('extension/panel.js','utf8'),/boardFresh\|\|'alt\+D'/);
  for(const text of [swift,cs])for(const word of ['": 지우고 새로 쓰기 · "','" · 지우고 새로 쓰기 (','boardFresh'])assert.ok(text.includes(word),word);
  // 확대한 채 펜을 내려놓으면 마우스를 보던 자리로 옮긴다. 옮기는 곳은 두 앱 모두 한 군데다
  assert.equal(swift.split('CGWarpMouseCursorPosition(').length,2);assert.equal(cs.split('Native.SetCursorPos(').length,2);assert.match(take('func rest()',swift.slice(swift.indexOf('final class BoardWindow'))),/guard writing[^\n]*\n\s*host\?\.settleMouse\(\)/);assert.match(cs,/void BoardRested\(\)\{SettleMouse\(\);/);
  assert.equal(swift.match(/ syncSwap\(\)/g).length,3);assert.equal(cs.match(/SyncSwap\(\)/g).length,3);
  for(const text of ['↶: 지난 판서','Esc: 끝내기','누르면 다시 씁니다 ('])assert.ok(swift.includes('"'+text)&&cs.includes('"'+text),text);
  for(const text of ['화면 위에 쓰기','흰 칠판','모눈 칠판','초록 칠판'])assert.ok(win.includes(`"${text}"`)&&swift.includes(`"${text}"`),text);
  // 숨었을 때의 연필: 두 앱이 같은 꼭짓점 · 빛깔을 쓰고, 다있쌤 책갈피의 초록 · 연두로 돌아가지 않는다(사용자 보고: 구분이 안 된다)
  const table=[...between(mac,'static let pencil: [(Int,[CGFloat])] = [','static let rim').matchAll(/\((0x\w{6}),\[([^\]]+)\]\)/g)];assert.equal(table.length,9);
  assert.deepEqual(table.map(m=>m[1]),between(win,'PencilInk={','}').match(/0x\w{6}/g));
  assert.deepEqual(table.map(m=>numbers(m[2])),[...between(win,'float[][] Pencil={','};').matchAll(/new float\[\]\{([^}]*)\}/g)].map(m=>numbers(m[1].replace(/f/g,''))));
  assert.deepEqual(numbers(between(mac,'static let rim: [CGFloat] = [',']\n').split('= [')[1]),numbers(between(win,'float[] Rim={','}').split('{')[1].replace(/f/g,'')));
  for(const name of ['navy','night','sun','milk','green','cloth','seam','lime','leaf','moss','ink'])assert.equal(mac.match(new RegExp(name+'=(0x\\w{6})'))[1],win.match(new RegExp(name[0].toUpperCase()+name.slice(1)+'=(0x\\w{6})'))[1],name);
  // 넓은 단추 둘의 글 · 쉬는 연필의 빛깔 · 자리 셈
  for(const word of ['마우스','다시 쓰기','지우고 마우스','새로 쓰기'])assert.ok(between(mac,'static func label(','\n').includes(`"${word}"`)&&between(win,'string Label(','\n').includes(`"${word}"`),word);
  // 머리와 접힌 연필은 누르면 할 일이 아니라 지금 상태를 적는다(사용자 요청, 2026-12-26). 맥의 다시 그리기 신호는 켠 값을 되읽지 않는다(27.2 에서 늘 거짓)
  assert.match(mac,/static func mode\(writing: Bool\) -> String \{ writing \? "판서" : "마우스" \}/);assert.match(win,/string Mode\(bool writing\)\{return writing\?"판서":"마우스";\}/);
  assert.equal(swift.match(/BoxKit\.mode\(writing:/g).length,cs.match(/BoardKit\.Mode\(/g).length);
  assert.doesNotMatch(swift,/needsDisplay: Bool \{ didSet/);assert.match(swift,/if newValue \{ board\?\.kit\?\.face\.needsDisplay=true \}/);
  assert.deepEqual(between(mac,'faded: [Int] = [','\n').match(/0x\w{6}/g),between(win,'Faded={','}').match(/0x\w{6}/g));
  // 통합앱(필통): 접힌 크기 · 필통 그림 · 단추의 차례와 설명 · 그림이 같다. 펼친 자리는 아래의 가짜 창 시험과 suite.e2e.mjs 가 같은 셈인지 견준다
  assert.match(mac,/wide: CGFloat = 84, thin: CGFloat = 30, pouch: CGFloat = 72, whole: CGFloat = 138, edge: CGFloat = 8/);assert.match(win,/Wide=84,Thin=30,Pouch=72,Whole=138,Edge=8;/);
  for(const [a,b] of [['purse','Purse'],['flap','Flap']])assert.deepEqual(numbers(between(mac,`static let ${a}: [CGFloat] = [`,']\n').split('= [')[1]),numbers(between(win,`float[] ${b}={`,'}').split('{')[1].replace(/f/g,'')),a);
  const words=text=>[...text.matchAll(/"([^"]*)"/g)].map(m=>m[1]);
  assert.deepEqual(words(between(mac,'static let suite = [',']')),words(between(win,'Suite={','}')));assert.deepEqual(words(between(mac,'static let pad: ','\n')),words(between(win,'Pad={','}')));
  assert.deepEqual([...between(mac,'static let pad: ','\n').matchAll(/",(\d),(\d)/g)].map(m=>[+m[1],+m[2]]),[...between(win,'PadAt={','};').matchAll(/\{(\d),(\d)\}/g)].map(m=>[+m[1],+m[2]]));
  const say=text=>Object.fromEntries([...text.matchAll(/case "(\w+)": return ([^\n]+)/g)].map(m=>[m[1],words(m[2])]));const told=say(take('static func say(_ name: String, on: Bool, writing: Bool, fixed: Bool) -> String {',mac));
  assert.equal(Object.keys(told).length,16);assert.deepEqual(told,say(take('string Say(string name,bool on,bool writing,bool pinned){',win)),'다있쌤 단추의 설명');
  assert.deepEqual(words(between(mac,'static func pinned(','\n')),words(between(win,'string Fixed(','\n')));
  const strokes=text=>numbers(text.replace(/fill|false/g,'0').replace(/true/g,'1').replace(/(\d)f\b/g,'$1'));
  for(const name of Object.keys(told).filter(n=>n!=='home')){
    const a=between(mac,`case ${name==='fix'?'.fix, ':''}.act("${name}"): return [`,'\n').split('return ')[1],b=between(win,name==='fix'?'act=="fix"||act=="@fix"':`act=="@${name}"`,'\n').split('return ')[1].replace('new float[][]','');
    assert.deepEqual(strokes(b),strokes(a),'그림 '+name);
  }
  // 막대가 부르는 일과 크롬에 건네는 말도 같다
  const taps=text=>[...new Set([...text.matchAll(/case ([^:\n]+):/g)].flatMap(m=>words(m[1])))].filter(n=>told[n]).sort();
  assert.ok(taps(take('func suiteTap(_ name: String) {',swift)).length>=12);
  assert.deepEqual(taps(take('func suiteTap(_ name: String) {',swift)),taps(take('public void SuiteTap(string name){')).filter(n=>!['top','bottom','left','right'].includes(n)));
  // 화면 조각 붙이기와 핀 모두 닫기는 같은 핀이다(사용자 요청, 2026-12-26). 확장의 세 도크도 같은 그림을 쓴다
  const pin=name=>between(mac,`case .act("${name}"): return [`,'\n').match(/\[[\d.,]+\]/g);assert.deepEqual(pin('snip').slice(0,2),pin('pins').slice(0,2));assert.notDeepEqual(pin('snip'),pin('pins'));
  const drawn=(file,from,to)=>[...between(readFileSync(new URL('../extension/'+file,import.meta.url),'utf8'),from,to).matchAll(/(?: d="|'path',')([^"']+)/g)].map(m=>m[1]);
  for(const [name,ids] of [['snip',['id="dock-snip"','id="d-snip"','snip:[']],['pins',['id="dock-pins"','id="d-pins"','pins:[']]]){
    const [a,b,c]=[['panel.html','</button>'],['dock.html','</button>'],['sidetab.js',']],']].map(([file,end],i)=>drawn(file,ids[i],end));
    assert.equal(a.length,3,name);assert.deepEqual(b,a,name);assert.deepEqual(c,a,name);
  }
  // 앱이 혼자 할 수 없는 것(스크롤 캡처 · 설정 · 잠그기)은 막대에 두지 않는다(사용자 요청, 2026-12-26)
  assert.doesNotMatch(between(mac,'static let suite = [',']'),/full|settings|lock/);
  for(const text of ['크롬으로 돌아갔습니다 · ','화면 조각을 고른 뒤에 켜 주세요','누르면 다시 씁니다 ('])assert.ok(swift.includes(text)&&cs.includes(text),text);
  // 늘 떠 있는 막대가 윈도우를 끄는 것을 막지 않는다
  assert.match(take('sealed class BoxForm:Form {'),/!done&&e\.CloseReason!=CloseReason\.WindowsShutDown/);
  // 그림의 꼭짓점
  for(const [a,b] of [['marker','t9'],['under','t11'],['fade','t12']])assert.deepEqual(numbers(between(mac,`case .tool(.${a}): return`,']\n')),art(win,b),a);
  for(const a of ['ground','mouse','save'])assert.deepEqual(numbers(between(mac,`case .${a}: return [(`,'\n')),art(win,a),a);
  assert.deepEqual(numbers(between(take('enum Board {',swift),'static let hefts: [(CGFloat,CGFloat)] = [(3,','\n').split('=')[1]),numbers(between(win,'Hefts={','};').slice(6)));
  // 확대 줄의 글, 그리고 확대의 자리 셈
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
  const zoom=['void StartTimer(){','void Promote(){','bool StartQuiet(){','public float LevelOf(Rectangle stage){','public void BoardWheel(int delta){','public void BoardZoom(float wanted,bool aim){','public void Grip(Point at){','void SettleMouse(){','public void BoardLeaving(){','void SyncBoard(){','void Wheel(short delta,bool shift){','float LevelAt(Screen where){','bool AnyZoom(){','void SetLevel(Screen where,float level,Point cursor){','void ShowLens(ZoomLens lens){','void ClearZooms(){','void SyncLensLeave(){','void EscapeKey(){','void UpdateView(){','void Stop(){'].map(sig=>take(sig)).join('\n');
  const run=readFileSync('tests/fixtures/pin-ink.cs','utf8')
    .replace('/*KIT*/',[take('sealed class Mark {'),take('static class InkShape {'),take('static class InkKit {'),take('static class InkPaint {')].join('\n'))
    .replace('/*PIN*/',()=>pin).replace('/*GLASS*/',()=>take('sealed class Glass:IDisposable {'))
    .replace('/*LOOK*/',()=>take('public Point Corner {')+'\n'+take('public bool Look(float level,Point cursor){'))
    .replace('/*ZOOM*/',()=>zoom).replace('/*WHEEL*/',()=>['PinForm.BoardForm RestingBoard {','public void SyncWheelHook(){','IntPtr WheelHook(int code,IntPtr message,IntPtr data){','bool boardHeld=false,escHeld=false;      //','IntPtr KeyHook(int code,IntPtr message,IntPtr data){'].map(sig=>sig.startsWith('bool board')?'bool boardHeld=false,escHeld=false;':take(sig)).join('\n'))
    .replace('/*HOST*/',()=>cs.slice(cs.indexOf('    PinForm.BoardForm board;'),cs.indexOf('    public static float ScaleOf(Point at){')).replace('PinForm.BoardForm board;List<PinForm.BoardForm.Kept> boardLeft','public PinForm.BoardForm board;public List<PinForm.BoardForm.Kept> boardLeft').replace('void OpenBoard()','public void OpenBoard()')).replace('/*ORDER*/',()=>'long orderAgain=0;\n'+order);
  const dir=mkdtempSync(join(tmpdir(),'pin-ink-'));
  try{
    writeFileSync(join(dir,'run.cs'),run);writeFileSync(join(dir,'board.cs'),readFileSync('tests/fixtures/board.cs','utf8'));
    writeFileSync(join(dir,'ink.csproj'),'<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><Nullable>disable</Nullable><ImplicitUsings>disable</ImplicitUsings><NoWarn>CS0067;CS0649;CS0169;CS0414;CS0109;CS0108</NoWarn><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="run.cs" /><Compile Include="board.cs" /></ItemGroup></Project>');
    let out;
    try{ out=execFileSync(dotnet,['run','-v','q','-nologo'],{cwd:dir,encoding:'utf8',timeout:Number(process.env.LIMIT||180000),env:{...process.env,DOTNET_CLI_TELEMETRY_OPTOUT:'1',DOTNET_NOLOGO:'1'}}); }
    catch(error){ assert.fail(String(error.stdout||'')+String(error.stderr||error.message)); }
    if(process.env.SHOW)console.log(out);
    assert.match(out,/ALL PASS/,out);assert.doesNotMatch(out,/^FAIL/m,out);
    // 막대의 자리 656가지를 적은 글이 맥(tests/e2e/suite.e2e.mjs)과 한 글자도 다르지 않다. 자리를 일부러 바꿨으면 두 앱을 함께 고치고 이 값을 새로 적는다
    assert.equal(createHash('sha256').update(readFileSync(join(dir,'layout.txt'))).digest('hex'),readFileSync('tests/fixtures/suite-layout.sha256','utf8').trim(),'통합앱의 단추 자리');
  }finally{ if(!process.env.KEEP)rmSync(dir,{recursive:true,force:true});else console.log('남겨 둔 폴더',dir); }
});
