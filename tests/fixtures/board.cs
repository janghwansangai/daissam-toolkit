// 화면 판서(BoardForm)와 도구 상자(BoxForm)를 가짜 창 위에서 돌린다. tests/fixtures/pin-ink.cs 와 함께 컴파일한다.
// 맥의 tests/fixtures/board.swift 와 같은 차례다. 층 창에 무엇을 어디까지 다시 올리는지도 함께 센다.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;
namespace BrowserSheriff {
  static partial class Program{
    static T Of<T>(object o,string n){Type t=o.GetType();for(;t!=null;t=t.BaseType){System.Reflection.FieldInfo f=t.GetField(n,Any|System.Reflection.BindingFlags.DeclaredOnly);if(f!=null)return (T)f.GetValue(o);}throw new Exception(n);}
    static void Run(PinForm.BoardForm b){Control.Pump();}
    static void Press(PinForm.BoardForm b,string act){
      BoxForm box=b.Kit;box.Enter_();
      foreach(KeyValuePair<RectangleF,string> c in box.Cells())if(c.Value==act){Point p=new Point((int)((c.Key.X+c.Key.Width/2)*b.Ratio),(int)((c.Key.Y+c.Key.Height/2)*b.Ratio));box.Move_(p,MouseButtons.None);box.Down_(p);box.Up_(p);Control.Pump();return;}
      throw new Exception("단추가 없다 "+act);
    }
    static void Pull(PinForm.BoardForm b,params int[] q){Point a=new Point(q[0],q[1]);b.Down_(a);for(int i=2;i<q.Length;i+=2){Point c=new Point(q[i],q[i+1]);for(int k=1;k<=6;k++){b.Move_(new Point(a.X+(c.X-a.X)*k/6,a.Y+(c.Y-a.Y)*k/6));Control.Pump();}a=c;}b.Up_(a);Control.Pump();}
    static void Hit(PinForm.BoardForm b,Keys k){b.Key_(k);Control.Pump();}
    static void Held(PinForm.BoardForm b,params int[] q){Control.ModifierKeys=Keys.Shift;try{Pull(b,q);}finally{Control.ModifierKeys=Keys.None;}}
    static void Board(){
      Bitmap.Live=0;Native.Z.Clear();Native.Held=0;System.Windows.Forms.Timer.Running.Clear();
      Presenter.Box=Path.Combine(Path.GetTempPath(),"board-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(Presenter.Box);
      try{Steps();}finally{Directory.Delete(Presenter.Box,true);}
    }
    static void Steps(){
      Screen.AllScreens=new[]{new Screen{Bounds=new Rectangle(0,0,1920,1080),WorkingArea=new Rectangle(0,0,1920,1040)},new Screen{Bounds=new Rectangle(1920,0,1280,1024),WorkingArea=new Rectangle(1920,0,1280,1000)}};
      Control.MousePosition=new Point(600,400);Presenter h=new Presenter();
      Form word=new Form();word.Show();word.Activate();
      PinForm pin=Pin(h,200,150,300,300);h.pointer=new PointerWindow();h.pointer.Show();word.Activate();
      // 켜기 · 겹침
      h.OpenBoard();Control.Pump();PinForm.BoardForm b=h.board;BoxForm box=b.Kit;Func<Form,int> z=f=>Native.Z.IndexOf(f.Handle);
      Is("판서: 화면 전체를 덮는다",b.Bounds==new Rectangle(0,0,1920,1080)&&b.Visible&&Form.ActiveForm==b,b.Bounds+"");
      Is("판서: 핀 < 판서 < 포인터 원 < 도구 상자",z(b)<z(pin)&&z(h.pointer)<z(b)&&z(box)<z(h.pointer),z(pin)+" "+z(b)+" "+z(h.pointer)+" "+z(box));
      Is("판서: 상자는 화면 오른쪽 끝에 붙고 처음에는 펼쳐져 있다",box.Open&&box.Right==1920&&box.Owner==b);
      // 자리
      string bad="";
      for(float room=560;room<=2200&&bad=="";room+=20)for(float spot=0;spot<=1.001f;spot+=.05f){
        float top,open,side,tall;bool below;BoardKit.Plan(room,spot,out top,out open,out below,out side);List<RectangleF> cell=BoardKit.Cells(side,new List<float>(),out tall).Select(c=>c.Key).ToList();
        float from=below?open:open-tall;if(from<0||from+BoardKit.Head+tall>room)bad="높이 "+room+" 자리 "+spot;
        for(int i=0;i<cell.Count;i++){if(cell[i].Left<0||cell[i].Right>BoardKit.Wide||cell[i].Bottom>tall)bad="단추가 상자 밖";for(int j=i+1;j<cell.Count;j++)if(cell[i].IntersectsWith(cell[j]))bad="단추 겹침";}
      }
      Is("판서: 높이 560~2200 어디에 두어도 상자가 화면 안",bad=="",bad);
      Is("판서: 도구 열넷과 할 일 여덟",box.Cells().Select(c=>c.Value).Distinct().Count()==14+7+3+8&&box.Cells().Where(c=>c.Value[0]!='c'||InkKit.Number(c.Value)<0).All(c=>BoardKit.Hint(c.Value,false,true,0).Length>3));
      // 도구
      Func<int> tool=()=>Get<int>(b,"tool"),ink=()=>Get<int>(b,"inkIndex");Func<List<Mark>> marks=()=>Marks(b);
      Press(b,"t9");Is("판서: 형광펜은 노랑에서 시작",tool()==9&&ink()==1);Pull(b,200,500,500,500);Is("판서: 형광펜은 펜보다 굵다",marks().Last().Kind==9&&marks().Last().Width==InkShape.MarkerWidth(6));
      Press(b,"t11");Is("판서: 다른 도구로 가면 펜 색으로",ink()==0);Pull(b,200,540,500,560);Is("판서: 밑줄은 늘 반듯하다",marks().Last().Kind==2&&marks().Last().From.Y==marks().Last().To.Y);
      Hit(b,Keys.S);Pull(b,600,500,600,500);Is("판서: s → 중요 표시",marks().Last().Kind==10&&marks().Count==3);
      Hit(b,Keys.P);Pull(b,200,700,260,640,320,720,380,660);Is("판서: p → 펜",marks().Last().Kind==0);
      Held(b,200,800,400,785);Is("판서: Shift + 펜은 곧은 선",marks().Last().Points.Count==2&&Near(marks().Last().Points[1].Y,800,.01f));
      Hit(b,Keys.L);Held(b,420,800,520,710);Mark l=marks().Last();Is("판서: Shift + 선은 45도",Near(Math.Abs(l.To.X-l.From.X),Math.Abs(l.To.Y-l.From.Y),.01f));
      Hit(b,Keys.R);Held(b,560,800,700,740);Mark q=marks().Last();Is("판서: Shift + 사각형은 정사각형",Near(q.Box.Width,q.Box.Height,.01f));
      Hit(b,Keys.O);Held(b,740,800,800,710);q=marks().Last();Is("판서: Shift + 원은 동그라미",Near(q.Box.Width,q.Box.Height,.01f));
      Hit(b,Keys.A);Pull(b,740,540,860,480);Hit(b,Keys.C);Pull(b,900,540,900,540);
      int grabs=Presenter.Grabs;Hit(b,Keys.M);Pull(b,900,720,1050,800);Is("판서: 모자이크는 화면을 찍어 만든다",Presenter.Grabs==grabs+1&&marks().Last().Tile!=null&&!marks().Last().Shut);
      Presenter.GrabFails=1;Pull(b,1100,720,1200,800);Is("판서: 찍지 못하면 비치지 않게 막는다",marks().Last().Tile==null&&marks().Last().Shut);
      Hit(b,Keys.P);b.Down_(new Point(50,50));b.Up_(new Point(50,50));Control.Pump();Is("판서: 콕 찍은 점도 남는다",marks().Last().Kind==0&&marks().Last().Points.Count==2);
      // 글자
      Hit(b,Keys.T);b.Down_(new Point(740,400));b.Up_(new Point(740,400));Control.Pump();RichTextBox edit=Get<RichTextBox>(b,"editor");Form lodge=edit==null?null:(Form)edit.Parent;
      Is("판서: 글상자는 딸린 작은 창에 산다",lodge is LodgeForm&&lodge.Owner==b&&lodge.Visible&&Form.ActiveForm==lodge&&b.Controls.Count==0);
      edit.Type("중요");Is("판서: 글을 쓰는 동안 글쇠를 가로채지 않는다",!b.Key_(Keys.S).Handled&&tool()==4);edit.Type("한 내용");Is("판서: 글이 길어지면 창도 넓어진다",lodge.Width>=100,lodge.Bounds+"");
      edit.Press(Keys.Escape);Control.Pump();Is("판서: 글을 남기고 작은 창은 사라진다",marks().Last().Text=="중요한 내용"&&lodge.IsDisposed&&Form.ActiveForm==b&&!Native.Z.Contains(lodge.Handle));
      Is("판서: 표시 열넷",marks().Count==14,""+marks().Count);
      for(int i=0;i<6;i++){Hit(b,Keys.D1+i);if(ink()!=i)Is("판서: 숫자 글쇠 색",false,""+i);}Hit(b,Keys.D1);
      // 되돌리기 · 다시 하기
      int count=marks().Count;Hit(b,Keys.Z);Hit(b,Keys.Z);Is("판서: z 두 번",marks().Count==count-2);Hit(b,Keys.Y);Control.ModifierKeys=Keys.Shift;Hit(b,Keys.Z);Control.ModifierKeys=Keys.None;Is("판서: y 와 Shift+z 로 제자리",marks().Count==count&&marks().Last().Text=="중요한 내용");
      Hit(b,Keys.Y);Is("판서: 더 다시 할 것이 없어도 멀쩡",marks().Count==count);
      Hit(b,Keys.Z);int ahead=Get<List<Mark[]>>(b,"future").Count;Hit(b,Keys.E);Pull(b,1500,300,1500,300);Is("판서: 빈 곳 지우개질은 다시 하기를 버리지 않는다",Get<List<Mark[]>>(b,"future").Count==ahead);
      Hit(b,Keys.P);Pull(b,100,100,150,120);Is("판서: 새로 쓰면 다시 하기는 비운다",Get<List<Mark[]>>(b,"future").Count==0);
      Hit(b,Keys.E);Pull(b,350,520,350,480);Is("판서: 지우개로 형광펜",marks().All(m=>m.Kind!=9));Hit(b,Keys.Z);
      Hit(b,Keys.E);Pull(b,600,500,600,500);Is("판서: 지우개로 중요 표시",marks().All(m=>m.Kind!=10));Hit(b,Keys.Z);
      Press(b,"pick");Pull(b,600,500,640,460);Mark star=marks().First(m=>m.Kind==10);Is("판서: 별을 골라 옮기기",Near(star.From.X,640)&&Near(star.From.Y,460),star.From+"");
      Rectangle g=((Rectangle[])typeof(PinForm).GetMethod("MarkGrips",Any).Invoke(b,null))[3];Pull(b,g.X+5,g.Y+5,g.X+35,g.Y+35);Is("판서: 별 크기 바꾸기",marks().First(m=>m.Kind==10).Size>star.Size);
      int all=marks().Count;Press(b,"clear");Is("판서: 모두 지우기",marks().Count==0);Press(b,"undo");Is("판서: 모두 지우기 되돌리기",marks().Count==all);
      // 칠판
      Press(b,"ground");Is("판서: 칠판으로 바꾸면 화면에 쓴 것은 비켜난다",b.Ground==1&&marks().Count==0);Hit(b,Keys.P);Pull(b,300,300,500,400);Press(b,"ground");Is("판서: 모눈 칠판도 같은 칠판",b.Ground==2&&marks().Count==1);
      Press(b,"ground");Press(b,"ground");Is("판서: 화면으로 돌아오면 그대로",b.Ground==0&&marks().Count==all);
      // 마우스 쓰기
      Native.Given=IntPtr.Zero;Hit(b,Keys.Escape);long style=Native.GetWindowLongPtr(b.Handle,-20).ToInt64();Is("판서: Esc → 마우스 쓰기. 클릭이 지나가고 글쇠는 쓰던 창으로",!b.Writing&&(style&0x20)!=0&&(style&0x08000000)!=0&&Native.Given==word.Handle&&h.board==b,style.ToString("x"));
      int kept=marks().Count;b.Down_(new Point(500,500));b.Move_(new Point(600,600));b.Up_(new Point(600,600));Is("판서: 마우스 쓰기에서는 그려지지 않는다",marks().Count==kept&&kept==all);
      Press(b,"mouse");style=Native.GetWindowLongPtr(b.Handle,-20).ToInt64();Is("판서: 다시 누르면 판서",b.Writing&&(style&0x08000020)==0&&Form.ActiveForm==b);
      Press(b,"mouse");Press(b,"t0");Is("판서: 도구를 눌러도 판서로 돌아온다",b.Writing&&tool()==0);
      Press(b,"ground");Press(b,"mouse");Graphics.Log.Clear();Press(b,"undo");Is("판서: 칠판을 치운 채 되돌리면 도로 나온다",b.Writing&&b.Ground==1);while(b.Ground!=0)Press(b,"ground");
      // 사라지는 펜
      Hit(b,Keys.F);int had=marks().Count,steps=Get<List<Mark[]>>(b,"past").Count;Pull(b,300,300,500,350);System.Collections.IList ghosts=Of<System.Collections.IList>(b,"ghosts");
      Is("판서: 사라지는 펜은 되돌리기에 남지 않는다",marks().Count==had&&Get<List<Mark[]>>(b,"past").Count==steps&&ghosts.Count==1);
      Is("판서: 처음에는 또렷하고 끝에는 없다",BoardKit.Light(0)==1&&BoardKit.Light(BoardKit.Hold)==1&&Near(BoardKit.Light(BoardKit.Hold+BoardKit.Fade/2),.5f,.01f)&&BoardKit.Light(9)==0);
      Timer.FireAll(33);Control.Pump();Is("판서: 아직은 남아 있다",ghosts.Count==1);ghosts[0].GetType().GetField("Born").SetValue(ghosts[0],Environment.TickCount64-9000);Timer.FireAll(33);Control.Pump();Is("판서: 저절로 없어지고 시계도 멈춘다",ghosts.Count==0&&!Timer.Running.Any(t=>t.Interval==33));
      // 숨김 · 고정
      Control.MousePosition=new Point(600,400);b.Down_(new Point(600,400));b.Up_(new Point(600,400));Control.Pump();Is("판서: 쓰기 시작하면 얇은 막대로 숨는다",!box.Open&&box.Width==14&&box.Height==84&&box.Right==1920,box.Bounds+"");
      box.Enter_();Is("판서: 마우스를 올리면 펼쳐진다",box.Open&&box.Width==84);Control.MousePosition=new Point(600,400);box.Leave_();Timer.FireAll(260);Is("판서: 떠나면 숨는다",!box.Open);
      Press(b,"fix");Control.MousePosition=new Point(600,400);box.Leave_();Timer.FireAll(260);b.Down_(new Point(600,400));b.Up_(new Point(600,400));Control.Pump();Is("판서: 고정하면 떠나도 써도 그대로",box.Pinned&&box.Open);
      Is("판서: 고정을 기억한다",File.ReadAllText(Path.Combine(Presenter.Box,"board-box.txt")).StartsWith("1,"));Press(b,"fix");Is("판서: 다시 누르면 풀린다",!box.Pinned);
      int topWas=box.Top;box.Down_(new Point(40,20));box.Move_(new Point(40,320));box.Up_(new Point(40,20));Is("판서: 머리를 끌어 옮긴다",box.Top!=topWas,topWas+"→"+box.Top);
      box.Down_(new Point(40,box.Height>84&&Of<bool>(box,"below")?20:box.Height-20));box.Move_(new Point(40,9000));box.Up_(new Point(40,9000));box.Enter_();Is("판서: 맨 아래에 두면 위로 펼친다",!Of<bool>(box,"below")&&new Rectangle(0,0,1920,1040).Contains(box.Bounds),box.Bounds+"");
      // 다시 올리는 넓이: 점 하나를 옮길 때마다 화면 전체를 올리면 굼뜨다
      Hit(b,Keys.P);while(marks().Count<60)Pull(b,100+marks().Count*9,850,140+marks().Count*9,900);
      b.Down_(new Point(300,300));Control.Pump();Native.Pushed.Clear();Native.Copied=0;int lines=0;Graphics.Log.Clear();
      for(int i=0;i<200;i++){b.Move_(new Point(300+i*5,300+(int)(Math.Sin(i/9.0)*60)));Control.Pump();}lines=Graphics.Log.Count(x=>x=="path");
      long most=Native.Pushed.Select(w=>(long)w.Width*w.Height).DefaultIfEmpty(0).Max();Is("판서: 긋는 동안 펜 둘레만 다시 올린다",most<1920*1080/4,"가장 큰 자리 "+most+" / "+1920*1080+", 합 "+Native.Copied/200+"/번");
      Is("판서: 긋는 동안 앞서 쓴 획은 다시 그리지 않는다",lines<=200,lines+"획 / 200번");
      Graphics.Log.Clear();b.Up_(new Point(1295,300));Control.Pump();Is("판서: 손을 떼면 새 획만 종이에 얹는다",Graphics.Log.Count(x=>x=="path")<=2,""+Graphics.Log.Count(x=>x=="path"));
      Native.Pushed.Clear();Press(b,"c2");Press(b,"h2");Is("판서: 색 · 굵기를 바꿔도 앞서 쓴 것을 다시 그리지 않는다",Native.Pushed.All(w=>w.Width<1000),string.Join(" | ",Native.Pushed));Press(b,"h1");Press(b,"c0");
      // 저장. 찍는 동안에는 마우스를 움직여도 지우개 테두리 같은 도구 표시를 그리지 않는다(자료가 아니다).
      Hit(b,Keys.E);Func<bool> ringed=()=>{Graphics.Log.Clear();b.Move_(new Point(700+Graphics.Log.Count%2,500));b.Move_(new Point(720,510));Control.Pump();return Graphics.Log.Any(x=>x.StartsWith("rub "));};
      bool seen=ringed();Graphics.Log.Clear();Press(b,"save");bool quiet=!Graphics.Log.Any(x=>x.StartsWith("rub "))&&!ringed();Timer.FireAll(160);Control.Pump();Is("판서: 저장 그림에 도구 표시가 섞이지 않는다",seen&&quiet&&ringed(),seen+" "+quiet);
      b.Shy(true);quiet=!ringed();b.Shy(false);Control.Pump();Is("판서: 조각 내기에도 섞이지 않는다",quiet&&ringed());Hit(b,Keys.P);
      h.Told="";Press(b,"save");Is("판서: 찍기 전에 상자와 원을 숨긴다",!box.Visible&&!h.pointer.Visible);grabs=Presenter.Grabs;Timer.FireAll(160);Is("판서: 화면째 저장",Presenter.Grabs==grabs+1&&Presenter.Saved==BoardKit.Prefix&&box.Visible&&h.pointer.Visible&&h.Told.Contains("저장했습니다"),h.Told);
      Presenter.GrabFails=1;Press(b,"save");Timer.FireAll(160);Is("판서: 찍지 못하면 그렇다고 말한다",h.Told=="화면을 읽지 못했습니다"&&box.Visible);
      h.lenses["1"]=new ZoomLens{Area=b.Stage,Level=2};grabs=Presenter.Grabs;Press(b,"save");Is("판서: 확대한 동안에는 저장하지 않는다",Presenter.Grabs==grabs&&box.Visible&&h.Told.Contains("확대"));h.lenses.Clear();
      // 끝내고 되살리기
      kept=marks().Count;Press(b,"close");Is("판서: 끝내면 창이 모두 사라진다",h.board==null&&b.IsDisposed&&box.IsDisposed&&!Native.Z.Contains(b.Handle)&&!Native.Z.Contains(box.Handle)&&Native.Held==0,"그림판 "+Native.Held);
      Is("판서: 상자의 시계가 남지 않는다",Timer.Running.Count(t=>t.Interval==260||t.Interval==33||t.Interval==160)==0);
      h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;Is("판서: 다시 켜면 깨끗하고 ↶ 로 되살아난다",Marks(b).Count==0&&Get<List<Mark[]>>(b,"past").Count>0);Hit(b,Keys.Z);Is("판서: 되살아난다",Marks(b).Count==kept,Marks(b).Count+"/"+kept);
      // 조각 내기 · Alt+F4
      b.Shy(true);Is("판서: 조각을 고르는 동안 상자만 비킨다",!box.Visible&&b.Visible);b.Shy(false);Is("판서: 끝나면 돌아온다",box.Visible&&Form.ActiveForm==b);
      b.Close();Control.Pump();Is("판서: Alt+F4 도 같은 길로 끝난다",h.board==null&&b.IsDisposed&&Native.Held==0);
      // 그림판을 만들지 못하면
      Bitmap.FailNext=2;h.OpenBoard();Control.Pump();Is("판서: 메모리가 모자라면 화면을 막지 않고 물러난다",h.board==null&&Native.Held==0&&h.Told.Contains("판서를 켜지 못했습니다")&&!Native.Z.Any(w=>w!=word.Handle&&w!=pin.Handle&&w!=h.pointer.Handle),h.Told+" 그림판 "+Native.Held);
      Bitmap.FailNext=0;h.snipping=true;h.OpenBoard();Is("판서: 조각을 고르는 중에는 켜지 않는다",h.board==null);h.snipping=false;
      // 배율이 큰 화면 · 왼쪽으로 뻗은 모니터
      Presenter.Dots=2;Screen.AllScreens=new[]{new Screen{Bounds=new Rectangle(-3840,-200,3840,2160),WorkingArea=new Rectangle(-3840,-200,3840,2080)}};Control.MousePosition=new Point(-1000,500);h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;
      Is("판서: 200% · 음수 좌표 모니터",b.Bounds==new Rectangle(-3840,-200,3840,2160)&&box.Right==0&&box.Width==168&&Screen.AllScreens[0].WorkingArea.Contains(box.Bounds),box.Bounds+"");
      Press(b,"t0");Pull(b,500,500,900,900);Is("판서: 200% 에서는 굵기도 두 배",Marks(b).Last().Width==12&&Near(Marks(b).Last().Points[0].X,500));
      // 마구 누르기
      Random r=new Random(20261224);Keys[] keys={Keys.Z,Keys.Y,Keys.V,Keys.P,Keys.H,Keys.U,Keys.S,Keys.F,Keys.L,Keys.A,Keys.O,Keys.R,Keys.M,Keys.T,Keys.C,Keys.E,Keys.Delete,Keys.Escape,Keys.Enter,Keys.B,Keys.D1,Keys.D2,Keys.D3};string died="";int step=0;
      try{for(;step<12000;step++){
        if(h.board==null){h.OpenBoard();Control.Pump();}b=h.board;box=b.Kit;RichTextBox ed=Get<RichTextBox>(b,"editor");if(!b.Writing&&r.Next(2)==0)b.Write();
        int what=r.Next(7),X=r.Next(b.Width),Y=r.Next(b.Height);
        if(what==0)if(ed!=null&&r.Next(2)==0)ed.Press(Keys.Escape);else b.Key_(keys[r.Next(keys.Length)]);
        else if(what==1){List<KeyValuePair<RectangleF,string>> c=box.Cells();if(c.Count==0)box.Enter_();else{string act=c[r.Next(c.Count)].Value;if(act!="c"+InkKit.CustomIndex)Press(b,act);}}
        else if(what<4){Control.ModifierKeys=r.Next(5)==0?Keys.Shift:Keys.None;Pull(b,X,Y,r.Next(b.Width),r.Next(b.Height));Control.ModifierKeys=Keys.None;}
        else if(what==4){b.Down_(new Point(X,Y));b.Move_(new Point(Y%b.Width,X%b.Height));if(r.Next(3)>0)b.Up_(new Point(Y%b.Width,X%b.Height));}
        else if(what==5&&ed!=null)ed.Type("가a");
        else if(r.Next(30)==0)Timer.FireAll(new[]{160,260,33}[r.Next(3)]);
        else if(r.Next(300)==0){if(r.Next(2)==0)h.CloseBoard();else{Presenter.GrabFails=1;}}
        Control.Pump();
        if(h.board!=null){PinForm.BoardForm n=h.board;if((Get<RichTextBox>(n,"editor")==null)!=(Of<LodgeForm>(n,"lodging")==null)){died="글상자 창이 어긋남";break;}if(n.Controls.Count>0||Get<List<Mark[]>>(n,"past").Count>100){died="찌꺼기";break;}}
      }}catch(Exception e){died=(e.InnerException??e).ToString();}
      Is("판서: 무작위 12000걸음",died=="",step+" "+died);
      h.CloseBoard();Timer.FireAll(160);Control.Pump();foreach(PinForm p in h.pins.ToArray())p.Close();
      Is("판서: 닫으면 그림판 손잡이가 남지 않는다",Native.Held==0,""+Native.Held);
      Is("판서: 되살릴 조각 말고는 그림이 남지 않는다",Bitmap.Live==h.boardKept.Tiles.Count,"남은 그림 "+Bitmap.Live+" 조각 "+h.boardKept.Tiles.Count);
    }
  }
}
