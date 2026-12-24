// 핀 위에 그리기(화살표 · 사각형 · 클릭 표시 · 지우개)와 포인터 원의 겹침 순서(사용자 요청, 2026-12-24).
// 윈도우는 맥에서 켜 볼 수 없으므로 Presenter.cs 의 코드를 그대로 떼어 가짜 창 위에서 돌려 본다(dotnet 이 있을 때).
// 맥 앱은 tests/e2e/pin-ink.e2e.mjs 가 실제 창으로 검사한다. 여기서는 두 앱의 숫자가 같은지를 함께 본다.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';import {tmpdir,homedir} from 'node:os';import {join} from 'node:path';

const cs=readFileSync('presenter/windows/Presenter.cs','utf8'),swift=readFileSync('presenter/macos/Presenter.swift','utf8');
function block(text,from){let depth=0;for(let i=from;i<text.length;i++){if(text[i]==='{')depth++;else if(text[i]==='}'){depth--;if(!depth)return text.slice(from,i+1);}}throw new Error('괄호가 맞지 않습니다');}
function take(sig,text=cs){const at=text.indexOf(sig);assert.ok(at>=0,'찾지 못함: '+sig);return sig+block(text,text.indexOf('{',at+sig.length-1)).slice(sig.endsWith('{')?1:0);}
const numbers=text=>(text.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);

test('클릭 표시와 화살표는 맥과 윈도우가 같은 숫자로 그린다',()=>{
  for(const [mac,win] of [['static let hand:[[CGFloat]]=','float[][] Hand='],['static let folds:[[CGFloat]]=','float[][] Folds='],['static let rays:[[CGFloat]]=','float[][] Rays=']]){
    const a=swift.slice(swift.indexOf(mac)+mac.length),b=cs.slice(cs.indexOf(win)+win.length);
    const left=numbers(a.slice(0,a.indexOf(']]'))),right=numbers(b.slice(0,b.indexOf('};')));
    assert.ok(left.length>=12);assert.deepEqual(left,right,mac);
  }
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

test('포인터 원은 핀보다 위이고, 집중 모드에서도 숨지 않는다',()=>{
  assert.match(swift,/static var ringLevel: NSWindow\.Level \{ snipLevel \}/);
  assert.match(swift,/level=Pin\.ringLevel/);
  assert.doesNotMatch(take('final class LiveView: NSView',swift),/ringColor|pointerSize/,'발표 화면 안에 원을 그리면 핀 뒤로 숨는다');
  const update=take('void UpdateView(){');
  assert.doesNotMatch(update,/pointer\.Hide\(\)|RaisePins|BringToFront/,'집중 모드에서 원을 숨기거나 핀을 끌어올리지 않는다');
  assert.match(update,/KeepLenses\(\);KeepOrder\(\);/);
  assert.match(update,/pointer\.Wear\(focus\?focusRadius\*2\+PointerWindow\.Frame:ringSpan,focus\)/);
});

test('화면을 찍는 동안 단축키가 또 눌려도 덮개를 두 벌 만들지 않는다',()=>{
  assert.match(swift,/guard snip==nil, !snipping else \{ reportSnip\(ticket,""\); return \}/);
  assert.match(cs,/if\(snipper!=null\|\|snipping\)\{ReportSnip\(ticket,""\);return;\}/);
});

const dotnet=[process.env.DOTNET,join(homedir(),'.dotnet','dotnet'),'/usr/local/share/dotnet/dotnet','/usr/local/bin/dotnet'].find(p=>p&&existsSync(p));
test('윈도우 핀 그리기를 가짜 창 위에서 돌린다(실제 C# 코드)',{skip:dotnet?false:'dotnet 이 없어 건너뜀'},()=>{
  const from=cs.indexOf('  sealed class PinForm:Form {'),to=cs.indexOf('  sealed class SnipForm:Form {');
  const pin=cs.slice(from,to);
  const order=['int LayerOf(IntPtr window){','void Stacked(out List<IntPtr> windows,out List<int> layers){','IntPtr RaiseOurs(){','void KeepOrder(){','void TuckLens(ZoomLens lens,IntPtr lowest){','void TuckLenses(){'].map(sig=>take(sig)).join('\n');
  const run=readFileSync('tests/fixtures/pin-ink.cs','utf8')
    .replace('/*KIT*/',[take('sealed class Mark {'),take('static class InkShape {'),take('static class InkKit {'),take('static class InkPaint {')].join('\n'))
    .replace('/*PIN*/',pin).replace('/*ORDER*/','long orderAgain=0;\n'+order);
  const dir=mkdtempSync(join(tmpdir(),'pin-ink-'));
  try{
    writeFileSync(join(dir,'run.cs'),run);
    writeFileSync(join(dir,'ink.csproj'),'<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><Nullable>disable</Nullable><ImplicitUsings>disable</ImplicitUsings><NoWarn>CS0067;CS0649;CS0169;CS0414;CS0109;CS0108</NoWarn><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="run.cs" /></ItemGroup></Project>');
    let out;
    try{ out=execFileSync(dotnet,['run','-v','q','-nologo'],{cwd:dir,encoding:'utf8',timeout:180000,env:{...process.env,DOTNET_CLI_TELEMETRY_OPTOUT:'1',DOTNET_NOLOGO:'1'}}); }
    catch(error){ assert.fail(String(error.stdout||'')+String(error.stderr||error.message)); }
    if(process.env.SHOW)console.log(out);
    assert.match(out,/ALL PASS/,out);assert.doesNotMatch(out,/^FAIL/m,out);
  }finally{ rmSync(dir,{recursive:true,force:true}); }
});
