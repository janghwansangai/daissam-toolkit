// 핀을 옆 모니터로 끌고 가기(사용자 보고, v0.46.4): 모니터 사이 가장자리에 붙은 사이드바(작업 영역을
// 예약하는 프로그램)에 막혀 핀이 넘어가지 못했다. 윈도우 핀의 Clamp 가 핀이 걸친 모니터 한 대의
// 작업 영역에만 가두고, 끌 때 막힌 만큼을 버려서 커서를 더 끌어도 핀이 따라오지 않았기 때문이다.
// Presenter.cs 의 Clamp · DragTo · 끌기 문장을 그대로 떼어 가짜 모니터 위에서 돌려 본다(dotnet 이 있을 때).
// 고치기 전 코드로 돌리면 8가지 중 7가지가 실패한다.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';import {tmpdir,homedir} from 'node:os';import {join} from 'node:path';

const cs=readFileSync('presenter/windows/Presenter.cs','utf8');
const pin=cs.slice(cs.indexOf('partial class PinForm:Form'));
function block(text,from){let depth=0;for(let i=from;i<text.length;i++){if(text[i]==='{')depth++;else if(text[i]==='}'){depth--;if(!depth)return text.slice(from,i+1);}}throw new Error('괄호가 맞지 않습니다');}
function method(sig){const at=pin.indexOf(sig);return at<0?'':sig+block(pin,pin.indexOf('{',at));}
function dragLine(){
  const crop=pin.indexOf('if(cropping){if(grabbed>=0)CropMove(e.Location);base.OnMouseMove(e);return;}');
  const at=pin.indexOf('if(dragging)',crop),open=pin.indexOf('{',at),semi=pin.indexOf(';',at);
  return open>=0&&open<semi?pin.slice(at,open+block(pin,open).length):pin.slice(at,semi+1);
}

test('윈도우 핀은 어느 모니터든 일부가 보이면 그대로 두고, 끄는 동안 막힌 만큼을 기억한다',()=>{
  const clamp=method('void Clamp()'),drag=method('void DragTo(Point now)');
  assert.match(clamp,/foreach\(Screen screen in Screen\.AllScreens\)/,'모든 모니터의 작업 영역을 본다');
  assert.doesNotMatch(clamp,/Screen\.FromRectangle/,'걸친 모니터 한 대에만 가두지 않는다');
  assert.match(drag,/grab=new Point\(now\.X-\(wantX-Natural\.X\),now\.Y-\(wantY-Natural\.Y\)\)/,'막힌 만큼을 잡은 자리에 남긴다');
  const move=pin.slice(pin.indexOf('protected override void OnMouseMove('),pin.indexOf('protected override void OnMouseUp('));
  assert.equal((move.match(/if\(dragging\)DragTo\(Control\.MousePosition\);/g)||[]).length,2,'그리기 중 Ctrl 끌기와 보통 끌기 모두 같은 길');
  assert.doesNotMatch(move,/grab=now;Clamp\(\)/,'막힌 만큼을 버리던 옛 끌기가 되살아나지 않는다');
});

const dotnet=[process.env.DOTNET,join(homedir(),'.dotnet','dotnet'),'/usr/local/share/dotnet/dotnet','/usr/local/bin/dotnet'].find(p=>p&&existsSync(p));
test('가짜 모니터 위에서 핀을 끌면 사이드바를 건너 커서를 따라간다(실제 C# 코드)',{skip:dotnet?false:'dotnet 이 없어 건너뜀'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'pin-monitors-'));
  try{
    const run=HARNESS.replace('/*CLAMP*/',method('void Clamp()')).replace('/*DRAGTO*/',method('void DragTo(Point now)')).replace('/*DRAG*/',dragLine());
    writeFileSync(join(dir,'run.cs'),run);
    writeFileSync(join(dir,'pin.csproj'),'<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><Nullable>disable</Nullable><ImplicitUsings>disable</ImplicitUsings><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="run.cs" /></ItemGroup></Project>');
    let out;
    try{ out=execFileSync(dotnet,['run','-v','q','-nologo'],{cwd:dir,encoding:'utf8',timeout:180000,env:{...process.env,DOTNET_CLI_TELEMETRY_OPTOUT:'1',DOTNET_NOLOGO:'1'}}); }
    catch(error){ assert.fail(String(error.stdout||'')+String(error.stderr||error.message)); }
    assert.match(out,/ALL PASS/,out);
    assert.doesNotMatch(out,/FAIL/,out);
  }finally{ rmSync(dir,{recursive:true,force:true}); }
});

const HARNESS=`using System;
using System.Drawing;
using System.Collections.Generic;

class Screen {
  public Rectangle Bounds, WorkingArea;
  public static Screen[] AllScreens = new Screen[0];
  public static Screen FromRectangle(Rectangle r){
    Screen best=null;long area=-1;
    foreach(Screen s in AllScreens){Rectangle i=Rectangle.Intersect(s.Bounds,r);long a=i.IsEmpty?0:(long)i.Width*i.Height;if(a>area){area=a;best=s;}}
    if(area>0)return best;
    long near=long.MaxValue;
    foreach(Screen s in AllScreens){long dx=Math.Max(0,Math.Max(s.Bounds.Left-r.Right,r.Left-s.Bounds.Right)),dy=Math.Max(0,Math.Max(s.Bounds.Top-r.Bottom,r.Top-s.Bounds.Bottom));long d=dx*dx+dy*dy;if(d<near){near=d;best=s;}}
    return best;
  }
}
static class Control { public static Point MousePosition; }
class Host { public void PlacePins(){} }

class Pin {
  public Rectangle Natural; public bool dragging=false; Point grab; readonly Host host=new Host();
  /*CLAMP*/
  /*DRAGTO*/
  public void Down(Point p){Control.MousePosition=p;dragging=true;grab=Control.MousePosition;}
  public void Move(Point p){Control.MousePosition=p;
    /*DRAG*/
  }
}

static class Program {
  static int fails=0;
  static Screen Mon(int x,int y,int w,int h,int l=0,int t=0,int r=0,int b=0){return new Screen{Bounds=new Rectangle(x,y,w,h),WorkingArea=new Rectangle(x+l,y+t,w-l-r,h-t-b)};}
  static bool Visible(Rectangle n){foreach(Screen s in Screen.AllScreens){Rectangle room=s.WorkingArea;if(n.X>=room.Left-n.Width+60&&n.X<=room.Right-60&&n.Y>=room.Top-n.Height+60&&n.Y<=room.Bottom-40)return true;}return false;}
  // 핀 가운데를 잡고 from 에서 to 까지 4px 씩 끈다. 끝난 뒤 핀 자리를 돌려준다.
  static Rectangle Drag(int w,int h,Point from,Point to,ref bool alwaysVisible){
    Pin pin=new Pin{Natural=new Rectangle(from.X-w/2,from.Y-h/2,w,h)};
    pin.Down(from);
    int steps=Math.Max(Math.Abs(to.X-from.X),Math.Abs(to.Y-from.Y))/4+1;
    for(int i=1;i<=steps;i++){
      Point p=new Point(from.X+(to.X-from.X)*i/steps,from.Y+(to.Y-from.Y)*i/steps);
      pin.Move(p);if(!Visible(pin.Natural))alwaysVisible=false;
    }
    return pin.Natural;
  }
  static void Expect(string name,bool ok,string detail){Console.WriteLine((ok?"PASS ":"FAIL ")+name+"  "+detail);if(!ok)fails++;}
  // 끝난 뒤 핀이 커서를 따라와 to 를 가운데에 두고 있어야 한다.
  static void Follow(string name,int w,int h,Point from,Point to){
    bool vis=true;Rectangle r=Drag(w,h,from,to,ref vis);
    Point mid=new Point(r.X+w/2,r.Y+h/2);
    Expect(name,vis&&Math.Abs(mid.X-to.X)<=1&&Math.Abs(mid.Y-to.Y)<=1,"pin centre "+mid+" cursor "+to+(vis?"":" (lost)"));
  }
  static int Main(){
    // 1) 왼쪽 A 모니터 오른쪽 끝에 사이드바(100px)가 작업 영역을 차지. 오른쪽에 B 모니터.
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,r:100,b:40),Mon(1920,0,1920,1080,b:40)};
    Follow("sidebar 100 on A edge, pin 300x200, A→B",300,200,new Point(900,500),new Point(2900,500));
    Follow("sidebar 100 on A edge, pin 1000x600, A→B",1000,600,new Point(900,500),new Point(2900,500));
    Follow("sidebar 100 on A edge, pin 300x200, B→A",300,200,new Point(2900,500),new Point(900,500));
    // 2) 넓은 사이드바(300px)와 가장 작은 핀
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,r:300,b:40),Mon(1920,0,1920,1080,b:40)};
    Follow("sidebar 300, pin 46x46, A→B",46,46,new Point(900,500),new Point(2900,500));
    // 3) 사이드바가 B 모니터 왼쪽 끝에 붙은 경우
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,b:40),Mon(1920,0,1920,1080,l:100,b:40)};
    Follow("sidebar on B edge, pin 100x80, A→B",100,80,new Point(900,500),new Point(2900,500));
    // 4) 사이드바가 없어도 작은 핀
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,b:40),Mon(1920,0,1920,1080,b:40)};
    Follow("no sidebar, pin 100x80, A→B",100,80,new Point(900,500),new Point(2900,500));
    // 5) B 가 위에 있고 A 위쪽에 띠(60px)
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,t:60,b:40),Mon(0,-1080,1920,1080,b:40)};
    Follow("B above, band 60 on A top, pin 200x100, A→B",200,100,new Point(900,500),new Point(900,-500));
    // 6) 해상도가 다른 모니터(B 가 더 작고 아래로 내려감)
    Screen.AllScreens=new[]{Mon(0,0,2560,1440,r:120,b:48),Mon(2560,300,1280,1024,b:40)};
    Follow("mixed sizes, pin 250x180, A→B",250,180,new Point(1200,700),new Point(3200,800));
    // 7) 모니터 한 대: 화면 밖으로 끌어도 일부는 보이고, 돌아오면 다시 따라온다.
    Screen.AllScreens=new[]{Mon(0,0,1920,1080,b:40)};
    {bool vis=true;Rectangle r=Drag(300,200,new Point(900,500),new Point(2600,500),ref vis);
     Expect("single monitor, drag past right edge stays reachable",vis&&r.X==1920-60,"x "+r.X);}
    Follow("single monitor, normal move",300,200,new Point(900,500),new Point(400,300));
    Console.WriteLine(fails==0?"ALL PASS":fails+" FAIL");
    return fails;
  }
}
`;
