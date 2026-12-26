// tests/pin-ink.test.mjs 가 쓰는 가짜 WinForms. 진짜 Presenter.cs 의 핀(PinForm) 코드를 여기에 끼워 맥에서도 돌린다.
// 가짜 그림(Bitmap)은 치운 뒤에 쓰면 예외를 내고, 만든 수와 치운 수를 센다 — 윈도우에서만 나던 오류를 여기서 잡는다.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace System.Drawing {
  public class Gone:Exception{public Gone(string what):base("치운 것을 썼습니다: "+what){}}
  public class Res:IDisposable{public bool Dead;public virtual void Dispose(){Dead=true;}public void Alive(){if(Dead)throw new Gone(GetType().Name);}}
  public class Image:Res{}
  public class Bitmap:Image{
    public static int Live=0,FailNext=0;public List<string> Drawn=new List<string>();int w,h;
    public Bitmap(int w,int h){if(w<1||h<1)throw new ArgumentException("크기 "+w+"x"+h);if(FailNext>0&&--FailNext==0)throw new OutOfMemoryException();this.w=w;this.h=h;Live++;}
    public Bitmap(int w,int h,Imaging.PixelFormat f):this(w,h){}
    public Bitmap(int w,int h,int stride,Imaging.PixelFormat f,IntPtr bits):this(w,h){if(stride!=w*4||bits==IntPtr.Zero)throw new ArgumentException();}
    public Bitmap(Image from):this(((Bitmap)from).Width,((Bitmap)from).Height){}
    public int Width{get{Alive();return w;}} public int Height{get{Alive();return h;}}
    public Imaging.PixelFormat PixelFormat{get{return 0;}}
    public Color GetPixel(int x,int y){Alive();if(x<0||y<0||x>=w||y>=h)throw new ArgumentOutOfRangeException();return Color.White;}
    public Bitmap Clone(Rectangle r,Imaging.PixelFormat f){Alive();if(r.X<0||r.Y<0||r.Right>w||r.Bottom>h)throw new OutOfMemoryException();return new Bitmap(r.Width,r.Height);}
    public void RotateFlip(RotateFlipType t){Alive();if(t==RotateFlipType.Rotate90FlipNone||t==RotateFlipType.Rotate270FlipNone){int s=w;w=h;h=s;}}
    public override void Dispose(){if(!Dead)Live--;base.Dispose();}
  }
  public enum RotateFlipType{RotateNoneFlipX,Rotate270FlipNone,Rotate180FlipNone,Rotate90FlipNone}
  public class Brush:Res{} public class TextureBrush:Brush{public Bitmap Skin;public TextureBrush(Bitmap b){b.Alive();Skin=b;}} public class SolidBrush:Brush{public Color C;public SolidBrush(Color c){C=c;}}
  public class Pen:Res{public Color C;public float W;public Pen(Color c,float w){C=c;W=w;}public LineCap StartCap,EndCap;public LineJoin LineJoin;public DashStyle DashStyle;float[] dash;public float[] DashPattern{get{return dash;}set{Alive();if(value.Length==0||value.Any(v=>!(v>0)))throw new ArgumentException("끊는 길이");dash=value;}}}
  public enum FontStyle{Regular=0,Bold=1} public enum GraphicsUnit{Pixel,Point}
  public class FontFamily{}
  public class Font:Res{public float Size;public Font(string n,float s,FontStyle st=FontStyle.Regular,GraphicsUnit u=GraphicsUnit.Point){Size=s;}public FontFamily FontFamily=new FontFamily();public float GetHeight(Graphics g){Alive();return Size*1.3f;}}
  public enum StringAlignment{Near,Center} public enum StringTrimming{None,EllipsisCharacter} [Flags]public enum StringFormatFlags{NoWrap=1}
  public class StringFormat:Res{public StringAlignment Alignment,LineAlignment;public StringTrimming Trimming;public StringFormatFlags FormatFlags;public static StringFormat GenericTypographic=new StringFormat();}
  public class Graphics:Res{
    public static List<string> Log=new List<string>();public static int BigDraws=0;
    public Text.TextRenderingHint TextRenderingHint;public InterpolationMode InterpolationMode;public SmoothingMode SmoothingMode;public PixelOffsetMode PixelOffsetMode;public CompositingMode CompositingMode;
    // 켜 두면 그린 것을 그림(Bitmap.Drawn)에 SVG 로 적는다. 윈도우를 켜 볼 수 없는 곳에서 모습을 눈으로 보려고 쓴다.
    public static bool Keep=false;static int cuts=0;Bitmap to;float[] at={1,0,0,1,0,0};
    public static Graphics FromImage(Image i){i.Alive();return new Graphics{to=i as Bitmap};}
    static string N(float v){return v.ToString("0.###",CultureInfo.InvariantCulture);} static string Hue(Color c){return "rgb("+c.R+","+c.G+","+c.B+")";}
    string Where{get{return " transform='matrix("+string.Join(" ",at.Select(N))+")'";}}
    void Put(string shape,Brush b,Pen p){
      if(!Keep||to==null)return;string look="";TextureBrush skin=b as TextureBrush;
      if(skin!=null){cuts++;to.Drawn.Add("<clipPath id='cut"+cuts+"'>"+shape+Where+"/></clipPath><g clip-path='url(#cut"+cuts+")'>"+string.Join("",skin.Skin.Drawn)+"</g>");return;}
      SolidBrush flat=b as SolidBrush;look=flat==null?" fill='none'":" fill='"+Hue(flat.C)+"' fill-opacity='"+N(flat.C.A/255f)+"'";
      if(p!=null)look+=" stroke='"+Hue(p.C)+"' stroke-opacity='"+N(p.C.A/255f)+"' stroke-width='"+N(p.W)+"' stroke-linecap='"+(p.StartCap==LineCap.Round?"round":"butt")+"' stroke-linejoin='"+(p.LineJoin==LineJoin.Round?"round":"miter")+"'"+(p.DashPattern==null?"":" stroke-dasharray='"+string.Join(" ",p.DashPattern.Select(v=>N(v*p.W)))+"'");
      to.Drawn.Add(shape+look+Where+"/>");
    }
    static string Rect(RectangleF r){return "<rect x='"+N(r.X)+"' y='"+N(r.Y)+"' width='"+N(r.Width)+"' height='"+N(r.Height)+"'";} static string Oval(RectangleF r){return "<ellipse cx='"+N(r.X+r.Width/2)+"' cy='"+N(r.Y+r.Height/2)+"' rx='"+N(r.Width/2)+"' ry='"+N(r.Height/2)+"'";}
    static string Way(PointF[] q,bool shut){return "<path d='M"+string.Join("L",q.Select(a=>N(a.X)+" "+N(a.Y)))+(shut?"Z":"")+"'";}
    void Turn(float a,float b,float c,float d,float e,float f){float[] m=at;at=new float[]{a*m[0]+b*m[2],a*m[1]+b*m[3],c*m[0]+d*m[2],c*m[1]+d*m[3],e*m[0]+f*m[2]+m[4],e*m[1]+f*m[3]+m[5]};}
    public void MultiplyTransform(Matrix m){m.Alive();Turn(m.M[0],m.M[1],m.M[2],m.M[3],m.M[4],m.M[5]);}
    void Say(string s){if(Log.Count<20000)Log.Add(s);}
    static void Fine(params float[] v){foreach(float f in v)if(float.IsNaN(f)||float.IsInfinity(f))throw new ArgumentException("좌표가 수가 아님");}
    void Big(){if(InterpolationMode==InterpolationMode.HighQualityBicubic)BigDraws++;}
    public void DrawImage(Image i,Rectangle r){i.Alive();Big();Say("image "+r);}
    public void DrawImage(Image i,RectangleF r){i.Alive();Fine(r.X,r.Y,r.Width,r.Height);Say("tile "+r);}
    public void DrawImage(Image i,int x,int y,int w,int h){i.Alive();}
    public void DrawImage(Image i,Rectangle r,int x,int y,int w,int h,GraphicsUnit u){i.Alive();Say("paper "+r);}
    public void DrawLines(Pen p,PointF[] q){p.Alive();if(q.Length<2)throw new ArgumentException();foreach(PointF a in q)Fine(a.X,a.Y);Say("lines "+q.Length);if(Keep)Put(Way(q,false),null,p);}
    public void DrawLine(Pen p,PointF a,PointF b){p.Alive();Fine(a.X,a.Y,b.X,b.Y);Say("line");if(Keep)Put(Way(new[]{a,b},false),null,p);} public void DrawLine(Pen p,float a,float b,float c,float d){p.Alive();Fine(a,b,c,d);if(Keep)Put(Way(new[]{new PointF(a,b),new PointF(c,d)},false),null,p);}
    public void DrawEllipse(Pen p,RectangleF r){p.Alive();Fine(r.X,r.Y,r.Width,r.Height);Say("ellipse "+r);} public void DrawEllipse(Pen p,Rectangle r){p.Alive();}
    public void DrawRectangle(Pen p,float a,float b,float c,float d){p.Alive();Fine(a,b,c,d);Say("rect "+a+","+b+","+c+","+d);if(Keep)Put(Rect(new RectangleF(a,b,c,d)),null,p);} public void DrawRectangle(Pen p,Rectangle r){p.Alive();}
    public void FillRectangle(Brush b,Rectangle r){b.Alive();} public void FillRectangle(Brush b,RectangleF r){b.Alive();Fine(r.X,r.Y,r.Width,r.Height);if(Keep)Put(Rect(r),b,null);} public void FillRectangle(Brush b,float x,float y,float w,float h){b.Alive();}
    public void FillEllipse(Brush b,Rectangle r){b.Alive();Say("rub "+r);if(Keep)Put(Oval(r),b,null);}
    public void FillPolygon(Brush b,PointF[] q){b.Alive();foreach(PointF a in q)Fine(a.X,a.Y);Say("head "+q[0]);if(Keep)Put(Way(q,true),b,null);}
    public void DrawPolygon(Pen p,PointF[] q){p.Alive();if(q.Length<3)throw new ArgumentException();foreach(PointF a in q)Fine(a.X,a.Y);Say("polygon "+q.Length);if(Keep)Put(Way(q,true),null,p);} public void DrawBezier(Pen p,float a,float b,float c,float d,float e,float f,float g,float h){p.Alive();Fine(a,b,c,d,e,f,g,h);Say("bezier");}
    public void FillPath(Brush b,GraphicsPath p){b.Alive();p.Alive();TextureBrush skin=b as TextureBrush;if(skin!=null)skin.Skin.Alive();if(Keep)Put("<path d='"+p.D+"'",b,null);} public void DrawPath(Pen b,GraphicsPath p){b.Alive();p.Alive();Say("path");if(Keep)Put("<path d='"+p.D+"'",null,b);}
    public void DrawString(string s,Font f,Brush b,RectangleF r,StringFormat q=null){f.Alive();b.Alive();if(q!=null)q.Alive();Say("text "+s);if(Keep&&to!=null)to.Drawn.Add("<text x='"+N(r.X+r.Width/2)+"' y='"+N(r.Y+r.Height/2)+"' text-anchor='middle' dominant-baseline='central' font-size='"+N(f.Size)+"' font-weight='700' fill='"+Hue(((SolidBrush)b).C)+"' fill-opacity='"+N(((SolidBrush)b).C.A/255f)+"'"+Where+">"+s+"</text>");}
    public void DrawString(string s,Font f,Brush b,float x,float y){f.Alive();b.Alive();Say("text "+s);}
    public SizeF MeasureString(string s,Font f,int w,StringFormat q){f.Alive();return new SizeF(s.Length*f.Size*.6f,f.Size*1.3f);} public SizeF MeasureString(string s,Font f){return MeasureString(s,f,0,null);}
    public void Clear(Color c){if(to!=null)to.Drawn.Clear();} public void SetClip(Rectangle r){} public void ResetClip(){}
    public GraphicsState Save(){return new GraphicsState{M=at};} public void Restore(GraphicsState s){at=s.M;} public void ScaleTransform(float x,float y){Turn(x,0,0,y,0,0);} public void FillEllipse(Brush b,RectangleF r){b.Alive();Fine(r.X,r.Y,r.Width,r.Height);if(Keep)Put(Oval(r),b,null);} public void TranslateTransform(float x,float y){Turn(1,0,0,1,x,y);} public void RotateTransform(float a){float c=(float)Math.Cos(a*Math.PI/180),n=(float)Math.Sin(a*Math.PI/180);Turn(c,n,-n,c,0,0);}
  }
}
namespace System.Drawing.Text{public enum TextRenderingHint{SystemDefault,AntiAliasGridFit}}
namespace System.Drawing.Imaging{public enum PixelFormat{None,Format32bppPArgb,Format1bppIndexed}}
namespace System.Drawing.Drawing2D{
  public enum InterpolationMode{Default,HighQualityBicubic,NearestNeighbor} public enum SmoothingMode{None,AntiAlias} public enum PixelOffsetMode{Default,Half} public enum CompositingMode{SourceOver,SourceCopy}
  public enum LineCap{Flat,Round} public enum LineJoin{Miter,Round} public enum DashStyle{Solid,Dash} public class GraphicsState{public float[] M;} public class Matrix:Res{public float[] M;public Matrix(params float[] m){if(m.Length!=6)throw new ArgumentException();M=m;}}
  public class GraphicsPath:Res{
    public string D="";static string N(float v){return " "+v.ToString("0.###",CultureInfo.InvariantCulture);}void To(PointF a){D+=(D.Length==0?"M":"L")+N(a.X)+N(a.Y);}
    public void AddLine(PointF a,PointF b){if(Graphics.Keep){To(a);To(b);}}public void AddLine(float a,float b,float c,float d){AddLine(new PointF(a,b),new PointF(c,d));}public void AddBezier(PointF a,PointF b,PointF c,PointF d){if(Graphics.Keep){To(a);D+="C"+N(b.X)+N(b.Y)+N(c.X)+N(c.Y)+N(d.X)+N(d.Y);}}public void AddBezier(float a,float b,float c,float d,float e,float f,float g,float h){}public void AddBeziers(PointF[] q){Alive();if(q.Length<4||(q.Length-1)%3!=0)throw new ArgumentException("베지에 점의 수 "+q.Length);foreach(PointF a in q)if(float.IsNaN(a.X+a.Y)||float.IsInfinity(a.X+a.Y))throw new ArgumentException();if(Graphics.Keep)for(int i=0;i+3<q.Length;i+=3)AddBezier(q[i],q[i+1],q[i+2],q[i+3]);}public void CloseFigure(){if(Graphics.Keep)D+="Z";}public void AddString(string s,FontFamily f,int st,float size,PointF at,StringFormat q){}}
}
namespace System.Windows.Forms{
  [Flags]public enum MouseButtons{None=0,Left=1,Right=2} [Flags]public enum Keys{None=0,Back=8,Enter=13,Escape=27,Space=32,Delete=46,D0=48,D1,D2,D3,A=65,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V,W,X,Y,Z,D4=52,D5,D6,ProcessKey=229,Shift=65536,Control=131072,Alt=0x40000}
  public class MouseEventArgs:EventArgs{public MouseButtons Button;public int Clicks=1,Delta;public Point Location;public int X{get{return Location.X;}}public int Y{get{return Location.Y;}}public MouseEventArgs(MouseButtons b,Point p){Button=b;Location=p;}}
  public class KeyEventArgs:EventArgs{public Keys KeyCode;public bool Handled,SuppressKeyPress,Alt,Control,Shift;public KeyEventArgs(Keys k){KeyCode=k;}}
  public delegate void KeyEventHandler(object s,KeyEventArgs e); public class PaintEventArgs:EventArgs{public Graphics Graphics=new Graphics();public Rectangle ClipRectangle;} public class FormClosedEventArgs:EventArgs{} public class FormClosingEventArgs:EventArgs{public bool Cancel;public CloseReason CloseReason=CloseReason.UserClosing;} public enum CloseReason{None,WindowsShutDown,UserClosing=3,FormOwnerClosing=5}
  public struct Message{public int Msg;public IntPtr Result,WParam,LParam;} public class Cursor{public static Point Position{get{return Control.MousePosition;}}} public static class Cursors{public static Cursor Cross=new Cursor();}
  public enum FormBorderStyle{None} public enum FormStartPosition{Manual} public enum BorderStyle{None} public enum RichTextBoxScrollBars{None} public enum DialogResult{OK,Cancel}
  public class CreateParams{public int ExStyle;}
  public class Box_:List<Control>{public Control Owner;public new void Add(Control c){base.Add(c);c.Parent=Owner;}}
  public class Control{
    static int next=100;public static Point MousePosition;public static Keys ModifierKeys;public Control Parent;
    public Control(){Controls=new Box_{Owner=this};} public Box_ Controls;public bool IsDisposed;public int Paints;
    IntPtr handle;public bool IsHandleCreated{get{return handle!=IntPtr.Zero;}} public IntPtr Handle{get{if(handle==IntPtr.Zero){handle=new IntPtr(next++);BrowserSheriff.Native.Z.Insert(0,handle);if(this is Form)Form.All[handle]=(Form)this;}return handle;}}
    public Rectangle Bounds;public Point Location{get{return Bounds.Location;}set{Bounds.Location=value;}}public Size Size{get{return Bounds.Size;}set{Bounds.Size=value;}}public Size ClientSize{get{return Bounds.Size;}}public Rectangle ClientRectangle{get{return new Rectangle(0,0,Width,Height);}}
    public int Left{get{return Bounds.Left;}}public int Top{get{return Bounds.Top;}}public int Right{get{return Bounds.Right;}}public int Bottom{get{return Bounds.Bottom;}}public int Width{get{return Bounds.Width;}}public int Height{get{return Bounds.Height;}}
    public Color BackColor,ForeColor;public Font Font;public bool Visible;public Cursor Cursor;
    // 메시지 고리. 부친 일은 Pump 에서 차례로 한다.
    public static Queue<Action> Posts=new Queue<Action>();public void BeginInvoke(Delegate d){if(!IsHandleCreated||IsDisposed)throw new InvalidOperationException("창이 없는데 부쳤습니다");Posts.Enqueue((Action)d);}
    public static void Pump(){for(int i=0;Posts.Count>0;i++){if(i>1000)throw new Exception("일이 끝없이 이어진다");Posts.Dequeue()();}}
    public void Invalidate(){Paints++;} public void Invalidate(Rectangle r){Paints++;} public bool Focus(){return true;} public void Show(){IntPtr h=Handle;Visible=true;} public void Hide(){Visible=false;}
    public void BringToFront(){if(this is Form)Form.Together((Form)this,new IntPtr(-1));} public virtual void Dispose(){if(Parent!=null)Parent.Controls.Remove(this);IsDisposed=true;}
  }
  public class Form:Control{
    public FormBorderStyle FormBorderStyle;public FormStartPosition StartPosition;public bool ShowInTaskbar,TopMost,KeyPreview;protected bool DoubleBuffered;public double Opacity=1;public ContextMenuStrip ContextMenuStrip;
    public Form Owner;public static Form ActiveForm;public event EventHandler Activated;protected virtual void OnActivated(EventArgs e){if(Activated!=null)Activated(this,e);}
    public void Activate(){if(IsDisposed)throw new ObjectDisposedException(GetType().Name);bool fresh=ActiveForm!=this;ActiveForm=this;BringToFront();if(fresh)OnActivated(EventArgs.Empty);}
    // 진짜 윈도우에서 앞으로 나오는 창은 주인 창 · 딸린 창을 함께 데리고 움직인다(주인이 맨 아래). 앱 코드가 그 셈을 이기는지 보려고 여기서도 그렇게 한다.
    public static Dictionary<IntPtr,Form> All=new Dictionary<IntPtr,Form>();
    public static void Together(Form f,IntPtr after){List<IntPtr> z=BrowserSheriff.Native.Z;Form root=f;while(root.Owner!=null)root=root.Owner;Func<IntPtr,Form> top=h=>{Form g;if(!All.TryGetValue(h,out g))return null;while(g.Owner!=null)g=g.Owner;return g;};
      List<IntPtr> group=z.Where(h=>top(h)==root&&h!=root.Handle).ToList();group.Add(root.Handle);foreach(IntPtr h in group)z.Remove(h);z.InsertRange(after==new IntPtr(-1)||!z.Contains(after)?0:z.IndexOf(after)+1,group);}
    void Kids(){foreach(Form f in All.Values.Where(f=>f.Owner==this&&!f.IsDisposed).ToArray()){f.IsDisposed=true;f.Visible=false;f.OnFormClosed(new FormClosedEventArgs());BrowserSheriff.Native.Z.Remove(f.Handle);}}
    public override void Dispose(){Kids();base.Dispose();} public bool Quit_(CloseReason why){FormClosingEventArgs e=new FormClosingEventArgs{CloseReason=why};OnFormClosing(e);return !e.Cancel;}
    public void Close(){if(IsDisposed)return;FormClosingEventArgs e=new FormClosingEventArgs();OnFormClosing(e);if(e.Cancel)return;Kids();OnFormClosed(new FormClosedEventArgs());Visible=false;BrowserSheriff.Native.Z.Remove(Handle);IsDisposed=true;}
    protected virtual void OnFormClosing(FormClosingEventArgs e){} // 배율이 다른 모니터로 가면(WM_DPICHANGED) 진짜 윈폼은 창을 새 배율로 키운다. 걸러 내지 않으면 여기서도 커진다.
    protected virtual void WndProc(ref Message m){if(m.Msg==0x02E0)Bounds=new Rectangle(Left,Top,Width*3/2,Height*3/2);} public void Dpi_(){Message m=new Message{Msg=0x02E0};WndProc(ref m);} protected virtual void OnPaintBackground(PaintEventArgs e){} protected virtual bool ShowWithoutActivation{get{return false;}}
    protected virtual void OnPaint(PaintEventArgs e){} protected virtual void OnMouseEnter(EventArgs e){} protected virtual void OnMouseLeave(EventArgs e){} protected virtual void OnMouseDown(MouseEventArgs e){} protected virtual void OnMouseMove(MouseEventArgs e){} protected virtual void OnMouseUp(MouseEventArgs e){} protected virtual void OnMouseWheel(MouseEventArgs e){} protected virtual void OnKeyDown(KeyEventArgs e){} protected virtual void OnKeyUp(KeyEventArgs e){} protected virtual bool ProcessCmdKey(ref Message m,Keys k){return false;} protected virtual void OnFormClosed(FormClosedEventArgs e){} protected virtual CreateParams CreateParams{get{return new CreateParams();}}
    // 사람 손
    public void Paint_(){OnPaint(new PaintEventArgs());} public void Enter_(){OnMouseEnter(EventArgs.Empty);} public void Leave_(){OnMouseLeave(EventArgs.Empty);}
    static void At(Form f,Point p){Control.MousePosition=new Point(p.X+f.Left,p.Y+f.Top);}
    public void Down_(Point p,MouseButtons b=MouseButtons.Left){At(this,p);OnMouseDown(new MouseEventArgs(b,p));} public void Move_(Point p,MouseButtons b=MouseButtons.Left){At(this,p);OnMouseMove(new MouseEventArgs(b,p));} public void Up_(Point p){At(this,p);OnMouseUp(new MouseEventArgs(MouseButtons.Left,p));}
    public void Wheel_(int d){OnMouseWheel(new MouseEventArgs(MouseButtons.None,new Point(Control.MousePosition.X-Left,Control.MousePosition.Y-Top)){Delta=d});} // 글쇠 하나를 눌렀다 뗀다. 진짜 윈도우처럼 누름은 ProcessCmdKey 를 먼저 거치고, 앞서부터 눌려 있던 것이면 LParam 의 30번 비트가 선다.
    public KeyEventArgs Key_(Keys k){KeyEventArgs e=Push_(k);if(!IsDisposed)Lift_(k);return e;} public KeyEventArgs Push_(Keys k,bool again=false,bool shift=false){Message m=new Message{Msg=0x100,LParam=new IntPtr(again?0x40000001:1)};KeyEventArgs e=new KeyEventArgs(k){Shift=shift};ProcessCmdKey(ref m,k);OnKeyDown(e);return e;} public void Lift_(Keys k){OnKeyUp(new KeyEventArgs(k));}
  }
  public class RichTextBox:Control{
    string text="";List<Color> tint=new List<Color>();int start,len;Color nextInk;
    public BorderStyle BorderStyle;public bool WordWrap,DetectUrls,ShortcutsEnabled;public RichTextBoxScrollBars ScrollBars;public event EventHandler TextChanged;public event KeyEventHandler KeyDown;
    public string Text{get{return text;}set{text=value??"";tint=text.Select(c=>ForeColor).ToList();if(TextChanged!=null)TextChanged(this,EventArgs.Empty);}}
    public int TextLength{get{return text.Length;}} public int SelectionStart{get{return start;}set{start=value;}} public int SelectionLength{get{return len;}} public void Select(int s,int l){start=Math.Min(s,text.Length);len=Math.Min(l,text.Length-start);}
    // 진짜 글상자처럼 이름 없는 색(ARGB)으로 돌려준다.
    public Color SelectionColor{get{return Color.FromArgb((len>0?tint[start]:nextInk).ToArgb());}set{if(len==0)nextInk=value;else for(int i=start;i<start+len;i++)tint[i]=value;}}
    public void Type(string s){text=text.Insert(start,s);tint.InsertRange(start,s.Select(c=>nextInk));start+=s.Length;if(TextChanged!=null)TextChanged(this,EventArgs.Empty);} public void Press(Keys k){if(KeyDown!=null)KeyDown(this,new KeyEventArgs(k));}
  }
  public class Timer{public int Interval;public event EventHandler Tick;public static List<Timer> Running=new List<Timer>();public void Start(){if(!Running.Contains(this))Running.Add(this);}public void Stop(){Running.Remove(this);}public void Dispose(){Running.Remove(this);}public void Fire(){Tick(this,EventArgs.Empty);}
    public static void FireAll(int of){foreach(Timer t in Running.ToArray())if(t.Interval==of)t.Fire();}}
  public class ToolStripSeparator{} public class Items{public void Add(string t,Image i,EventHandler h){}public void Add(ToolStripSeparator s){}}
  public class ContextMenuStrip{public Items Items=new Items();public event System.ComponentModel.CancelEventHandler Opening;public bool Opens(){System.ComponentModel.CancelEventArgs e=new System.ComponentModel.CancelEventArgs();if(Opening!=null)Opening(this,e);return !e.Cancel;}}
  public class ColorDialog:Res{public Color Color;public bool FullOpen,AnyColor;public DialogResult ShowDialog(Form f){return DialogResult.OK;}}
  public static class Clipboard{public static void SetImage(Image i){i.Alive();}}
  public class Screen{public Rectangle Bounds,WorkingArea;public string DeviceName{get{return Bounds.ToString();}}public static Screen[] AllScreens;public static Screen FromPoint(Point p){foreach(Screen s in AllScreens)if(s.WorkingArea.Contains(p))return s;return AllScreens[0];}public static Screen FromRectangle(Rectangle r){return FromPoint(new Point(r.X+r.Width/2,r.Y+r.Height/2));}}
}
namespace BrowserSheriff {
  static class Native{
    public struct BitmapInfo{public int Size,Wide,Tall;public short Planes,Bits;} public struct LayerInfo{public int Size;public IntPtr Target,At,Span,Source,From;public int Key;public IntPtr Blend;public int Flags;public IntPtr Dirty;}
    // 그림판 손잡이. 만든 수와 치운 수를 센다.
    public static int Held=0;static int nextGdi=5000;public static long Copied=0;public static List<Rectangle> Pushed=new List<Rectangle>();public static Dictionary<long,long> Style=new Dictionary<long,long>();
    public static IntPtr CreateCompatibleDC(IntPtr a){Held++;return new IntPtr(nextGdi++);} public static bool DeleteDC(IntPtr a){Held--;return true;} public static IntPtr CreateDIBSection(IntPtr dc,ref BitmapInfo i,uint u,out IntPtr bits,IntPtr s,uint o){if(i.Tall>=0||i.Bits!=32)throw new Exception("뒤집힌 그림판");Held++;bits=new IntPtr(1);return new IntPtr(nextGdi++);}
    public static IntPtr SelectObject(IntPtr a,IntPtr b){return new IntPtr(7);} public static bool DeleteObject(IntPtr a){Held--;return true;} public static bool GdiFlush(){return true;}
    public static bool BitBlt(IntPtr a,int x,int y,int w,int h,IntPtr b,int c,int d,uint how){Copied+=(long)w*h;return true;}
    public static bool UpdateLayeredWindowIndirect(IntPtr w,ref LayerInfo i){if(i.Size!=System.Runtime.InteropServices.Marshal.SizeOf(typeof(LayerInfo)))throw new Exception("크기");if(i.Dirty!=IntPtr.Zero){int[] d=new int[4];System.Runtime.InteropServices.Marshal.Copy(i.Dirty,d,0,4);Pushed.Add(Rectangle.FromLTRB(d[0],d[1],d[2],d[3]));}return true;}
    public static IntPtr GetForegroundWindow(){return Form.ActiveForm==null?new IntPtr(77):Form.ActiveForm.Handle;} public static IntPtr Given=IntPtr.Zero;public static bool SetForegroundWindow(IntPtr w){Given=w;Form.ActiveForm=null;return true;}
    public static List<IntPtr> Z=new List<IntPtr>();public static int Moves=0;public static uint Real=0;
    public static IntPtr GetWindowLongPtr(IntPtr w,int i){long v;return Style.TryGetValue(w.ToInt64(),out v)?new IntPtr(v):IntPtr.Zero;}public static IntPtr SetWindowLongPtr(IntPtr w,int i,IntPtr v){Style[w.ToInt64()]=v.ToInt64();return v;}public static uint ImmGetVirtualKey(IntPtr w){return Real;}
    public static IntPtr GetTopWindow(IntPtr w){return Z.Count>0?Z[0]:IntPtr.Zero;}public static IntPtr GetWindow(IntPtr w,uint c){int i=Z.IndexOf(w);return i>=0&&i+1<Z.Count?Z[i+1]:IntPtr.Zero;}
    public static bool Stubborn=false;public static int Mag=0;public struct Point{public int X,Y;} public struct MagMatrix{public float M00,M02,M11,M12,M22;} public static MagMatrix Seen;public static bool MagSetWindowTransform(IntPtr w,ref MagMatrix m){Seen=m;return true;}
    public static bool MagInitialize(){Mag++;return true;} public static bool MagUninitialize(){Mag--;return true;} public static bool GetCursorPos(out Point p){p=new Point{X=Control.MousePosition.X,Y=Control.MousePosition.Y};return true;}
    public static List<System.Drawing.Point> Carried=new List<System.Drawing.Point>();public static bool Refuse=false;public static bool SetCursorPos(int x,int y){Carried.Add(new System.Drawing.Point(x,y));if(Refuse)return false;Control.MousePosition=new System.Drawing.Point(x,y);return true;}
    // 휠 훅. 실제 콜백(WheelHook)을 그대로 부르고, 다음으로 넘겼는지 삼켰는지를 돌려준다.
    public delegate IntPtr Hook(int code,IntPtr message,IntPtr data);public struct Mouse{public Point pt;public uint mouseData,flags,time;public UIntPtr extra;} public static Hook Low;public static int Hooks=0;
    public static IntPtr SetWindowsHookEx(int type,Hook callback,IntPtr module,uint thread){if(type!=14||Low!=null)throw new Exception("휠 훅을 두 번 걸었다");Low=callback;Hooks++;return new IntPtr(900+Hooks);} public static bool UnhookWindowsHookEx(IntPtr h){if(Low==null)throw new Exception("없는 훅을 풀었다");Low=null;return true;}
    public static IntPtr CallNextHookEx(IntPtr h,int code,IntPtr message,IntPtr data){return IntPtr.Zero;} public static IntPtr GetModuleHandle(string n){return IntPtr.Zero;} public static bool EscDown=false;public static short GetAsyncKeyState(int key){if(key==0x1B)return EscDown?(short)-32768:(short)0;return (Control.ModifierKeys&(key==0x11?Keys.Control:key==0x12?Keys.Alt:Keys.Shift))!=0?(short)-32768:(short)0;}
    // 전역 글쇠. 다른 프로그램이 이미 가진 것(Owned)은 거절한다. 두 번 걸거나 없는 것을 풀면 잘못이다.
    public static Dictionary<int,uint> Hot=new Dictionary<int,uint>();public static HashSet<uint> Owned=new HashSet<uint>();public static int HotCalls=0;public static List<uint> Sent=new List<uint>();
    public static bool RegisterHotKey(IntPtr w,int id,uint mods,uint key){HotCalls++;if(Hot.ContainsKey(id))throw new Exception("글쇠를 두 번 걸었다");if(mods!=(key==0x1Bu?0x4000u:0x4001u))throw new Exception("Alt 하나가 아니다");if(Owned.Contains(key))return false;Hot[id]=key;return true;}
    public static bool UnregisterHotKey(IntPtr w,int id){HotCalls++;if(!Hot.Remove(id))throw new Exception("없는 글쇠를 풀었다");return true;}
    public static void keybd_event(byte key,byte scan,uint flags,UIntPtr extra){Sent.Add(key|flags<<8);}
    public static bool SetWindowPos(IntPtr w,IntPtr after,int x,int y,int a,int b,uint f){if((f&0x10)==0)throw new Exception("창을 활성화한다");Moves++;if(Stubborn)return false;Form f_;if((f&0x200)==0&&Form.All.TryGetValue(w,out f_)&&(f_.Owner!=null||Form.All.Values.Any(o=>o.Owner==f_&&!o.IsDisposed))){Form.Together(f_,after);return true;}Z.Remove(w);if(after==new IntPtr(-1))Z.Insert(0,w);else Z.Insert(Z.IndexOf(after)+1,w);return true;}
  }
  class SpotlightWindow:Form{public SpotlightWindow(){} public SpotlightWindow(Rectangle r,double d){} public void Cover(Rectangle r){} public Point At;public void Focus(Point p,int r){At=p;}}
  class PointerWindow:Form{public const int Frame=8;public Color Ink;public int Half=52;public void Wear(int span,bool ring){}} class CameraForm:Form{} class BadgeForm:Form{}
  // 확대 렌즈. 자리 셈(Look)은 실제 코드이고 돋보기만 가짜다. Broken 이면 만들지 못한 것으로 친다.
  class ZoomLens:Form{public static bool Broken=false;public Rectangle Area;public float Level=1;IntPtr lens=new IntPtr(1);float shownLevel=-1;int shownX=int.MinValue,shownY=int.MinValue;
    public ZoomLens(){} public ZoomLens(Rectangle area){Area=area;Bounds=area;if(Broken)lens=IntPtr.Zero;} public bool Ready{get{return lens!=IntPtr.Zero;}} public new void Dispose(){Close();} public void Repaint(){} public void LeaveOut(IntPtr[] w){}
    /*LOOK*/
  }
  class Tray{public string Text="";} class Label_{public string Label="F";public int Key;public bool Matches(int mods,int key){return Key!=0&&mods==3&&key==Key;}} static class MessageBox{public static void Show(string s){}}
  sealed class Presenter{
    public const string ShotsName="캡처이미지";public static string Saved="";public static string SavePin(Image i,string prefix="다있쌤-핀-"){i.Alive();Saved=prefix;return "a.png";}
    public static string Box;public static int Grabs=0,GrabFails=0;public static Bitmap Grab(Rectangle r,IntPtr without){Grabs++;if(GrabFails>0){GrabFails--;throw new InvalidOperationException("찍지 못함");}return new Bitmap(r.Width,r.Height);}
    public string Told="";public void Tell(string t){Told=t;}public Form snipper;public bool snipping=false,viewDirty=false;public static float Dots=1;public static float ScaleOf(Point p){return Dots;}
    public Form help=new Form();public Presenter(){IntPtr made=help.Handle;} public void Swap_(){SwapBoard();Control.Pump();} public void Fresh_(){FreshBoard();Control.Pump();} public void Out_(){ZoomOut();Control.Pump();}
    /*HOST*/
    /*ZOOM*/
    public bool quiet=false,active=false,initialized=false,focus=false,drawnFocus=false;public int hooks=0;long zoomedAt=0;int focusRadius=170,ringSpan=104,lastX,lastY,drawnRadius=-1;string trayText="",ringHex="";double focusDim=.5;
    System.Windows.Forms.Timer timer;public Tray tray=new Tray();IntPtr[] lensLeave=new IntPtr[0];Dictionary<string,Label_> combos=new Dictionary<string,Label_>{{"focus",new Label_()},{"present",new Label_()},{"board",new Label_{Label="Ctrl+Alt+W",Key=0x57}},{"snip",new Label_()},{"clip",new Label_()},{"clear",new Label_()},{"unlock",new Label_()}};
    bool StartHooks(){hooks++;return true;} void StopHooks(){hooks=0;} void KeepLenses(){} static Color Colour(string s){return Color.Red;} void SetFocusMode(bool on){focus=on;}
    public void Tick(){UpdateView();} public void Ago(int ms){zoomedAt-=ms;} public void Present(){if(quiet)Promote();else{StartQuiet();Promote();}} public void Whirl(short d){Wheel(d,false);} public void Escape(){EscapeKey();}
    public List<PinForm> pins=new List<PinForm>();public SpotlightWindow spot;public PointerWindow pointer;public CameraForm cameraView;public BadgeForm badge;public Dictionary<string,ZoomLens> lenses=new Dictionary<string,ZoomLens>();
    public void PlacePins(){foreach(PinForm pin in pins)pin.Place();}public void Forget(PinForm p){pins.Remove(p);}public int Cleared=0;public void ClearPins(){Cleared++;}public void PublishState(){SyncWheelHook();SyncOut();if(bar!=null)bar.Stir();}
    // 크롬 쪽 도우미. Browser 가 거짓이면 듣는 곳이 없다.
    public bool Browser=false;public List<string> Heard=new List<string>();bool BrowserSay(string what){if(Browser)Heard.Add(what);return Browser;} void Start(){if(!active||quiet)Present();}
    IntPtr wheelHook=IntPtr.Zero;Native.Hook wheelCallback;
    // 마우스 자리에서 휠을 굴린다. 우리가 삼켰으면 참, 쓰던 프로그램으로 넘겼으면 거짓.
    public bool Roll(int delta,Keys held){
      if(Native.Low==null)return false;Control.ModifierKeys=held;IntPtr at=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Native.Mouse)));
      try{Marshal.StructureToPtr(new Native.Mouse{pt=new Native.Point{X=Control.MousePosition.X,Y=Control.MousePosition.Y},mouseData=(uint)(delta<<16)},at,false);return Native.Low(0,new IntPtr(0x020A),at)!=IntPtr.Zero;}
      finally{Marshal.FreeHGlobal(at);Control.ModifierKeys=Keys.None;Control.Pump();}
    }
    // 발표 중의 글쇠. 실제 훅 콜백에 넣는다. 삼켰으면 참.
    IntPtr keyHook=IntPtr.Zero;void Dispatch(Action a){a();} void ToggleFocus(){} public List<string> Did=new List<string>();void BeginSnip(){Did.Add("snip");} void BeginSnip(bool save){Did.Add(save?"snip-save":"snip");} void PinClipboard(){Did.Add("clip");} void ThroughPins(){Did.Add("through");}
    public bool Tap_(Keys k,bool down){IntPtr at=Marshal.AllocHGlobal(4);try{Marshal.WriteInt32(at,(int)k);return KeyHook(0,new IntPtr(down?0x100:0x101),at)!=IntPtr.Zero;}finally{Marshal.FreeHGlobal(at);Control.Pump();}}
    /*WHEEL*/
    /*ORDER*/
    public void Keep(){KeepOrder();} public void Hold(){orderAgain=0;} public void Shoot_(bool on){Shoot(on);} public void Tuck(){TuckLenses();}
  }
  /*KIT*/
  /*PIN*/
  /*GLASS*/
  static partial class Program{
    static int fails=0;static void Is(string name,bool ok,string more=""){Console.WriteLine((ok?"PASS ":"FAIL ")+name+(more==""?"":"  "+more));if(!ok)fails++;}
    const System.Reflection.BindingFlags Any=System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Public;
    static T Get<T>(PinForm p,string n){System.Reflection.FieldInfo f=typeof(PinForm).GetField(n,Any);if(f!=null)return (T)f.GetValue(p);return (T)typeof(PinForm).GetProperty(n,Any).GetValue(p);}
    static List<Mark> Marks(PinForm p){return Get<List<Mark>>(p,"marks");}
    static Point At(PinForm p,float x,float y){Rectangle b=Get<Rectangle>(p,"Box");Bitmap s=Get<Bitmap>(p,"shown");return new Point((int)Math.Round(b.X+x*b.Width/s.Width),(int)Math.Round(b.Y+y*b.Height/s.Height));}
    static void Drag(PinForm p,params float[] q){Point a=At(p,q[0],q[1]);p.Down_(a);for(int i=2;i<q.Length;i+=2){Point b=At(p,q[i],q[i+1]);for(int k=1;k<=6;k++)p.Move_(new Point(a.X+(b.X-a.X)*k/6,a.Y+(b.Y-a.Y)*k/6));a=b;}p.Up_(a);p.Paint_();}
    static List<KeyValuePair<Rectangle,string>> Hits(PinForm p){return (List<KeyValuePair<Rectangle,string>>)typeof(PinForm).GetMethod("InkHits",Any).Invoke(p,null);}
    static void Tap(PinForm p,string act){foreach(KeyValuePair<Rectangle,string> h in Hits(p))if(h.Value==act){Point c=new Point(h.Key.X+h.Key.Width/2,h.Key.Y+h.Key.Height/2);p.Down_(c);p.Up_(c);if(!p.IsDisposed)p.Paint_();return;}throw new Exception(act);}
    static PinForm Pin(Presenter host,int w,int h,int x,int y){PinForm p=new PinForm(new Bitmap(w,h),host,new Point(x,y));host.pins.Add(p);p.Show();p.Enter_();return p;}
    static bool Near(float a,float b,float by=1.5f){return Math.Abs(a-b)<=by;}
    static void Main(){
      Screen.AllScreens=new[]{new Screen{WorkingArea=new Rectangle(0,0,1920,1040)},new Screen{WorkingArea=new Rectangle(1920,0,1280,1000)}};
      Presenter host=new Presenter();PinForm p=Pin(host,560,360,900,500);Rectangle first=p.Bounds;
      p.Key_(Keys.D);p.Paint_();
      Rectangle box=Get<Rectangle>(p,"Box");
      Is("d 로 그리기에 들어간다",Get<bool>(p,"drawing"));
      Is("그림 크기는 그대로이고 도구 줄은 그림 아래",box.Size==new Size(560,360)&&p.Height==360+6+72,box+" 창 "+p.Size);
      Is("그림이 제자리에 있다",p.Left+box.X==first.X+3&&p.Top+box.Y==first.Y+3,p.Bounds+" / "+first);
      Is("단추가 그림을 가리지 않고 서로 겹치지 않고 창 안에 있다",Hits(p).All(h=>!h.Key.IntersectsWith(box)&&new Rectangle(3,3,p.Width-6,p.Height-6).Contains(h.Key))&&Hits(p).All(a=>Hits(p).Count(b=>b.Key.IntersectsWith(a.Key))==1));
      Is("단추 23개",Hits(p).Count==23,""+Hits(p).Count);
      p.Key_(Keys.A);Drag(p,60,60,200,120);Is("a 화살표",Marks(p).Count==1&&Marks(p)[0].Kind==5);
      p.Key_(Keys.R);Drag(p,250,60,380,140);Is("r 사각형",Marks(p)[1].Kind==6);
      p.Key_(Keys.C);Drag(p,450,110,450,110);Is("c 클릭 표시 · 손끝이 누른 자리",Marks(p)[2].Kind==7&&Near(Marks(p)[2].From.X,450)&&Near(Marks(p)[2].From.Y,110));
      p.Key_(Keys.P);Drag(p,60,300,120,260,180,310);p.Key_(Keys.O);Drag(p,300,250,400,320);p.Key_(Keys.L);Drag(p,420,300,520,260);
      Is("펜 · 원 · 선",Marks(p).Skip(3).Select(m=>m.Kind).SequenceEqual(new[]{0,1,2}));
      Graphics.Log.Clear();typeof(PinForm).GetMethod("Invalidate",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.DeclaredOnly).Invoke(p,null);p.Paint_();
      Is("화살표 촉이 끝점에 온다",Graphics.Log.Any(s=>s=="head {X=200, Y=120}"||s.StartsWith("head {X=200")),string.Join(" | ",Graphics.Log.Where(s=>s.StartsWith("head")).Take(2)));
      p.Key_(Keys.E);p.Move_(At(p,150,150),MouseButtons.None);Graphics.Log.Clear();p.Paint_();Is("지우개는 닿는 크기를 보여 준다",Graphics.Log.Any(s=>s.StartsWith("rub")));
      Drag(p,350,285,350,285);Is("원의 빈 속은 지워지지 않는다",Marks(p).Count==6);
      p.Down_(At(p,345,340));p.Move_(At(p,345,300));p.Up_(At(p,345,300));Is("빨리 문질러도 원 선에 닿으면 지운다",Marks(p).Count==5&&Marks(p).All(m=>m.Kind!=1));
      Drag(p,20,30,480,180);int left=Marks(p).Count;Is("한 번에 여럿 지우기",left<5,""+left);
      p.Key_(Keys.Z);Is("한 번 문지른 것은 한 번에 되돌아온다",Marks(p).Count==5);p.Key_(Keys.Z);Is("그 앞도 되돌아온다",Marks(p).Count==6);
      for(int i=0;i<9;i++)p.Key_(Keys.Z);Is("끝까지 되돌리기",Marks(p).Count==0);
      // 고르기
      p.Key_(Keys.A);Drag(p,100,200,200,200);p.Key_(Keys.R);Drag(p,300,100,400,200);p.Key_(Keys.V);
      Drag(p,150,200,150,250);Is("화살표 옮기기",Near(Marks(p)[0].From.Y,250)&&Near(Marks(p)[0].From.X,100));p.Key_(Keys.Z);Is("옮기기 되돌리기",Near(Marks(p)[0].From.Y,200));
      Drag(p,300,150,300,150);Is("테두리를 눌러 사각형을 고른다",Get<int>(p,"chosen")==1);
      Rectangle[] grips=(Rectangle[])typeof(PinForm).GetMethod("MarkGrips",Any).Invoke(p,null);Point g=new Point(grips[3].X+5,grips[3].Y+5);float was=Marks(p)[1].Width;
      p.Down_(g);for(int i=1;i<=30;i++)p.Move_(new Point(g.X+i*2,g.Y+i));p.Up_(new Point(g.X+60,g.Y+30));
      Is("늘려도 선 굵기는 그대로",Marks(p)[1].Width==was,was+"→"+Marks(p)[1].Width);Is("끈 만큼 늘어난다",Near(Marks(p)[1].Box.Width,160,3)&&Near(Marks(p)[1].Box.Height,130,3),""+Marks(p)[1].Box);
      p.Key_(Keys.Z);Is("크기 되돌리기",Near(Marks(p)[1].Box.Width,100));
      Drag(p,300,150,300,150);Tap(p,"c3");Is("고른 표시의 색",Marks(p)[1].Ink==InkKit.Inks[3]);p.Key_(Keys.Z);Is("색 되돌리기",Marks(p)[1].Ink==InkKit.Inks[0]);
      Drag(p,300,150,300,150);p.Key_(Keys.Delete);Is("Delete",Marks(p).Count==1);p.Key_(Keys.Z);Is("Delete 되돌리기",Marks(p).Count==2);
      p.Down_(At(p,150,200));p.Move_(At(p,150,240));p.Key_(Keys.Z);p.Move_(At(p,150,300));p.Up_(At(p,150,300));Is("끌다가 되돌리면 제자리",Marks(p).Count==2&&Near(Marks(p)[0].From.Y,200));
      Tap(p,"cancel");Is("모두 지우기",Marks(p).Count==0&&Get<bool>(p,"drawing"));Tap(p,"undo");Is("모두 지우기 되돌리기",Marks(p).Count==2);
      Drag(p,150,200,150,200);p.Down_(At(p,150,200));p.Move_(At(p,150,220));p.Move_(At(p,300,20),MouseButtons.None);Is("손 뗀 것을 놓쳐도 끌려다니지 않는다",Get<int>(p,"shifting")==-1&&Near(Marks(p)[0].From.Y,220));p.Key_(Keys.Z);
      // 글자
      p.Key_(Keys.T);Drag(p,80,280,80,280);RichTextBox edit=Get<RichTextBox>(p,"editor");Is("t 로 한 번 누르면 글상자가 열린다",edit!=null);
      edit.Type("안녕");Is("글상자가 열려 있으면 글쇠를 가로채지 않는다",!p.Key_(Keys.A).Handled&&Get<int>(p,"tool")==4);edit.Press(Keys.Escape);
      Is("글을 남긴다",Marks(p).Count==3&&Marks(p)[2].Text=="안녕");int steps=Get<List<Mark[]>>(p,"past").Count;
      p.Key_(Keys.V);Drag(p,90,285,190,285);Is("글을 옮겨도 글상자가 열리지 않는다",Get<RichTextBox>(p,"editor")==null&&Near(Marks(p)[2].From.X,180,3),""+Marks(p)[2].From);
      Drag(p,190,285,190,285);Is("제자리에서 누르면 고쳐 쓰기",Get<RichTextBox>(p,"editor")!=null);Get<RichTextBox>(p,"editor").Press(Keys.Escape);Is("열어 보기만 한 것은 쌓이지 않는다",Get<List<Mark[]>>(p,"past").Count==steps+1,steps+"→"+Get<List<Mark[]>>(p,"past").Count);
      Color inkWas=Marks(p)[2].Ink;Drag(p,190,285,190,285);Get<RichTextBox>(p,"editor").Type("하세요");Tap(p,"c1");Get<RichTextBox>(p,"editor").Press(Keys.Escape);Is("글을 고친다",Marks(p)[2].Text=="안녕하세요"&&Marks(p)[2].Ink==InkKit.Inks[1]);
      p.Key_(Keys.Z);Is("고친 글과 색을 되돌린다",Marks(p)[2].Text=="안녕"&&Marks(p)[2].Ink==inkWas,Marks(p)[2].Text+" "+Marks(p)[2].Ink);Tap(p,"c0");
      p.Key_(Keys.T);Drag(p,400,300,400,300);Tap(p,"undo");Is("글상자가 열린 채 되돌려도 상자가 남지 않는다",Get<RichTextBox>(p,"editor")==null&&p.Controls.Count==0&&Marks(p).Count==3);
      Is("그리는 중에는 오른쪽 메뉴를 열지 않는다",!p.ContextMenuStrip.Opens());
      // 마치고 다시
      p.Key_(Keys.M);Drag(p,20,150,150,210);int total=Marks(p).Count;p.Key_(Keys.Enter);p.Paint_();
      Is("Enter 로 마치면 원래 자리와 크기",!Get<bool>(p,"drawing")&&p.Bounds==first,p.Bounds+"");Is("마친 뒤에는 메뉴가 열린다",p.ContextMenuStrip.Opens());
      p.Key_(Keys.D);Is("다시 들어가면 표시가 살아 있다",Marks(p).Count==total,""+Marks(p).Count);p.Key_(Keys.E);Drag(p,300,60,300,240);Is("앞서 그린 것도 지운다",Marks(p).Count==total-1);p.Key_(Keys.Escape);
      p.Key_(Keys.D2);p.Paint_();p.Key_(Keys.D);Is("돌린 뒤에는 그림의 일부",Marks(p).Count==0);p.Key_(Keys.Escape);p.Key_(Keys.D1);
      p.Key_(Keys.D);p.Key_(Keys.A);Drag(p,50,50,150,150);p.SetThrough(true);Is("클릭 통과를 켜도 그린 것이 남는다",!Get<bool>(p,"drawing")&&Get<Mark[]>(p,"bakedMarks").Length==1);p.SetThrough(false);
      Native.Real=(uint)Keys.D;p.Key_(Keys.ProcessKey);Is("한글 입력 상태에서도 d 가 듣는다",Get<bool>(p,"drawing"));Native.Real=(uint)Keys.R;p.Key_(Keys.ProcessKey);Is("한글 입력 상태에서도 r 이 듣는다",Get<int>(p,"tool")==6);
      // 그림에 넣기를 못하면 그린 것을 버리지 않는다
      Drag(p,50,50,90,90);Bitmap.FailNext=1;p.Key_(Keys.Enter);Is("메모리가 모자라 굽지 못하면 계속 그리는 중",Get<bool>(p,"drawing")&&Marks(p).Count>0);
      Bitmap.FailNext=2;p.Key_(Keys.Enter);Is("둘째 그림에서 모자라도 마찬가지",Get<bool>(p,"drawing")&&Marks(p).Count>0);p.Paint_();p.Key_(Keys.Enter);Is("다시 누르면 된다",!Get<bool>(p,"drawing"));p.Paint_();
      // 낮은 핀 · 큰 핀 · 귀퉁이
      PinForm low=Pin(host,300,50,500,800);Rectangle lowAt=low.Bounds;low.Key_(Keys.D);low.Paint_();Is("낮은 핀도 그림 전체에 그린다",Get<Rectangle>(low,"Box").Size==new Size(300,50)&&low.Width==392+6);low.Key_(Keys.A);Drag(low,10,10,290,45);low.Key_(Keys.Enter);Is("마치면 원래 크기와 자리",low.Bounds==lowAt,low.Bounds+" / "+lowAt);
      PinForm huge=Pin(host,1900,1030,960,520);Rectangle hugeAt=huge.Bounds;huge.Key_(Keys.D);Is("큰 핀은 도구 줄까지 화면 안",Screen.AllScreens[0].WorkingArea.Contains(huge.Bounds),huge.Bounds+"");huge.Key_(Keys.P);
      Graphics.BigDraws=0;huge.Paint_();int before=Graphics.BigDraws;huge.Down_(At(huge,100,100));for(int i=0;i<200;i++){huge.Move_(new Point(100+i*4,200+i%9*8));huge.Paint_();}Is("획을 긋는 동안 그림을 다시 줄이지 않는다",Graphics.BigDraws==before,"200번 그리는 동안 "+(Graphics.BigDraws-before)+"번");huge.Up_(new Point(900,264));huge.Key_(Keys.Escape);Is("마치면 원래 크기와 자리",huge.Bounds==hugeAt,huge.Bounds+" / "+hugeAt);
      PinForm edge=Pin(host,300,200,1900,1030);Rectangle edgeAt=edge.Bounds;edge.Key_(Keys.D);Is("귀퉁이 핀은 안으로 들어왔다가",Screen.AllScreens[0].WorkingArea.Contains(edge.Bounds)||Screen.AllScreens[1].WorkingArea.Contains(edge.Bounds),edge.Bounds+"");edge.Key_(Keys.Escape);Is("제자리로",edge.Bounds==edgeAt,edge.Bounds+" / "+edgeAt);
      // 마구 누르기
      Random r=new Random(20261224);Keys[] keys={Keys.Z,Keys.V,Keys.P,Keys.L,Keys.A,Keys.O,Keys.R,Keys.M,Keys.T,Keys.C,Keys.E,Keys.Delete,Keys.Enter,Keys.Escape,Keys.D};
      string died="";int step=0;
      try{for(;step<20000;step++){
        if(!Get<bool>(p,"drawing"))p.Key_(Keys.D);RichTextBox ed=Get<RichTextBox>(p,"editor");
        int what=r.Next(6);
        if(what==0){if(ed!=null&&r.Next(2)==0)ed.Press(Keys.Escape);else p.Key_(keys[r.Next(keys.Length)]);}
        else if(what==1){List<KeyValuePair<Rectangle,string>> h=Hits(p);Tap(p,h[r.Next(h.Count)].Value);}
        else if(what==2)Drag(p,r.Next(560),r.Next(360),r.Next(560),r.Next(360));
        else if(what==3){p.Down_(new Point(r.Next(p.Width),r.Next(p.Height)));p.Move_(new Point(r.Next(p.Width),r.Next(p.Height)));if(r.Next(3)>0)p.Up_(new Point(r.Next(p.Width),r.Next(p.Height)));}
        else if(what==4){if(ed!=null)ed.Type("가a");else{Rectangle[] gr=(Rectangle[])typeof(PinForm).GetMethod("MarkGrips",Any).Invoke(p,null);if(gr.Length>0){Point a=gr[r.Next(4)].Location;p.Down_(new Point(a.X+4,a.Y+4));p.Move_(new Point(a.X+r.Next(-60,60),a.Y+r.Next(-60,60)));p.Up_(new Point(a.X,a.Y));}}}
        else {Drag(p,r.Next(560),r.Next(360),r.Next(560),r.Next(360),r.Next(560),r.Next(360));if(r.Next(40)==0){p.SetThrough(true);p.SetThrough(false);}}
        if(!Get<bool>(p,"drawing")&&r.Next(4)==0)p.Key_(new[]{Keys.D1,Keys.D2,Keys.D3,Keys.D0,Keys.Space,Keys.Space}[r.Next(6)]);
        if(Get<bool>(p,"folded"))p.Key_(Keys.Space);
        p.Paint_();if(Get<RichTextBox>(p,"editor")==null&&p.Controls.Count>0){died="글상자 찌꺼기";break;}if(Get<List<Mark[]>>(p,"past").Count>100){died="되돌리기 길이";break;}
      }}catch(Exception e){died=(e.InnerException??e).ToString();}
      Is("무작위 20000걸음",died=="",step+" "+died);
      foreach(PinForm q in host.pins.ToArray())q.Close();Is("핀을 모두 닫으면 그림이 하나도 남지 않는다",Bitmap.Live==0,"남은 그림 "+Bitmap.Live);
      Order();
      Board();
      Console.WriteLine(fails==0?"ALL PASS":fails+" FAILED");
    }
    // 창 겹침 순서. Native.Z 는 앞에 있는 것부터다.
    static void Order(){
      Presenter h=new Presenter();Native.Z.Clear();
      Form other=new Form();other.Show();
      PinForm a=Pin(h,100,100,300,300),b=Pin(h,100,100,340,300),c=Pin(h,100,100,380,300);
      h.pointer=new PointerWindow();h.pointer.Show();h.badge=new BadgeForm();h.badge.Show();
      Func<Form,int> z=f=>Native.Z.IndexOf(f.Handle);
      Native.Moves=0;h.Keep();Is("순서가 맞으면 창을 건드리지 않는다",Native.Moves==0);
      a.BringToFront();h.Keep();Is("핀을 누르면 원이 도로 위로",z(h.pointer)<z(a)&&z(h.badge)<z(h.pointer));Is("누른 핀은 핀 가운데 맨 앞에 남는다",z(a)<z(c)&&z(c)<z(b));
      h.spot=new SpotlightWindow();h.spot.Show();h.Hold();h.Keep();Is("집중 덮개는 모든 핀 위, 원은 덮개 위",new[]{a,b,c}.All(pin=>z(h.spot)<z(pin))&&z(h.pointer)<z(h.spot)&&z(h.badge)<z(h.pointer));Is("핀끼리 순서는 그대로",z(a)<z(c)&&z(c)<z(b));
      Form menu=new Form();menu.Show();c.BringToFront();menu.BringToFront();h.Hold();h.Keep();Is("열린 핀 메뉴를 핀이 덮지 않는다",z(menu)<z(c));
      ZoomLens lens=new ZoomLens();lens.Show();h.lenses["1"]=lens;h.Tuck();Is("확대 렌즈는 우리 표시들 바로 아래",new Form[]{h.spot,a,b,c,h.pointer,h.badge}.All(f=>z(f)<z(lens))&&z(lens)==z(b)+1);Is("렌즈를 넣어도 핀 순서는 그대로",z(c)<z(a)&&z(a)<z(b));
      // 마우스를 어디로 옮겨도 렌즈가 읽는 네모는 모니터 안이고 렌즈를 빈틈없이 덮는다(맥에서 가장자리가 비어 깜박인 일, 2026-12-25). 마우스 밑의 점은 제자리다.
      string bare="",drift="";foreach(Rectangle stage in new[]{new Rectangle(0,0,1920,1080),new Rectangle(-1366,120,1366,768),new Rectangle(1920,-300,3840,2160)}){ZoomLens eye=new ZoomLens(stage);
        for(int step=11;step<=40;step++)for(int gx=0;gx<=24;gx++)for(int gy=0;gy<=24;gy++){float level=step/10f;Point at=new Point(stage.Left+(stage.Width-1)*gx/24,stage.Top+(stage.Height-1)*gy/24);if(!eye.Look(level,at)){bare="실패";continue;}
          float left=-Native.Seen.M02/level,top=-Native.Seen.M12/level;if(left<stage.Left-.01f||top<stage.Top-.01f||left+stage.Width/level>stage.Right+.01f||top+stage.Height/level>stage.Bottom+.01f)bare=level+" "+at;
          if(Math.Abs((at.X-left)*level-(at.X-stage.Left))>2*level||Math.Abs((at.Y-top)*level-(at.Y-stage.Top))>2*level)drift=level+" "+at;}}
      Is("렌즈는 어느 배율 · 어느 자리에서도 모니터를 빈틈없이 덮는다",bare=="",bare);Is("마우스 밑의 점은 그대로 마우스 밑에 있다",drift=="",drift);
      b.BringToFront();h.spot.BringToFront();h.Hold();h.Keep();Is("확대 · 집중 · 핀을 함께 써도 순서가 맞다",z(h.badge)<z(h.pointer)&&z(h.pointer)<z(h.spot)&&z(h.spot)<z(b)&&new[]{a,b,c}.All(pin=>z(pin)<z(lens)));
      Native.Stubborn=true;c.BringToFront();h.Hold();Native.Moves=0;for(int i=0;i<200;i++)h.Keep();Is("창이 말을 듣지 않아도 프레임마다 매달리지 않는다",Native.Moves<=6,""+Native.Moves);Native.Stubborn=false;
    }
  }
}
