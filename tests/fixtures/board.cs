// 화면 판서(BoardForm)와 통합앱 막대(BoxForm)를 가짜 창 위에서 돌린다. tests/fixtures/pin-ink.cs 와 함께 컴파일한다.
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
      Tap(b.Kit,act);
    }
    static void Set(object o,string n,object v){o.GetType().GetField(n,Any).SetValue(o,v);}
    // 막대의 단추. 다있쌤 쪽은 이름 앞에 @ 가 붙는다. 스쳐 펼쳐진 바로 뒤에는 듣지 않으므로 그 시간을 건너뛴다.
    static void Tap(BoxForm box,string act){
      box.Enter_();if(!box.Open)typeof(BoxForm).GetMethod("SetOpen",Any).Invoke(box,new object[]{true});Set(box,"openedAt",0L);float s=Of<float>(box,"s");   // 쉬는 동안에는 연필에 스친 것만으로 펼치지 않는다
      foreach(KeyValuePair<RectangleF,string> c in box.Cells())if(c.Value==act){Point p=new Point((int)((c.Key.X+c.Key.Width/2)*s),(int)((c.Key.Y+c.Key.Height/2)*s));box.Move_(p,MouseButtons.None);box.Down_(p);box.Up_(p);Control.Pump();return;}
      throw new Exception("단추가 없다 "+act);
    }
    static void Pull(PinForm.BoardForm b,params int[] q){Point a=new Point(q[0],q[1]);b.Down_(a);for(int i=2;i<q.Length;i+=2){Point c=new Point(q[i],q[i+1]);for(int k=1;k<=6;k++){b.Move_(new Point(a.X+(c.X-a.X)*k/6,a.Y+(c.Y-a.Y)*k/6));Control.Pump();}a=c;}b.Up_(a);Control.Pump();}
    static void Hit(PinForm.BoardForm b,Keys k){b.Key_(k);Control.Pump();}
    static void Held(PinForm.BoardForm b,params int[] q){Control.ModifierKeys=Keys.Shift;try{Pull(b,q);}finally{Control.ModifierKeys=Keys.None;}}
    static void Board(){
      Bitmap.Live=0;Native.Z.Clear();Native.Held=0;System.Windows.Forms.Timer.Running.Clear();
      Presenter.Box=Path.Combine(Path.GetTempPath(),"board-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(Presenter.Box);
      try{Steps();Bar();Shots();}finally{Directory.Delete(Presenter.Box,true);}
    }
    static void Steps(){
      Screen.AllScreens=new[]{new Screen{Bounds=new Rectangle(0,0,1920,1080),WorkingArea=new Rectangle(0,0,1920,1040)},new Screen{Bounds=new Rectangle(1920,0,1280,1024),WorkingArea=new Rectangle(1920,0,1280,1000)}};
      Control.MousePosition=new Point(600,400);Presenter h=new Presenter();
      Form word=new Form();word.Show();word.Activate();
      PinForm pin=Pin(h,200,150,300,300);h.pointer=new PointerWindow();h.pointer.Show();word.Activate();
      // 켜기 · 겹침
      h.OpenBoard();Control.Pump();PinForm.BoardForm b=h.board;BoxForm box=b.Kit;Func<Form,int> z=f=>Native.Z.IndexOf(f.Handle);
      Is("판서: 화면 전체를 덮는다",b.Bounds==new Rectangle(0,0,1920,1080)&&b.Visible&&Form.ActiveForm==b,b.Bounds+"");
      Func<bool> tidy=()=>z(b)>z(pin)&&z(h.pointer)<z(pin)&&z(box)<z(h.pointer)&&(h.spot==null||z(h.spot)<z(pin)&&z(h.pointer)<z(h.spot));
      Is("판서: 판서 < 핀 < 포인터 원 < 도구 상자",tidy(),z(pin)+" "+z(b)+" "+z(h.pointer)+" "+z(box));
      Is("판서: 상자는 화면 오른쪽 끝에 붙고 처음에는 펼쳐져 있다",box.Open&&box.Right==1920&&box.Owner==b);
      string bad="";
      // 자리. 맥이 셈한 것과 한 글자도 다르지 않아야 한다(tests/fixtures/suite.swift 와 같은 차례로 적고 바깥에서 견준다)
      List<string> plan=new List<string>();
      foreach(BoxEdge side in new[]{BoxEdge.Right,BoxEdge.Left,BoxEdge.Top,BoxEdge.Bottom})for(int w=800;w<=3840;w+=80)for(int t=520;t<=2200;t+=40)for(int ink0=0;ink0<2;ink0++)for(int many=0;many<2;many++){
        bool flat=BoardKit.Flat(side);if(flat?t!=520:w!=800)continue;
        BoxSheet one=BoardKit.Sheet(side,new SizeF(w,t),ink0==1,many==1);string name=side.ToString().ToLowerInvariant()+" "+w+" "+t+" "+ink0+" "+many;
        plan.Add(name+" "+(int)one.Size.Width+" "+(int)one.Size.Height+" "+string.Join(";",one.Cells.Select(c=>string.Join(",",new[]{c.Key.X,c.Key.Y,c.Key.Width,c.Key.Height}.Select(v=>v.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture))))));
        RectangleF all0=new RectangleF(0,0,one.Size.Width,one.Size.Height);float far=flat?w:t,along=flat?one.Size.Width:one.Size.Height;if(along>far-16)bad=name+" 화면을 넘친다";
        for(int i=0;i<one.Cells.Count;i++){RectangleF at=one.Cells[i].Key;if(!all0.Contains(at)||!(one.Cells[i].Value[0]=='@'?one.Green:one.Navy).Contains(at))bad=name+" 단추가 칸 밖";for(int j=i+1;j<one.Cells.Count;j++)if(at.IntersectsWith(one.Cells[j].Key))bad=name+" 단추 겹침";}
        for(float spot=0;spot<=1.001f;spot+=.05f){float shut=BoardKit.SpotAt(far,spot),from=BoardKit.SpotAt(far,spot,along);if(shut<8||shut+BoardKit.Whole>far-8||from<8||from+along>far-8||from>shut||from+along<shut+(ink0==1?BoardKit.Whole:BoardKit.Pouch))bad=name+" 자리 "+spot;}
      }
      File.WriteAllText("layout.txt",string.Join("\n",plan));
      Is("막대: 네 끝 · 모든 크기에서 단추가 제자리이고 화면 안 ("+plan.Count+"가지)",bad==""&&plan.Count==656,bad);
      Is("막대: 다있쌤 단추 열여섯과 판서 도구",box.Cells().Count(c=>c.Value[0]=='@')==9+6+1&&box.Cells().Where(c=>c.Value[0]!='@').Select(c=>c.Value).Distinct().Count()==15+7+3+9+3&&box.Cells().Where(c=>c.Value[0]!='@'&&(c.Value[0]!='c'||InkKit.Number(c.Value)<0)).All(c=>BoardKit.Hint(c.Value,false,true,0,"K").Length>3));
      Is("막대: 다있쌤 단추마다 그림과 설명이 있다",box.Cells().Where(c=>c.Value[0]=='@').All(c=>(c.Value=="@home"||BoardKit.Art(c.Value)!=null)&&h.SuiteSay(c.Value.Substring(1),false).Length>3));
      // 사용자 결정(2026-12-26): 집중 > 화면 조각 > 판서. 창을 누르면 운영체제가 딸린 창까지 맨 앞으로 올린다 — 발표를 켜지 않아 매 프레임 살피지 않을 때도 곧바로 바로잡아야 한다.
      pin.Activate();bool seenUp=!tidy();Control.Pump();Is("겹침: 핀을 눌러도 도구 상자를 덮지 않는다",seenUp&&tidy()&&Form.ActiveForm==pin);
      b.Activate();seenUp=!tidy();Control.Pump();Is("겹침: 판서를 눌러도 핀을 덮지 않는다",seenUp&&tidy()&&Form.ActiveForm==b);
      h.spot=new SpotlightWindow();h.spot.Show();h.Hold();h.Keep();Is("겹침: 집중 덮개는 핀과 판서보다 위",tidy());b.Activate();pin.Activate();b.Activate();Control.Pump();Is("겹침: 집중 중에 눌러도 그대로",tidy());
      Hit(b,Keys.T);Pull(b,900,500);Form note=b.LodgeWindow;Control.Pump();Is("겹침: 글을 쓰는 동안에도 그대로",note!=null&&Form.ActiveForm==note&&tidy()&&z(note)<z(h.pointer));Get<RichTextBox>(b,"editor").Press(Keys.Escape);Control.Pump();Hit(b,Keys.P);
      h.Shoot_(true);bool off=!h.spot.Visible&&!h.pointer.Visible;h.Shoot_(false);Is("겹침: 저장하는 동안 덮개를 감췄다 되돌린다",off&&h.spot.Visible&&h.pointer.Visible&&tidy());h.spot.Close();h.spot=null;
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
      // 번호 클릭: 누를 때마다 1 2 3, 지우면 앞에서부터 다시 매기고, 되돌리면 그대로
      Func<string> tags=()=>string.Join(" ",marks().Where(m=>m.N>0).Select(m=>m.N));Action<int,int> poke=(x,y)=>Pull(b,x,y,x,y);
      Hit(b,Keys.N);poke(1300,300);poke(1450,300);poke(1600,300);Is("판서: n → 번호 클릭 1 2 3",tags()=="1 2 3"&&marks().Last().Kind==7&&tool()==13,tags());
      Hit(b,Keys.E);poke(1450,320);Is("판서: 가운데를 지우면 다시 매긴다",tags()=="1 2",tags());Hit(b,Keys.Z);Is("판서: 되돌리면 1 2 3",tags()=="1 2 3",tags());
      Press(b,"pick");poke(1300,320);Hit(b,Keys.Delete);Is("판서: 골라 지워도 다시 매긴다",tags()=="1 2",tags());Hit(b,Keys.Z);
      Hit(b,Keys.C);poke(1300,600);Is("판서: 보통 클릭 표시에는 번호가 없다",marks().Last().N==0&&tags()=="1 2 3");Hit(b,Keys.N);poke(1450,600);Is("판서: 이어서 4",tags()=="1 2 3 4",tags());
      while(marks().Count>all)Hit(b,Keys.Z);
      // 칠판
      Press(b,"ground");Is("판서: 칠판으로 바꾸면 화면에 쓴 것은 비켜난다",b.Ground==1&&marks().Count==0);Hit(b,Keys.P);Pull(b,300,300,500,400);Press(b,"ground");Is("판서: 모눈 칠판도 같은 칠판",b.Ground==2&&marks().Count==1);
      Press(b,"ground");Press(b,"ground");Is("판서: 화면으로 돌아오면 그대로",b.Ground==0&&marks().Count==all);
      // 마우스 쓰기
      Control.MousePosition=new Point(600,400);Native.Given=IntPtr.Zero;Hit(b,Keys.Space);long style=Native.GetWindowLongPtr(b.Handle,-20).ToInt64();Is("판서: 스페이스바 → 마우스 쓰기. 클릭이 지나가고 글쇠는 쓰던 창으로",!b.Writing&&(style&0x20)!=0&&(style&0x08000000)!=0&&Native.Given==word.Handle&&h.board==b,style.ToString("x"));
      int kept=marks().Count;b.Down_(new Point(500,500));b.Move_(new Point(600,600));b.Up_(new Point(600,600));Is("판서: 마우스 쓰기에서는 그려지지 않는다",marks().Count==kept&&kept==all);
      // 연필을 누르면 바로 다시 쓴다. 스치기만 해서는 펼치지 않는다.
      Point nib=new Point(18,100);Action over=()=>{Control.MousePosition=new Point(box.Left+nib.X,box.Top+nib.Y);box.Enter_();box.Move_(nib,MouseButtons.None);},pencil=()=>{over();box.Down_(nib);box.Up_(nib);Control.Pump();};
      Action away=()=>{Control.MousePosition=new Point(600,400);box.Leave_();Timer.FireAll(260);Control.Pump();};
      Is("판서: 쉬면 막대가 접히고 상태는 꺼짐",!box.Open&&box.Width==30&&box.Height==138&&!b.Writing);over();Is("판서: 쉬는 동안 연필에 스치면 이름만 뜬다",!box.Open&&box.Tip!=null&&box.Tip.Visible);
      b.Write();box.Enter_();Is("판서: 이어 쓰면 이름표를 걷는다",box.Open&&!box.Tip.Visible);Press(b,"mouse");away();
      pencil();Is("판서: 연필을 누르면 바로 다시 쓴다",b.Writing&&box.Open&&Form.ActiveForm==b);Press(b,"mouse");
      typeof(Presenter).GetMethod("ToggleBoard",Any).Invoke(h,null);Is("판서: 쉬는 중에 도크 · 단축키를 누르면 끝내지 않고 이어 쓴다",h.board==b&&b.Writing);
      // 글쇠(사용자 요청, 2026-12-25): 스페이스바 · Enter 는 마우스로, Ctrl+Alt+W 는 양쪽으로, Esc 는 끝내기. 누를 때가 아니라 뗄 때 바뀐다
      Action turn=()=>{typeof(Presenter).GetMethod("SwitchBoard",Any).Invoke(h,null);Control.Pump();};
      Press(b,"mouse");foreach(Keys k in new[]{Keys.Space,Keys.Enter}){word.Activate();b.Write();Native.Given=IntPtr.Zero;b.Push_(k);bool early=b.Writing;for(int i=0;i<5;i++)b.Push_(k,true);early=early&&b.Writing&&Native.Given==IntPtr.Zero;b.Lift_(k);Control.Pump();Is("글쇠: "+k+" 는 뗄 때 마우스로",early&&!b.Writing&&h.board==b&&Native.Given==word.Handle);}
      turn();Is("글쇠: 단축키로 다시 쓰기",b.Writing&&Form.ActiveForm==b);turn();Is("글쇠: 단축키로 마우스",!b.Writing&&h.board==b);turn();
      b.Push_(Keys.Space,false,true);b.Lift_(Keys.Space);Is("글쇠: Shift + 스페이스바는 한/영 바꾸기라 듣지 않는다",b.Writing);b.Lift_(Keys.Space);b.Lift_(Keys.Escape);b.Push_(Keys.Escape,true);b.Lift_(Keys.Escape);Control.Pump();Is("글쇠: 다른 곳에서 누르기 시작한 글쇠는 듣지 않는다",b.Writing&&h.board==b);
      Native.Real=(uint)Keys.Space;b.Push_(Keys.ProcessKey);b.Lift_(Keys.Space);Is("글쇠: 한글 입력 상태에서도 스페이스바가 듣는다",!b.Writing);b.Write();Native.Real=0;
      Hit(b,Keys.P);b.Down_(new Point(300,900));b.Move_(new Point(340,920));Hit(b,Keys.Space);Hit(b,Keys.Escape);turn();Is("글쇠: 긋는 중에는 바꾸지도 끝내지도 않는다",b.Writing&&h.board==b);b.Up_(new Point(360,930));Control.Pump();Is("글쇠: 긋던 획은 남는다",marks().Count==all+1);Hit(b,Keys.Z);
      Hit(b,Keys.T);b.Down_(new Point(500,900));b.Up_(new Point(500,900));Control.Pump();edit=Get<RichTextBox>(b,"editor");edit.Type("가 나");Is("글쇠: 글을 쓰는 동안의 스페이스바는 글자다",!b.Push_(Keys.Space).Handled&&b.Writing);b.Lift_(Keys.Space);edit.Press(Keys.Escape);b.Push_(Keys.Escape,true);b.Lift_(Keys.Escape);Control.Pump();
      Is("글쇠: 글상자의 Esc 는 글만 마치고, 꾹 눌러도 판서는 남는다",h.board==b&&b.Writing&&Get<RichTextBox>(b,"editor")==null&&marks().Last().Text=="가 나");Hit(b,Keys.Z);Hit(b,Keys.P);
      Is("글쇠: 상자가 글쇠를 알려 준다",BoardKit.Hint("mouse",false,true,0,b.Combo).Contains("스페이스바 · Alt+A")&&BoardKit.Hint("mouse",false,false,0,b.Combo).Contains("(Alt+A)")&&BoardKit.Hint("close",false,true,0,b.Combo).Contains("Esc"));
      Press(b,"mouse");b.Push_(Keys.Escape);b.Lift_(Keys.Escape);Is("글쇠: 마우스를 쓰는 동안 Esc 는 판서를 끝내지 않는다",h.board==b&&!b.Writing);turn();
      kept=marks().Count;Native.EscDown=true;b.Push_(Keys.Escape);
      // 누르는 순간 화면에서 사라지고, 글쇠는 뗄 때 돌려준다(사용자 보고, 2026-12-26)
      Is("Esc: 누르는 순간 화면에서 사라지고 필통만 남는다",!b.Bounds.IntersectsWith(new Rectangle(0,0,1920,1080))&&box.Visible&&box.Board==null&&box.Cells().All(c=>c.Value[0]=='@')&&(box.Open||box.Height==72),box.Bounds+"");Is("Esc: 누르고 있는 동안 글쇠는 아직 판서가 쥔다",h.board==b&&Form.ActiveForm==b);
      for(int i=0;i<5;i++)b.Push_(Keys.Escape,true);b.Push_(Keys.Space);b.Lift_(Keys.Space);turn();h.NextBoard();Timer.FireAll(50);Control.Pump();Is("Esc: 누르고 있는 동안 다른 글쇠는 듣지 않는다",h.board==b&&b.Writing&&box.Visible&&box.Board==null&&b.Left<-9999);
      b.Lift_(Keys.Escape);Native.EscDown=false;Control.Pump();Is("Esc: 기다리던 시계도 남지 않는다",!Timer.Running.Any(t=>t.Interval==50));Is("글쇠: Esc 로 판서를 끝낸다",h.board==null&&b.IsDisposed);turn();b=h.board;box=b.Kit;Is("글쇠: 단축키로 켠다",b!=null&&b.Writing&&Marks(b).Count==0);Hit(b,Keys.Z);Is("글쇠: Esc 로 끝낸 것도 되살아난다",Marks(b).Count==kept,Marks(b).Count+"/"+kept);
      b.Push_(Keys.Escape);Timer.FireAll(50);Control.Pump();Is("Esc: 뗐다는 신호가 오지 않아도 곧 끝난다",h.board==null&&b.IsDisposed);turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);Is("Esc: 그래도 쓴 것은 되살아난다",Marks(b).Count==kept);
      // 짧은 글쇠(사용자 요청, 2026-12-26): 판서를 켜 둔 동안에만 Alt+A 를 갖는다. 오갈 때는 다시 걸지 않는다
      int calls=Native.HotCalls;Is("짧은 글쇠: 켜 둔 동안 Alt+A 와 Alt+D 를 갖는다",Native.Hot.Count==2&&Native.Hot[40]==0x41&&h.BoardKey=="Alt+A"&&Native.Hot[42]==0x44&&h.FreshKey=="Alt+D");
      Native.Sent.Clear();Control.ModifierKeys=Keys.Alt;h.Swap_();bool eased=!b.Writing&&h.board==b;h.Swap_();Control.ModifierKeys=Keys.None;
      Is("짧은 글쇠: 누를 때마다 쓰기와 마우스를 오간다",eased&&b.Writing&&Form.ActiveForm==b&&Native.HotCalls==calls&&Native.Hot.Count==2);
      // 모두 지우고 새로 쓰기 Alt+D(사용자 요청, 2026-12-26)
      int wrote=marks().Count;h.Fresh_();Is("새로 쓰기: 쓰는 중에 누르면 모두 지우고 그대로 쓴다",wrote>0&&marks().Count==0&&b.Writing&&Form.ActiveForm==b);h.Fresh_();Hit(b,Keys.Z);Is("새로 쓰기: 두 번 눌러도 ↶ 한 번에 되살아난다",marks().Count==wrote,marks().Count+"/"+wrote);
      h.Swap_();bool idle=!b.Writing;h.Fresh_();Is("새로 쓰기: 마우스를 쓰는 중에 누르면 지우고 쓰기로 돌아온다",idle&&b.Writing&&marks().Count==0&&h.board==b&&Form.ActiveForm==b&&Native.HotCalls==calls);Hit(b,Keys.Z);
      Hit(b,Keys.P);b.Down_(new Point(300,900));b.Move_(new Point(340,920));h.Fresh_();bool drawn=marks().Count>=wrote&&b.Writing;b.Up_(new Point(360,930));Control.Pump();Is("새로 쓰기: 긋는 중에는 듣지 않는다",drawn&&marks().Count==wrote+1,marks().Count+"/"+wrote);Hit(b,Keys.Z);
      Native.EscDown=true;b.Push_(Keys.Escape);h.Fresh_();Is("새로 쓰기: 끝내는 Esc 를 누르고 있는 동안에는 듣지 않는다",marks().Count==wrote&&h.board==b);b.Lift_(Keys.Escape);Native.EscDown=false;Control.Pump();h.Fresh_();Is("새로 쓰기: 꺼져 있으면 아무 일도 없다",h.board==null&&h.FreshKey==""&&Native.Hot.Count==0);turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);Is("새로 쓰기: 쓴 것은 그대로",marks().Count==wrote);
      Native.Sent.Clear();Control.ModifierKeys=Keys.Alt;h.Fresh_();Control.ModifierKeys=Keys.None;Is("새로 쓰기: Alt 를 떼도 메뉴가 열리지 않는다",Native.Sent.SequenceEqual(new uint[]{0xE8,0x2E8}));Hit(b,Keys.Z);
      Is("새로 쓰기: 이름표가 글쇠를 알려 준다",BoardKit.Hint("clear",false,true,0,"","Alt+D").StartsWith("모두 지우고 새로 쓰기 (Alt+D)")&&BoardKit.Hint("wipe",false,false,0,"","Alt+D").StartsWith("모두 지우고 새로 쓰기 (Alt+D)")&&BoardKit.Hint("wipe",false,true,0,"","Alt+D").EndsWith("Alt+D")&&!BoardKit.Hint("clear",false,true,0,"").Contains("("));
      h.CloseBoard();Native.Owned.Add(0x44);turn();Is("새로 쓰기: Alt+D 를 다른 프로그램이 가졌으면 Alt+E",Native.Hot[42]==0x45&&h.FreshKey=="Alt+E"&&Native.Hot[40]==0x41);h.CloseBoard();Native.Owned.Add(0x45);turn();Is("새로 쓰기: 둘 다 못 얻으면 이름표에서 뺀다",!Native.Hot.ContainsKey(42)&&h.FreshKey==""&&Native.Hot.Count==1);h.CloseBoard();Native.Owned.Clear();turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);
      calls=Native.HotCalls;Native.Sent.Clear();Control.ModifierKeys=Keys.Alt;h.Swap_();h.Swap_();Control.ModifierKeys=Keys.None;
      Is("짧은 글쇠: Alt 를 떼도 메뉴가 열리지 않게 빈 글쇠를 끼운다",Native.Sent.SequenceEqual(new uint[]{0xE8,0x2E8,0xE8,0x2E8}));Native.Sent.Clear();h.Swap_();h.Swap_();Is("짧은 글쇠: Alt 를 이미 뗐으면 아무것도 보내지 않는다",Native.Sent.Count==0&&b.Writing);
      // 상자는 글쇠로 바꾼 것도 곧바로 보여 준다: 마지막으로 그린 모습이 지금 모습과 같은가(펼침 · 접힘)
      Func<bool> fresh=()=>Of<string>(box,"seen").StartsWith(b.Face()+"|");bool follows=fresh();box.SetPinned(true);for(int i=0;i<4;i++){string was=b.Face();h.Swap_();follows=follows&&fresh()&&box.Open&&b.Face()!=was;}
      Hit(b,Keys.H);follows=follows&&fresh()&&b.IsOn("t9");Hit(b,Keys.P);box.SetPinned(false);away();for(int i=0;i<4;i++){h.Swap_();follows=follows&&fresh()&&!box.Open;}
      Is("상태 표시: 상자와 연필이 글쇠를 따라 바뀐다",follows&&b.Writing&&BoardKit.Mode(true)=="판서"&&BoardKit.Mode(false)=="마우스");
      h.CloseBoard();Is("짧은 글쇠: 끝내면 곧바로 돌려준다",Native.Hot.Count==0&&h.BoardKey=="Ctrl+Alt+W");
      Native.Owned.Add(0x41);h.OpenBoard();Is("짧은 글쇠: 다른 프로그램이 가졌으면 Alt+Q 로 비킨다",Native.Hot[40]==0x51&&h.BoardKey=="Alt+Q"&&h.board.Combo=="Alt+Q");h.CloseBoard();
      Native.Owned.Add(0x51);h.OpenBoard();h.board.Kit.Place();Is("짧은 글쇠: 둘 다 못 얻으면 Ctrl+Alt+W 만 남고 판서는 그대로 된다",!Native.Hot.ContainsKey(40)&&h.FreshKey=="Alt+D"&&h.BoardKey=="Ctrl+Alt+W"&&h.board.Writing);turn();turn();h.CloseBoard();Native.Owned.Clear();
      h.OpenBoard();b=h.board;box=b.Kit;Control.Pump();
      // 발표 중에는 훅이 듣는다. 꾹 누른 단축키는 되풀이해 오지만 한 번만 바꾸고, Esc 는 판서가 받는다
      h.pointer.Close();h.Present();Control.ModifierKeys=Keys.Control|Keys.Alt;bool eaten=h.Tap_(Keys.W,true),flip=!b.Writing;for(int i=0;i<7;i++)eaten=eaten&&h.Tap_(Keys.W,true);flip=flip&&!b.Writing;h.Tap_(Keys.W,false);h.Tap_(Keys.W,true);h.Tap_(Keys.W,false);Control.ModifierKeys=Keys.None;
      Is("글쇠: 발표 중에 꾹 눌러도 한 번만 바뀐다",eaten&&flip&&b.Writing&&h.board==b);Is("글쇠: 발표 중에도 쓰는 동안의 Esc 는 판서로 간다",!h.Tap_(Keys.Escape,true)&&h.active);while(h.active)h.Escape();h.pointer=new PointerWindow();h.pointer.Show();b.Activate();
      // 지우고 마우스 → 연필 → 새로 쓰기
      Press(b,"wipe");bool near=box.Open;away();Is("판서: 지우고 마우스. 마우스가 떠나면 연필만 남는다",marks().Count==0&&!b.Writing&&near&&!box.Open);pencil();Is("판서: 연필을 누르면 빈 화면에 바로 쓴다",b.Writing&&marks().Count==0);
      Press(b,"undo");Is("판서: 되돌리면 지운 것이 살아난다",marks().Count==all);Press(b,"mouse");Press(b,"wipe");Is("판서: 쉬면서 누르면 새로 쓰기",b.Writing&&marks().Count==0);Press(b,"undo");Press(b,"mouse");
      Control.MousePosition=new Point(2400,300);typeof(Presenter).GetMethod("ToggleBoard",Any).Invoke(h,null);Control.Pump();Is("판서: 다른 모니터에서 이어 쓰면 그 화면에서 켠다",h.board!=null&&h.board!=b&&h.board.Bounds.X==1920&&h.board.Writing,h.board==null?"없음":h.board.Bounds+"");
      h.CloseBoard();Control.MousePosition=new Point(600,400);h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;Press(b,"undo");Is("판서: 화면을 옮겨도 쓴 것은 되살아난다",marks().Count==all,marks().Count+"/"+all);Press(b,"mouse");
      // 모니터 옮기기
      Press(b,"mouse");Press(b,"t9");Press(b,"c3");Press(b,"h2");PinForm.BoardForm stay=b;Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;
      Is("모니터: 누르면 상자째 다른 모니터로 가고 옛 창은 치운다",b!=stay&&stay.IsDisposed&&b.Bounds==new Rectangle(1920,0,1280,1024)&&box.Right==3200&&b.Visible&&box.Visible&&box.Open,b.Bounds+" "+box.Bounds);
      Is("모니터: 도구 · 색 · 굵기와 쓰던 중인 것이 그대로",b.Writing&&tool()==9&&ink()==3&&Get<int>(b,"heftIndex")==2&&marks().Count==0&&Form.ActiveForm==b);
      Is("모니터: 겹침 순서도 그대로",z(b)>z(pin)&&z(box)<z(h.pointer)&&z(h.pointer)<z(pin));
      Pull(b,100,100,300,100);Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;Is("모니터: 돌아오면 두고 온 것이 그대로 보인다",b.Bounds.X==0&&marks().Count==all&&tool()==9,marks().Count+"/"+all);
      Press(b,"undo");bool less=marks().Count!=all||Get<List<Mark[]>>(b,"future").Count>0;Press(b,"redo");Is("모니터: 되돌리기도 이어진다",less&&marks().Count==all);
      Press(b,"ground");Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;Is("모니터: 칠판은 그 화면에 두고 간다",b.Ground==0&&marks().Count==1);Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;Is("모니터: 돌아오면 칠판도 그대로",b.Ground==1);while(b.Ground!=0)Press(b,"ground");Is("모니터: 화면 위에 쓴 것도 남아 있다",marks().Count==all);
      word.Activate();b.Write();Press(b,"mouse");Is("모니터: (준비) 쓰던 프로그램이 앞에 있다",Form.ActiveForm==null||Form.ActiveForm==word);Form.ActiveForm=word;Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;
      Is("모니터: 마우스를 쓰는 중이면 쓰던 프로그램을 가리지 않고 옮긴다",!b.Writing&&Form.ActiveForm==word&&b.Bounds.X==1920&&box.Visible&&marks().Count==1);b.Write();b.Activate();Press(b,"mouse");Is("모니터: 옮긴 뒤에도 글쇠는 쓰던 프로그램으로 돌아간다",Native.Given==word.Handle);
      h.BoardZoom(2,true);Is("모니터: 옮긴 화면에서 확대가 켜진다",h.active&&h.quiet&&h.lenses.Count==1&&h.lenses.Values.First().Area==b.Stage&&b.Level=="2.0×",b.Level);Press(b,"@next");Control.Pump();b=h.board;box=b.Kit;Is("모니터: 옮기면 원래 크기로 돌아가고 렌즈가 남지 않는다",!h.active&&h.lenses.Count==0&&b.Level=="1.0×"&&b.Bounds.X==0);
      h.boardLeft.Clear();h.CloseBoard();h.pointer=new PointerWindow();h.pointer.Show();Control.MousePosition=new Point(600,400);h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;Press(b,"undo");Is("모니터: 끝냈다 켜도 되살아난다",marks().Count==all);Press(b,"mouse");
      foreach(Form one in new Form[]{b,box,pin}){Rectangle size=one.Bounds;one.Dpi_();Is("배율: 다른 배율의 모니터에 걸쳐도 크기가 바뀌지 않는다 "+one.GetType().Name,one.Bounds==size,one.Bounds+"");}
      // 조각 내기: 배율이 섞인 모니터를 한 창으로 덮는다
      Rectangle span=new Rectangle(-1280,-200,4480,1440),got=Rectangle.Empty;int quits=0;SnipForm snip=new SnipForm(new Bitmap(span.Width,span.Height),span);snip.Done=r=>got=r;snip.Cancelled=()=>quits++;snip.Show();snip.Dpi_();
      Is("조각: 배율이 다른 모니터에 걸쳐도 덮개가 커지지 않는다",snip.Bounds==span,snip.Bounds+"");snip.Paint_();snip.Down_(new Point(100,300));snip.Move_(new Point(500,600));snip.Paint_();snip.Up_(new Point(500,600));Is("조각: 고른 자리 그대로",got==new Rectangle(100,300,400,300),got+"");
      snip.Bounds=new Rectangle(-1280,-200,6720,2160);snip.Down_(new Point(150,450));snip.Move_(new Point(750,900));snip.Up_(new Point(750,900));Is("조각: 창이 커졌어도 보이는 대로 자른다",got==new Rectangle(100,300,400,300),got+"");snip.Bounds=span;
      snip.Down_(new Point(4400,1400));snip.Move_(new Point(4700,1600));snip.Up_(new Point(4700,1600));Is("조각: 화면 밖은 빼고 자른다",got==new Rectangle(4400,1400,80,40),got+"");snip.Down_(new Point(9,9));snip.Up_(new Point(9,9));Is("조각: 누르기만 하면 그만둔다",quits==1);snip.Close();
      Press(b,"mouse");style=Native.GetWindowLongPtr(b.Handle,-20).ToInt64();Is("판서: 다시 누르면 판서",b.Writing&&(style&0x08000020)==0&&Form.ActiveForm==b);
      Press(b,"mouse");Press(b,"t0");Is("판서: 도구를 눌러도 판서로 돌아온다",b.Writing&&tool()==0);
      Press(b,"ground");Press(b,"mouse");Graphics.Log.Clear();Press(b,"undo");Is("판서: 칠판을 치운 채 되돌리면 도로 나온다",b.Writing&&b.Ground==1);while(b.Ground!=0)Press(b,"ground");
      // 사라지는 펜
      Hit(b,Keys.F);int had=marks().Count,steps=Get<List<Mark[]>>(b,"past").Count;Pull(b,300,300,500,350);System.Collections.IList ghosts=Of<System.Collections.IList>(b,"ghosts");
      Is("판서: 사라지는 펜은 되돌리기에 남지 않는다",marks().Count==had&&Get<List<Mark[]>>(b,"past").Count==steps&&ghosts.Count==1);
      Is("판서: 처음에는 또렷하고 끝에는 없다",BoardKit.Light(0)==1&&BoardKit.Light(BoardKit.Hold)==1&&Near(BoardKit.Light(BoardKit.Hold+BoardKit.Fade/2),.5f,.01f)&&BoardKit.Light(9)==0);
      Timer.FireAll(33);Control.Pump();Is("판서: 아직은 남아 있다",ghosts.Count==1);ghosts[0].GetType().GetField("Born").SetValue(ghosts[0],Environment.TickCount64-9000);Timer.FireAll(33);Control.Pump();Is("판서: 저절로 없어지고 시계도 멈춘다",ghosts.Count==0&&!Timer.Running.Any(t=>t.Interval==33));
      // 숨김 · 고정
      Control.MousePosition=new Point(600,400);b.Down_(new Point(600,400));b.Up_(new Point(600,400));Control.Pump();Is("판서: 쓰기 시작하면 연필만 남기고 숨는다",!box.Open&&box.Width==30&&box.Height==138&&box.Right==1920,box.Bounds+"");
      box.Enter_();Is("판서: 마우스를 올리면 펼쳐진다",box.Open&&box.Width==84);Control.MousePosition=new Point(600,400);box.Leave_();Timer.FireAll(260);Is("판서: 떠나면 숨는다",!box.Open);
      Press(b,"fix");Control.MousePosition=new Point(600,400);box.Leave_();Timer.FireAll(260);b.Down_(new Point(600,400));b.Up_(new Point(600,400));Control.Pump();Is("판서: 고정하면 떠나도 써도 그대로",box.Pinned&&box.Open);
      Is("판서: 고정을 기억한다",File.ReadAllText(Path.Combine(Presenter.Box,"board-box.txt")).StartsWith("1,"));Press(b,"fix");Is("판서: 다시 누르면 풀린다",!box.Pinned);
      // 머리를 끌어 옮긴다. 막대가 따라 움직이므로 화면 좌표로 끈다
      Action<int,int> to=(x,y)=>box.Move_(new Point(x-box.Left,y-box.Top));
      box.Enter_();Set(box,"openedAt",0L);int spotWas=(int)BoardKit.SpotAt(1040,Of<float>(box,"spot"));box.Down_(new Point(40,20));to(box.Left+40,box.Top+320);box.Up_(new Point(40,20));int spotNow=(int)BoardKit.SpotAt(1040,Of<float>(box,"spot"));Is("판서: 머리를 끌어 옮긴다",Math.Abs(spotNow-spotWas-300)<=1&&!Of<bool>(box,"dragging"),spotWas+"→"+spotNow);
      box.Down_(new Point(40,20));to(box.Left+40,9000);box.Up_(new Point(40,20));Is("판서: 맨 아래에 두어도 화면 안에서 펼친다",box.Open&&new Rectangle(0,0,1920,1040).Contains(box.Bounds),box.Bounds+"");
      away();Is("판서: 접으면 맨 아래 제자리",!box.Open&&box.Bottom==1040-8,box.Bounds+"");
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
      // 확대. 발표를 켜지 않고 판서만으로 된다. 상자의 단추와 Ctrl + Alt + 휠
      Func<Rectangle> view=()=>Get<Rectangle>(b,"Box");Func<string,PointF> spotAt=what=>{Rectangle v=view();PointF q0=marks().Last().From;return new PointF(v.X+q0.X*v.Width/1920f,v.Y+q0.Y*v.Height/1080f);};
      Action<int,int> mouse=(x,y)=>{Control.MousePosition=new Point(x,y);h.Tick();Control.Pump();};Action<int> spin=d=>{Control.ModifierKeys=Keys.Control|Keys.Alt;b.Wheel_(d);Control.ModifierKeys=Keys.None;Control.Pump();};
      while(marks().Count>0)Hit(b,Keys.Z);Hit(b,Keys.P);Pull(b,100,100,200,100);float plain=marks().Last().Width;Hit(b,Keys.Z);Hit(b,Keys.R);Pull(b,800,500,900,560);mouse(600,400);h.pointer.Close();h.pointer=null;
      Is("확대: 처음에는 1.0×",b.Level=="1.0×"&&b.IsDim("smaller")&&!b.IsDim("larger")&&view()==b.Bounds);
      b.Wheel_(120);Is("확대: 그냥 휠은 듣지 않는다",!h.active&&b.Level=="1.0×");
      Press(b,"larger");Is("확대: 단추 → 1.5×, 발표는 켜지 않는다",b.Level=="1.5×"&&h.active&&h.quiet&&h.pointer==null&&h.hooks==0&&Native.Mag==1&&b.Sight==1.5f,b.Level+" "+h.Told);
      Press(b,"larger");mouse(400,300);Rectangle loose=view();mouse(1500,900);Is("확대: 쓰기 전에는 화면이 마우스를 따라간다",view()!=loose&&view().Width==3840,loose+" → "+view());
      // 획은 페이지와 함께 움직인다: 렌즈가 원래 화면의 점 p 를 보여 주는 자리에 표시도 있어야 한다
      ZoomLens lens=h.lenses.Values.First();Func<PointF,PointF> page=q0=>new PointF((q0.X-lens.Corner.X)*lens.Level,(q0.Y-lens.Corner.Y)*lens.Level);
      PointF seen0=spotAt(""),want=page(marks().Last().From);Is("확대: 쓴 것이 페이지와 같은 자리에 겹친다",Near(seen0.X,want.X,1)&&Near(seen0.Y,want.Y,1),seen0+" "+want);
      mouse(820,510);Hit(b,Keys.P);b.Down_(new Point(820,510));Rectangle fixedAt=view();for(int i=1;i<=40;i++){b.Move_(new Point(820+i*10,510+i*5));h.Tick();}b.Up_(new Point(1220,710));Control.Pump();
      Is("확대: 쓰기 시작하면 화면을 붙든다",view()==fixedAt&&marks().Last().Kind==0);mouse(200,900);Is("확대: 손을 떼도 붙들고 있다",view()==fixedAt);
      Mark pen=marks().Last();want=page(pen.Points[0]);Is("확대: 누른 곳에 써진다",Near(want.X,820,1)&&Near(want.Y,510,1),want+"");Is("확대: 펜은 보이는 굵기 그대로",Near(pen.Width*2,plain,.01f),pen.Width+" · 원래 크기에서 "+plain);
      // 휠: 마우스 밑의 그림이 그대로 있다
      mouse(1000,600);PointF under=new PointF(lens.Corner.X+1000/lens.Level,lens.Corner.Y+600/lens.Level);for(int i=0;i<7;i++)spin(120);want=page(under);
      Is("확대: Ctrl + Alt + 휠은 한 칸에 0.1, 마우스 밑을 축으로",b.Level=="2.7×"&&Math.Abs(want.X-1000)<=4&&Math.Abs(want.Y-600)<=4,b.Level+" "+want);seen0=spotAt("");
      for(int i=0;i<30;i++)spin(120);Is("확대: 네 배까지",b.Level=="4.0×"&&b.IsDim("larger"));
      // 확대한 채 고르기 · 지우개
      Press(b,"actual");Is("확대: 가운데를 누르면 원래 크기",b.Level=="1.0×"&&view()==b.Bounds&&!lens.Visible);h.Tick();Is("확대: 바로 끄지는 않는다",h.active);h.Ago(3000);h.Tick();Is("확대: 원래 크기로 두면 조용히 꺼진다",!h.active&&!h.quiet&&Native.Mag==0&&h.lenses.Count==0&&b.Writing);
      Press(b,"larger");Press(b,"larger");mouse(700,800);lens=h.lenses.Values.First();Mark square=marks().First(m=>m.Kind==6);Hit(b,Keys.E);Pull(b,700,800,702,800);PointF corner=page(new PointF(square.From.X+50,square.From.Y));Pull(b,(int)corner.X,(int)corner.Y,(int)corner.X+2,(int)corner.Y);
      Is("확대: 지우개도 보이는 자리에서 지운다",marks().All(m=>m.Kind!=6),corner+"");Hit(b,Keys.Z);Is("확대: 되돌리기",marks().Any(m=>m.Kind==6));
      // 글상자
      Hit(b,Keys.T);b.Down_(new Point(500,300));b.Up_(new Point(500,300));Control.Pump();Get<RichTextBox>(b,"editor").Type("확대");Press(b,"larger");Mark word2=marks().Last();Is("확대: 글을 쓰다 배율을 바꾸면 글을 남기고 바꾼다",word2.Kind==4&&word2.Text=="확대"&&Get<RichTextBox>(b,"editor")==null&&b.Level=="2.5×");
      // 저장: 렌즈는 찍히지 않으므로 원래 크기로 찍고 보이던 곳을 키운다. 뒤에는 보던 자리로 돌아온다
      Rectangle before=view();grabs=Presenter.Grabs;h.Told="";Press(b,"save");Is("확대: 찍는 동안만 원래 크기",view()==b.Bounds&&!lens.Visible);h.Tick();Is("확대: 찍는 동안 렌즈가 되살아나지 않는다",!lens.Visible);Timer.FireAll(160);Control.Pump();Is("확대: 저장하고 보던 자리로",Presenter.Grabs==grabs+1&&h.Told.Contains("저장했습니다")&&view()==before&&lens.Visible&&b.Level=="2.5×",h.Told+view());
      // 칠판
      Press(b,"ground");Is("확대: 칠판에서는 원래 크기로 쓴다",b.Level=="1.0×"&&view()==b.Bounds&&b.IsDim("larger"));Press(b,"larger");Is("확대: 칠판에서는 까닭을 말한다",Get<string>(b,"note")==BoardKit.Slate&&BoardKit.Hint("larger",false,true,1,"K")==BoardKit.Slate);while(b.Ground!=0)Press(b,"ground");
      // 펜을 내려놓아도 확대는 남는다(사용자 요청, 2026-12-25). 화면은 마우스를 따라가고, 보이는 곳이 곧 눌리는 곳이다
      lens=h.lenses.Values.First();mouse(300,300);Hit(b,Keys.P);Pull(b,300,300,360,340);mouse(1500,900);Is("쉬는 확대: 쓰는 동안에는 붙들려 있다",Of<Point?>(h,"held").HasValue&&Native.Low==null);h.spot=new SpotlightWindow();h.focus=true;h.Tick();Is("겹침: 화면을 붙들어도 집중 원은 마우스에",h.spot.At==new Point(1500,900));h.focus=false;h.spot.Close();h.spot=null;h.Tick();string shown=b.Level;Action rested=()=>{Press(b,"mouse");};rested();h.Tick();
      Is("쉬는 확대: 마우스를 써도 확대가 남는다",!b.Writing&&h.active&&h.quiet&&b.Level==shown&&shown=="2.5×"&&lens.Visible&&Native.Mag==1&&view()!=b.Bounds,b.Level+" "+h.active);
      Is("쉬는 확대: 붙들었던 화면을 놓는다",Of<Point?>(h,"held")==null);Func<bool> hits=()=>{foreach(Point at in new[]{new Point(0,0),new Point(1919,0),new Point(5,1079),new Point(1919,1079),new Point(960,540),new Point(1333,71)}){mouse(at.X,at.Y);PointF p=page(new PointF(at.X,at.Y));if(!Near(p.X,at.X,lens.Level)||!Near(p.Y,at.Y,lens.Level))return false;PointF s=spotAt(""),w0=page(marks().Last().From);if(!Near(s.X,w0.X,1)||!Near(s.Y,w0.Y,1))return false;}return true;};
      Is("쉬는 확대: 보이는 곳이 곧 눌리는 곳이고 글씨도 함께 움직인다",hits());
      // 쓰기 ↔ 마우스를 오가도 보던 자리가 그대로다(사용자 요청, 2026-12-26)
      Point lefty=new Point(230,320),apart=new Point(1100,560);mouse(lefty.X,lefty.Y);h.Swap_();Rectangle looks=view();Point eye=lens.Corner;
      Is("자리 유지: 글쇠로 다시 쓰면 그 자리에서 붙든다",b.Writing&&Of<Point?>(h,"held")==lefty);mouse(apart.X,apart.Y);Is("자리 유지: 쓰는 동안 마우스가 멀리 가도 그대로",view()==looks&&lens.Corner==eye);
      Native.Carried.Clear();h.Swap_();bool same=view()==looks&&lens.Corner==eye;h.Tick();h.Tick();Is("자리 유지: 마우스로 바꾸는 순간부터 끝까지 화면이 움직이지 않는다",!b.Writing&&same&&view()==looks&&lens.Corner==eye,looks+" → "+view());
      Is("자리 유지: 마우스를 보던 자리로 한 번 옮기고, 보이는 곳이 곧 눌리는 곳이다",Native.Carried.Count==1&&Control.MousePosition==lefty&&Of<Point?>(h,"held")==null&&hits(),Native.Carried.Count+"");
      mouse(700,500);looks=view();h.Fresh_();Is("자리 유지: 지우고 새로 쓰기(Alt+D)도 보던 자리 그대로",b.Writing&&marks().Count==0&&view()==looks&&Of<Point?>(h,"held")==new Point(700,500));Hit(b,Keys.Z);
      mouse(apart.X,apart.Y);Native.Refuse=true;h.Swap_();h.Tick();Is("자리 유지: 옮기지 못하면 마우스를 따라간다",!b.Writing&&Of<Point?>(h,"held")==null&&hits());Native.Refuse=false;
      mouse(lefty.X,lefty.Y);h.Swap_();looks=view();Native.Carried.Clear();Control.MousePosition=new Point(2400,300);h.Tick();h.Swap_();h.Tick();Is("자리 유지: 다른 모니터의 마우스는 데려오지 않고 화면만 그대로 둔다",Native.Carried.Count==0&&!b.Writing&&view()==looks,looks+" → "+view());mouse(900,500);Is("자리 유지: 돌아오면 마우스를 따라간다",view()!=looks&&hits());
      Press(b,"larger");Is("쉬는 확대: 단추로 더 키워도 쓰기로 돌아가지 않는다",b.Level=="3.0×"&&!b.Writing&&hits(),b.Level);Press(b,"smaller");Press(b,"smaller");Is("쉬는 확대: 줄이기도 된다",b.Level=="2.0×"&&!b.Writing);
      mouse(900,500);Is("쉬는 확대: 그냥 휠은 쓰던 프로그램으로 간다",!h.Roll(120,Keys.None)&&!h.Roll(120,Keys.Control)&&b.Level=="2.0×");Is("쉬는 확대: Ctrl + Alt + 휠은 배율만 바꾼다",h.Roll(120,Keys.Control|Keys.Alt)&&h.Roll(120,Keys.Control|Keys.Alt)&&h.Roll(-120,Keys.Control|Keys.Alt)&&b.Level=="2.1×"&&!b.Writing&&hits(),b.Level);
      Control.MousePosition=new Point(2400,300);h.Tick();Is("쉬는 확대: 다른 모니터의 휠은 건드리지 않는다",!h.Roll(120,Keys.Control|Keys.Alt)&&b.Level=="2.1×"&&lens.Visible);mouse(900,500);
      box.Leave_();Control.MousePosition=new Point(900,500);Timer.FireAll(260);Is("쉬는 확대: 상자가 숨는다",!box.Open);box.Enter_();Is("쉬는 확대: 스치면 펼쳐져 배율 단추가 보인다",box.Open&&!b.Writing);
      Press(b,"actual");Is("쉬는 확대: 가운데를 누르면 원래 크기, 마우스는 그대로",b.Level=="1.0×"&&view()==b.Bounds&&!lens.Visible&&!b.Writing);h.Ago(3000);h.Tick();Is("쉬는 확대: 원래 크기로 두면 조용히 꺼진다",!h.active&&Native.Mag==0&&h.lenses.Count==0&&Native.Low!=null);
      mouse(900,500);box.Leave_();Timer.FireAll(260);over();Is("쉬는 확대: 원래 크기에서는 스친 것만으로 펼치지 않는다",!box.Open);
      Is("쉬는 확대: 마우스를 쓰다가도 휠로 확대를 시작한다",h.Roll(120,Keys.Control|Keys.Alt)&&h.active&&h.quiet&&b.Level=="1.1×"&&!b.Writing);Press(b,"larger");lens=h.lenses.Values.First();b.Write();
      Is("쉬는 확대: 다시 쓰면 확대 그대로, 휠 훅은 푼다",b.Writing&&b.Level=="1.5×"&&Native.Low==null&&lens.Visible);mouse(300,200);Rectangle left=view();mouse(1500,800);Is("쉬는 확대: 다시 쓰기 시작할 때까지 화면이 따라온다",view()!=left);
      kept=marks().Count;Press(b,"wipe");Is("쉬는 확대: 지우고 마우스도 확대는 남는다",!b.Writing&&marks().Count==0&&b.Level=="1.5×"&&lens.Visible);Press(b,"undo");Is("쉬는 확대: 되돌리기는 쓰기로 바꾸지 않는다",marks().Count==kept&&!b.Writing&&hits());
      // 칠판을 켠 채 쉬면 뒤의 화면이 보인다. 그때 배율은 그 화면의 것이다
      while(b.Ground!=1)Press(b,"ground");Is("쉬는 확대: 칠판을 쓰는 동안에는 1.0×",b.Writing&&b.Level=="1.0×"&&b.IsDim("actual"));Press(b,"mouse");Is("쉬는 확대: 칠판이 비키면 화면의 배율",b.Level=="1.5×"&&!b.IsDim("actual")&&BoardKit.Hint("larger",false,false,1,"K")!=BoardKit.Slate);Press(b,"larger");Is("쉬는 확대: 그 화면도 키운다",b.Level=="2.0×"&&!b.Writing);b.Write();while(b.Ground!=0)Press(b,"ground");
      Press(b,"mouse");mouse(700,600);left=view();grabs=Presenter.Grabs;Press(b,"save");Is("쉬는 확대: 찍는 동안만 원래 크기",!lens.Visible&&view()==b.Bounds&&!h.Roll(0,Keys.None));Timer.FireAll(160);Control.Pump();mouse(700,600);Is("쉬는 확대: 저장하고 보던 자리로",Presenter.Grabs==grabs+1&&lens.Visible&&view()==left&&!b.Writing);
      h.Present();Is("쉬는 확대: 발표를 켜면 발표의 훅이 이어받는다",h.active&&!h.quiet&&b.Level=="2.0×"&&Native.Low==null&&!b.Writing);h.Escape();h.Escape();Is("쉬는 확대: 발표를 끝내면 다시 여기서 듣는다",!h.active&&Native.Low!=null&&!b.Writing&&view()==b.Bounds);b.Write();
      Press(b,"larger");Press(b,"actual");Press(b,"mouse");Is("쉬는 확대: 원래 크기에서 내려놓으면 렌즈를 바로 치운다",!h.active&&h.lenses.Count==0&&Native.Mag==0);b.Write();
      // 발표를 함께
      Press(b,"larger");h.Present();Is("확대: 확대한 채 발표를 켜면 이어진다",h.active&&!h.quiet&&h.pointer!=null&&h.hooks==1&&b.Level=="1.5×"&&Native.Mag==1);
      mouse(700,300);h.Whirl(120);Is("확대: 발표의 휠도 판서와 함께 움직인다",b.Level=="1.6×"&&Near(view().Width,1920*1.6f,1));Press(b,"mouse");h.Tick();Is("확대: 발표를 켰으면 마우스를 써도 확대가 남는다",h.active&&b.Level=="1.6×"&&!b.Writing);
      Rectangle rest=view();mouse(1200,800);Is("확대: 쉬는 동안 글씨가 화면을 따라 움직인다",view()!=rest);h.Escape();Is("확대: 발표의 Esc 는 원래 크기로",h.active&&view()==b.Bounds);h.Escape();Is("확대: 한 번 더면 발표 끝",!h.active&&h.board==b);b.Write();
      // 확대와 판서가 함께 켜졌을 때의 Esc(사용자 요청, 2026-12-26). 한 번에 한 걸음: 판서 → 확대 → 발표
      Func<bool> lent=()=>Native.Hot.ContainsKey(41);mouse(900,500);Press(b,"larger");Press(b,"larger");Is("Esc · 확대: 쓰는 동안에는 판서 창이 받으므로 따로 빌리지 않는다",!lent()&&b.Level=="2.0×");
      Press(b,"mouse");h.Tick();Is("Esc · 확대: 마우스를 쓰며 확대해 둔 동안만 Esc 를 빌린다",lent()&&Native.Hot[41]==0x1B&&!b.Writing);
      Native.EscDown=true;h.Out_();Is("Esc · 확대: 누르면 원래 크기로, 쓴 것과 마우스는 그대로",b.Level=="1.0×"&&h.board==b&&!b.Writing&&view()==b.Bounds&&!h.lenses.Values.Any(x=>x.Visible));
      h.Tick();Timer.FireAll(50);Is("Esc · 확대: 누르고 있는 동안에는 돌려주지 않는다",lent());Native.EscDown=false;Timer.FireAll(50);Is("Esc · 확대: 떼면 곧바로 돌려준다",!lent()&&!Timer.Running.Any(x=>x.Interval==50));
      Press(b,"larger");Is("Esc · 확대: 다시 확대하면 다시 빌린다",lent());b.Write();Is("Esc · 확대: 다시 쓰면 돌려준다",!lent());
      kept=marks().Count;Native.EscDown=true;b.Push_(Keys.Escape);Is("Esc · 확대: 쓰는 중에는 누르는 순간 판서와 확대가 함께 걷힌다",b.Left<-9999&&!h.lenses.Values.Any(x=>x.Visible));h.Tick();Is("Esc · 확대: 누르고 있어도 되살아나지 않는다",b.Left<-9999&&!h.lenses.Values.Any(x=>x.Visible));
      Native.EscDown=false;b.Lift_(Keys.Escape);Control.Pump();Is("Esc · 확대: 떼면 둘 다 꺼진다",h.board==null&&!h.active&&!h.quiet&&Native.Mag==0&&h.lenses.Count==0&&!lent());
      turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);Is("Esc · 확대: 쓴 것은 되살아난다",marks().Count==kept);
      h.Present();h.Whirl(120);h.Whirl(120);Is("Esc · 발표: 확대한 채 쓰는 중",h.active&&!h.quiet&&b.Writing&&h.LevelOf(b.Stage)>1.1f&&Form.ActiveForm==b);
      Is("Esc · 발표: 첫 번째는 판서로 간다",!h.Tap_(Keys.Escape,true));b.Push_(Keys.Escape);b.Lift_(Keys.Escape);h.Tap_(Keys.Escape,false);Control.Pump();Is("Esc · 발표: 판서만 끝나고 확대와 발표는 남는다",h.board==null&&h.active&&h.LevelOf(b.Stage)>1.1f);
      for(int i=0;i<6;i++)h.Tap_(Keys.Escape,true);Is("Esc · 발표: 두 번째는 확대. 꾹 눌러도 발표까지 꺼지지 않는다",h.active&&h.LevelOf(b.Stage)==1);h.Tap_(Keys.Escape,false);h.Tap_(Keys.Escape,true);h.Tap_(Keys.Escape,false);Is("Esc · 발표: 세 번째는 발표",!h.active);
      turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);h.Present();h.Whirl(120);Form.ActiveForm=null;Is("Esc · 발표: 다른 창이 글쇠를 쥐고 있어도 판서부터 끝난다",h.Tap_(Keys.Escape,true)&&h.board==null&&h.active&&h.LevelOf(b.Stage)>1);h.Tap_(Keys.Escape,false);while(h.active)h.Escape();turn();b=h.board;box=b.Kit;Hit(b,Keys.Z);
      ZoomLens.Broken=true;h.Told="";Press(b,"larger");Is("확대: 돋보기를 만들지 못하면 알리고 그대로 쓴다",h.Told.Contains("확대를 쓸 수 없습니다")&&view()==b.Bounds&&b.Writing,h.Told);ZoomLens.Broken=false;h.Ago(3000);h.Tick();
      Control.MousePosition=new Point(2400,300);Press(b,"larger");Is("확대: 판서하는 화면이 커진다",h.lenses.Values.All(x=>x.Area==b.Stage));mouse(600,400);
      // 끝내고 되살리기
      kept=marks().Count;Press(b,"close");Is("판서: 끝내면 판서 창과 연필은 사라지고 필통은 남는다",h.board==null&&Native.Low==null&&!h.active&&h.lenses.Count==0&&b.IsDisposed&&!Native.Z.Contains(b.Handle)&&h.Bar==box&&!box.IsDisposed&&box.Visible&&box.Owner==null&&box.Board==null,box.Bounds+"");away();Is("판서: 떠나면 필통만",!box.Open&&box.Width==30&&box.Height==72&&box.Right==1920,box.Bounds+"");h.CloseBar();Is("판서: 막대까지 닫으면 아무 창도 남지 않는다",h.Bar==null&&box.IsDisposed&&!Native.Z.Contains(box.Handle)&&Native.Held==0,"그림판 "+Native.Held);
      Is("판서: 상자의 시계가 남지 않는다",Timer.Running.Count(t=>t.Interval==260||t.Interval==33||t.Interval==160)==0);
      h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;Is("판서: 다시 켜면 깨끗하고 ↶ 로 되살아난다",Marks(b).Count==0&&Get<List<Mark[]>>(b,"past").Count>0);Hit(b,Keys.Z);Is("판서: 되살아난다",Marks(b).Count==kept,Marks(b).Count+"/"+kept);
      // 조각 내기 · Alt+F4
      b.Shy(true);box.Veil(1,true);Is("판서: 조각을 고르는 동안 막대만 비킨다",!box.Visible&&b.Visible);box.Veil(1,false);b.Shy(false);Is("판서: 끝나면 돌아온다",box.Visible&&Form.ActiveForm==b);
      b.Close();Control.Pump();Is("판서: Alt+F4 도 같은 길로 끝난다",h.board==null&&b.IsDisposed&&h.Bar==box&&box.Visible);h.CloseBar();Is("판서: 그 뒤에 막대를 닫아도 깨끗하다",Native.Held==0);
      // 그림판을 만들지 못하면
      Bitmap.FailNext=2;h.OpenBoard();Control.Pump();Is("판서: 메모리가 모자라면 화면을 막지 않고 물러난다",h.board==null&&Native.Held==0&&h.Told.Contains("판서를 켜지 못했습니다")&&Native.Hot.Count==0&&!Native.Z.Any(w=>w!=word.Handle&&w!=pin.Handle&&w!=h.help.Handle&&(h.pointer==null||w!=h.pointer.Handle)),h.Told+" 그림판 "+Native.Held);
      Bitmap.FailNext=0;h.snipping=true;h.OpenBoard();Is("판서: 조각을 고르는 중에는 켜지 않는다",h.board==null&&h.Bar==null);h.snipping=false;
      // 배율이 큰 화면 · 왼쪽으로 뻗은 모니터
      Presenter.Dots=2;Screen.AllScreens=new[]{new Screen{Bounds=new Rectangle(-3840,-200,3840,2160),WorkingArea=new Rectangle(-3840,-200,3840,2080)}};Control.MousePosition=new Point(-1000,500);h.OpenBoard();Control.Pump();b=h.board;box=b.Kit;
      Is("판서: 200% · 음수 좌표 모니터",b.Bounds==new Rectangle(-3840,-200,3840,2160)&&box.Right==0&&box.Width==168&&Screen.AllScreens[0].WorkingArea.Contains(box.Bounds),box.Bounds+"");
      Press(b,"t0");Pull(b,500,500,900,900);Is("판서: 200% 에서는 굵기도 두 배",Marks(b).Last().Width==12&&Near(Marks(b).Last().Points[0].X,500));
      // 마구 누르기. 모니터 둘을 오가며
      Screen.AllScreens=new[]{Screen.AllScreens[0],new Screen{Bounds=new Rectangle(0,0,1920,1080),WorkingArea=new Rectangle(0,0,1920,1040)}};box.Place();
      Random r=new Random(20261224);Keys[] keys={Keys.N,Keys.N,Keys.Z,Keys.Y,Keys.V,Keys.P,Keys.H,Keys.U,Keys.S,Keys.F,Keys.L,Keys.A,Keys.O,Keys.R,Keys.M,Keys.T,Keys.C,Keys.E,Keys.Delete,Keys.Escape,Keys.Enter,Keys.Space,Keys.Space,Keys.B,Keys.D1,Keys.D2,Keys.D3};string died="";int step=0;
      try{for(;step<12000;step++){
        if(h.board==null){h.OpenBoard();Control.Pump();}b=h.board;box=b.Kit;RichTextBox ed=Get<RichTextBox>(b,"editor");if(!b.Writing&&r.Next(2)==0)b.Write();
        int what=r.Next(7),X=r.Next(b.Width),Y=r.Next(b.Height);
        if(what==0)if(ed!=null&&r.Next(2)==0)ed.Press(Keys.Escape);else b.Key_(keys[r.Next(keys.Length)]);
        else if(what==1){List<KeyValuePair<RectangleF,string>> c=box.Cells();if(c.Count==0)box.Enter_();else{string act=c[r.Next(c.Count)].Value;if(act!="c"+InkKit.CustomIndex&&act!="@home"){Press(b,act);if(h.Bar==null)throw new Exception("막대가 사라졌다 "+act);}else if(act=="@home"&&r.Next(4)==0)Press(b,act);}}
        else if(what<4){Control.ModifierKeys=r.Next(5)==0?Keys.Shift:Keys.None;Pull(b,X,Y,r.Next(b.Width),r.Next(b.Height));Control.ModifierKeys=Keys.None;}
        else if(what==4){b.Down_(new Point(X,Y));b.Move_(new Point(Y%b.Width,X%b.Height));if(r.Next(3)>0)b.Up_(new Point(Y%b.Width,X%b.Height));}
        else if(what==5&&ed!=null)ed.Type("가a");
        else if(what==5&&r.Next(2)==0){Control.MousePosition=new Point(b.Left+X,b.Top+Y);Control.ModifierKeys=Keys.Control|Keys.Alt;b.Wheel_(r.Next(2)==0?120:-120);Control.ModifierKeys=Keys.None;}
        else if(what==5){Control.MousePosition=new Point(b.Left+X,b.Top+Y);h.Roll(r.Next(2)==0?120:-120,Keys.Control|Keys.Alt);}
        else if(what==6&&r.Next(3)==0){h.Tick();if(r.Next(40)==0){if(h.active&&!h.quiet)h.Escape();else h.Present();}}
        else if(r.Next(30)==0)Timer.FireAll(new[]{160,260,33}[r.Next(3)]);
        else if(r.Next(25)==0)turn();
        else if(r.Next(300)==0){if(r.Next(2)==0)h.CloseBoard();else{Presenter.GrabFails=1;}}
        Control.Pump();
        if((Native.Low!=null)!=(h.board!=null&&!h.board.Writing&&(!h.active||h.quiet))){died="휠 훅이 어긋남";break;}
        h.Tick();if(Native.Hot.ContainsKey(41)!=(h.board!=null&&!h.board.Writing&&h.active&&h.quiet&&h.LevelOf(h.board.Stage)>1.001f)){died="Esc 를 빌린 것이 어긋남";break;}
        if(h.active&&h.quiet&&h.board==null){died="판서가 없는데 확대가 남음";break;}
        if(h.board!=null&&(h.Bar==null||h.Bar.IsDisposed||h.Bar.Owner!=h.board||h.Bar.Visible!=(Of<int>(h.Bar,"veils")==0))){died="판서는 있는데 막대가 없거나 따로 논다 "+(h.Bar==null?"없음":h.Bar.IsDisposed+" "+(h.Bar.Owner==h.board)+" "+h.Bar.Visible+" 비킴 "+Of<int>(h.Bar,"veils"))+" 걷는 중 "+h.board.Leaving+" 무엇 "+what;break;}
        if(Timer.Running.All(t=>t.Interval!=160)&&h.Bar!=null&&!h.Bar.Visible){died="막대가 숨은 채로 남음";break;}
        if(h.Bar!=null){BoxForm m=h.Bar;Rectangle area=m.Stage.WorkingArea;if(!area.Contains(m.Bounds)||m.Open!=(m.Cells().Count>0)||h.board==null&&m.Owner!=null){died="막대가 어긋남 "+m.Bounds;break;}}
        if(h.board!=null){PinForm.BoardForm n=h.board;if((Get<RichTextBox>(n,"editor")==null)!=(Of<LodgeForm>(n,"lodging")==null)){died="글상자 창이 어긋남";break;}if(n.Controls.Count>0||Get<List<Mark[]>>(n,"past").Count>100){died="찌꺼기";break;}Rectangle v=Get<Rectangle>(n,"Box");if(v.Left>0||v.Top>0||v.Right<n.Width||v.Bottom<n.Height){died="확대한 화면이 모니터를 벗어남 "+v;break;}}
      }}catch(Exception e){died=(e.InnerException??e).ToString();}
      Is("판서: 무작위 12000걸음",died=="",step+" "+died);
      h.CloseBoard();h.CloseBar();if(h.active&&!h.quiet)while(h.active)h.Escape();Is("확대: 끝내면 렌즈도 돋보기도 남지 않는다",!h.active&&h.lenses.Count==0&&Native.Mag==0,Native.Mag+"");Timer.FireAll(160);Control.Pump();foreach(PinForm p in h.pins.ToArray())p.Close();
      Is("판서: 닫으면 그림판 손잡이가 남지 않는다",Native.Held==0,""+Native.Held);
      Is("판서: 되살릴 조각 말고는 그림이 남지 않는다",Bitmap.Live==h.boardLeft.Sum(k=>k.Tiles.Count),"남은 그림 "+Bitmap.Live+" 조각 "+h.boardLeft.Sum(k=>k.Tiles.Count));
    }
    // 통합앱 막대만 있을 때. 판서를 켜고 끄는 동안 어떻게 바뀌는지도 본다(사용자 요청, 2026-12-26).
    static void Bar(){
      Presenter.Dots=1;Control.Posts.Clear();Timer.Running.Clear();Native.Z.Clear();Form.All.Clear();Bitmap.Live=0;Native.Held=0;File.Delete(Path.Combine(Presenter.Box,"board-box.txt"));
      Rectangle one=new Rectangle(0,0,1920,1080),two=new Rectangle(1920,0,1280,1024);Screen a=new Screen{Bounds=one,WorkingArea=new Rectangle(0,0,1920,1040)},c=new Screen{Bounds=two,WorkingArea=new Rectangle(1920,0,1280,1000)};
      Screen.AllScreens=new[]{a,c};Control.MousePosition=new Point(600,400);Presenter h=new Presenter();Form word=new Form();word.Show();word.Activate();
      Func<string> file=()=>File.ReadAllText(Path.Combine(Presenter.Box,"board-box.txt"));
      h.ShowBar(a.DeviceName,6);Control.Pump();BoxForm box=h.Bar;
      Is("막대: 판서 없이도 뜬다. 쓰던 프로그램을 가리지 않는다",box.Visible&&box.Open&&box.Owner==null&&box.Board==null&&box.Right==1920&&box.Width==84&&Form.ActiveForm==word&&box.Cells().All(x=>x.Value[0]=='@'),box.Bounds+"");
      Timer.FireAll(6000);Is("막대: 마우스가 오지 않으면 필통만 남는다",!box.Open&&box.Size==new Size(30,72)&&box.Right==1920&&box.Visible,box.Bounds+"");
      Action leave=()=>{Control.MousePosition=new Point(900,500);box.Leave_();Timer.FireAll(260);Control.Pump();};
      Control.MousePosition=new Point(box.Left+15,box.Top+30);box.Enter_();Is("막대: 올리면 펼친다",box.Open);Point lid=new Point(24,58);box.Down_(lid);box.Up_(lid);Control.Pump();Is("막대: 펼치자마자 누른 것은 듣지 않는다",h.Did.Count==0&&!h.active&&box.Open);leave();Is("막대: 떠나면 접는다",!box.Open);
      // 다있쌤 단추: 누를 때가 아니라 뗄 때
      Tap(box,"@snip");Is("단추: 화면 조각",h.Did.Last()=="snip");Tap(box,"@clip");Tap(box,"@through");Is("단추: 클립보드 · 클릭 통과",h.Did.Skip(1).SequenceEqual(new[]{"clip","through"}));Tap(box,"@pins");Is("단추: 핀 모두 닫기",h.Cleared==1);
      RectangleF snip=box.Cells().First(x=>x.Value=="@snip").Key;Point on=new Point((int)snip.X+10,(int)snip.Y+10);int did=h.Did.Count;Set(box,"openedAt",0L);box.Down_(on);Control.Pump();Is("단추: 누르고 있는 동안에는 아직이다",h.Did.Count==did);box.Up_(new Point(on.X,on.Y+90));Control.Pump();Is("단추: 다른 곳에서 떼면 그만둔다",h.Did.Count==did);
      Tap(box,"@start");Is("단추: 발표 시작",h.active&&!h.quiet&&h.SuiteOn("start"));Tap(box,"@stop");Is("단추: 발표 종료",!h.active&&!h.SuiteOn("start"));
      // 크롬에서 할 일
      Is("단추: 크롬이 있어야 하는 것은 없다",!new[]{"@full","@settings","@lock"}.Any(name=>BoardKit.Sheet(BoxEdge.Right,new SizeF(1440,870),true,true).Cells.Any(c=>c.Value==name)));Tap(box,"@area");Is("단추: 크롬이 없으면 앱이 골라 저장한다",h.Did.Last()=="snip-save");
      h.Browser=true;Tap(box,"@area");Is("단추: 크롬이 있으면 크롬에 건넨다",h.Heard.SequenceEqual(new[]{"area"})&&h.Did.Count(x=>x=="snip-save")==1,string.Join(" ",h.Heard));
      // 네 끝
      foreach(BoxEdge side in new[]{BoxEdge.Top,BoxEdge.Left,BoxEdge.Bottom,BoxEdge.Right}){
        string name=side.ToString().ToLowerInvariant();Tap(box,"@"+name);Rectangle room=a.WorkingArea,at=box.Bounds;Func<bool> stuck=()=>side==BoxEdge.Top?box.Top==room.Top:side==BoxEdge.Left?box.Left==room.Left:side==BoxEdge.Bottom?box.Bottom==room.Bottom:box.Right==room.Right;
        Is("끝: "+name+" 로 가서 펼쳐 보인다",box.Side==side&&box.Open&&stuck()&&room.Contains(box.Bounds)&&BoardKit.Flat(side)==(box.Width>box.Height)&&file().EndsWith(","+name),box.Bounds+" "+file());
        leave();bool still=box.Open;Timer.FireAll(4000);Is("끝: "+name+" 에서 접힌 필통",still&&!box.Open&&stuck()&&box.Size==(BoardKit.Flat(side)?new Size(72,30):new Size(30,72)),box.Bounds+"");
        h.OpenBoard();Control.Pump();Is("끝: "+name+" 에서 판서를 켜면 연필까지",box==h.Bar&&box.Open&&box.Owner==h.board&&stuck()&&room.Contains(box.Bounds)&&box.Cells().Any(x=>x.Value=="t0"));
        Tap(box,"mouse");leave();Is("끝: "+name+" 에서 접힌 필통과 연필",!box.Open&&stuck()&&box.Size==(BoardKit.Flat(side)?new Size(138,30):new Size(30,138)),box.Bounds+"");
        Point nib=BoardKit.Flat(side)?new Point(100,15):new Point(15,100);Control.MousePosition=new Point(box.Left+nib.X,box.Top+nib.Y);box.Enter_();Rectangle tip=box.Tip.Bounds;Is("끝: "+name+" 의 연필 이름표가 막대를 가리지 않는다",!box.Open&&box.Tip.Visible&&!tip.IntersectsWith(box.Bounds)&&room.Contains(tip),tip+" "+box.Bounds);
        box.Down_(nib);box.Up_(nib);Control.Pump();Is("끝: "+name+" 의 연필을 누르면 다시 쓴다",h.board.Writing&&Form.ActiveForm==h.board);
        Tap(box,"@board");Is("끝: "+name+" 에서 판서를 끝내면 필통만",h.board==null&&box.Visible&&box.Owner==null&&stuck());word.Activate();
      }
      BoxForm again=new BoxForm(h);Is("끝: 다시 켜도 같은 자리",again.Side==BoxEdge.Right&&!again.Pinned);again.Finish();File.WriteAllText(Path.Combine(Presenter.Box,"board-box.txt"),"1,0.5");again=new BoxForm(h);Is("끝: 예전에 적어 둔 것도 읽는다",again.Side==BoxEdge.Right&&again.Pinned);again.Finish();
      // 고정
      Tap(box,"@fix");leave();Is("고정: 떠나도 그대로",box.Pinned&&box.Open&&file().StartsWith("1,"));Tap(box,"@fix");leave();Is("고정: 풀면 접힌다",!box.Pinned&&!box.Open);
      // 모니터
      Tap(box,"@next");Is("모니터: 판서 없이도 옮긴다",box==h.Bar&&box.Right==3200&&box.Open&&box.Stage==c,box.Bounds+"");h.OpenBoard();Control.Pump();Is("모니터: 판서는 마우스가 있는 화면에 켜지고 막대가 따라온다",box.Stage.Bounds==h.board.Stage&&box.Right==h.board.Stage.Right);h.CloseBoard();Tap(box,"@next");
      Screen home=box.Stage;Screen.AllScreens=new[]{home==a?c:a};box.Place();Is("모니터: 붙어 있던 화면이 빠지면 남은 화면으로",Screen.AllScreens[0].WorkingArea.Contains(box.Bounds)&&!box.Cells().Any(x=>x.Value=="@next"),box.Bounds+"");Screen.AllScreens=new[]{a,c};box.Place();Is("모니터: 다시 꽂으면 돌아간다",box.Stage==home&&home.WorkingArea.Contains(box.Bounds));
      // 화면을 찍는 동안 비키기. 저장하던 판서를 끝내도 막대는 돌아온다
      box.Veil(1,true);box.Veil(2,true);box.Veil(2,false);Is("비키기: 둘 가운데 하나만 끝나면 아직이다",!box.Visible);box.Greet(4);Is("비키기: 그동안 불러도 나오지 않는다",!box.Visible);box.Veil(1,false);Is("비키기: 다 끝나면 돌아온다",box.Visible);
      h.OpenBoard();Control.Pump();PinForm.BoardForm b=h.board;Press(b,"save");bool hid=!box.Visible;h.CloseBoard();Timer.FireAll(160);Control.Pump();Is("비키기: 저장하는 사이에 판서를 끝내도 막대는 돌아온다",hid&&box.Visible&&h.board==null&&box.Owner==null,box.Visible+"");
      // 판서를 켜거나 옮기다 메모리가 모자라면 막대만 남는다
      foreach(int fail in new[]{1,2,3,4}){Bitmap.FailNext=fail;h.OpenBoard();Control.Pump();Bitmap.FailNext=0;bool ok=h.Bar==box&&!box.IsDisposed&&box.Visible&&(h.board==null?box.Owner==null:box.Owner==h.board);h.CloseBoard();Control.Pump();Is("메모리가 모자라도 막대는 남는다 "+fail,ok&&h.Bar==box&&!box.IsDisposed&&box.Owner==null);}
      h.OpenBoard();Control.Pump();Bitmap.FailNext=2;Tap(box,"@next");Control.Pump();Bitmap.FailNext=0;Is("옮기다 모자라도 막대는 남는다",h.Bar==box&&!box.IsDisposed&&box.Visible&&(h.board==null?box.Owner==null:box.Owner==h.board));h.CloseBoard();Control.Pump();
      // 윈도우를 끌 때는 막지 않고, 창만 닫으라는 신호에는 막대를 걷는다
      Is("종료: 윈도우를 끄는 것을 막지 않는다",box.Quit_(CloseReason.WindowsShutDown)&&h.Bar==box);h.OpenBoard();Control.Pump();Is("종료: 판서를 켜 두었어도 막지 않는다",h.board.Quit_(CloseReason.WindowsShutDown));h.CloseBoard();box.Close();Control.Pump();Is("종료: 닫으라는 신호에는 제 길로 닫힌다",h.Bar==null&&box.IsDisposed);
      h.snipping=true;h.ShowBar(a.DeviceName,6);Is("막대: 조각을 고르는 중에는 뜨지 않는다",h.Bar==null);h.snipping=false;h.ShowBar(a.DeviceName,6);h.OpenBoard();Control.Pump();box=h.Bar;h.Heard.Clear();Tap(box,"@home");Is("사이드바로: 판서도 막대도 닫고 크롬에 알린다",h.Bar==null&&h.board==null&&box.IsDisposed&&h.Heard.SequenceEqual(new[]{"closed"})&&h.Told.Contains("크롬으로 돌아갔습니다"),h.Told);
      box.Enter_();box.Leave_();box.Stir();box.Place();box.Greet(1);box.Follow();Is("닫힌 뒤에 늦게 온 신호는 흘려보낸다",!box.Visible&&!Timer.Running.Any(t=>t.Interval==260||t.Interval==1000||t.Interval==6000));
      h.boardLeft.Clear();Is("막대: 다 닫으면 그림판이 남지 않는다",Native.Held==0,Native.Held+"");
    }
    // 그린 것을 SVG 로 남겨 맥 그림과 눈으로 견준다: SHOTS=폴더
    static void Shots(){
      string to=Environment.GetEnvironmentVariable("SHOTS");if(string.IsNullOrEmpty(to))return;
      Directory.CreateDirectory(to);Graphics.Keep=true;Presenter.Dots=1;Screen.AllScreens=new[]{new Screen{Bounds=new Rectangle(0,0,1800,1130),WorkingArea=new Rectangle(0,0,1800,1090)},new Screen{Bounds=new Rectangle(1800,0,1280,1024),WorkingArea=new Rectangle(1800,0,1280,1000)}};
      File.Delete(Path.Combine(Presenter.Box,"board-box.txt"));Control.MousePosition=new Point(600,400);Presenter h=new Presenter();h.ShowBar(Screen.AllScreens[0].DeviceName,6);BoxForm box=h.Bar;
      Action<string> snap=name=>{Control.MousePosition=new Point(600,400);box.Place();Glass g=Of<Glass>(box,"glass");File.WriteAllText(Path.Combine(to,name+".svg"),"<svg xmlns='http://www.w3.org/2000/svg' width='"+(g.Wide+20)+"' height='"+(g.Tall+20)+"' viewBox='-10 -10 "+(g.Wide+20)+" "+(g.Tall+20)+"' font-family='Apple SD Gothic Neo'><rect x='-10' y='-10' width='9999' height='9999' fill='#ebebeb'/><svg width='"+g.Wide+"' height='"+g.Tall+"'>"+string.Join("\n",g.Face.Drawn)+"</svg></svg>");};
      Action<bool> open=on=>typeof(BoxForm).GetMethod("SetOpen",Any).Invoke(box,new object[]{on});
      foreach(BoxEdge side in new[]{BoxEdge.Right,BoxEdge.Left,BoxEdge.Top,BoxEdge.Bottom}){
        string name=side.ToString().ToLowerInvariant();box.SetEdge(side);open(true);snap("open-"+name);open(false);snap("shut-"+name);
        h.OpenBoard();Control.Pump();open(true);snap("pen-open-"+name);open(false);snap("pen-shut-"+name);h.board.Tap("mouse");Control.Pump();open(true);snap("rest-open-"+name);open(false);snap("rest-shut-"+name);h.CloseBoard();
      }
      h.CloseBar();Graphics.Keep=false;
    }
  }
}
