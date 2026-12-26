using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace BrowserSheriff {
  static class Native {
    public delegate IntPtr Hook(int code,IntPtr message,IntPtr data);
    [StructLayout(LayoutKind.Sequential)] public struct Point {public int X,Y;}
    [StructLayout(LayoutKind.Sequential)] public struct Mouse {public Point pt;public uint mouseData,flags,time;public UIntPtr extra;}
    [DllImport("Magnification.dll")] public static extern bool MagInitialize();
    [DllImport("Magnification.dll")] public static extern bool MagUninitialize();
    [DllImport("Magnification.dll")] public static extern bool MagSetFullscreenTransform(float level,int x,int y);
    [DllImport("Magnification.dll")] public static extern bool MagShowSystemCursor(bool show);
    [DllImport("user32.dll")] public static extern IntPtr SetWindowsHookEx(int type,Hook callback,IntPtr module,uint thread);
    [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hook,int code,IntPtr message,IntPtr data);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    // 저수준 키 훅은 발표 중에만 걸려 있다. 발표를 '시작'하는 키는 그 전에 들려야 하므로
    // 창에 붙는 진짜 전역 단축키(RegisterHotKey)로 따로 등록한다.
    // 이 창을 화면 녹화·공유에서 빼 준다(Windows 10 2004+). 녹화 표시기에 쓴다.
    [DllImport("gdi32.dll")] public static extern IntPtr CreateRoundRectRgn(int left,int top,int right,int bottom,int wide,int tall);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr handle);
    // Region.FromHrgn 은 GDI 영역을 '복사' 해 간다. 원본 HRGN 은 부른 쪽이 지워야 하는데 세 곳
    // 에서 지우지 않아 둥근 창을 만들 때마다 GDI 개체가 하나씩 남았다(윈도우 세션이 PR 에서
    // 지적 · 맥 세션 요청으로 정리, v0.39.3). 만들기와 지우기를 한자리에 묶어 둔다.
    public static Region RoundRegion(int wide,int tall,int roundWide,int roundTall){
      IntPtr hrgn=CreateRoundRectRgn(0,0,wide,tall,roundWide,roundTall);
      if(hrgn==IntPtr.Zero)return null;
      try{return Region.FromHrgn(hrgn);}
      finally{DeleteObject(hrgn);}
    }
    [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr window,uint affinity);
    public const uint ExcludeFromCapture=0x00000011;   // WDA_EXCLUDEFROMCAPTURE
    [DllImport("user32.dll")] public static extern bool ReleaseCapture();
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr window,int message,int wParam,int lParam);
    [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr window,int id,uint mods,uint key);
    [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window,int id);
    [DllImport("user32.dll")] public static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    [DllImport("kernel32.dll",CharSet=CharSet.Auto)] public static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll",SetLastError=true)] public static extern IntPtr GetWindowLongPtr(IntPtr window,int index);
    [DllImport("user32.dll",SetLastError=true)] public static extern IntPtr SetWindowLongPtr(IntPtr window,int index,IntPtr value);
    // 모니터별 확대(ZoomLens). MAGTRANSFORM 은 float 3×3 이다.
    [StructLayout(LayoutKind.Sequential)] public struct MagMatrix {public float M00,M01,M02,M10,M11,M12,M20,M21,M22;}
    [DllImport("Magnification.dll")] public static extern bool MagSetWindowTransform(IntPtr window,ref MagMatrix matrix);
    [DllImport("Magnification.dll")] public static extern bool MagSetWindowFilterList(IntPtr window,uint mode,int count,IntPtr[] list);
    [DllImport("Magnification.dll")] public static extern bool MagSetLensUseBitmapSmoothing(IntPtr window,bool smooth);
    [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] public static extern IntPtr CreateWindowEx(uint exStyle,string className,string title,uint style,int x,int y,int wide,int tall,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr param);
    [DllImport("user32.dll")] public static extern bool InvalidateRect(IntPtr window,IntPtr rect,bool erase);
    [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr window,uint key,byte alpha,uint flags);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int wide,int tall,uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window,uint command);
    [DllImport("imm32.dll")] public static extern uint ImmGetVirtualKey(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
    [StructLayout(LayoutKind.Sequential)] public struct Rect {public int Left,Top,Right,Bottom;}
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window,out Rect rect);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr window,int attribute,out int value,int size);
    // 점마다 알파가 있는 층 창(Glass). 판서와 그 도구 상자가 쓴다.
    [StructLayout(LayoutKind.Sequential)] public struct BitmapInfo {public int Size,Wide,Tall;public short Planes,Bits;public int Compression,ImageSize,DotsX,DotsY,Used,Important,Colour;}
    [StructLayout(LayoutKind.Sequential)] public struct LayerInfo {public int Size;public IntPtr Target,At,Span,Source,From;public int Key;public IntPtr Blend;public int Flags;public IntPtr Dirty;}
    [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr dc,IntPtr handle);
    [DllImport("gdi32.dll")] public static extern IntPtr CreateDIBSection(IntPtr dc,ref BitmapInfo info,uint usage,out IntPtr bits,IntPtr section,uint offset);
    [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr to,int x,int y,int wide,int tall,IntPtr from,int fromX,int fromY,uint how);
    [DllImport("gdi32.dll")] public static extern bool GdiFlush();
    [DllImport("user32.dll")] public static extern bool UpdateLayeredWindowIndirect(IntPtr window,ref LayerInfo info);
    [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr window,IntPtr dc);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(Point point,uint flags);
    [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr monitor,int type,out uint across,out uint down);
    [DllImport("dwmapi.dll")] public static extern int DwmFlush();
    // 훅 전용 실의 메시지 고리.
    [StructLayout(LayoutKind.Sequential)] public struct Msg {public IntPtr window;public uint message;public IntPtr wParam,lParam;public uint time;public Point pt;public uint reserved;}
    [DllImport("user32.dll")] public static extern int GetMessage(out Msg message,IntPtr window,uint first,uint last);
    [DllImport("user32.dll")] public static extern bool PostThreadMessage(uint thread,uint message,IntPtr wParam,IntPtr lParam);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  }
  // 층 창에 올리는 그림판. 점마다 알파가 있는 메모리 비트맵(DIB)이고, GDI+ 로는 Face 에 그린다.
  // 화면만 한 그림이라 움직일 때마다 통째로 올리면 굼뜨다. 바뀐 네모만 옮기고(From) 바뀐 네모만 올린다(Push).
  sealed class Glass:IDisposable {
    public readonly int Wide,Tall;public readonly Bitmap Face;
    IntPtr dc,dib,old,call;
    public Glass(int wide,int tall){
      Wide=Math.Max(1,wide);Tall=Math.Max(1,tall);
      dc=Native.CreateCompatibleDC(IntPtr.Zero);
      Native.BitmapInfo info=new Native.BitmapInfo{Size=40,Wide=Wide,Tall=-Tall,Planes=1,Bits=32};IntPtr bits;
      dib=Native.CreateDIBSection(dc,ref info,0,out bits,IntPtr.Zero,0);
      if(dc==IntPtr.Zero||dib==IntPtr.Zero||bits==IntPtr.Zero){Dispose();throw new OutOfMemoryException("그림판을 만들지 못했습니다");}
      old=Native.SelectObject(dc,dib);
      try{Face=new Bitmap(Wide,Tall,Wide*4,System.Drawing.Imaging.PixelFormat.Format32bppPArgb,bits);call=Marshal.AllocHGlobal(48);}
      catch{Dispose();throw;}                    // 만들다 만 것을 남기지 않는다
    }
    public void From(Glass other,Rectangle r){Native.GdiFlush();Native.BitBlt(dc,r.X,r.Y,r.Width,r.Height,other.dc,r.X,r.Y,0x00CC0020);Native.GdiFlush();}
    // 창에 올린다. dirty 가 비었으면 통째로. 자리와 크기도 함께 맞춘다.
    public void Push(IntPtr window,System.Drawing.Point at,Rectangle dirty){
      Native.GdiFlush();
      // POINT 놓을 자리 · SIZE 크기 · POINT 읽을 자리 · BLENDFUNCTION(덮기, 255, 점마다 알파) · RECT 바뀐 네모
      int[] fields={at.X,at.Y,Wide,Tall,0,0,0x01FF0000,dirty.Left,dirty.Top,dirty.Right,dirty.Bottom};
      Marshal.Copy(fields,0,call,fields.Length);
      Native.LayerInfo info=new Native.LayerInfo{Target=IntPtr.Zero,At=call,Span=IntPtr.Add(call,8),Source=dc,From=IntPtr.Add(call,16),Blend=IntPtr.Add(call,24),Flags=2,
        Dirty=dirty.Width>0&&dirty.Height>0?IntPtr.Add(call,28):IntPtr.Zero};
      info.Size=Marshal.SizeOf(typeof(Native.LayerInfo));
      if(Native.UpdateLayeredWindowIndirect(window,ref info)||info.Dirty==IntPtr.Zero)return;
      info.Dirty=IntPtr.Zero;Native.UpdateLayeredWindowIndirect(window,ref info);
    }
    public void Dispose(){
      if(Face!=null)Face.Dispose();
      if(old!=IntPtr.Zero)Native.SelectObject(dc,old);old=IntPtr.Zero;
      if(dib!=IntPtr.Zero)Native.DeleteObject(dib);dib=IntPtr.Zero;
      if(dc!=IntPtr.Zero)Native.DeleteDC(dc);dc=IntPtr.Zero;
      if(call!=IntPtr.Zero)Marshal.FreeHGlobal(call);call=IntPtr.Zero;
    }
  }
  sealed class PointerWindow:Form {
    // WM_DPICHANGED: 배율이 다른 모니터로 건너가도 크기는 우리가 정한다. 그냥 두면 창만 커지거나 줄어 모양(Region) · 그림과 어긋난다.
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    // 렌즈(ZoomLens)는 이 창을 빼고 확대하고 이 창은 렌즈 위에 있으므로, 포인터는 배율과 상관없이 늘 같은 크기다.
    // 예전에는 TransparencyKey 로 분홍색을 투명하게 만들었다. 그 방식은 화면 합성에 기대는데,
    // VMware 같은 가상 디스플레이 드라이버에서는 합성이 빠져 분홍색이 그대로 칠해진다. 그래서
    // 포인터 자리에 속이 꽉 찬 분홍 원이 생기고 아래가 안 보였다. 이제 창 모양(Region)을
    // 고리로 깎는다. 가운데는 창 자체가 없으므로 어느 드라이버에서도 그냥 아래가 보이고,
    // 클릭도 지나간다. 색 키에 기대지 않는다.
    public const int Diameter0=104;
    int span=Diameter0;
    Color ink=Color.FromArgb(222,243,155);
    // WS_EX_LAYERED 를 단 창은 SetLayeredWindowAttributes 를 한 번은 불러 줘야 화면에 나온다.
    // 예전에는 TransparencyKey 가 그 일을 했다. 그것을 걷어냈으므로 Opacity 로 대신한다.
    // 겸사겸사 살짝 비쳐서 고리 아래 글자도 읽힌다.
    public PointerWindow(){FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;Size=new Size(Diameter0,Diameter0);DoubleBuffered=true;Opacity=.9;Carve();}
    public Color Ink {get{return ink;}set{if(ink==value)return;ink=value;Invalidate();}}
    public int Span {
      get{return span;}
      set{Wear(value,false);}
    }
    // 집중 모드에서는 같은 창이 원 테두리가 된다. 예전에는 이 창을 숨기고 어두운 덮개의 구멍만 남겨서,
    // 밝은 그대로인 핀 위로 가면 원이 통째로 사라졌다(사용자 보고, 2026-12-24).
    bool framing=false;
    public const int Frame=5;
    public void Wear(int wanted,bool frame){
      wanted=Math.Max(16,Math.Min(frame?1000:280,wanted));
      if(span==wanted&&framing==frame)return;
      span=wanted;framing=frame;Refit();
    }
    void Refit(){
      int side=Math.Max(10,span);
      if(Width!=side)Size=new Size(side,side);
      Carve();Invalidate();
    }
    // 고리 두께는 지름의 1/14. 예전 1/7 이 너무 굵다는 의견이라 절반으로 줄였다.
    // 아주 작게 줄어들 때를 대비해 2px 아래로는 내려가지 않는다.
    float Band {get{return framing?Frame:Math.Max(2f,Width/14f);}}
    void Carve(){
      float outer=Width/2f,inner=Math.Max(1f,outer-Band);
      using(GraphicsPath path=new GraphicsPath()){
        path.AddEllipse(0,0,Width,Height);
        path.AddEllipse(outer-inner,outer-inner,inner*2,inner*2);
        Region=new Region(path);
      }
    }
    public int Half {get{return Width/2;}}
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x00000020|0x00080000|0x08000000|0x80;return p;}}
    protected override void OnPaint(PaintEventArgs e){
      // 창 모양이 이미 고리다. 고리만 칠하고 가운데는 손대지 않는다.
      e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
      float band=Band,mid=band/2f;
      using(Pen ring=new Pen(ink,band))e.Graphics.DrawEllipse(ring,mid,mid,Width-band,Height-band);
      // 밝은 화면에서도 고리가 묻히지 않도록 안팎에 얇은 진한 선을 두른다.
      float hair=Math.Min(1.2f,band*0.3f);
      using(Pen edge=new Pen(Color.FromArgb(150,16,51,41),hair)){
        e.Graphics.DrawEllipse(edge,hair/2,hair/2,Width-hair,Height-hair);
        e.Graphics.DrawEllipse(edge,band-hair/2,band-hair/2,Width-band*2+hair,Height-band*2+hair);
      }
    }
    // Region 이 이미 고리 밖을 잘라내므로, 배경을 고리 색으로 칠하면 그게 곧 고리다.
    protected override void OnPaintBackground(PaintEventArgs e){using(SolidBrush fill=new SolidBrush(ink))e.Graphics.FillRectangle(fill,ClientRectangle);}
  }
  // 모니터 하나를 덮는 확대 렌즈. 맨 위 · 입력 통과 창 안에 Magnifier 컨트롤을 두고 그 모니터 영역만 키운다.
  // PowerToys ZoomIt 의 라이브 줌과 같은 구조다(MIT). 예전의 MagSetFullscreenTransform 은 바탕화면 전체에
  // 배율 하나를 걸어 다른 모니터까지 함께 커졌고, ZoomIt 주석대로 UIAccess 없이는 일부 입력이 엉뚱한 곳으로 간다.
  // 창 방식에서는 실제 창은 제자리이고 그림만 커지므로 클릭은 커서 밑의 진짜 창으로 그대로 내려간다.
  sealed class ZoomLens:Form {
    // WM_DPICHANGED (PointerWindow 의 설명)
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    public Rectangle Area {get;}
    public float Level=1;
    IntPtr lens=IntPtr.Zero;
    float shownLevel=-1;int shownX=int.MinValue,shownY=int.MinValue;
    public ZoomLens(Rectangle area){
      Area=area;FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
      Bounds=area;BackColor=Color.Black;SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.Opaque,true);
    }
    public bool Ready {get{return lens!=IntPtr.Zero;}}
    public Point Corner {get{return new Point(shownX-Area.X,shownY-Area.Y);}}      // 지금 보이는 네모의 왼쪽 위(모니터 안의 자리)
    protected override bool ShowWithoutActivation {get{return true;}}
    // WS_EX_TRANSPARENT|WS_EX_LAYERED|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW — 클릭 · 휠은 아래 창으로 지나간다.
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x00000020|0x00080000|0x08000000|0x80;return p;}}
    protected override void OnHandleCreated(EventArgs e){
      base.OnHandleCreated(e);
      // 층 창은 이 호출이 있어야 화면에 나온다. MagInitialize 뒤여야 "Magnifier" 창 클래스가 있다.
      Native.SetLayeredWindowAttributes(Handle,0,255,2);
      // 화면 캡처에서 뺀다. 안 빼면 Magnifier 창이 캡처에 검게 찍히는 모니터가 있다(실측: 그 모니터 녹화가 100% 검은 화면).
      // 빼면 녹화에는 확대 전의 진짜 화면이 담긴다.
      Native.SetWindowDisplayAffinity(Handle,Native.ExcludeFromCapture);
      lens=Native.CreateWindowEx(0,"Magnifier","다있쌤 확대",0x50000000,0,0,Area.Width,Area.Height,Handle,IntPtr.Zero,Native.GetModuleHandle(null),IntPtr.Zero);
      if(lens!=IntPtr.Zero)try{Native.MagSetLensUseBitmapSmoothing(lens,true);}catch(EntryPointNotFoundException){}
    }
    protected override void OnSizeChanged(EventArgs e){
      base.OnSizeChanged(e);
      if(lens!=IntPtr.Zero)Native.SetWindowPos(lens,IntPtr.Zero,0,0,ClientSize.Width,ClientSize.Height,0x0014);   // SWP_NOZORDER|SWP_NOACTIVATE
    }
    // 커서 밑의 원본이 그대로 커서 밑에 오게 한다(보이는 것과 클릭되는 것이 같다). 출발점은 늘 이 모니터 안이다 —
    // 보이는 폭을 올림해야 오른쪽 · 아래 끝에서 모니터 밖을 읽지 않는다(밖을 읽으면 검은 화면이 된다, ZoomIt 주석).
    public bool Look(float level,Point cursor){
      if(lens==IntPtr.Zero)return false;
      int wide=(int)Math.Ceiling(Area.Width/level),tall=(int)Math.Ceiling(Area.Height/level);
      int x=(int)Math.Round(Area.X+(Math.Max(Area.Left,Math.Min(Area.Right,cursor.X))-Area.X)*(1-1/level));
      int y=(int)Math.Round(Area.Y+(Math.Max(Area.Top,Math.Min(Area.Bottom,cursor.Y))-Area.Y)*(1-1/level));
      x=Math.Max(Area.Left,Math.Min(Area.Right-wide,x));
      y=Math.Max(Area.Top,Math.Min(Area.Bottom-tall,y));
      if(level==shownLevel&&x==shownX&&y==shownY)return true;
      Native.MagMatrix m=new Native.MagMatrix{M00=level,M02=-x*level,M11=level,M12=-y*level,M22=1};
      if(!Native.MagSetWindowTransform(lens,ref m))return false;
      shownLevel=level;shownX=x;shownY=y;return true;
    }
    // 내용이 움직이지 않아도(영상 · 글자 입력) 그림을 새로 받는다. 지우면 깜박이므로 지우지 않는다.
    public void Repaint(){if(lens!=IntPtr.Zero)Native.InvalidateRect(lens,IntPtr.Zero,false);}
    // MW_FILTERMODE_EXCLUDE — 포인터 원 · 집중 덮개 · 핀은 렌즈 위에 원래 크기로 있으므로 렌즈 안에 또 그리지 않는다.
    public void LeaveOut(IntPtr[] windows){if(lens!=IntPtr.Zero)Native.MagSetWindowFilterList(lens,0,windows.Length,windows);}
  }
  sealed class SpotlightWindow:Form {
    // WM_DPICHANGED (PointerWindow 의 설명)
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    // 확대 렌즈 위에 놓이는 덮개다. 원 밖을 어둡게 해서 집중시킨다.
    Rectangle hole=Rectangle.Empty;
    public SpotlightWindow(Rectangle screen,double dim){
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
      Bounds=screen;BackColor=Color.FromArgb(8,22,18);Opacity=Math.Max(.05,Math.Min(.9,dim));DoubleBuffered=true;
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x00000020|0x00080000|0x08000000|0x80;return p;}}
    // 커서가 다른 모니터로 가면 덮개도 그 모니터로 옮긴다.
    public void Cover(Rectangle screen){
      if(Bounds!=screen){Bounds=screen;hole=Rectangle.Empty;}
    }
    public void Focus(Point centre,int radius){
      Rectangle wanted=new Rectangle(centre.X-Left-radius,centre.Y-Top-radius,radius*2,radius*2);
      if(Math.Abs(wanted.X-hole.X)<2&&Math.Abs(wanted.Y-hole.Y)<2&&wanted.Width==hole.Width)return;
      hole=wanted;
      using(GraphicsPath path=new GraphicsPath()){
        path.AddRectangle(new Rectangle(0,0,Width,Height));
        path.AddEllipse(hole);
        Region=new Region(path);
      }
    }
  }
  // 화면 조각 핀 (Snipaste 의 붙이기). 잘라낸 그림을 늘 위에 뜨는 작은 창으로 띄운다.
  // 확대 렌즈는 핀을 빼고 키우고 핀은 렌즈 위에 있으므로, 확대 중에도 크기와 자리가 그대로다.
  // 조각 위에 그리기. 표시는 그림 좌표로 담는다. 그래야 핀을 키우거나 줄여도 같은 자리에 남고,
  // 굽기(Flatten)할 때 그대로 그려 넣을 수 있다.
  sealed class Mark {
    public int Kind;                    // 0 펜, 1 원, 2 선, 3 모자이크, 4 글자, 5 화살표, 6 사각형, 7 클릭 표시, 9 형광펜, 10 중요 표시. 도구로만 쓰는 것: 8 지우개, 11 밑줄(선이 된다), 12 사라지는 펜, 13 번호 클릭(N 이 붙은 7 이 된다)
    public int N;                       // 번호 클릭 표시의 번호. 0 이면 번호가 없다
    public List<PointF> Points=new List<PointF>();
    public PointF From,To;
    public Color Ink=Color.Red;
    // 글자마다의 색. 비어 있으면 전부 Ink 를 쓴다. 블록을 골라 색을 바꾸면 여기에 담긴다.
    public List<Color> Tints=new List<Color>();
    public float Width=5,Size=24;
    public string Text="";
    public Bitmap Tile;                 // 치우는 일은 핀(PinForm.tiles)이 맡는다. 되돌리기에 남은 표시와 나눠 쓰기 때문이다
    public bool Shut;                   // 조각을 만들지 못한 모자이크. 가리려고 그은 것이니 비쳐 보이지 않게 막는다(판서)
    public RectangleF Box {
      get {
        return RectangleF.FromLTRB(Math.Min(From.X,To.X),Math.Min(From.Y,To.Y),
                                   Math.Max(From.X,To.X),Math.Max(From.Y,To.Y));
      }
    }
    // 되돌리기에 담긴 것과 나눠 쓰는 표시는 고치기 전에 베껴 쓴다.
    public Mark Copy(){
      return new Mark{Kind=Kind,Points=new List<PointF>(Points),From=From,To=To,Ink=Ink,
                      Tints=new List<Color>(Tints),Width=Width,Size=Size,Text=Text,Tile=Tile,Shut=Shut,N=N};
    }
    static bool Near(PointF a,PointF b){return Math.Abs(a.X-b.X)<.5f&&Math.Abs(a.Y-b.Y)<.5f;}
    // 되돌리기에서 ‘바뀐 것이 없는 걸음’을 가려낸다. 글상자는 자리를 화면 좌표로 갔다 오며 조금 어긋난다.
    public bool Same(Mark other){
      if(ReferenceEquals(this,other))return true;
      if(Kind!=other.Kind||N!=other.N||Text!=other.Text||Ink.ToArgb()!=other.Ink.ToArgb()
         ||Math.Abs(Width-other.Width)>=.01f||Math.Abs(Size-other.Size)>=.01f
         ||!Near(From,other.From)||!Near(To,other.To)
         ||Points.Count!=other.Points.Count||Tints.Count!=other.Tints.Count)return false;
      for(int i=0;i<Points.Count;i++)if(!Near(Points[i],other.Points[i]))return false;
      for(int i=0;i<Tints.Count;i++)if(Tints[i].ToArgb()!=other.Tints[i].ToArgb())return false;
      return true;
    }
  }
  // 도형 계산만 모은 곳. 창도 화면도 모른다. 맥(InkShape)과 숫자와 셈이 같아야 두 앱의 그림이 같다.
  static class InkShape {
    // 점과 선분 사이의 거리
    public static float Gap(PointF p,PointF a,PointF b){
      float dx=b.X-a.X,dy=b.Y-a.Y,far=dx*dx+dy*dy;
      float t=far==0?0:Math.Max(0f,Math.Min(1f,((p.X-a.X)*dx+(p.Y-a.Y)*dy)/far));
      return Far(p.X-a.X-t*dx,p.Y-a.Y-t*dy);
    }
    static float Far(float x,float y){return (float)Math.Sqrt((double)x*x+(double)y*y);}
    static float Side(PointF p,PointF q,PointF r){return (q.X-p.X)*(r.Y-p.Y)-(q.Y-p.Y)*(r.X-p.X);}
    // 두 선분 사이의 거리. 엇갈리면 0.
    public static float Gap(PointF a,PointF b,PointF c,PointF d){
      if(Side(a,b,c)*Side(a,b,d)<0&&Side(c,d,a)*Side(c,d,b)<0)return 0;
      return Math.Min(Math.Min(Gap(a,c,d),Gap(b,c,d)),Math.Min(Gap(c,a,b),Gap(d,a,b)));
    }
    // 화살표. 몸통은 촉 안쪽(neck)에서 끝나야 굵은 선의 둥근 끝이 촉 밖으로 삐져나오지 않는다.
    public static void Arrow(PointF a,PointF b,float width,float wanted,out PointF neck,out PointF left,out PointF right,out float shaft){
      float far=Far(b.X-a.X,b.Y-a.Y);
      if(far<=.01f){neck=left=right=b;shaft=0;return;}
      float ux=(b.X-a.X)/far,uy=(b.Y-a.Y)/far;
      float head=Math.Min(far,wanted>0?wanted:8+width*2.6f),half=head*.45f;
      PointF root=new PointF(b.X-ux*head,b.Y-uy*head);
      neck=new PointF(b.X-ux*head*.7f,b.Y-uy*head*.7f);
      left=new PointF(root.X-uy*half,root.Y+ux*half);right=new PointF(root.X+uy*half,root.Y-ux*half);
      shaft=Math.Min(width,head*.5f);
    }
    // 클릭 표시(손가락). 100 단위 칸에 위에서 아래로 적은 좌표이고, 손끝 Tip 이 누르는 자리다.
    public static readonly PointF Tip=new PointF(40,34);
    public static readonly float[][] Hand={
      new float[]{32,70},new float[]{32,40},new float[]{32,29,48,29,48,40},new float[]{48,62},new float[]{48,56,61,56,61,63},
      new float[]{61,66},new float[]{61,60,73,60,73,67},new float[]{73,70},new float[]{73,64,85,65,85,73},new float[]{85,92},
      new float[]{85,108,76,116,62,116},new float[]{52,116},new float[]{42,116,37,110,32,102},new float[]{17,82},
      new float[]{12,75,20,68,27,74},new float[]{32,79}};
    public static readonly float[][] Folds={new float[]{48,62,48,76},new float[]{61,66,61,76},new float[]{73,70,73,78}};
    public static readonly float[][] Rays={new float[]{23,34,9,34},new float[]{28,22,18,12},new float[]{40,17,40,3},new float[]{52,22,62,12},new float[]{57,34,71,34}};
    // 글자 크기 한 칸이 손 그림 100 단위의 몇 배인지. 굵기 단추 셋이 36 · 58 · 96 폭이 된다.
    public static float Grain(float size){return size*.024f;}
    // 번호가 앉는 자리(가운데 가로 · 세로 · 반지름): 손등 오른쪽 아래. 누르는 자리(손끝)를 가리지 않는다. 이미지 편집기(hand.js)와 같다.
    public static readonly float[] Badge={76,99,25};
    public static RectangleF StampBox(PointF at,float size,bool numbered=false){float k=Grain(size);return new RectangleF(at.X-34*k,at.Y-34*k,(numbered?98:82)*k,(numbered?127:118)*k);}
    // 밝은 색 위의 숫자는 검게 쓴다.
    public static bool Bright(Color ink){return (ink.R*299+ink.G*587+ink.B*114)/1000f>150;}
    // 중요 표시(별). 가운데와 반지름. 위 꼭짓점에서 시작해 바깥 · 안쪽을 번갈아 돈다.
    public static float StarSize(float size){return size*.7f;}
    public static PointF[] Star(PointF at,float r){
      PointF[] made=new PointF[10];
      for(int step=0;step<10;step++){
        double turn=step*Math.PI/5;float far=step%2==0?r:r*.45f;
        made[step]=new PointF(at.X+(float)Math.Sin(turn)*far,at.Y-(float)Math.Cos(turn)*far);
      }
      return made;
    }
    // 형광펜의 굵기
    public static float MarkerWidth(float width){return width*2+10;}
    // Shift 를 누르고 끌 때. 선은 45도마다, 네모와 원은 가로세로가 같게.
    public static PointF Steady(PointF a,PointF b,bool square){
      float dx=b.X-a.X,dy=b.Y-a.Y;
      if(square){float side=Math.Max(Math.Abs(dx),Math.Abs(dy));return new PointF(a.X+(dx<0?-side:side),a.Y+(dy<0?-side:side));}
      double turn=Math.Round(Math.Atan2(dy,dx)/(Math.PI/4),MidpointRounding.AwayFromZero)*Math.PI/4,far=dx*Math.Cos(turn)+dy*Math.Sin(turn);
      return new PointF(a.X+(float)(Math.Cos(turn)*far),a.Y+(float)(Math.Sin(turn)*far));
    }
    // 손으로 그은 점들을 매끄러운 곡선으로 잇는다. 점과 점의 가운데를 지나고, 점은 휘는 쪽을 정한다.
    // 돌려주는 것은 베지에 차례다: 시작, (손잡이 둘, 끝) 되풀이.
    public static PointF[] Curve(IList<PointF> q){
      if(q.Count<3)return new PointF[0];
      PointF[] made=new PointF[1+(q.Count-2)*3];
      PointF from=new PointF((q[0].X+q[1].X)/2,(q[0].Y+q[1].Y)/2);made[0]=from;
      for(int i=1,at=1;i<q.Count-1;i++){
        PointF bend=q[i],to=new PointF((q[i].X+q[i+1].X)/2,(q[i].Y+q[i+1].Y)/2);
        made[at++]=new PointF(from.X+(bend.X-from.X)*2/3,from.Y+(bend.Y-from.Y)*2/3);
        made[at++]=new PointF(to.X+(bend.X-to.X)*2/3,to.Y+(bend.Y-to.Y)*2/3);
        made[at++]=to;from=to;
      }
      return made;
    }
    // 표시의 테두리에서 선까지 남겨 둘 여백(그림 좌표)
    public static float Pad(Mark mark){
      if(mark.Kind==4||mark.Kind==7||mark.Kind==10)return 0;
      if(mark.Kind==0||mark.Kind==9)return mark.Width;
      if(mark.Kind==5)return Math.Max(Math.Max(2f,mark.Width/2f),(8+mark.Width*2.6f)*.45f);
      return Math.Max(2f,mark.Width/2f);
    }
    static PointF[] Corners(RectangleF r){
      return new PointF[]{new PointF(r.Left,r.Top),new PointF(r.Right,r.Top),new PointF(r.Right,r.Bottom),new PointF(r.Left,r.Bottom),new PointF(r.Left,r.Top)};
    }
    // 눈에 보이는 선을 따라가는 점들. 지우개와 고르기가 이 선에 닿았는지를 본다.
    public static IList<PointF> Trail(Mark mark,RectangleF box){
      if(mark.Kind==0||mark.Kind==9)return mark.Points;
      if(mark.Kind==2)return new PointF[]{mark.From,mark.To};
      if(mark.Kind==5){
        PointF neck,left,right;float shaft;Arrow(mark.From,mark.To,mark.Width,0,out neck,out left,out right,out shaft);
        return new PointF[]{mark.From,mark.To,left,right,mark.To};
      }
      if(mark.Kind==1){
        RectangleF r=mark.Box;PointF[] around=new PointF[49];
        for(int i=0;i<around.Length;i++){
          double turn=i*Math.PI/24;
          around[i]=new PointF(r.X+r.Width/2+(float)Math.Cos(turn)*r.Width/2,r.Y+r.Height/2+(float)Math.Sin(turn)*r.Height/2);
        }
        return around;
      }
      return Corners(mark.Kind==6?mark.Box:box);
    }
    // a 에서 b 로 문질렀을 때 이 표시에 닿았는가. 빨리 문질러 점이 듬성듬성해도 사이를 놓치지 않는다.
    public static bool Touches(Mark mark,RectangleF box,PointF a,PointF b,float reach){
      // 멀리 있는 것은 네모만 보고 거른다. 긴 펜 자국이 많아도 가볍다.
      if(Math.Max(a.X,b.X)<box.Left-reach||Math.Min(a.X,b.X)>box.Right+reach
         ||Math.Max(a.Y,b.Y)<box.Top-reach||Math.Min(a.Y,b.Y)>box.Bottom+reach)return false;
      bool solid=mark.Kind==3||mark.Kind==4||mark.Kind==7||mark.Kind==10;
      if(solid&&(box.Contains(a)||box.Contains(b)))return true;
      IList<PointF> path=Trail(mark,box);float far=reach+(solid?0:mark.Width/2f);
      if(path.Count==0)return false;
      if(path.Count==1)return Gap(path[0],a,b)<=far;
      for(int i=1;i<path.Count;i++)if(Gap(path[i-1],path[i],a,b)<=far)return true;
      return false;
    }
    // 네모 old 를 fresh 로 늘린 모습을 새로 만든다. 늘 처음 모습에서 셈한다. 예전에는 끄는 걸음마다 바뀐 것을 또 늘려서
    // 가로로만 늘려도 선이 자꾸 굵어졌다. 이제 선 굵기는 그대로 두고 모양만 늘린다.
    public static Mark Stretch(Mark origin,RectangleF old,RectangleF fresh,PointF anchor,float fine=1){
      if(old.Width<=fine||old.Height<=fine||fresh.Width<=2*fine||fresh.Height<=2*fine)return origin;
      Mark mark=origin.Copy();
      if(mark.Kind==4||mark.Kind==7||mark.Kind==10){
        // 비율이 정해진 것은 높이에 맞춰 통째로 키우고, 잡지 않은 모퉁이를 붙들어 둔다.
        float wanted=Math.Max(8f*Math.Min(1f,fine),Math.Min(200f,mark.Size*fresh.Height/old.Height)),f=wanted/Math.Max(1f,mark.Size);
        mark.Size=wanted;
        mark.From=new PointF(anchor.X+(mark.From.X-anchor.X)*f,anchor.Y+(mark.From.Y-anchor.Y)*f);mark.To=mark.From;
        return mark;
      }
      float pad=Pad(mark);
      RectangleF a=new RectangleF(old.X+pad,old.Y+pad,Math.Max(0f,old.Width-pad*2),Math.Max(0f,old.Height-pad*2));
      RectangleF b=new RectangleF(fresh.X+pad,fresh.Y+pad,Math.Max(0f,fresh.Width-pad*2),Math.Max(0f,fresh.Height-pad*2));
      // 반듯한 가로줄 · 세로줄은 두께가 없는 쪽으로는 늘릴 것이 없다.
      float fx=a.Width>1?b.Width/a.Width:1,fy=a.Height>1?b.Height/a.Height:1;
      Func<PointF,PointF> map=q=>new PointF(b.X+(q.X-a.X)*fx,b.Y+(q.Y-a.Y)*fy);
      mark.From=map(mark.From);mark.To=map(mark.To);
      for(int i=0;i<mark.Points.Count;i++)mark.Points[i]=map(mark.Points[i]);
      return mark;
    }
    public static Mark Shift(Mark origin,float dx,float dy){
      Mark mark=origin.Copy();
      mark.From=new PointF(mark.From.X+dx,mark.From.Y+dy);mark.To=new PointF(mark.To.X+dx,mark.To.Y+dy);
      for(int i=0;i<mark.Points.Count;i++)mark.Points[i]=new PointF(mark.Points[i].X+dx,mark.Points[i].Y+dy);
      return mark;
    }
    // 위에서 아래로 훑은 우리 창들의 층(0 판서, 1 핀, 2 집중 모드 덮개, 3 포인터 원, 4 카메라 · 녹화 표시기 · 판서 도구 상자).
    // 집중 > 화면 조각 > 판서의 차례는 사용자가 정했다(2026-12-26). 덮개가 핀과 판서도 함께 어둡게 한다.
    // 아래층 창이 위층 창보다 앞에 있으면 어긋난 것이다. 같은 층끼리는 어떤 순서든 괜찮다.
    public static bool Tidy(IList<int> layers){
      for(int i=1;i<layers.Count;i++)if(layers[i]>layers[i-1])return false;
      return true;
    }
    // 다시 쌓을 차례(아래에서 위로). 같은 층끼리는 지금 앞뒤를 지킨다 — 사용자가 앞으로 꺼낸 핀이 뒤섞이면 안 된다.
    public static int[] Restack(IList<int> layers){
      List<int> order=new List<int>();
      for(int layer=0;layer<=4;layer++)for(int i=layers.Count-1;i>=0;i--)if(layers[i]==layer)order.Add(i);
      return order.ToArray();
    }
  }
  static class InkKit {
    // 마지막 한 칸은 팔레트에서 직접 고른 색이다. 누르면 색 고르개가 열린다.
    public const int CustomIndex=6;
    public static Color Custom=Color.FromArgb(153,77,217);
    static readonly Color[] Fixed={
      Color.FromArgb(217,48,38),Color.FromArgb(250,194,41),Color.FromArgb(56,168,87),
      Color.FromArgb(38,115,219),Color.FromArgb(23,23,23),Color.White};
    public static Color[] Inks {
      get{
        Color[] all=new Color[Fixed.Length+1];
        Array.Copy(Fixed,all,Fixed.Length);
        all[Fixed.Length]=Custom;
        return all;
      }
    }
    // 굵기와 글자 크기를 한 손잡이로 함께 움직인다.
    public static readonly float[][] Hefts={new float[]{2,15},new float[]{5,24},new float[]{11,40}};
    // 단추 글자. 자리는 Mark.Kind 와 같다. 빈 것은 PaintIcon 이 직접 그린다(글꼴에 따라 달라 보이지 않게).
    public static readonly string[] Tools={"✎","○","▁","▦","T","","","","","","★","","",""};
    // 단추를 늘어놓는 차례
    public static readonly int[] Order={0,2,5,1,6,3,4,7,8};
    static readonly string[] Hints={
      "펜 (p) · 끌어서 그립니다","원 (o) · 끌어서 두릅니다","선 (l) · 끌어서 긋습니다","모자이크 (m) · 가릴 곳을 끌어 덮습니다",
      "글자 (t) · 쓸 자리를 누릅니다 · Esc 마침","화살표 (a) · 시작에서 가리킬 곳으로 끕니다","사각형 (r) · 끌어서 두릅니다",
      "클릭 표시 (c) · 누를 자리를 찍습니다","지우개 (e) · 문지른 표시를 통째로 지웁니다","","","","",""};   // 뒤의 다섯은 판서에만 있다(BoardKit)
    // 그림 아래에 붙는 도구 줄의 크기. 단추 두 줄과 안내 한 줄이 들어간다.
    public const int StripWide=392,StripTall=72;
    // 지우개가 닿는 거리(화면 픽셀)
    public const int Rub=9;
    // 번호가 붙는 단추는 "c3" · "t12" 처럼 한 글자 뒤가 모두 숫자다. "cancel" 과 앞글자가 같아 이름부터 가려야 한다.
    public static int Number(string act){int n;return act.Length>=2&&act.Length<=3&&int.TryParse(act.Substring(1),NumberStyles.None,CultureInfo.InvariantCulture,out n)?n:-1;}
    public static string Hint(string act){
      int i=Number(act);
      if(i>=0&&act[0]=='t'&&i<Hints.Length)return Hints[i];
      if(i>=0&&act[0]=='c')return i==CustomIndex?"다른 색 고르기":"색 · 고른 표시가 있으면 그 색도 바뀝니다";
      if(i>=0&&act[0]=='h')return "굵기 · 글자와 클릭 표시의 크기";
      if(act=="pick")return "고르기 (v) · 끌어 옮기고 모퉁이로 크기 · Delete 지우기";
      if(act=="undo")return "되돌리기 (z)";
      if(act=="done")return "마침 (Enter · Esc) · 그린 것을 그림에 넣습니다";
      if(act=="cancel")return "모두 지우기 · 되돌리기로 살릴 수 있습니다";
      return "";
    }
    // 도구 줄 단추 자리. strip 은 그림 아래에 붙은 띠다.
    public static List<KeyValuePair<Rectangle,string>> Layout(Rectangle strip){
      List<KeyValuePair<Rectangle,string>> hits=new List<KeyValuePair<Rectangle,string>>();
      int big=24,small=20,gap=3,wide=52;   // 마침 단추는 글자를 넣어 넓게 둔다
      int x=strip.Left+4,top=strip.Top+1,low=top+big+gap;
      hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,top,big,big),"pick"));x+=big+gap;
      foreach(int kind in Order){hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,top,big,big),"t"+kind));x+=big+gap;}
      x+=6;
      hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,top,big,big),"undo"));x+=big+gap;
      hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,top,wide,big),"done"));x+=wide+gap;
      hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,top,big,big),"cancel"));
      x=strip.Left+4;
      for(int i=0;i<Fixed.Length+1;i++){hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,low,small,small),"c"+i));x+=small+gap;}
      x+=6;
      for(int i=0;i<Hefts.Length;i++){hits.Add(new KeyValuePair<Rectangle,string>(new Rectangle(x,low,small,small),"h"+i));x+=small+gap;}
      return hits;
    }
  }
  // InkShape 의 도형을 GDI+ 로 칠한다.
  static class InkPaint {
    public static void Arrow(Graphics g,Color ink,PointF from,PointF to,float width,float head){
      PointF neck,left,right;float shaft;InkShape.Arrow(from,to,width,head,out neck,out left,out right,out shaft);
      if(shaft<=0)return;
      using(Pen pen=new Pen(ink,Math.Max(.5f,shaft))){pen.StartCap=LineCap.Round;pen.EndCap=LineCap.Round;g.DrawLine(pen,from,neck);}
      using(SolidBrush fill=new SolidBrush(ink))g.FillPolygon(fill,new PointF[]{to,left,right});
    }
    public static void Stamp(Graphics g,PointF at,float k,Color ink,int n=0){
      Func<float,float,PointF> P=(x,y)=>new PointF(at.X+(x-InkShape.Tip.X)*k,at.Y+(y-InkShape.Tip.Y)*k);
      Color dark=Color.FromArgb(23,23,23);
      // 밝은 색을 골라도 흰 화면에서 보이도록 진한 바탕선을 먼저 긋는다.
      using(Pen under=new Pen(Color.FromArgb(115,dark),9*k))using(Pen over=new Pen(ink,6*k)){
        under.StartCap=under.EndCap=over.StartCap=over.EndCap=LineCap.Round;
        foreach(float[] ray in InkShape.Rays)g.DrawLine(under,P(ray[0],ray[1]),P(ray[2],ray[3]));
        foreach(float[] ray in InkShape.Rays)g.DrawLine(over,P(ray[0],ray[1]),P(ray[2],ray[3]));
      }
      using(GraphicsPath body=new GraphicsPath()){
        PointF last=P(InkShape.Hand[0][0],InkShape.Hand[0][1]);
        for(int i=1;i<InkShape.Hand.Length;i++){
          float[] step=InkShape.Hand[i];
          if(step.Length==2){PointF next=P(step[0],step[1]);body.AddLine(last,next);last=next;}
          else {PointF next=P(step[4],step[5]);body.AddBezier(last,P(step[0],step[1]),P(step[2],step[3]),next);last=next;}
        }
        body.CloseFigure();
        using(SolidBrush skin=new SolidBrush(Color.White))g.FillPath(skin,body);
        using(Pen edge=new Pen(dark,5*k)){edge.LineJoin=LineJoin.Round;g.DrawPath(edge,body);}
      }
      using(Pen fold=new Pen(dark,3.5f*k)){
        fold.StartCap=fold.EndCap=LineCap.Round;
        foreach(float[] line in InkShape.Folds)g.DrawLine(fold,P(line[0],line[1]),P(line[2],line[3]));
      }
      if(n<1)return;
      PointF c=P(InkShape.Badge[0],InkShape.Badge[1]);float r=InkShape.Badge[2]*k;RectangleF disc=new RectangleF(c.X-r,c.Y-r,r*2,r*2);
      using(SolidBrush fill=new SolidBrush(ink))g.FillEllipse(fill,disc);
      using(Pen edge=new Pen(dark,4*k))g.DrawEllipse(edge,disc);
      using(Font face=new Font("Malgun Gothic",Math.Max(1f,(n>99?20:n>9?27:33)*k),FontStyle.Bold,GraphicsUnit.Pixel))
      using(StringFormat middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap})
      using(SolidBrush pen=new SolidBrush(InkShape.Bright(ink)?dark:Color.White)){
        System.Drawing.Text.TextRenderingHint was=g.TextRenderingHint;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;   // 투명한 그림판에서는 색 번짐(ClearType)이 얼룩이 된다
        g.DrawString(n.ToString(CultureInfo.InvariantCulture),face,pen,new RectangleF(disc.X-r,disc.Y-r,r*4,r*4),middle);
        g.TextRenderingHint=was;
      }
    }
    public static void Star(Graphics g,PointF at,float r,Color ink){
      using(GraphicsPath body=new GraphicsPath()){
        PointF[] q=InkShape.Star(at,r);
        for(int i=1;i<q.Length;i++)body.AddLine(q[i-1],q[i]);
        body.CloseFigure();
        using(SolidBrush fill=new SolidBrush(ink))g.FillPath(fill,body);
        using(Pen edge=new Pen(Color.FromArgb(217,23,23,23),Math.Max(1.5f,r*.1f))){edge.LineJoin=LineJoin.Round;g.DrawPath(edge,body);}
      }
    }
    // 손으로 그은 획. 한 획은 겹쳐도 진해지지 않게 길 하나로 묶어 한 번에 긋는다.
    public static void Stroke(Graphics g,Pen pen,PointF[] q){
      if(q.Length<2)return;
      if(q.Length==2){g.DrawLine(pen,q[0],q[1]);return;}
      using(GraphicsPath path=new GraphicsPath()){
        PointF[] bends=InkShape.Curve(q);
        path.AddLine(q[0],bends[0]);path.AddBeziers(bends);path.AddLine(bends[bends.Length-1],q[q.Length-1]);
        g.DrawPath(pen,path);
      }
    }
    // 만들지 못한 모자이크 자리
    public static void Shutter(Graphics g,RectangleF area){
      using(SolidBrush dark=new SolidBrush(Color.FromArgb(158,158,158)))g.FillRectangle(dark,area);
      using(SolidBrush light=new SolidBrush(Color.FromArgb(184,184,184)))
        for(float y=area.Top;y<area.Bottom;y+=14)for(float x=area.Left+((int)((y-area.Top)/14)%2==0?0:14);x<area.Right;x+=28)
          g.FillRectangle(light,x,y,Math.Min(14f,area.Right-x),Math.Min(14f,area.Bottom-y));
    }
    // 도구 단추 그림
    public static void Icon(Graphics g,int kind,Rectangle box,Color face){
      if(kind==5)Arrow(g,face,new PointF(box.Left+6,box.Bottom-6),new PointF(box.Right-5,box.Top+5),2f,9f);
      else if(kind==6)using(Pen pen=new Pen(face,2f))g.DrawRectangle(pen,box.Left+5,box.Top+7,box.Width-10,box.Height-14);
      else if(kind==7||kind==13)Stamp(g,new PointF(box.Left+box.Width/2f-1.2f,box.Top+box.Height/2f-4.2f),.165f,face);
      else if(kind==8){
        GraphicsState keep=g.Save();
        g.TranslateTransform(box.Left+box.Width/2f,box.Top+box.Height/2f);g.RotateTransform(-45);
        using(Pen pen=new Pen(face,1.6f))g.DrawRectangle(pen,-8f,-4f,16f,8f);
        using(SolidBrush fill=new SolidBrush(face))g.FillRectangle(fill,-8f,-4f,6f,8f);
        g.Restore(keep);
      }
    }
  }
  partial class PinForm:Form {
    // WM_DPICHANGED (PointerWindow 의 설명)
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    // 누른 창은 운영체제가 딸린 창까지 맨 앞으로 올린다. 판서가 핀을, 핀이 도구 상자를 덮지 않게 그 일이 끝난 뒤 순서를 바로잡는다.
    protected override void OnActivated(EventArgs e){base.OnActivated(e);Resettle();}
    protected void Resettle(){if(IsHandleCreated&&!IsDisposed)BeginInvoke(new Action(host.SettleBoard));}
    Bitmap source;
    Bitmap shown;
    readonly Presenter host;
    public Rectangle Natural;            // 배율 1 기준으로 화면에 보이길 바라는 자리
    float zoom=1;int turns=0;bool flipped=false;bool through=false;bool folded=false;
    bool hovering=false,dragging=false;Point grab;
    bool cropping=false;Rectangle cropBox=Rectangle.Empty;int grabbed=-1;Point grabFrom;Rectangle grabBox;
    string note="";System.Windows.Forms.Timer noteTimer;
    const int Edge=3,ToolSide=26,ToolGap=2,Grip=15;
    static readonly string[] Tools={"✕","✎","⛶","⧉","⬇","↻"};
    static readonly string[] CropTools={"✓","✕"};
    static readonly Color Lime=Color.FromArgb(222,243,155);
    static readonly Color Deep=Color.FromArgb(16,51,41);
    public bool Through {get{return through;}}
    // 조각 위에 그리기 ------------------------------------------------------
    bool drawing=false;int tool=0,inkIndex=0,heftIndex=1;
    // 예전에는 OnKeyPress 의 KeyChar 를 이어 붙여 글자를 만들었다. 한글 IME 는 조합이 끝나기
    // 전까지 WM_CHAR 를 주지 않으므로 글자가 한 자도 들어가지 않았다. 이제 진짜 글상자를 얹는다.
    // 조합도 줄바꿈도 되돌리기도 운영체제가 해 준다.
    RichTextBox editor;int editing=-1;Point textTop;bool harvesting=false;
    // 다음에 칠 글자의 색. HarvestTints 가 Select 를 돌리면 서식 글상자의 '이어서 칠 색'이
    // 커서 자리의 색으로 되돌아간다. 그래서 색을 바꿔도 다음 글자가 옛 색으로 나왔다.
    Color pendingInk=Color.Empty;
    // 고르기. 이미 그린 것을 눌러 고르고, 끌어 옮기고, 모퉁이로 크기를 바꾸고, 지운다.
    bool picking=false;int chosen=-1;
    int shifting=-1;Point shiftGrab;
    int stretching=-1;int stretchCorner=-1;RectangleF stretchFrom;
    Mark origin;                        // 끌기 시작할 때의 모습. 옮기기와 늘리기는 늘 여기서 셈한다
    int movingText=-1;Point moveGrab;PointF moveFrom;bool movedText=false;
    int sizingText=-1;Point sizeGrab;float sizeStart;
    readonly List<Mark> marks=new List<Mark>();
    Mark live;
    int aside=-1;                       // 끌고 있는 표시. 종이에는 빼고 그 위에 따로 그린다
    bool rubbing=false;PointF rubFrom;  // 지우개로 문지르는 중
    Point? rubAt=null;int hover=-1;     // 지우개가 있는 자리, 마우스가 올라간 단추
    // 되돌리기. 바꾸기 전 표시 목록을 담는다. 표시는 고칠 때마다 새로 만들므로 담아 둔 것은 바뀌지 않는다.
    readonly List<Mark[]> past=new List<Mark[]>();
    // 모자이크 조각은 되돌리기와 나눠 쓴다. 그리기를 새로 시작하거나 핀을 닫을 때 한꺼번에 치운다.
    readonly List<Bitmap> tiles=new List<Bitmap>();
    // 마지막으로 그려 넣은 그림과 그 전 그림 · 표시. 다시 그리기로 들어가면 이어서 고칠 수 있다.
    Bitmap bakedBase,bakedFlat;Mark[] bakedMarks;
    // 도구 줄을 붙이느라 비키거나 줄이기 전의 크기와 자리. desk 는 지금 창 아래에 붙어 있는 도구 줄의 높이다.
    int desk=0;bool away=false;float homeZoom;Point homeCentre,homeBegun;
    // 그리는 동안 그림과 이미 그린 표시를 한 번 그려 두는 종이. 새 획을 긋는 동안 이것을 붙이기만 한다.
    // 예전에는 마우스가 움직일 때마다 그림을 고급 보간으로 다시 줄여 그려서 큰 핀에서 선이 늦게 따라왔다.
    Bitmap sheet;bool stale=true;
    // Invalidate 는 종이까지 다시 만들게 한다. 종이가 그대로인 것이 분명할 때(새 획 · 끌기 · 단추 위)만 Touch 를 쓴다.
    new void Invalidate(){stale=true;Repaint();}
    void Touch(){Repaint();}
    // 아래 것들은 화면 판서(BoardForm)가 갈아 끼운다. 핀은 그림 위에, 판서는 투명한 화면 전체에 그린다.
    protected virtual bool OnScreen {get{return false;}}
    protected virtual float[][] Hefts {get{return InkKit.Hefts;}}
    protected virtual void Repaint(){base.Invalidate();}
    protected virtual void Wet(RectangleF area){Touch();}          // 새 획이 지나간 자리(그림 좌표)
    protected virtual void Laid(Mark mark){Invalidate();}          // 표시 하나를 맨 위에 더했다
    protected virtual void Haunt(Mark mark){}                      // 사라지는 펜
    protected virtual void Rest(){}                               // 펜을 내려놓고 마우스를 쓴다
    protected virtual Rectangle EditorBounds {get{return editor.Bounds;}set{editor.Bounds=value;}}
    protected virtual void Lodge(RichTextBox box){Controls.Add(box);box.BringToFront();Activate();box.Focus();}
    protected virtual void Unlodge(RichTextBox box){Controls.Remove(box);box.Dispose();}
    readonly List<Mark[]> future=new List<Mark[]>();      // 되돌린 것을 다시 하기
    List<Mark[]> spare=new List<Mark[]>();                // 바뀐 것이 없는 걸음이면 future 를 도로 채워 넣는다
    int spareInk=1;                                       // 형광펜과 나머지 도구는 색을 따로 기억한다(형광펜은 노랑에서 시작)
    bool straight=false,fading=false;                     // Shift 를 누른 채 시작한 곧은 획 · 사라지는 펜의 획
    static bool Squared {get{return (Control.ModifierKeys&Keys.Shift)!=0;}}
    PointF ToImage(Point point){
      Rectangle box=Box;
      if(box.Width<=0||box.Height<=0)return PointF.Empty;
      return new PointF((point.X-box.Left)*shown.Width/(float)box.Width,
                        (point.Y-box.Top)*shown.Height/(float)box.Height);
    }
    // 끌고 있던 것을 놓는다. 끄는 도중에 키로 지우거나 되돌리면 번호가 달라져 엉뚱한 표시를 덮어쓸 수 있다.
    void DropGrab(){live=null;shifting=-1;stretching=-1;stretchCorner=-1;movingText=-1;sizingText=-1;rubbing=false;aside=-1;origin=null;}
    // 그리다 만 것을 모두 비운다. 들어갈 때와 나올 때 함께 쓴다.
    void ResetInk(){DropGrab();editing=-1;picking=false;chosen=-1;past.Clear();future.Clear();spare.Clear();hover=-1;rubAt=null;}
    void DropBaked(){if(bakedBase!=null)bakedBase.Dispose();bakedBase=null;bakedFlat=null;bakedMarks=null;}
    void DropTiles(){foreach(Bitmap tile in tiles)tile.Dispose();tiles.Clear();}
    void DropSheet(){if(sheet!=null)sheet.Dispose();sheet=null;stale=true;}
    void BeginDraw(){
      if(through||folded||cropping||drawing)return;
      Point centre=PictureCentre;
      ResetInk();marks.Clear();
      // 앞서 그려 넣은 그림 그대로라면 표시를 도로 꺼내 온다. 그래야 지우개 · 고르기가 앞서 그린 것에도 듣는다.
      Bitmap again=null;
      if(bakedFlat!=null&&ReferenceEquals(bakedFlat,source)&&turns==0&&!flipped){try{again=new Bitmap(bakedBase);}catch{again=null;}}
      if(again!=null){
        Bitmap flat=source;source=bakedBase;bakedBase=null;
        if(shown!=null)shown.Dispose();
        shown=again;marks.AddRange(bakedMarks);
        flat.Dispose();DropBaked();
      }else{DropBaked();DropTiles();}
      drawing=true;
      // 도구 줄은 그림을 가리지 않게 그림 아래에 붙인다. 예전에는 그림 위에 겹쳐서 아래쪽 60 에는 그릴 수 없었고,
      // 좁은 핀은 도구 줄이 들어가도록 통째로 키워 놓고 되돌리지 않았다. 화면에 다 들어가지 않을 때만
      // 그리는 동안 조금 줄이고, 마치면 되돌린다.
      Rectangle room=Screen.FromPoint(centre).WorkingArea;
      float fit=Math.Min((room.Width-Edge*2)/(float)Math.Max(1,shown.Width),(room.Height-Edge*2-InkKit.StripTall)/(float)Math.Max(1,shown.Height));
      homeZoom=zoom;homeCentre=centre;
      zoom=Math.Min(zoom,Math.Max(.05f,fit));desk=InkKit.StripTall;
      Refit(centre);host.PlacePins();
      homeBegun=PictureCentre;away=true;
      Focus();Flash("↖ 로 다시 옮기고 지웁니다 · Ctrl 끌기로 핀 이동 · Esc 마침");
    }
    void EndDraw(bool keep){
      if(!drawing)return;
      if(OnScreen){Rest();return;}
      // 나가기 전에 글상자의 글을 먼저 담는다. 이 줄이 없으면 마지막 글이 그림에 안 들어간다.
      CloseEditor(keep);
      DropGrab();
      string said="";
      if(keep&&marks.Count>0){
        // 굽지 못하면 나가지 않는다. 그대로 나가면 그린 것이 말없이 사라진다.
        Bitmap flat=Flatten(),seen=null;
        if(flat!=null)try{seen=new Bitmap(flat);}catch{flat.Dispose();flat=null;}
        if(flat==null){Flash("그림에 넣지 못했습니다 · 다시 눌러 주세요");return;}
        // 그린 것까지 그림 자체에 굽는다. 이제 복사·저장·자르기 모두 그대로 따라온다.
        Bitmap old=source;
        DropBaked();
        bakedBase=shown;bakedFlat=flat;bakedMarks=marks.ToArray();
        shown=seen;source=flat;turns=0;flipped=false;
        if(old!=null)old.Dispose();
        said="그린 내용을 그림에 넣었습니다";
      }
      Point now=PictureCentre,centre=now;
      if(away){
        zoom=homeZoom;
        // 도구 줄 자리를 내느라 비켜 있었으면 제자리로. 그 사이 끌어 옮겼으면 옮긴 자리에 둔다.
        if(now==homeBegun)centre=homeCentre;
      }
      away=false;desk=0;marks.Clear();drawing=false;
      ResetInk();DropSheet();
      Refit(centre);
      host.PlacePins();
      if(said!="")Flash(said);
    }
    // 바꾸기 전에 지금 모습을 담아 두고(Remember), 바꾼 뒤 달라진 것이 없으면 도로 뺀다(Settle).
    // 예전 되돌리기는 마지막에 그린 것 하나를 빼기만 해서 옮긴 것 · 지운 것 · 모두 지운 것은 되돌리지 못했다.
    void Remember(){past.Add(marks.ToArray());if(past.Count>100)past.RemoveAt(0);spare=new List<Mark[]>(future);future.Clear();}
    void Settle(){
      if(past.Count==0)return;
      Mark[] last=past[past.Count-1];
      if(last.Length!=marks.Count)return;
      for(int i=0;i<last.Length;i++)if(!last[i].Same(marks[i]))return;
      past.RemoveAt(past.Count-1);if(future.Count==0)future.AddRange(spare);
    }
    void Undo(){
      DropGrab();CloseEditor(true);
      if(past.Count==0){Flash("되돌릴 것이 없습니다");return;}
      Mark[] last=past[past.Count-1];past.RemoveAt(past.Count-1);
      future.Add(marks.ToArray());spare.Clear();
      marks.Clear();marks.AddRange(last);chosen=-1;
      Invalidate();
    }
    void Redo(){
      DropGrab();CloseEditor(true);
      if(future.Count==0){Flash("다시 할 것이 없습니다");return;}
      Mark[] next=future[future.Count-1];future.RemoveAt(future.Count-1);
      past.Add(marks.ToArray());spare.Clear();
      marks.Clear();marks.AddRange(next);chosen=-1;
      Invalidate();
    }
    Bitmap Flatten(){
      Bitmap flat=null;
      try{
        flat=new Bitmap(shown.Width,shown.Height);
        using(Graphics g=Graphics.FromImage(flat)){
          g.InterpolationMode=InterpolationMode.HighQualityBicubic;
          g.DrawImage(shown,new Rectangle(0,0,shown.Width,shown.Height));
          PaintMarks(g,new Rectangle(0,0,shown.Width,shown.Height));
        }
        return flat;
      }catch{if(flat!=null)flat.Dispose();return null;}
    }
    // 그림과 이미 그린 표시를 담은 종이. 크기나 표시가 바뀌었을 때만 다시 만든다. 만들지 못하면 null.
    Bitmap Paper(Rectangle box){
      if(sheet!=null&&!stale&&sheet.Width==box.Width&&sheet.Height==box.Height)return sheet;
      try{
        if(sheet==null||sheet.Width!=box.Width||sheet.Height!=box.Height){
          DropSheet();sheet=new Bitmap(box.Width,box.Height,System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
        }
        using(Graphics g=Graphics.FromImage(sheet)){
          Rectangle whole=new Rectangle(0,0,box.Width,box.Height);
          g.Clear(Color.White);
          g.InterpolationMode=InterpolationMode.HighQualityBicubic;
          g.DrawImage(shown,whole);
          PaintMarks(g,whole);
        }
        stale=false;return sheet;
      }catch{DropSheet();return null;}
    }
    // 화면에도 굽기에도 같은 코드를 쓴다. box 가 그림 전체를 어디에 그리는지를 정한다.
    // 끌고 있는 표시(aside)와 그리는 중인 표시(live)는 PaintLoose 가 맨 위에 따로 그린다.
    void PaintMarks(Graphics g,Rectangle box){
      // 고쳐 쓰는 중인 글상자는 진짜 글상자가 대신 보여 준다. 두 겹으로 보이면 안 된다.
      for(int i=0;i<marks.Count;i++)if(i!=aside&&i!=editing)PaintMark(g,box,marks[i]);
    }
    void PaintLoose(Graphics g,Rectangle box){
      if(aside>=0&&aside<marks.Count)PaintMark(g,box,marks[aside]);
      if(live!=null)PaintMark(g,box,live);
    }
    void PaintMark(Graphics g,Rectangle box,Mark mark){
      if(shown.Width<=0||shown.Height<=0)return;
      float sx=box.Width/(float)shown.Width, sy=box.Height/(float)shown.Height;
      Func<PointF,PointF> P=p=>new PointF(box.Left+p.X*sx,box.Top+p.Y*sy);
      Func<RectangleF,RectangleF> R=r=>new RectangleF(box.Left+r.X*sx,box.Top+r.Y*sy,r.Width*sx,r.Height*sy);
      g.SmoothingMode=SmoothingMode.AntiAlias;
      if(mark.Kind==5){InkPaint.Arrow(g,mark.Ink,P(mark.From),P(mark.To),mark.Width*sx,(8+mark.Width*2.6f)*sx);return;}
      if(mark.Kind==7){InkPaint.Stamp(g,P(mark.From),InkShape.Grain(mark.Size)*sx,mark.Ink,mark.N);return;}
      if(mark.Kind==4){if(mark.Text.Length>0)PaintText(g,mark,P(mark.From),sx);return;}
      if(mark.Kind==10){InkPaint.Star(g,P(mark.From),InkShape.StarSize(mark.Size)*sx,mark.Ink);return;}
      // 형광펜은 글이 비쳐 보여야 한다.
      using(Pen pen=new Pen(mark.Kind==9?Color.FromArgb(mark.Ink.A*107/255,mark.Ink):mark.Ink,Math.Max(0.5f,mark.Width*sx))){
        pen.StartCap=LineCap.Round;pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;
        if(mark.Kind==0||mark.Kind==9){
          PointF[] path=new PointF[mark.Points.Count];
          for(int i=0;i<path.Length;i++)path[i]=P(mark.Points[i]);
          InkPaint.Stroke(g,pen,path);
        }
        else if(mark.Kind==1)g.DrawEllipse(pen,R(mark.Box));
        else if(mark.Kind==2)g.DrawLine(pen,P(mark.From),P(mark.To));
        else if(mark.Kind==6){RectangleF area=R(mark.Box);g.DrawRectangle(pen,area.X,area.Y,area.Width,area.Height);}
        else if(mark.Kind==3){
          RectangleF area=R(mark.Box);
          if(mark.Tile!=null){
            InterpolationMode keep=g.InterpolationMode;PixelOffsetMode offset=g.PixelOffsetMode;
            g.InterpolationMode=InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode=PixelOffsetMode.Half;
            g.DrawImage(mark.Tile,area);
            g.InterpolationMode=keep;g.PixelOffsetMode=offset;
          } else if(mark.Shut)InkPaint.Shutter(g,area);
          else {
            using(SolidBrush wash=new SolidBrush(Color.FromArgb(140,128,128,128)))g.FillRectangle(wash,area);
            g.DrawRectangle(pen,area.X,area.Y,area.Width,area.Height);
          }
        }
      }
    }
    // 글자 i 의 색. Tints 가 비어 있으면 전체 색을 쓴다.
    static Color TintAt(Mark mark,int i){
      return (i>=0&&i<mark.Tints.Count)?mark.Tints[i]:mark.Ink;
    }
    // 색이 같은 글자끼리 묶어 한 토막씩 그린다. 줄바꿈은 줄 높이만큼 내려서 잇는다.
    // GDI+ 는 한 번에 여러 색을 못 쓰므로 토막마다 경로를 만들어 테두리와 속을 칠한다.
    static void PaintText(Graphics g,Mark mark,PointF at,float scale){
      using(Font face=TextFace(mark.Size,scale))
      using(Pen edge=new Pen(Color.FromArgb(150,0,0,0),2f)){
        float lineHeight=face.GetHeight(g);
        string[] lines=mark.Text.Replace("\r\n","\n").Split('\n');
        int seen=0;
        for(int row=0;row<lines.Length;row++){
          string line=lines[row];
          float x=at.X, y=at.Y+row*lineHeight;
          int i=0;
          while(i<line.Length){
            Color tint=TintAt(mark,seen+i);
            int run=i;
            while(run<line.Length&&TintAt(mark,seen+run)==tint)run++;
            string piece=line.Substring(i,run-i);
            using(GraphicsPath path=new GraphicsPath()){
              path.AddString(piece,face.FontFamily,(int)FontStyle.Bold,face.Size,new PointF(x,y),StringFormat.GenericTypographic);
              g.DrawPath(edge,path);
              using(SolidBrush ink=new SolidBrush(tint))g.FillPath(ink,path);
            }
            x+=g.MeasureString(piece,face,int.MaxValue,StringFormat.GenericTypographic).Width;
            i=run;
          }
          seen+=line.Length+1;        // 줄바꿈 한 글자를 센다
        }
      }
    }
    // 글꼴은 그리기·자리 재기·글상자 셋이 같아야 한다. 어긋나면 글상자가 글 위에서 밀린다.
    public static Font TextFace(float size,float scale){
      return new Font("Malgun Gothic",Math.Max(5f,size*scale*0.75f)*1.35f,FontStyle.Bold,GraphicsUnit.Pixel);
    }
    SizeF TextSize(Mark mark,float scale){
      string body=mark.Text.Length==0?" ":mark.Text;
      using(Font face=TextFace(mark.Size,scale))using(Bitmap probe=new Bitmap(1,1))using(Graphics g=Graphics.FromImage(probe)){
        string[] lines=body.Replace("\r\n","\n").Split('\n');
        float wide=0,tall=face.GetHeight(g)*lines.Length;
        foreach(string line in lines){
          float w=g.MeasureString(line.Length==0?" ":line,face,int.MaxValue,StringFormat.GenericTypographic).Width;
          if(w>wide)wide=w;
        }
        return new SizeF(Math.Max(wide,12),Math.Max(tall,12));
      }
    }
    // 그림 좌표에서 글이 차지하는 네모. 눌러서 고르는 데 쓴다.
    RectangleF TextBoxOf(Mark mark){
      Rectangle box=Box;
      if(box.Width<=0||shown.Width<=0)return RectangleF.Empty;
      float sx=box.Width/(float)shown.Width, sy=box.Height/(float)shown.Height;
      SizeF size=TextSize(mark,sx);
      return new RectangleF(mark.From.X,mark.From.Y,size.Width/Math.Max(sx,0.0001f),size.Height/Math.Max(sy,0.0001f));
    }
    // 표시 하나가 그림 안에서 차지하는 네모. 고르고 옮기고 크기를 바꾸는 바탕이다.
    RectangleF MarkBox(Mark mark){
      if(mark.Kind==4)return TextBoxOf(mark);
      if(mark.Kind==7)return InkShape.StampBox(mark.From,mark.Size,mark.N>0);
      if(mark.Kind==10){float r=InkShape.StarSize(mark.Size);return new RectangleF(mark.From.X-r,mark.From.Y-r,r*2,r*2);}
      float pad=InkShape.Pad(mark);
      if(mark.Kind==0||mark.Kind==9){
        if(mark.Points.Count==0)return RectangleF.Empty;
        float lx=mark.Points[0].X,rx=lx,ty=mark.Points[0].Y,by=ty;
        foreach(PointF q in mark.Points){
          if(q.X<lx)lx=q.X; if(q.X>rx)rx=q.X;
          if(q.Y<ty)ty=q.Y; if(q.Y>by)by=q.Y;
        }
        RectangleF all=new RectangleF(lx,ty,rx-lx,by-ty);all.Inflate(pad,pad);return all;
      }
      RectangleF box=mark.Box;box.Inflate(pad,pad);return box;
    }
    // 화면의 1픽셀이 그림에서 얼마인가
    float Grain {get{return shown.Width/(float)Math.Max(1,Box.Width);}}
    // 확대한 화면에 쓸 때도 펜은 눈에 보이는 굵기 그대로다. 핀은 예전처럼 그림의 굵기로 쓴다.
    float Fine {get{return OnScreen?Grain:1f;}}
    // 눈에 보이는 선에 닿은 것을 먼저 고른다. 없으면 네모가 가장 작은 것. 예전에는 네모만 봐서
    // 큰 원이나 비스듬한 선이 그 안의 작은 표시를 가로막았다.
    int MarkHit(Point point){
      PointF here=ToImage(point);float reach=6*Grain,least=float.MaxValue;int best=-1;
      for(int i=marks.Count-1;i>=0;i--){
        RectangleF r=MarkBox(marks[i]);
        if(InkShape.Touches(marks[i],r,here,here,reach))return i;
        float size=r.Width*r.Height;r.Inflate(reach,reach);
        if(size<least&&r.Contains(here)){best=i;least=size;}
      }
      return best;
    }
    // 지우개. a 에서 b 로 문지른 길에 닿은 표시를 모두 지운다.
    void Rub(PointF a,PointF b){
      float reach=InkKit.Rub*Grain;
      int gone=marks.RemoveAll(mark=>InkShape.Touches(mark,MarkBox(mark),a,b,reach));
      if(gone>0){Recount();Invalidate();}else Touch();
    }
    // 번호 클릭을 지우면 남은 것의 번호를 앞에서부터 다시 매긴다. 이미지 편집기와 같은 규칙이다. 되돌리기와 나눠 쓰는 표시라 베껴 고친다.
    void Recount(){
      int n=0;
      for(int i=0;i<marks.Count;i++)if(marks[i].N>0&&marks[i].N!=++n){Mark mark=marks[i].Copy();mark.N=n;marks[i]=mark;}
    }
    Rectangle ChosenFrame(){
      if(chosen<0||chosen>=marks.Count)return Rectangle.Empty;
      Rectangle box=Box;
      if(box.Width<=0||shown.Width<=0)return Rectangle.Empty;
      float sx=box.Width/(float)shown.Width, sy=box.Height/(float)shown.Height;
      RectangleF r=MarkBox(marks[chosen]);
      return Rectangle.Round(new RectangleF(box.Left+r.X*sx,box.Top+r.Y*sy,r.Width*sx,r.Height*sy));
    }
    // 네 모퉁이 손잡이. 0 왼위 1 오른위 2 왼아래 3 오른아래
    Rectangle[] MarkGrips(){
      Rectangle f=ChosenFrame();
      if(f.Width<=0&&f.Height<=0)return new Rectangle[0];
      int g=11;
      return new Rectangle[]{
        new Rectangle(f.Left-g/2,f.Top-g/2,g,g), new Rectangle(f.Right-g/2,f.Top-g/2,g,g),
        new Rectangle(f.Left-g/2,f.Bottom-g/2,g,g), new Rectangle(f.Right-g/2,f.Bottom-g/2,g,g)};
    }
    Rectangle ChosenDropGrip(){
      Rectangle f=ChosenFrame();
      if(f.Width<=0&&f.Height<=0)return Rectangle.Empty;
      return new Rectangle(f.Right-2,f.Top-14,14,14);
    }
    void DropChosen(){
      if(chosen<0||chosen>=marks.Count)return;
      int index=chosen;
      DropGrab();Remember();marks.RemoveAt(index);Recount();chosen=-1;
      Flash("고른 것을 지웠습니다");Invalidate();
    }
    // 모자이크는 그 자리 픽셀로 미리 만들어 둔 조각이다. 옮기거나 늘렸으면 다시 만든다.
    void RemakeTile(int index){
      if(index<0||index>=marks.Count||marks[index].Kind!=3)return;
      Mark mark=marks[index].Copy();Shade(mark);marks[index]=mark;
      Invalidate();
    }
    void Shade(Mark mark){mark.Tile=MosaicTile(mark.Box);mark.Shut=OnScreen&&mark.Tile==null;}
    int TextHit(Point point){
      PointF here=ToImage(point);
      for(int i=marks.Count-1;i>=0;i--){
        if(marks[i].Kind!=4)continue;
        RectangleF r=TextBoxOf(marks[i]);r.Inflate(6,6);
        if(r.Contains(here))return i;
      }
      return -1;
    }
    // WinForms 글상자는 진짜 투명이 되지 않는다. 대신 그 자리 그림의 평균색을 배경으로 써서
    // 주변에 묻히게 한다. 검은 상자가 그림을 가려 어디에 쓰는지 안 보이던 것을 고친다.
    protected virtual Color BackdropAt(Rectangle where_){
      try{
        Rectangle box=Box;
        if(box.Width<=0||box.Height<=0||shown==null)return Color.FromArgb(245,247,240);
        float sx=shown.Width/(float)box.Width, sy=shown.Height/(float)box.Height;
        Rectangle cut=Rectangle.Round(new RectangleF((where_.Left-box.Left)*sx,(where_.Top-box.Top)*sy,
                                                     Math.Max(1,where_.Width*sx),Math.Max(1,where_.Height*sy)));
        cut.Intersect(new Rectangle(0,0,shown.Width,shown.Height));
        if(cut.Width<1||cut.Height<1)return Color.FromArgb(245,247,240);
        long r=0,g=0,b=0,n=0;
        int stepX=Math.Max(1,cut.Width/12), stepY=Math.Max(1,cut.Height/12);
        for(int y=cut.Top;y<cut.Bottom;y+=stepY)
          for(int x=cut.Left;x<cut.Right;x+=stepX){
            Color c=shown.GetPixel(x,y);r+=c.R;g+=c.G;b+=c.B;n++;
          }
        if(n==0)return Color.FromArgb(245,247,240);
        return Color.FromArgb((int)(r/n),(int)(g/n),(int)(b/n));
      }catch{return Color.FromArgb(245,247,240);}
    }
    Rectangle SizeGrip(){
      if(editor==null)return Rectangle.Empty;
      return new Rectangle(EditorBounds.Right-2,EditorBounds.Bottom-2,14,14);
    }
    // 지우기 손잡이. 오른쪽 위. 고르고 있는 이 글상자만 지운다.
    Rectangle DropGrip(){
      if(editor==null)return Rectangle.Empty;
      return new Rectangle(EditorBounds.Right-2,EditorBounds.Top-14,14,14);
    }
    void DropEditing(){
      if(editor==null)return;
      int index=editing;
      RichTextBox gone=editor;editor=null;editing=-1;
      Unlodge(gone);
      if(index>=0&&index<marks.Count)marks.RemoveAt(index);
      Settle();Focus();Flash("글상자를 지웠습니다");Invalidate();
    }
    // 글상자에서 고른 부분이 있으면 그 부분만, 없으면 글 전체의 색을 바꾼다.
    void PaintSelection(Color colour){
      if(editor==null||editing<0||editing>=marks.Count)return;
      int start=editor.SelectionStart,len=editor.SelectionLength;
      pendingInk=colour;
      if(len>0)editor.SelectionColor=colour;
      else {
        editor.Select(0,editor.TextLength);editor.SelectionColor=colour;
        marks[editing].Ink=colour;
      }
      HarvestTints();
      // 고른 부분이 없으면 커서를 제자리에 두고 이어서 칠 색을 새 색으로 못박는다.
      if(len==0){editor.Select(start,0);editor.SelectionColor=colour;}
      editor.Focus();
      Invalidate();
    }
    // 색 고르개. 이 핀에만 걸리는 창이라 발표 전체가 멈추지 않는다.
    void OpenPalette(){
      using(ColorDialog pick=new ColorDialog{Color=InkKit.Custom,FullOpen=true,AnyColor=true}){
        if(pick.ShowDialog(this)!=DialogResult.OK)return;
        InkKit.Custom=pick.Color;
        inkIndex=InkKit.CustomIndex;
        Recolour(pick.Color);
      }
      Invalidate();
    }
    // fresh 는 방금 만든 글상자. 만들기 전 모습은 이미 담아 두었다.
    void OpenEditor(int index,bool fresh=false){
      if(index<0||index>=marks.Count||marks[index].Kind!=4)return;
      CloseEditor(true);
      if(index>=marks.Count||marks[index].Kind!=4)return;
      if(!fresh)Remember();
      marks[index]=marks[index].Copy();
      editing=index;
      Rectangle box=Box;
      float sx=box.Width/(float)Math.Max(shown.Width,1), sy=box.Height/(float)Math.Max(shown.Height,1);
      Mark mark=marks[index];
      SizeF size=TextSize(mark,sx);
      Point at=new Point((int)(box.Left+mark.From.X*sx),(int)(box.Top+mark.From.Y*sy));
      textTop=at;
      // 서식 글상자라야 고른 블록만 색을 바꿀 수 있다.
      editor=new RichTextBox{
        BorderStyle=BorderStyle.None,WordWrap=false,ScrollBars=RichTextBoxScrollBars.None,
        DetectUrls=false,ShortcutsEnabled=true,
        Font=TextFace(mark.Size,sx),ForeColor=mark.Ink,
        Size=new Size(Math.Max((int)size.Width+10,48),Math.Max((int)size.Height,16)),
        Text=mark.Text};
      EditorBounds=new Rectangle(at,editor.Size);
      // 글자마다 담아 둔 색을 되살린다.
      for(int i=0;i<editor.TextLength&&i<mark.Tints.Count;i++){
        editor.Select(i,1);editor.SelectionColor=mark.Tints[i];
      }
      editor.Select(editor.TextLength,0);
      editor.SelectionColor=mark.Ink;
      pendingInk=mark.Ink;
      editor.BackColor=BackdropAt(new Rectangle(at,new Size(Math.Max((int)size.Width+10,48),Math.Max((int)size.Height,16))));
      editor.TextChanged+=delegate{EditorGrew();};
      editor.KeyDown+=delegate(object sender,KeyEventArgs e){
        if(e.KeyCode==Keys.Escape){e.Handled=true;e.SuppressKeyPress=true;CloseEditor(true);}
      };
      Lodge(editor);
      editor.SelectionStart=editor.Text.Length;
      EditorGrew();Invalidate();
    }
    // 줄이 늘면 아래로 자란다. 왼쪽 위 자리는 그대로 둔다.
    // 글상자가 들고 있는 글자색을 표시로 옮긴다. 색을 바꾼 블록이 그대로 그림에 남는다.
    void HarvestTints(){
      if(editor==null||editing<0||editing>=marks.Count)return;
      harvesting=true;
      int keepStart=editor.SelectionStart,keepLen=editor.SelectionLength;
      List<Color> picked=new List<Color>(editor.TextLength);
      for(int i=0;i<editor.TextLength;i++){
        editor.Select(i,1);
        picked.Add(editor.SelectionColor);
      }
      editor.Select(keepStart,keepLen);
      if(keepLen==0&&pendingInk!=Color.Empty)editor.SelectionColor=pendingInk;
      // 모두 글 색 그대로면 비워 둔다. 열어 보기만 한 글상자가 ‘바뀐 것’ 으로 잡히지 않는다.
      int plain=marks[editing].Ink.ToArgb();bool mixed=false;
      foreach(Color colour in picked)if(colour.ToArgb()!=plain)mixed=true;
      marks[editing].Tints=mixed?picked:new List<Color>();
      harvesting=false;
    }
    void EditorGrew(){
      if(editor==null||editing<0||editing>=marks.Count||harvesting)return;
      marks[editing].Text=editor.Text;
      Rectangle box=Box;
      float sx=box.Width/(float)Math.Max(shown.Width,1), sy=box.Height/(float)Math.Max(shown.Height,1);
      SizeF size=TextSize(marks[editing],sx);
      EditorBounds=new Rectangle(textTop,new Size(Math.Max((int)size.Width+10,48),Math.Max((int)size.Height,16)));
      editor.BackColor=BackdropAt(EditorBounds);
      marks[editing].From=new PointF((textTop.X-box.Left)/Math.Max(sx,0.0001f),(textTop.Y-box.Top)/Math.Max(sy,0.0001f));
      Touch();
    }
    void CloseEditor(bool keep){
      if(editor==null)return;
      HarvestTints();
      string body=editor.Text;int index=editing;
      RichTextBox gone=editor;editor=null;editing=-1;
      Unlodge(gone);
      if(index>=0&&index<marks.Count){
        if(keep&&body.Trim().Length>0)marks[index].Text=body;
        else marks.RemoveAt(index);
      }
      Settle();Focus();Invalidate();
    }
    void SetTextSize(int index,float wanted){
      if(index<0||index>=marks.Count)return;
      marks[index].Size=Math.Max(8f*Math.Min(1f,Fine),Math.Min(200f,wanted));
      if(editing==index&&editor!=null){
        float sx=Box.Width/(float)Math.Max(shown.Width,1);
        Font old=editor.Font;editor.Font=TextFace(marks[index].Size,sx);old.Dispose();
        EditorGrew();
      }
      Invalidate();
    }
    void MoveText(int index,PointF place){
      if(index<0||index>=marks.Count)return;
      if(editing==index){
        marks[index].From=place;
        Rectangle box=Box;
        float sx=box.Width/(float)Math.Max(shown.Width,1), sy=box.Height/(float)Math.Max(shown.Height,1);
        textTop=new Point((int)(box.Left+place.X*sx),(int)(box.Top+place.Y*sy));
        EditorGrew();
      } else {
        Mark mark=marks[index].Copy();mark.From=place;marks[index]=mark;
      }
      Invalidate();
    }
    // 모자이크는 그 자리 픽셀을 잘게 부숴 미리 만들어 둔다. 그리기는 그 다음부터 가볍다.
    protected virtual Bitmap MosaicTile(RectangleF area){
      Rectangle cut=Rectangle.Round(area);
      cut.Intersect(new Rectangle(0,0,shown.Width,shown.Height));
      if(cut.Width<4||cut.Height<4)return null;
      try{
        using(Bitmap piece=shown.Clone(cut,shown.PixelFormat))return Crumble(piece);
      }catch{return null;}
    }
    Bitmap Crumble(Bitmap piece){
      int w=Math.Max(2,piece.Width/14),h=Math.Max(2,piece.Height/14);
      Bitmap small=new Bitmap(w,h);
      using(Graphics g=Graphics.FromImage(small)){
        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
        g.DrawImage(piece,0,0,w,h);
      }
      tiles.Add(small);return small;
    }
    // 그리기 도구 줄. 그림 아래에 붙은 띠 안에 두 줄로 놓는다.
    Rectangle Strip {get{return new Rectangle(Edge,ClientSize.Height-Edge-(InkKit.StripTall-3),Math.Max(1,ClientSize.Width-Edge*2),InkKit.StripTall-3);}}
    // 판서의 단추는 통합앱 막대(BoxForm)에 있다.
    List<KeyValuePair<Rectangle,string>> InkHits(){return OnScreen?new List<KeyValuePair<Rectangle,string>>():InkKit.Layout(Strip);}
    void InkTap(string act){
      DropGrab();
      if(act=="undo"){Undo();return;}
      if(act=="done"){EndDraw(true);return;}
      if(act=="pick"){CloseEditor(true);picking=true;chosen=-1;rubAt=null;note="";Invalidate();return;}
      if(act=="cancel"){                         // 모두 지우기. 그리기에서 나가지는 않는다.
        CloseEditor(true);
        Flash(marks.Count==0?"지울 표시가 없습니다":"모두 지웠습니다 · ↶ 로 되돌릴 수 있습니다");
        Remember();marks.Clear();chosen=-1;Settle();Invalidate();return;
      }
      int i=InkKit.Number(act);
      if(i<0)return;
      // 도구를 바꾸면 앞선 안내를 걷어 새 도구의 쓰는 법이 바로 보이게 한다.
      if(act[0]=='t'&&i<InkKit.Tools.Length){
        CloseEditor(true);
        if((i==9)!=(tool==9)){int other=inkIndex;inkIndex=spareInk;spareInk=other;}
        tool=i;picking=false;chosen=-1;rubAt=null;note="";}
      else if(act[0]=='c'&&i<InkKit.Inks.Length){
        inkIndex=i;
        if(i==InkKit.CustomIndex){OpenPalette();return;}
        Recolour(InkKit.Inks[i]);
      }
      else if(act[0]=='h'&&i<Hefts.Length){heftIndex=i;Reheft(Hefts[i]);}
      else return;
      Invalidate();
    }
    // 글을 쓰는 중이면 글자색을, ↖ 로 고른 표시가 있으면 그 표시의 색을 바꾼다.
    void Recolour(Color colour){
      if(editor!=null){PaintSelection(colour);return;}
      if(!picking||chosen<0||chosen>=marks.Count||marks[chosen].Kind==3)return;
      Remember();
      Mark mark=marks[chosen].Copy();mark.Ink=colour;mark.Tints.Clear();marks[chosen]=mark;
      Settle();Invalidate();
    }
    float[] Thin(float[] heft){return new float[]{heft[0]*Fine,heft[1]*Fine};}
    void Reheft(float[] wanted){
      float[] heft=Thin(wanted);
      if(editor!=null&&editing>=0){SetTextSize(editing,heft[1]);return;}
      if(!picking||chosen<0||chosen>=marks.Count)return;
      Remember();
      Mark mark=marks[chosen].Copy();mark.Width=mark.Kind==9?InkShape.MarkerWidth(heft[0]):heft[0];mark.Size=heft[1];marks[chosen]=mark;
      Settle();Invalidate();
    }
    void InkBegin(Point point){
      PointF here=ToImage(point);
      if(tool==8){
        if(marks.Count==0)Flash("지울 표시가 없습니다");
        Remember();rubbing=true;rubFrom=here;Rub(here,here);return;
      }
      float[] heft=Thin(Hefts[Math.Min(heftIndex,Hefts.Length-1)]);int kind=tool==11?2:tool==12?0:tool==13?7:tool;
      Mark mark=new Mark{Kind=kind,Ink=InkKit.Inks[Math.Min(inkIndex,InkKit.Inks.Length-1)],
                         Width=kind==9?InkShape.MarkerWidth(heft[0]):heft[0],Size=heft[1],From=here,To=here};
      if(tool==13){mark.N=1;foreach(Mark old in marks)if(old.N>0)mark.N++;}
      fading=tool==12;straight=Squared;
      if(kind==0||kind==9)mark.Points.Add(here);
      if(tool==4){
        // 누른 자리에 바로 글상자를 연다. 예전에는 빈 표시만 만들고 상자를 열지 않아 한 번 더 눌러야 했다.
        Remember();marks.Add(mark);OpenEditor(marks.Count-1,true);
        Flash("Enter 줄바꿈 · Esc 마침 · 글을 끌면 옮기고 모서리를 끌면 크기");return;
      }
      live=mark;Touch();
    }
    void InkMove(Point point){
      PointF here=ToImage(point);
      if(rubbing){PointF last=rubFrom;rubFrom=here;Rub(last,here);return;}
      if(live==null)return;
      if(live.Kind==0||live.Kind==9){
        if(straight){live.Points.Clear();live.Points.Add(live.From);live.Points.Add(InkShape.Steady(live.From,here,false));Touch();return;}
        // 제자리에서 떨리는 점은 담지 않는다. 자국은 같고 점이 줄어 가볍다.
        PointF last=live.Points[live.Points.Count-1];float step=Grain;
        if((here.X-last.X)*(here.X-last.X)+(here.Y-last.Y)*(here.Y-last.Y)<step*step)return;
        live.Points.Add(here);
        // 곡선은 끝의 몇 점만 모양이 바뀐다. 그 둘레만 다시 그린다.
        float lx=here.X,rx=here.X,ty=here.Y,by=here.Y;
        for(int i=Math.Max(0,live.Points.Count-4);i<live.Points.Count;i++){
          PointF q=live.Points[i];lx=Math.Min(lx,q.X);rx=Math.Max(rx,q.X);ty=Math.Min(ty,q.Y);by=Math.Max(by,q.Y);
        }
        RectangleF wet=RectangleF.FromLTRB(lx,ty,rx,by);wet.Inflate(live.Width+2,live.Width+2);Wet(wet);return;
      }
      if(live.Kind==7||live.Kind==10)live.From=live.To=here;
      else if(tool==11)live.To=new PointF(here.X,live.From.Y);      // 밑줄은 손이 떨려도 늘 반듯하다
      else if(Squared)live.To=InkShape.Steady(live.From,here,live.Kind!=2&&live.Kind!=5);
      else live.To=here;
      Touch();
    }
    void InkFinish(){
      if(rubbing){rubbing=false;Settle();return;}
      if(live==null)return;
      Mark mark=live;live=null;
      bool drawn=mark.Kind==0||mark.Kind==9;
      // 화면에 쓸 때는 콕 찍은 점(마침표 · i 의 점)도 글씨다.
      if(OnScreen&&drawn&&mark.Points.Count==1)mark.Points.Add(new PointF(mark.From.X+.6f*Fine,mark.From.Y));
      bool enough=drawn?mark.Points.Count>1:mark.Kind==7||mark.Kind==10||mark.Box.Width>3*Fine||mark.Box.Height>3*Fine;
      if(!enough){Invalidate();return;}
      if(fading&&OnScreen){Haunt(mark);return;}
      if(mark.Kind==3)Shade(mark);
      Remember();marks.Add(mark);Laid(mark);
    }
    // 마우스에서 손을 뗐다. tap 이 거짓이면 뗀 것을 놓친 경우(Alt+Tab 등)라 글상자를 열지 않는다.
    void EndGrab(bool tap){
      if(dragging){dragging=false;return;}
      if(stretching>=0){
        int which=stretching;DropGrab();RemakeTile(which);Settle();Invalidate();return;
      }
      if(shifting>=0){
        int which=shifting;bool moved=movedText;DropGrab();
        if(moved)RemakeTile(which);
        Settle();Invalidate();
        // 글상자는 제자리에서 떼면 고쳐 쓰기로 들어간다. 옮긴 뒤에 열리면 안 된다.
        if(tap&&!moved&&which<marks.Count&&marks[which].Kind==4)OpenEditor(which);
        return;
      }
      if(sizingText>=0){sizingText=-1;return;}
      if(movingText>=0){
        int which=movingText;bool moved=movedText;movingText=-1;
        // 제자리에서 뗐으면 옮긴 것이 아니라 고쳐 쓰겠다는 뜻이다.
        if(editing!=which){
          if(!moved&&which<marks.Count&&marks[which].From!=moveFrom)MoveText(which,moveFrom);
          Settle();
          if(tap&&!moved)OpenEditor(which);
        }
        return;
      }
      InkFinish();
    }
    // 고른 표시의 테두리와 손잡이, 글상자의 손잡이. 판서도 같은 것을 쓴다.
    void PaintHandles(Graphics g){
      g.SmoothingMode=SmoothingMode.AntiAlias;
      // 고쳐 쓰는 중인 글상자에는 테두리와 크기 손잡이를 보여 준다.
      if(editor==null&&chosen>=0&&chosen<marks.Count){
        Rectangle frame=ChosenFrame();
        using(Pen edge=new Pen(Lime,1.5f)){edge.DashStyle=DashStyle.Dash;g.DrawRectangle(edge,frame);}
        using(SolidBrush fill=new SolidBrush(Lime))
        using(Pen ring=new Pen(Deep,1f))
          foreach(Rectangle grip in MarkGrips()){g.FillRectangle(fill,grip);g.DrawRectangle(ring,grip);}
        Rectangle kill=ChosenDropGrip();
        using(SolidBrush fill=new SolidBrush(Color.FromArgb(204,71,56)))g.FillRectangle(fill,kill);
        using(SolidBrush ink=new SolidBrush(Color.White))
        using(Font tiny=new Font("Malgun Gothic",7,FontStyle.Bold))
          g.DrawString("✕",tiny,ink,kill,new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center});
      }
      if(editor!=null){
        // 테두리는 그리지 않는다. 커서와 두 손잡이만으로 자리를 알 수 있다.
        StringFormat centre=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center};
        using(Font tiny=new Font("Malgun Gothic",7,FontStyle.Bold)){
          Rectangle grip=SizeGrip();
          using(SolidBrush fill=new SolidBrush(Lime))g.FillRectangle(fill,grip);
          using(Pen mark=new Pen(Deep,1.2f))g.DrawRectangle(mark,grip);
          using(SolidBrush ink=new SolidBrush(Deep))g.DrawString("⇲",tiny,ink,grip,centre);
          Rectangle drop=DropGrip();
          using(SolidBrush fill=new SolidBrush(Color.FromArgb(204,71,56)))g.FillRectangle(fill,drop);
          using(SolidBrush ink=new SolidBrush(Color.White))g.DrawString("✕",tiny,ink,drop,centre);
        }
      }
    }
    void PaintInk(Graphics g){
      PaintHandles(g);
      if(rubAt.HasValue){
        Rectangle ring=new Rectangle(rubAt.Value.X-InkKit.Rub,rubAt.Value.Y-InkKit.Rub,InkKit.Rub*2,InkKit.Rub*2);
        using(SolidBrush wash=new SolidBrush(Color.FromArgb(140,255,255,255)))g.FillEllipse(wash,ring);
        using(Pen edge=new Pen(Deep,1.5f))g.DrawEllipse(edge,ring);
      }
      Rectangle strip=Strip;
      using(SolidBrush back=new SolidBrush(Color.FromArgb(13,36,28)))g.FillRectangle(back,strip);
      List<KeyValuePair<Rectangle,string>> hits=InkHits();
      using(StringFormat middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap})
      using(Font face=new Font("Malgun Gothic",13,FontStyle.Bold,GraphicsUnit.Pixel))
      using(Font small2=new Font("Malgun Gothic",11,FontStyle.Bold,GraphicsUnit.Pixel))
      for(int n=0;n<hits.Count;n++){
        // 이름부터 가린다. "cancel" 은 c 로 시작해서 색 칩 "c0" 과 앞글자가 같다. 예전에는
        // 앞글자를 먼저 봐서 'a'-'0' = 49 를 색 번호로 읽었고, Inks[49] 에서 그리기를 켜는
        // 순간 바로 예외가 났다. 번호가 붙는 단추는 "c3" 처럼 딱 두 글자라는 점으로 가린다.
        Rectangle spot=hits[n].Key;string act=hits[n].Value;
        bool on=false,isColor=false;int icon=-1;string glyph="";
        Color back=Color.FromArgb(n==hover?82:40,255,255,255),face2=Color.White;
        int i=InkKit.Number(act);
        if(act=="undo"){glyph="↶";if(past.Count==0)face2=Color.FromArgb(90,255,255,255);}
        else if(act=="pick"){glyph="↖";on=picking;}
        else if(act=="done"){glyph="✓ 마침";back=Lime;face2=Deep;}
        else if(act=="cancel")glyph="⌫";
        else if(i>=0&&act[0]=='t'&&i<InkKit.Tools.Length){on=!picking&&tool==i;glyph=InkKit.Tools[i];if(glyph.Length==0)icon=i;}
        else if(i>=0&&act[0]=='c'&&i<InkKit.Inks.Length){back=InkKit.Inks[i];on=inkIndex==i;isColor=true;}
        else if(i>=0&&act[0]=='h'&&i<InkKit.Hefts.Length){on=heftIndex==i;glyph=new string[]{"·","•","●"}[i];}
        else continue;
        // 색 칩은 색 자체가 보여야 한다. 고른 표시는 테두리로만 한다.
        using(SolidBrush chip=new SolidBrush((isColor||!on)?back:Lime))g.FillRectangle(chip,spot);
        if(on){
          if(isColor)using(Pen inner=new Pen(Color.White,2f))g.DrawRectangle(inner,Rectangle.Inflate(spot,-3,-3));
          using(Pen edge=new Pen(Deep,1.5f))g.DrawRectangle(edge,spot);
        }
        if(icon>=0)InkPaint.Icon(g,icon,spot,on?Deep:face2);
        if(glyph.Length>0)using(SolidBrush ink=new SolidBrush(on?Deep:face2))g.DrawString(glyph,glyph.Length>2?small2:face,ink,spot,middle);
      }
      // 맨 아랫줄 안내: 올려 둔 단추 > 방금 한 일 > 지금 도구. 그림 위에 글을 띄우지 않는다.
      string text=hover>=0&&hover<hits.Count?InkKit.Hint(hits[hover].Value):note.Length>0?note:InkKit.Hint(picking?"pick":"t"+tool);
      using(StringFormat line=new StringFormat{Trimming=StringTrimming.EllipsisCharacter,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap})
      using(Font tiny=new Font("Malgun Gothic",11,FontStyle.Regular,GraphicsUnit.Pixel))
      using(SolidBrush ink=new SolidBrush(Color.FromArgb(235,255,255,255)))
        g.DrawString(text,tiny,ink,new RectangleF(strip.Left+3,strip.Top+50,strip.Width-6,18),line);
    }
    public PinForm(Bitmap image,Presenter owner,Point centre){
      source=image;host=owner;
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;
      BackColor=Color.FromArgb(250,251,245);StartPosition=FormStartPosition.Manual;KeyPreview=true;
      Rectangle room=Screen.FromPoint(centre).WorkingArea;
      zoom=Math.Min(1f,Math.Min((room.Width-48f)/Math.Max(1,image.Width),(room.Height-48f)/Math.Max(1,image.Height)));
      BuildMenu();Rebuild();
      Natural=new Rectangle(centre.X-Natural.Width/2,centre.Y-Natural.Height/2,Natural.Width,Natural.Height);
      Clamp();Bounds=Natural;
    }
    // 판서가 물려받는 길. blank 는 크기만 빌려 주는 빈 그림이다.
    protected PinForm(Bitmap blank,Presenter owner){
      shown=blank;host=owner;drawing=true;
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;KeyPreview=true;
    }
    // 그림이 놓이는 네모. 그리는 동안에는 그림 아래에 도구 줄이 붙으므로 창보다 작다.
    protected virtual Rectangle Box {
      get{
        int wide=Math.Max(1,ClientSize.Width-Edge*2),tall=Math.Max(1,ClientSize.Height-Edge*2);
        if(desk<=0)return new Rectangle(Edge,Edge,wide,tall);
        int pic=Math.Min(wide,PictureSize.Width);
        return new Rectangle(Edge+(wide-pic)/2,Edge,pic,Math.Max(1,tall-desk));
      }
    }
    // 그림이 화면에서 차지하는 크기와 가운데. 도구 줄은 셈에 넣지 않는다.
    Size PictureSize {get{return new Size(Math.Max(40,(int)Math.Round(shown.Width*zoom)),Math.Max(40,(int)Math.Round(shown.Height*zoom)));}}
    Point PictureCentre {get{return new Point(Natural.X+Natural.Width/2,Natural.Y+(Natural.Height-desk)/2);}}
    string[] Glyphs {get{return cropping?CropTools:Tools;}}
    void Rebuild(){
      Bitmap made=new Bitmap(source);
      if(flipped)made.RotateFlip(RotateFlipType.RotateNoneFlipX);
      if(turns==1)made.RotateFlip(RotateFlipType.Rotate270FlipNone);
      else if(turns==2)made.RotateFlip(RotateFlipType.Rotate180FlipNone);
      else if(turns==3)made.RotateFlip(RotateFlipType.Rotate90FlipNone);
      if(shown!=null)shown.Dispose();
      shown=made;
      Refit();
    }
    void Refit(Point? centre=null){
      Point middle=centre??PictureCentre;Size pic=PictureSize;
      int w=folded?220:Math.Max(pic.Width,desk>0?InkKit.StripWide:0)+Edge*2;
      int h=(folded?32:pic.Height+Edge*2)+desk;
      Natural=new Rectangle(middle.X-w/2,middle.Y-(h-desk)/2,w,h);
      // 그리는 동안에는 도구 줄까지 다 보여야 한다. 그림이 있는 모니터 안으로 들인다.
      if(desk>0)Natural=Inside(Natural,Screen.FromPoint(middle).WorkingArea);else Clamp();
      Invalidate();
    }
    static Rectangle Inside(Rectangle box,Rectangle room){
      return new Rectangle(Math.Max(room.Left,Math.Min(box.X,room.Right-box.Width)),
                           Math.Max(room.Top,Math.Min(box.Y,room.Bottom-box.Height)),box.Width,box.Height);
    }
    // 핀이 화면 밖으로 완전히 나가면 다시 잡을 수 없다. 늘 일부는 보이게 끌어 둔다.
    // 어느 모니터든 작업 영역에 일부가 보이면 그대로 둔다. 한 모니터 안에만 가두면 모니터 사이 가장자리에
    // 붙은 사이드바·작업 표시줄이 줄여 놓은 작업 영역에 막혀 옆 모니터로 넘어가지 못한다(사용자 보고).
    // 어디에도 보이지 않으면 가장 조금 옮겨서 보이게 되는 모니터로 끌어 둔다.
    void Clamp(){
      Rectangle best=Natural;long least=long.MaxValue;
      foreach(Screen screen in Screen.AllScreens){
        Rectangle room=screen.WorkingArea;
        int x=Math.Min(Math.Max(Natural.X,room.Left-Natural.Width+60),room.Right-60);
        int y=Math.Min(Math.Max(Natural.Y,room.Top-Natural.Height+60),room.Bottom-40);
        long moved=Math.Abs((long)x-Natural.X)+Math.Abs((long)y-Natural.Y);
        if(moved<least){least=moved;best=new Rectangle(x,y,Natural.Width,Natural.Height);}
      }
      Natural=best;
    }
    // 끄는 동안 막혀서 못 간 만큼은 잡은 자리에 남겨 둔다. 그래야 커서를 계속 끌면 핀이 막힌 곳
    // (모니터 사이 사이드바 등)을 건너 다시 커서를 따라온다. 버리면 핀이 막힌 자리에 그대로 머문다.
    void DragTo(Point now){
      int wantX=Natural.X+now.X-grab.X,wantY=Natural.Y+now.Y-grab.Y;
      Natural=new Rectangle(wantX,wantY,Natural.Width,Natural.Height);Clamp();
      grab=new Point(now.X-(wantX-Natural.X),now.Y-(wantY-Natural.Y));
      host.PlacePins();
    }
    public void Place(){if(Bounds!=Natural)Bounds=Natural;}
    // 작은 핀에서는 단추가 다 들어가지 않는다. 들어가는 만큼만 그린다.
    Rectangle[] ToolRects(){
      int room=Box.Width-6;
      int fits=Math.Max(1,Math.Min(Glyphs.Length,(room+ToolGap)/(ToolSide+ToolGap)));
      int total=fits*ToolSide+(fits-1)*ToolGap;
      int x=Math.Max(Edge,ClientSize.Width-Edge-total),y=Edge;
      Rectangle[] boxes=new Rectangle[fits];
      for(int i=0;i<fits;i++){boxes[i]=new Rectangle(x,y,ToolSide,ToolSide);x+=ToolSide+ToolGap;}
      return boxes;
    }
    Rectangle[] CropCorners(){
      Rectangle a=cropBox;int g=Grip;
      return new Rectangle[]{
        new Rectangle(a.Left-g/2,a.Top-g/2,g,g),      // 0 왼쪽 위
        new Rectangle(a.Right-g/2,a.Top-g/2,g,g),     // 1 오른쪽 위
        new Rectangle(a.Right-g/2,a.Bottom-g/2,g,g),  // 2 오른쪽 아래
        new Rectangle(a.Left-g/2,a.Bottom-g/2,g,g)};  // 3 왼쪽 아래
    }
    void Flash(string text){
      note=text;
      if(noteTimer==null){noteTimer=new System.Windows.Forms.Timer{Interval=1600};noteTimer.Tick+=delegate{noteTimer.Stop();note="";Invalidate();};}
      noteTimer.Stop();noteTimer.Start();Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
      Rectangle box=Box;
      if(folded){
        using(SolidBrush back=new SolidBrush(Color.FromArgb(235,Deep)))e.Graphics.FillRectangle(back,box);
        using(SolidBrush ink=new SolidBrush(Color.White))
        using(Font face=new Font("Malgun Gothic",9,FontStyle.Bold))
          e.Graphics.DrawString("▣ 접은 핀 · 두 번 눌러 펼치기",face,ink,box.X+8,box.Y+7);
      } else {
        Bitmap paper=drawing?Paper(box):null;
        if(paper!=null){
          // 크기가 같으므로 보간 없이 그대로 옮긴다.
          e.Graphics.InterpolationMode=InterpolationMode.NearestNeighbor;e.Graphics.CompositingMode=CompositingMode.SourceCopy;
          e.Graphics.DrawImage(paper,box,0,0,paper.Width,paper.Height,GraphicsUnit.Pixel);
          e.Graphics.CompositingMode=CompositingMode.SourceOver;e.Graphics.InterpolationMode=InterpolationMode.HighQualityBicubic;
        } else {
          e.Graphics.InterpolationMode=InterpolationMode.HighQualityBicubic;
          e.Graphics.DrawImage(shown,box);
          if(drawing)PaintMarks(e.Graphics,box);
        }
        if(drawing){
          e.Graphics.SetClip(box);PaintLoose(e.Graphics,box);e.Graphics.ResetClip();
          // 그림이 도구 줄보다 좁으면 양옆이 남는다. 도구 줄과 같은 색으로 메워 한 덩어리로 보이게 한다.
          using(SolidBrush side=new SolidBrush(Color.FromArgb(13,36,28))){
            e.Graphics.FillRectangle(side,0,0,box.Left-Edge,ClientSize.Height);
            e.Graphics.FillRectangle(side,box.Right+Edge,0,ClientSize.Width-box.Right-Edge,ClientSize.Height);
            e.Graphics.FillRectangle(side,0,box.Bottom+Edge,ClientSize.Width,ClientSize.Height-box.Bottom-Edge);
          }
          using(Pen edge=new Pen(Lime,Edge))e.Graphics.DrawRectangle(edge,box.Left-2,box.Top-2,box.Width+3,box.Height+3);
          PaintInk(e.Graphics);return;
        }
        if(cropping)PaintCrop(e.Graphics,box);
      }
      // 클릭 통과 중인 핀은 눌러도 반응하지 않는다. 테두리 색으로 그 사실을 계속 보여 준다.
      Color border=cropping?Lime:(through?Color.FromArgb(243,181,64):Lime);
      using(Pen edge=new Pen(border,Edge))
        e.Graphics.DrawRectangle(edge,new Rectangle(Edge/2,Edge/2,ClientSize.Width-Edge,ClientSize.Height-Edge));
      if((hovering||cropping)&&!folded&&!through&&!drawing){
        Rectangle[] boxes=ToolRects();
        using(Font face=new Font("Malgun Gothic",10,FontStyle.Bold)){
          StringFormat middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center};
          for(int i=0;i<boxes.Length;i++){
            bool go=cropping&&i==0;
            using(SolidBrush chip=new SolidBrush(go?Lime:Color.FromArgb(220,Deep)))e.Graphics.FillRectangle(chip,boxes[i]);
            using(SolidBrush ink=new SolidBrush(go?Deep:Color.White))e.Graphics.DrawString(Glyphs[i],face,ink,boxes[i],middle);
          }
        }
        using(SolidBrush strip=new SolidBrush(Color.FromArgb(190,0,0,0)))
        using(SolidBrush ink=new SolidBrush(Color.White))
        using(Font small=new Font("Malgun Gothic",8)){
          string tip=cropping?" 모퉁이를 끌어 자를 부분을 정하세요 · Enter 자르기 · Esc 취소 "
                             :" 끌어서 이동 · 휠 크기 · Ctrl+휠 투명 · 오른쪽 클릭 메뉴 ";
          SizeF size=e.Graphics.MeasureString(tip,small);
          e.Graphics.FillRectangle(strip,box.X,box.Bottom-size.Height,size.Width,size.Height);
          e.Graphics.DrawString(tip,small,ink,box.X,box.Bottom-size.Height);
        }
      }
      if(note.Length>0){
        using(SolidBrush strip=new SolidBrush(Color.FromArgb(235,Deep)))
        using(SolidBrush ink=new SolidBrush(Color.White))
        using(Font small=new Font("Malgun Gothic",9,FontStyle.Bold)){
          SizeF size=e.Graphics.MeasureString(note,small);
          e.Graphics.FillRectangle(strip,box.X+4,box.Y+4,size.Width+8,size.Height+4);
          e.Graphics.DrawString(note,small,ink,box.X+8,box.Y+6);
        }
      }
    }
    void PaintCrop(Graphics g,Rectangle box){
      Rectangle a=cropBox;
      using(SolidBrush dim=new SolidBrush(Color.FromArgb(140,0,0,0))){
        if(a.Width<1||a.Height<1)g.FillRectangle(dim,box);
        else {
          g.FillRectangle(dim,box.X,box.Y,box.Width,a.Top-box.Y);
          g.FillRectangle(dim,box.X,a.Bottom,box.Width,box.Bottom-a.Bottom);
          g.FillRectangle(dim,box.X,a.Top,a.Left-box.X,a.Height);
          g.FillRectangle(dim,a.Right,a.Top,box.Right-a.Right,a.Height);
        }
      }
      if(a.Width<1||a.Height<1)return;
      using(Pen edge=new Pen(Lime,2))g.DrawRectangle(edge,a);
      // 삼등분 선. 무엇을 남길지 눈으로 잡기 쉬워진다.
      using(Pen guide=new Pen(Color.FromArgb(90,Lime),1))
        for(int step=1;step<=2;step++){
          int fx=a.Left+a.Width*step/3,fy=a.Top+a.Height*step/3;
          g.DrawLine(guide,fx,a.Top,fx,a.Bottom);
          g.DrawLine(guide,a.Left,fy,a.Right,fy);
        }
      using(SolidBrush fill=new SolidBrush(Lime))
      using(Pen mark=new Pen(Deep,1.5f))
        foreach(Rectangle corner in CropCorners()){g.FillRectangle(fill,corner);g.DrawRectangle(mark,corner);}
      float ratio=shown.Width/(float)Math.Max(1,box.Width);
      string label=" "+(int)(a.Width*ratio)+" × "+(int)(a.Height*ratio)+" ";
      using(Font face=new Font("Malgun Gothic",8,FontStyle.Bold))
      using(SolidBrush back=new SolidBrush(Lime))
      using(SolidBrush ink=new SolidBrush(Deep)){
        SizeF size=g.MeasureString(label,face);
        float y=a.Top-size.Height-2<box.Y?a.Bottom+2:a.Top-size.Height-2;
        g.FillRectangle(back,a.Left,y,size.Width,size.Height);
        g.DrawString(label,face,ink,a.Left,y);
      }
    }
    protected override void OnMouseEnter(EventArgs e){hovering=true;Invalidate();base.OnMouseEnter(e);}
    protected override void OnMouseLeave(EventArgs e){hovering=false;hover=-1;rubAt=null;Invalidate();base.OnMouseLeave(e);}
    // 단추 위면 그 단추의 이름을, 지우개면 닿는 크기를 보여 준다. 달라질 때만 다시 그린다.
    protected virtual void Hover(Point place){
      int over=-1;List<KeyValuePair<Rectangle,string>> hits=InkHits();
      for(int i=0;i<hits.Count;i++)if(hits[i].Key.Contains(place))over=i;
      Point? mark=tool==8&&!picking&&Box.Contains(place)?place:(Point?)null;
      if(over==hover&&mark==rubAt)return;
      hover=over;rubAt=mark;Touch();
    }
    protected override void OnMouseDown(MouseEventArgs e){
      if(e.Button!=MouseButtons.Left){base.OnMouseDown(e);return;}
      if(drawing){
        // 그리는 중에도 옮길 수 있어야 한다. Ctrl 을 누른 채 끌면 그린 그대로 따라온다.
        if(!OnScreen&&(Control.ModifierKeys&Keys.Control)!=0){dragging=true;grab=Control.MousePosition;Focus();return;}
        foreach(KeyValuePair<Rectangle,string> hit in InkHits())if(hit.Key.Contains(e.Location)){InkTap(hit.Value);return;}
        DropGrab();
        if(picking){
          // 고른 것의 모퉁이를 잡으면 크기, 안쪽을 잡으면 이동, 빈 곳이면 고르기 해제.
          if(chosen>=0&&chosen<marks.Count){
            Rectangle[] grips=MarkGrips();
            for(int i=0;i<grips.Length;i++)if(grips[i].Contains(e.Location)){
              Remember();stretching=chosen;stretchCorner=i;stretchFrom=MarkBox(marks[chosen]);origin=marks[chosen];
              aside=chosen;Invalidate();return;
            }
            if(ChosenDropGrip().Contains(e.Location)){DropChosen();return;}
          }
          int found=Box.Contains(e.Location)?MarkHit(e.Location):-1;
          if(found<0){
            chosen=-1;Invalidate();
            if(!Box.Contains(e.Location)){dragging=true;grab=Control.MousePosition;}
            return;
          }
          Remember();chosen=found;shifting=found;shiftGrab=e.Location;origin=marks[found];movedText=false;
          aside=found;Invalidate();return;
        }
        if(editing>=0&&DropGrip().Contains(e.Location)){DropEditing();return;}
        // 크기 손잡이를 끌면 글자가 커지고 작아진다.
        if(editing>=0&&SizeGrip().Contains(e.Location)){
          sizingText=editing;sizeGrab=e.Location;sizeStart=marks[editing].Size;return;
        }
        // 도구 줄의 빈 곳과 그림 바깥은 그리는 곳이 아니다. 끌면 핀이 옮겨진다.
        if(!Box.Contains(e.Location)){dragging=true;grab=Control.MousePosition;return;}
        // 이미 쓴 글을 누르면 고쳐 쓰고, 끌면 옮긴다.
        if(tool==4){
          int found=TextHit(e.Location);
          if(found>=0){
            if(editing!=found){
              CloseEditor(true);
              found=TextHit(e.Location);            // 빈 글상자가 지워졌을 수 있다
              if(found>=0)Remember();
            }
            if(found>=0){movingText=found;moveGrab=e.Location;moveFrom=marks[found].From;movedText=false;return;}
          }
        }
        CloseEditor(true);
        InkBegin(e.Location);return;
      }
      if((hovering||cropping)&&!folded&&!through){
        Rectangle[] boxes=ToolRects();
        for(int i=0;i<boxes.Length;i++)if(boxes[i].Contains(e.Location)){
          if(cropping){if(i==0)ApplyCrop();else CancelCrop();}
          else if(i==0)CloseSelf();else if(i==1)BeginDraw();else if(i==2)BeginCrop();else if(i==3)CopyOut();else if(i==4)SaveOut();else Rotate(1);
          return;
        }
      }
      if(cropping){CropGrab(e.Location);return;}
      if(e.Clicks>=2){Fold();return;}
      dragging=true;grab=Control.MousePosition;Focus();
    }
    protected override void OnMouseMove(MouseEventArgs e){
      if(drawing){
        // 손을 뗀 것을 놓쳤으면(Alt+Tab 등) 누르지 않은 채 끌려다니지 않게 여기서 놓는다.
        if((e.Button&MouseButtons.Left)==0&&(dragging||live!=null||rubbing||shifting>=0||stretching>=0||movingText>=0||sizingText>=0))EndGrab(false);
        Hover(e.Location);
        if(dragging)DragTo(Control.MousePosition);
        else if(stretching>=0){
          PointF here=ToImage(e.Location);
          RectangleF box=stretchFrom;
          PointF anchor=new PointF((stretchCorner==0||stretchCorner==2)?box.Right:box.Left,
                                   (stretchCorner==0||stretchCorner==1)?box.Bottom:box.Top);
          RectangleF wanted=new RectangleF(Math.Min(anchor.X,here.X),Math.Min(anchor.Y,here.Y),
                                           Math.Abs(here.X-anchor.X),Math.Abs(here.Y-anchor.Y));
          if(stretching<marks.Count)marks[stretching]=InkShape.Stretch(origin,box,wanted,anchor,Fine);
          Touch();
        }
        else if(shifting>=0){
          // 늘 처음 자리에서 셈한다. 조금 떨린 것은 옮긴 것으로 치지 않는다.
          if(Math.Abs(e.Location.X-shiftGrab.X)>2||Math.Abs(e.Location.Y-shiftGrab.Y)>2)movedText=true;
          if(movedText&&shifting<marks.Count){
            PointF a=ToImage(shiftGrab),b=ToImage(e.Location);
            marks[shifting]=InkShape.Shift(origin,b.X-a.X,b.Y-a.Y);Touch();
          }
        }
        else if(sizingText>=0){
          // 오른쪽·아래로 끌수록 커진다.
          float step=(e.Location.X-sizeGrab.X)+(e.Location.Y-sizeGrab.Y);
          SetTextSize(sizingText,sizeStart+step*0.6f*Fine);
        }
        else if(movingText>=0){
          if(Math.Abs(e.Location.X-moveGrab.X)>2||Math.Abs(e.Location.Y-moveGrab.Y)>2)movedText=true;
          PointF a=ToImage(moveGrab),b=ToImage(e.Location);
          MoveText(movingText,new PointF(moveFrom.X+b.X-a.X,moveFrom.Y+b.Y-a.Y));
        }
        else if(live!=null||rubbing)InkMove(e.Location);
        base.OnMouseMove(e);return;
      }
      if(cropping){if(grabbed>=0)CropMove(e.Location);base.OnMouseMove(e);return;}
      // 확대 중에도 커서가 보이는 자리는 실제 자리와 같다(커서를 축으로 잘라 내기 때문).
      // 그래서 실제 이동량을 그대로 더하면 보이는 대로 끌린다.
      if(dragging)DragTo(Control.MousePosition);
      base.OnMouseMove(e);
    }
    protected override void OnMouseUp(MouseEventArgs e){
      if(drawing){
        if(e.Button==MouseButtons.Left)EndGrab(true);
        base.OnMouseUp(e);return;
      }
      dragging=false;grabbed=-1;base.OnMouseUp(e);}
    protected override void OnMouseWheel(MouseEventArgs e){
      if(cropping||drawing)return;
      if((Control.ModifierKeys&Keys.Control)!=0)SetShade(Opacity+(e.Delta>0?.06:-.06));
      else SetZoom(zoom*(e.Delta>0?1.06f:1/1.06f));
    }
    Keys RealKey(KeyEventArgs e){return e.KeyCode==Keys.ProcessKey&&editing<0?(Keys)Native.ImmGetVirtualKey(Handle):e.KeyCode;}
    protected override void OnKeyDown(KeyEventArgs e){
      // 한글 입력 상태에서는 글쇠가 모두 ProcessKey 로 온다. 원래 글쇠를 물어보지 않으면 단축키가 통째로 듣지 않는다.
      Keys key=RealKey(e);
      if(drawing){
        // 글상자가 열려 있으면 키는 글상자 것이다. KeyPreview 때문에 여기로 먼저 오므로
        // 반드시 그냥 흘려보내야 한다. 그러지 않으면 Enter 가 줄바꿈이 아니라 마침이 된다.
        if(editing>=0){base.OnKeyDown(e);return;}
        // 고른 것이 있으면 Delete 로 지운다.
        if(picking&&chosen>=0&&(key==Keys.Delete||key==Keys.Back)){
          DropChosen();e.Handled=true;e.SuppressKeyPress=true;return;
        }
        // 나가는 길은 모두 '그린 것을 남기고' 나간다. 그래야 그대로 옮길 수 있다.
        // 도구는 단추와 같은 길로 고른다. 예전에는 ↖ 고르기 중에 키를 눌러도 고르기가 풀리지 않았다.
        if(key==Keys.Enter||key==Keys.Escape)EndDraw(true);
        else if(key==Keys.Z){if(Squared)Redo();else Undo();}
        else if(key==Keys.V)InkTap("pick");
        else if(key==Keys.P)InkTap("t0");
        else if(key==Keys.O)InkTap("t1");
        else if(key==Keys.L)InkTap("t2");
        else if(key==Keys.M)InkTap("t3");
        else if(key==Keys.T)InkTap("t4");
        else if(key==Keys.A)InkTap("t5");
        else if(key==Keys.R)InkTap("t6");
        else if(key==Keys.C)InkTap("t7");
        else if(key==Keys.E)InkTap("t8");
        else {base.OnKeyDown(e);return;}
        Invalidate();e.Handled=true;e.SuppressKeyPress=true;return;
      }
      if(cropping){
        if(key==Keys.Enter)ApplyCrop();
        else if(key==Keys.Escape)CancelCrop();
        else {base.OnKeyDown(e);return;}
        e.Handled=true;e.SuppressKeyPress=true;return;
      }
      if(key==Keys.Escape)CloseSelf();
      else if(key==Keys.Space)Fold();
      else if(key==Keys.X)BeginCrop();
      else if(key==Keys.D)BeginDraw();
      else if(key==Keys.D1)Rotate(-1);
      else if(key==Keys.D2)Rotate(1);
      else if(key==Keys.D3){flipped=!flipped;Rebuild();}
      else if(key==Keys.D0)ResetAll();
      else if(key==Keys.C)CopyOut();
      else if(key==Keys.S)SaveOut();
      else if(key==Keys.T)SetThrough(true);
      else {base.OnKeyDown(e);return;}
      e.Handled=true;e.SuppressKeyPress=true;
    }
    void BuildMenu(){
      ContextMenuStrip menu=new ContextMenuStrip();
      // 그리거나 자르는 중에는 열지 않는다. 그때 회전하면 그림만 돌고 표시와 자를 자리는 남아 어긋난다.
      menu.Opening+=delegate(object sender,System.ComponentModel.CancelEventArgs e){if(drawing||cropping)e.Cancel=true;};
      menu.Items.Add("그리기 · 표시하기 (d)",null,delegate{BeginDraw();});
      menu.Items.Add("모퉁이로 잘라내기 (x)",null,delegate{BeginCrop();});
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("복사 (c)",null,delegate{CopyOut();});
      menu.Items.Add("캡처이미지 폴더에 저장 (s)",null,delegate{SaveOut();});
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("왼쪽으로 회전 (1)",null,delegate{Rotate(-1);});
      menu.Items.Add("오른쪽으로 회전 (2)",null,delegate{Rotate(1);});
      menu.Items.Add("좌우 뒤집기 (3)",null,delegate{flipped=!flipped;Rebuild();});
      menu.Items.Add("크기·투명도 원래대로 (0)",null,delegate{ResetAll();});
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("접기·펼치기 (Space)",null,delegate{Fold();});
      menu.Items.Add("클릭 통과 (t)",null,delegate{SetThrough(true);});
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("이 핀 닫기 (Esc)",null,delegate{CloseSelf();});
      menu.Items.Add("모든 핀 닫기",null,delegate{host.ClearPins();});
      ContextMenuStrip=menu;
    }
    // 모퉁이로 잘라내기 ------------------------------------------------------
    void BeginCrop(){
      if(through||folded||drawing)return;
      cropping=true;cropBox=Box;grabbed=-1;Focus();Invalidate();
    }
    void CancelCrop(){cropping=false;grabbed=-1;Invalidate();}
    void CropGrab(Point point){
      grabFrom=point;grabBox=cropBox;
      Rectangle[] corners=CropCorners();
      for(int i=0;i<corners.Length;i++)if(corners[i].Contains(point)){grabbed=i;return;}
      if(cropBox.Contains(point)){grabbed=4;return;}
      // 바깥을 끌면 그 자리에서 새로 잡는다.
      grabbed=5;cropBox=new Rectangle(point,Size.Empty);
    }
    void CropMove(Point point){
      Rectangle limit=Box;
      int x=Math.Min(Math.Max(point.X,limit.Left),limit.Right);
      int y=Math.Min(Math.Max(point.Y,limit.Top),limit.Bottom);
      int l=cropBox.Left,t=cropBox.Top,r=cropBox.Right,b=cropBox.Bottom;
      if(grabbed==0){l=x;t=y;r=grabBox.Right;b=grabBox.Bottom;}
      else if(grabbed==1){l=grabBox.Left;t=y;r=x;b=grabBox.Bottom;}
      else if(grabbed==2){l=grabBox.Left;t=grabBox.Top;r=x;b=y;}
      else if(grabbed==3){l=x;t=grabBox.Top;r=grabBox.Right;b=y;}
      else if(grabbed==4){
        int dx=x-grabFrom.X,dy=y-grabFrom.Y;
        l=grabBox.Left+dx;t=grabBox.Top+dy;
        l=Math.Min(Math.Max(l,limit.Left),limit.Right-grabBox.Width);
        t=Math.Min(Math.Max(t,limit.Top),limit.Bottom-grabBox.Height);
        r=l+grabBox.Width;b=t+grabBox.Height;
      }
      else {l=Math.Min(grabFrom.X,x);t=Math.Min(grabFrom.Y,y);r=Math.Max(grabFrom.X,x);b=Math.Max(grabFrom.Y,y);}
      // 뒤집힌 사각형은 정상 방향으로 되돌린다.
      if(r<l){int swap=l;l=r;r=swap;}
      if(b<t){int swap=t;t=b;b=swap;}
      Rectangle next=Rectangle.FromLTRB(l,t,r,b);
      next.Intersect(limit);
      cropBox=next;Invalidate();
    }
    void ApplyCrop(){
      if(!cropping)return;
      Rectangle limit=Box,a=cropBox;
      a.Intersect(limit);
      if(a.Width<10||a.Height<10){Flash("자를 부분이 너무 작습니다");return;}
      // 화면 상자 좌표를 그림 좌표로 옮긴다. 둘 다 위에서 아래로 가므로 뒤집을 것이 없다.
      float across=shown.Width/(float)Math.Max(1,limit.Width),down=shown.Height/(float)Math.Max(1,limit.Height);
      Rectangle inImage=new Rectangle(
        (int)Math.Round((a.Left-limit.Left)*across),(int)Math.Round((a.Top-limit.Top)*down),
        (int)Math.Round(a.Width*across),(int)Math.Round(a.Height*down));
      inImage.Intersect(new Rectangle(0,0,shown.Width,shown.Height));
      if(inImage.Width<1||inImage.Height<1){Flash("자르지 못했습니다");return;}
      Bitmap piece;
      try{piece=shown.Clone(inImage,shown.PixelFormat);}catch{Flash("자르지 못했습니다");return;}
      // 자른 결과가 새 원본이 된다. 회전은 이미 반영되어 있으므로 되돌린다.
      Bitmap old=source;
      source=piece;turns=0;flipped=false;cropping=false;grabbed=-1;
      DropBaked();Rebuild();
      if(old!=null)old.Dispose();
      host.PlacePins();
      Flash("잘랐습니다 · "+inImage.Width+"×"+inImage.Height);
    }
    public void SetZoom(float wanted){
      Rectangle room=Screen.FromRectangle(Natural).WorkingArea;
      float biggest=Math.Min(6f,Math.Max(1f,Math.Min(room.Width/(float)Math.Max(1,shown.Width),room.Height/(float)Math.Max(1,shown.Height))));
      float smallest=40f/Math.Max(shown.Width,shown.Height);
      zoom=Math.Max(smallest,Math.Min(biggest,wanted));Refit();host.PlacePins();
    }
    void SetShade(double wanted){Opacity=Math.Max(.25,Math.Min(1,wanted));Flash("불투명 "+Math.Round(Opacity*100)+"%");}
    // 클릭 통과 중에는 창이 마우스를 받지 못한다. 앱이 가로챈 휠을 이리로 넘긴다.
    public void NudgeShade(double by){SetShade(Opacity+by);}
    void Rotate(int step){turns=((turns+step)%4+4)%4;Rebuild();host.PlacePins();}
    void Fold(){if(cropping||drawing)return;folded=!folded;Refit();host.PlacePins();}
    void ResetAll(){zoom=1;turns=0;flipped=false;folded=false;cropping=false;Opacity=1;SetThrough(false);Rebuild();host.PlacePins();}
    // 통과를 켜면 이 핀은 더 이상 클릭을 받지 않는다. 되돌리는 길은 트레이 메뉴뿐이다.
    // WinForms 는 Opacity 를 건드릴 때마다 GWL_EXSTYLE 를 이 CreateParams 값으로 통째로
    // 다시 쓴다. SetThrough 가 손으로 켜 둔 WS_EX_TRANSPARENT 는 그 자리에서 지워졌다 —
    // 통과 핀 위에서 휠을 **한 칸** 굴리는 순간(투명도 변경) 클릭 통과가 꺼져 버렸다.
    // 실기기 확인: 굴리기 전 exStyle=0x00010028, 굴린 뒤 0x00090008 (0x20 이 사라짐).
    // 여기에 실어 두면 WinForms 가 다시 써도 통과 비트가 살아남는다.
    protected override CreateParams CreateParams {
      get{CreateParams p=base.CreateParams;if(through)p.ExStyle|=0x20;return p;}
    }
    public void SetThrough(bool wanted){
      // 그리는 중에 밖에서(단축키 · 사이드바) 켜도 그린 것은 남긴다. 예전에는 말없이 버렸다.
      // 그림에 넣지 못해 아직 그리는 중이면 켜지 않는다. 켜면 그린 것을 살릴 단추를 누를 수 없다.
      if(wanted){EndDraw(true);if(drawing)return;cropping=false;}
      through=wanted;
      IntPtr style=Native.GetWindowLongPtr(Handle,-20);
      long value=style.ToInt64();
      if(wanted)value|=0x20;else value&=~0x20L;
      Native.SetWindowLongPtr(Handle,-20,new IntPtr(value));
      if(wanted)Flash("클릭 통과 켜짐 · 휠로 투명도 · 트레이에서 해제");
      Invalidate();
      host.PublishState();
    }
    void CopyOut(){try{Clipboard.SetImage(shown);Flash("클립보드에 복사");}catch{Flash("복사하지 못했습니다");}}
    void SaveOut(){string name=Presenter.SavePin(shown);Flash(name==null?"저장하지 못했습니다":Presenter.ShotsName+" · "+name);}
    void CloseSelf(){host.Forget(this);Close();}
    protected override void OnFormClosed(FormClosedEventArgs e){
      DropTiles();DropBaked();DropSheet();
      if(shown!=null)shown.Dispose();
      if(source!=null)source.Dispose();
      if(noteTimer!=null)noteTimer.Dispose();
      base.OnFormClosed(e);
    }
  }
  // 화면에 판서하기 (사용자 요청, 2026-12-24) ------------------------------------
  // 화면만 한 투명한 핀이다. 그리기 · 고르기 · 글자 · 지우개 · 되돌리기는 핀의 것을 그대로 쓰고(PinForm),
  // 바탕(투명 · 칠판) · 사라지는 펜 · 마우스 쓰기 · 도구 상자만 여기에 있다. 숫자와 글은 맥(Board · BoxKit)과 같다.
  // 확대의 자리 셈. 맥(Loupe)과 숫자가 같다. 붙든 자리(held)는 ‘그 점의 그림이 제자리에 있는’ 점이다.
  static class Loupe {
    public const float Most=4;
    // 상자의 단추는 반 배씩 오르내린다.
    public static float Step(float level,bool up){
      return Math.Max(1f,Math.Min(Most,((float)(up?Math.Floor(level*2+.01)+1:Math.Ceiling(level*2-.01)-1))/2));
    }
    // 확대한 화면에 보이는 네모가 시작하는 곳
    public static float Corner(float held,float level){return held*(1-1/level);}
    // mouse 밑의 그림이 그대로 mouse 밑에 있도록 배율을 바꿀 때 새로 붙들 자리
    public static float Hold(float held,float mouse,float from,float to,float room){
      if(to<=1)return mouse;
      return Math.Max(0,Math.Min(room*(1-1/to),Corner(held,from)+mouse/from-mouse/to))/(1-1/to);
    }
  }
  static class BoardKit {
    public static readonly string[] Grounds={"화면 위에 쓰기","흰 칠판","모눈 칠판","초록 칠판"};
    // 화면 전체에 쓰므로 핀보다 굵고 크게 잡는다.
    public static readonly float[][] Hefts={new float[]{3,24},new float[]{6,40},new float[]{12,64}};
    // 단추를 늘어놓는 차례. 자리는 Mark.Kind 와 같다.
    public static readonly int[] Order={0,9,11,2,5,1,6,4,10,7,13,3,12,8};
    static readonly string[] Hints={
      "펜 (P) · Shift 를 누르고 그으면 반듯한 선","원 (O) · Shift 를 누르면 동그란 원","선 (L) · Shift 를 누르면 45도마다",
      "모자이크 (M) · 가릴 곳을 끌어 덮습니다","글자 (T) · 쓸 자리를 누릅니다 · Esc 마침","화살표 (A) · 가리킬 곳으로 끕니다",
      "사각형 (R) · Shift 를 누르면 정사각형","클릭 표시 (C) · 누른 자리에 손가락","지우개 (E) · 문지른 표시를 통째로 지웁니다",
      "형광펜 (H) · 글이 비쳐 보입니다","중요 표시 (S) · 누른 자리에 별표","밑줄 (U) · 늘 반듯하게 그어집니다","사라지는 펜 (F) · 잠깐 보였다 저절로 없어집니다",
      "번호 클릭 (N) · 누를 때마다 1, 2, 3 … 이 붙습니다"};
    // 접었을 때: 필통 30 x 72, 판서 중이면 그 밑에서 연필(22 x 84)이 나와 모두 138.
    public const float Wide=84,Thin=30,Pouch=72,Whole=138,Edge=8;
    public const int Navy=0x27304A,Night=0x1F2740,Sun=0xFFCD3C,Milk=0xF6F3EA;
    public const int Green=0x173B36,Cloth=0x235A4F,Seam=0x35796B,Lime=0xDFF39C,Leaf=0xEAF7E2,Moss=0x2B5A50,Ink=0x16342B;
    // 끝이 아래로 선 연필(22 x 84). 빛깔과 꼭짓점: 지우개 · 쇠붙이 · 쇠붙이 줄 둘 · 깎인 나무 · 몸통 세 면 · 심. 맥(BoxKit)과 숫자가 같다.
    public static readonly int[] PencilInk={0xF28B9B,0xC9CED8,0x8F97A6,0x8F97A6,0xF3D3A4,0xFFD75E,0xFFC42E,0xE9A51F,0x27304A};
    public static readonly float[][] Pencil={
      new float[]{2,12,2,7,3.5f,4,7,2,15,2,18.5f,4,20,7,20,12},
      new float[]{2,11.5f,20,11.5f,20,18,2,18},
      new float[]{2,13.4f,20,13.4f,20,14.4f,2,14.4f},
      new float[]{2,15.6f,20,15.6f,20,16.6f,2,16.6f},
      new float[]{2,59,20,59,13.2f,76.5f,8.8f,76.5f},
      new float[]{2,18,7.5f,18,7.5f,59,4.75f,62.5f,2,59},
      new float[]{7.5f,18,14.5f,18,14.5f,59,11,63.5f,7.5f,59},
      new float[]{14.5f,18,20,18,20,59,17.25f,62.5f,14.5f,59},
      new float[]{8.8f,76.5f,13.2f,76.5f,11,82.5f}};
    public static readonly float[] Rim={2,12,2,7,3.5f,4,7,2,15,2,18.5f,4,20,7,20,59,13.2f,76.5f,11,82.5f,8.8f,76.5f,2,59};
    public static Color Tint(int rgb,int alpha=255){return Color.FromArgb(alpha,rgb>>16&255,rgb>>8&255,rgb&255);}
    static PointF[] Spots(float[] all){PointF[] made=new PointF[all.Length/2];for(int i=0;i<made.Length;i++)made[i]=new PointF(all[i*2],all[i*2+1]);return made;}
    // 마우스를 쓰는 동안의 몸통 세 면. 색이 빠진 연필은 ‘내려놓은 펜’ 이고, 누르면 다시 쓴다.
    public static readonly int[] Faded={0xF4F6FA,0xE1E6EE,0xC6CEDA};
    public static void PaintPencil(Graphics g,bool idle=false){
      using(SolidBrush under=new SolidBrush(Tint(idle?Faded[1]:0xFFC42E)))g.FillPolygon(under,Spots(Rim));      // 면 사이로 뒤가 비치지 않게 먼저 통째로 칠한다
      for(int i=0;i<Pencil.Length;i++)using(SolidBrush fill=new SolidBrush(Tint(idle&&i>4&&i<8?Faded[i-5]:PencilInk[i])))g.FillPolygon(fill,Spots(Pencil[i]));
      using(Pen edge=new Pen(Tint(Navy,178),1f)){edge.LineJoin=LineJoin.Round;g.DrawPolygon(edge,Spots(Rim));}
    }
    // 필통(30 x 72). 오른쪽이 화면 끝에 닿는다.
    public static readonly float[] Purse={30,2,12,2,7.6f,2.6f,4.5f,4.5f,2.6f,7.6f,2,12,2,62,2.5f,65.5f,4,68,6.5f,69.5f,10,70,30,70};
    public static readonly float[] Flap={12,3,16,3,16,69,10,69,6.8f,68.4f,4.8f,67,3.4f,65,3,62,3,12,3.6f,8.2f,5.3f,5.3f,8.2f,3.6f};
    public static void PaintStar(Graphics g,float x,float y,float r){
      float k=r*.7071f;
      using(Pen pen=new Pen(Tint(Lime),2f)){
        pen.StartCap=pen.EndCap=LineCap.Round;
        foreach(PointF d in new PointF[]{new PointF(r,0),new PointF(k,k),new PointF(0,r),new PointF(-k,k)})g.DrawLine(pen,x-d.X,y-d.Y,x+d.X,y+d.Y);
      }
    }
    public static void PaintPurse(Graphics g){
      using(SolidBrush cloth=new SolidBrush(Tint(Cloth)))g.FillPolygon(cloth,Spots(Purse));
      using(SolidBrush seam=new SolidBrush(Tint(Seam)))g.FillPolygon(seam,Spots(Flap));
      using(Pen edge=new Pen(Tint(Navy),1.6f)){edge.LineJoin=LineJoin.Round;g.DrawPolygon(edge,Spots(Purse));}
      using(Pen zip=new Pen(Tint(Lime),2.4f)){zip.DashPattern=new float[]{2/2.4f,2/2.4f};g.DrawLine(zip,8.5f,9f,8.5f,56f);}      // 끊는 길이는 굵기의 배수로 적는다
      using(GraphicsPath pull=BoxForm.Round(new RectangleF(6.3f,55,4.4f,9),2,2))using(SolidBrush milk=new SolidBrush(Tint(Milk)))using(Pen edge=new Pen(Tint(Navy),.7f)){g.FillPath(milk,pull);g.DrawPath(edge,pull);}
      PaintStar(g,21.5f,36,5.5f);
    }
    // 접은 그림은 오른쪽 끝에 선 모양 하나뿐이다. 다른 끝에서는 뒤집거나 눕혀 그린다. 차례는 m11 m12 m21 m22 dx dy.
    public static float[] Turn(BoxEdge edge){
      return edge==BoxEdge.Right?new float[]{1,0,0,1,0,0}:edge==BoxEdge.Left?new float[]{-1,0,0,1,Thin,0}:edge==BoxEdge.Top?new float[]{0,-1,1,0,0,Thin}:new float[]{0,1,1,0,0,0};
    }
    public static bool Flat(BoxEdge edge){return edge==BoxEdge.Top||edge==BoxEdge.Bottom;}
    // 맨 위의 넓은 단추 둘. 화살표 그림 하나로는 ‘마우스 쓰기’ 를 찾지 못했다(사용자 보고, 2026-12-25). 글로 적어 둔다.
    public static readonly string[] Wides={"mouse","wipe"};
    // 판서 칸 머리와 접힌 연필에 적는 글. 누르면 할 일이 아니라 지금 상태를 적는다(사용자 요청, 2026-12-26).
    public static string Mode(bool writing){return writing?"판서":"마우스";}
    public static string Label(string act,bool writing){return act=="mouse"?(writing?"마우스":"다시 쓰기"):(writing?"지우고 마우스":"새로 쓰기");}
    public static readonly string[] Zooms={"smaller","actual","larger"};
    public const string Slate="확대는 화면 위에 쓸 때만 됩니다";
    public static readonly string[] Acts={"undo","redo","ground","save","fix","close"};
    public const string Prefix="다있쌤-판서-";
    // 사라지는 펜: 손을 떼고 1.2초 그대로 있다가 0.6초에 걸쳐 옅어진다.
    public const double Hold=1.2,Fade=0.6;
    public static float Light(double age){return age<=Hold?1:(float)Math.Max(0,1-(age-Hold)/Fade);}
    public static string Key(Keys key){
      if(key==Keys.H)return "t9";
      if(key==Keys.U)return "t11";
      if(key==Keys.S)return "t10";
      if(key==Keys.F)return "t12";
      if(key==Keys.N)return "t13";
      if(key==Keys.B)return "ground";
      if(key==Keys.Y)return "redo";
      return key>=Keys.D1&&key<=Keys.D6?"c"+(key-Keys.D1):"";
    }
    // 다있쌤 쪽 단추. 판서 쪽과 이름이 겹치므로 앞에 @ 를 붙여 싣는다. 하는 일은 Presenter.SuiteTap 에 모여 있다.
    public static readonly string[] Suite={"start","stop","focus","board","snip","clip","through","pins","area"};      // 앱이 혼자 하는 것만 둔다. 크롬이 있어야 하는 것(스크롤 캡처 · 설정 · 잠그기)은 뺐다(사용자 요청, 2026-12-26)
    // 옮기기: 화살표 넷은 십자로, 한가운데는 다른 모니터. 남는 모서리에 고정.
    public static readonly string[] Pad={"top","left","next","right","bottom","fix"};
    public static readonly int[][] PadAt={new int[]{1,0},new int[]{0,1},new int[]{1,1},new int[]{2,1},new int[]{1,2},new int[]{2,0}};
    // 자리 계산은 창을 모르며 맥(BoxKit)과 숫자가 같다. y 는 위에서 아래로 잰다. room 은 쓸 수 있는 화면, pen 은 판서 중인지, many 는 모니터가 두 대 이상인지.
    // 옆 끝에서는 세로로 선 칸(폭 84), 위아래 끝에서는 가로로 누운 칸(높이 84). 한 줄로 다 놓이지 않는 낮은 · 좁은 화면에서는 두 칸을 나란히 둔다.
    public static BoxSheet Sheet(BoxEdge edge,SizeF room,bool pen,bool many){
      BoxSheet made=new BoxSheet();bool flat=Flat(edge);
      float far=(flat?room.Width:room.Height)-Edge*2,first=flat?167:123,second=flat?278:122,small=flat?26:20,big=flat?40:34,a=flat?5:6,b=flat?11:14;
      bool twin=pen&&far<first+second+(a+b)*small;
      Func<float,float,float> fit=(held,count)=>Math.Max(flat?20f:15f,Math.Min(big,(float)Math.Floor((far-held)/count)));
      float one=!pen?Math.Max(small,fit(first,a)):twin?fit(second,b):fit(first+second,a+b),greenLong=first+a*one,navyLong=second+b*one,longer=Math.Max(greenLong,navyLong);
      Action<float,float,float,float,string> add=(x,y,w,h,act)=>made.Cells.Add(new KeyValuePair<RectangleF,string>(new RectangleF(x,y,w,h),act));
      Action<IList<string>,float,float> pairs=(all,x,y)=>{
        for(int i=0;i<all.Count;i++)if(i%2==0&&i==all.Count-1){if(flat)add(x+i/2*one+1,y+5,one-2,74,all[i]);else add(x+6,y+i/2*one+1,72,one-2,all[i]);}      // 짝이 없으면 두 칸을 다 쓴다
          else if(flat)add(x+i/2*one+1,y+(i%2==0?5:43),one-2,36,all[i]);else add(x+(i%2==0?6:43),y+i/2*one+1,35,one-2,all[i]);
      };
      Action<float,float> rule=(x,y)=>made.Lines.Add(flat?new RectangleF(x+4,y+12,1,60):new RectangleF(x+12,y+4,60,1));
      Action<float,float,float,float> pads=(x,y,w,h)=>{for(int i=0;i<Pad.Length;i++)if(many||Pad[i]!="next")add(x+PadAt[i][0]*(w+1.5f),y+PadAt[i][1]*(h+1.5f),w,h,"@"+Pad[i]);};
      List<string> suite=new List<string>();foreach(string name in Suite)suite.Add("@"+name);
      List<string> tools=new List<string>{"pick"};foreach(int kind in Order)tools.Add("t"+kind);tools.Add("clear");
      if(flat){
        made.Green=new RectangleF(0,0,greenLong,Wide);made.Head=new RectangleF(0,0,76,Wide);made.Title=new RectangleF(0,2,76,44);
        add(5,49,66,29,"@home");
        pairs(suite,80,0);rule(80+5*one-1,0);pads(87+5*one,5,23.5f,23.5f);
        if(!pen){made.Size=new SizeF(greenLong,Wide);return made;}
        float left=twin?0:greenLong,down=twin?Wide:0;
        made.Navy=new RectangleF(left,down,twin?longer:navyLong,Wide);made.Band=new RectangleF(left,down,24,Wide);
        float at=left+28;
        for(int i=0;i<2;i++)add(at,down+(i==0?5:43),84,36,Wides[i]);
        at+=88;
        add(at,down+43,26,36,"smaller");add(at,down+5,54,36,"actual");add(at+28,down+43,26,36,"larger");
        at+=56;rule(at,down);at+=9;
        pairs(tools,at,down);at+=8*one;rule(at,down);at+=9;
        for(int i=0;i<7;i++)add(at+i%4*18.5f,down+i/4*20+7,16,16,"c"+i);
        for(int i=0;i<3;i++)add(at+i*24.5f,down+53,21,22,"h"+i);
        at+=74;rule(at,down);at+=9;
        pairs(Acts,at,down);
        made.Size=new SizeF(twin?longer:greenLong+navyLong,twin?Wide*2:Wide);
        if(twin)made.Green.Width=made.Size.Width;
        return made;
      }
      made.Green=new RectangleF(0,0,Wide,greenLong);made.Head=made.Title=new RectangleF(0,0,Wide,36);
      pairs(suite,0,40);rule(0,40+5*one-1);pads(6,47+5*one,23,21.5f);
      add(6,118+5*one,72,one-2,"@home");
      if(!pen){made.Size=new SizeF(Wide,greenLong);return made;}
      float x0=twin?Wide:0,y0=twin?0:greenLong;
      made.Navy=new RectangleF(x0,y0,Wide,twin?longer:navyLong);made.Band=new RectangleF(x0,y0,Wide,24);
      float go=y0+28;
      foreach(string act in Wides){add(x0+6,go+1,72,one-2,act);go+=one;}
      // 화면 확대: 작게 · 지금 배율(누르면 원래 크기) · 크게
      for(int i=0;i<3;i++)add(x0+new float[]{6,28,56}[i],go+1,new float[]{21,27,22}[i],one-2,Zooms[i]);
      go+=one;rule(x0,go);go+=9;
      pairs(tools,x0,go);go+=8*one;rule(x0,go);go+=9;
      for(int i=0;i<7;i++)add(x0+7+i%4*18.5f,go+i/4*20+2,16,16,"c"+i);
      go+=40;
      for(int i=0;i<3;i++)add(x0+7+i*24.5f,go+1,21,20,"h"+i);
      go+=22;rule(x0,go);go+=9;
      pairs(Acts,x0,go);
      made.Size=new SizeF(twin?Wide*2:Wide,twin?longer:greenLong+navyLong);
      if(twin)made.Green.Height=made.Size.Height;
      return made;
    }
    // 끝을 따라 놓이는 자리(위 또는 왼쪽에서). 접은 자리는 그대로 두고, 펼친 것(along)이 화면을 넘치면 그동안만 민다. 접은 자리는 늘 펼친 것 안에 든다.
    public static float SpotAt(float room,float spot,float along=0){
      float at=(float)Math.Round(Edge+Math.Max(0,room-Whole-Edge*2)*Math.Max(0,Math.Min(1,spot)),MidpointRounding.AwayFromZero);
      return along<=0?at:Math.Max(Edge,Math.Min(at,room-Edge-along));
    }
    static string Fixed(bool pinned){return pinned?"고정됨 · 누르면 마우스가 떠날 때 숨습니다":"숨김 켜짐 · 누르면 늘 펼쳐 둡니다";}
    // 다있쌤 단추의 설명. on 은 지금 켜져 있는지, writing 은 판서가 떠 있는지(마우스를 쓰는 동안에도).
    public static string Say(string name,bool on,bool writing,bool pinned){
      switch(name){
        case "start": return on?"발표 중 · 확대와 포인터 원":"발표 시작 · 확대와 포인터 원";
        case "stop": return "발표 종료";
        case "focus": return on?"집중 모드 끄기":"집중 모드 켜기 · 둘레를 어둡게";
        case "board": return on?"판서 끝내기 · 쓴 것은 다시 켜서 되돌리기로 살립니다":writing?"다시 쓰기":"화면에 판서하기";
        case "snip": return "화면 조각 잘라 붙이기";
        case "clip": return "클립보드 붙이기";
        case "through": return on?"핀 클릭 통과 끄기":"핀 클릭 통과 켜기";
        case "pins": return "핀 모두 닫기";
        case "area": return "선택 영역 캡처";
        case "home": return writing?"판서를 끝내고 크롬 사이드바로 돌아가기":"통합앱을 닫고 크롬 사이드바로 돌아가기";
        case "fix": return Fixed(pinned);
        case "next": return writing?"다른 모니터로 · 쓴 것은 그 화면에 두고 가고, 돌아오면 다시 보입니다":"다른 모니터로";
        case "top": return "화면 위쪽 끝으로";
        case "bottom": return "화면 아래쪽 끝으로";
        case "left": return "화면 왼쪽 끝으로";
        case "right": return "화면 오른쪽 끝으로";
      }
      return "";
    }
    public static string Hint(string act,bool pinned,bool writing,int ground,string combo,string fresh=""){
      int i=InkKit.Number(act);string quick=fresh.Length==0?"":" ("+fresh+")";
      if(i>=0&&act[0]=='t')return i<Hints.Length?Hints[i]:"";
      if(i>=0&&act[0]=='c')return i==InkKit.CustomIndex?"다른 색 고르기":"색 ("+(i+1)+") · 형광펜은 색을 따로 기억합니다";
      if(i>=0)return "굵기 · 글자와 표시의 크기";
      if(act=="pick")return "고르기 (V) · 끌어 옮기고 모퉁이로 크기 · Delete 지우기";
      if(act=="undo")return "되돌리기 (Z)";
      if(act=="redo")return "다시 하기 (Y)";
      if(act=="clear")return writing?"모두 지우고 새로 쓰기"+quick+" · 되돌리기로 살릴 수 있습니다":"모두 지우기 · 되돌리기로 살릴 수 있습니다";
      if(act=="ground")return "바탕 바꾸기 (B) · 지금: "+Grounds[ground];
      if(act=="mouse")return writing?"마우스 쓰기 (스페이스바 · "+combo+") · 판서와 확대를 둔 채 화면을 넘기거나 프로그램을 바꿉니다":"이어서 쓰기 ("+combo+") · 화면 끝의 연필을 눌러도 됩니다";
      if(act=="wipe")return writing?"모두 지우고 마우스 쓰기"+(fresh.Length==0?" · 다시 쓸 때는 화면 끝의 연필을 누릅니다":" · 지우고 바로 새로 쓰려면 "+fresh):"모두 지우고 새로 쓰기"+quick+" · 되돌리기로 살릴 수 있습니다";
      if(writing&&ground>0&&Array.IndexOf(Zooms,act)>=0)return Slate;
      if(act=="smaller")return "작게 · Ctrl + Alt + 휠로도 됩니다";
      if(act=="actual")return "원래 크기로";
      if(act=="larger")return "크게 · Ctrl + Alt + 휠로도 됩니다 · 쓰기 시작할 때까지 화면이 마우스를 따라갑니다";
      if(act=="save")return "화면째 저장하고 복사 · 바탕화면 ‘캡처이미지’";
      if(act=="fix")return Fixed(pinned);
      return writing?"판서 끝내기 (Esc) · 쓴 것은 다시 켜서 되돌리기로 살립니다":"판서 끝내기 · 마우스를 쓰는 동안 Esc 는 쓰던 프로그램이 받습니다";
    }
    // 24칸짜리 그림. 앞의 1 은 채우는 것, 0 은 긋는 것. 글꼴에 없는 모양만 여기에 있다.
    public static float[][] Art(string act){
      if(act=="t2")return new float[][]{new float[]{0, 5,19,19,5}};
      if(act=="t9")return new float[][]{new float[]{1, 6,14,14,4,20,9,12,18},new float[]{1, 6,14,12,18,8,19,5,17},new float[]{0, 4,21.5f,20,21.5f}};
      if(act=="t11")return new float[][]{new float[]{0, 7,3,7,10,9,14,12,15,15,14,17,10,17,3},new float[]{0, 5,20,19,20}};
      if(act=="t12")return new float[][]{new float[]{0, 3,18,6,11,9,14},new float[]{0, 12.5f,11,15,8},new float[]{0, 19,5.5f,19.2f,5.3f}};
      if(act=="ground")return new float[][]{new float[]{0, 3,4,21,4,21,16,3,16,3,4},new float[]{0, 8,21,12,16,16,21}};
      if(act=="mouse")return new float[][]{new float[]{1, 6,2,6,19,10,15.5f,12.6f,21.5f,15.4f,20.3f,12.8f,14.4f,18,14.2f}};
      if(act=="save")return new float[][]{new float[]{0, 12,3,12,14},new float[]{0, 8,10,12,14,16,10},new float[]{0, 4,15,4,20,20,20,20,15}};
      if(act=="fix"||act=="@fix")return new float[][]{new float[]{1, 8.5f,3,15.5f,3,14.5f,10,17.5f,13.5f,6.5f,13.5f,9.5f,10},new float[]{0, 12,14,12,21}};
      // 다있쌤 단추
      if(act=="@start")return new float[][]{new float[]{0, 7,4,20,12,7,20,7,4}};
      if(act=="@stop")return new float[][]{new float[]{0, 6,6,18,6,18,18,6,18,6,6}};
      if(act=="@focus")return new float[][]{Ring(0,12,12,6),Ring(1,12,12,1.6f),new float[]{0, 12,2.5f,12,6},new float[]{0, 12,18,12,21.5f},new float[]{0, 2.5f,12,6,12},new float[]{0, 18,12,21.5f,12}};
      if(act=="@board")return new float[][]{new float[]{0, 4,20,5,15.6f,15.8f,4.8f,19.2f,8.2f,8.4f,19,4,20},new float[]{0, 13.4f,7.2f,16.8f,10.6f}};
      if(act=="@snip")return new float[][]{new float[]{0, 8.5f,3,15.5f,3,14.5f,10,17.5f,13.5f,6.5f,13.5f,9.5f,10,8.5f,3},new float[]{0, 12,14,12,21},new float[]{0, 20,15.5f,20,21.5f},new float[]{0, 17,18.5f,23,18.5f}};      // ‘핀 모두 닫기’ 와 같은 핀에 더하기
      if(act=="@clip")return new float[][]{new float[]{0, 9,5,6,5,6,21,18,21,18,5,15,5},new float[]{0, 9,3,15,3,15,7,9,7,9,3}};
      if(act=="@through")return new float[][]{new float[]{0, 8,3,8,17,11.4f,13.9f,13.8f,19.4f,16.2f,18.4f,13.8f,12.9f,18.4f,12.6f,8,3},new float[]{0, 3,3.5f,20.5f,21}};
      if(act=="@pins")return new float[][]{new float[]{0, 8.5f,3,15.5f,3,14.5f,10,17.5f,13.5f,6.5f,13.5f,9.5f,10,8.5f,3},new float[]{0, 12,14,12,21},new float[]{0, 3,3.5f,20.5f,21}};
      if(act=="@area")return new float[][]{new float[]{0, 4,8,4,4,8,4},new float[]{0, 16,4,20,4,20,8},new float[]{0, 20,16,20,20,16,20},new float[]{0, 8,20,4,20,4,16},new float[]{0, 11,4,13,4},new float[]{0, 11,20,13,20},new float[]{0, 4,11,4,13},new float[]{0, 20,11,20,13}};
      if(act=="@top")return new float[][]{new float[]{0, 12,20,12,4},new float[]{0, 6,10,12,4,18,10}};
      if(act=="@bottom")return new float[][]{new float[]{0, 12,4,12,20},new float[]{0, 6,14,12,20,18,14}};
      if(act=="@left")return new float[][]{new float[]{0, 20,12,4,12},new float[]{0, 10,6,4,12,10,18}};
      if(act=="@right")return new float[][]{new float[]{0, 4,12,20,12},new float[]{0, 14,6,20,12,14,18}};
      if(act=="@next")return new float[][]{new float[]{0, 2,4,13,4,13,12,2,12,2,4},new float[]{0, 17,8,22,8,22,16,11,16},new float[]{0, 14,13,11,16,14,19}};
      return null;
    }
    static float[] Ring(int fill,float x,float y,float r){
      float[] made=new float[51];made[0]=fill;
      for(int i=0;i<25;i++){made[1+i*2]=x+r*(float)Math.Cos(i*Math.PI/12);made[2+i*2]=y+r*(float)Math.Sin(i*Math.PI/12);}
      return made;
    }
  }
  partial class PinForm {
    // 투명한 창은 층 창(UpdateLayeredWindow)으로 만든다. TransparencyKey 는 형광펜처럼 비치는 색과 부드러운 가장자리를 못 그린다.
    // 층 창은 OnPaint 를 쓰지 않는다. 그림판 두 장을 두고, 이미 쓴 것(leaf)에서 바뀐 자리만 옮겨 와(face) 그 위에 긋는 중인 것을 얹는다.
    // 알파가 0 인 자리는 클릭이 뒤로 지나가므로, 쓰는 동안에는 눈에 보이지 않는 알파 1 을 깔아 둔다.
    public sealed class BoardForm:PinForm {
      public readonly Rectangle Stage;public readonly float Ratio;
      // 막대는 앱의 것이다. 지금 쓰는 판서만 그것을 건드린다.
      public BoxForm Kit {get{return host.Board==this?host.Bar:null;}}
      int ground=0;bool writing=true,queued=false,broken=false,saving=false,gone=false;
      bool hushed=false;   // 화면을 찍는 동안. 펜 끝 점 · 고른 테두리 · 알림처럼 자료가 아닌 것은 그리지 않는다
      Glass face,leaf;Rectangle wet=Rectangle.Empty,loose=Rectangle.Empty;Point? tip;
      List<Mark> drawn=new List<Mark>();int look=-1;
      sealed class Ghost {public Mark Mark;public long Born;public Rectangle Area;}
      readonly List<Ghost> ghosts=new List<Ghost>();System.Windows.Forms.Timer ghostTimer;
      // 화면 위에 쓴 것과 칠판에 쓴 것은 따로 둔다. 지금 보이지 않는 쪽이 여기에 있다.
      Mark[] otherMarks=new Mark[0];List<Mark[]> otherPast=new List<Mark[]>(),otherFuture=new List<Mark[]>();
      readonly float[][] hefts;
      // 층 창에는 자식 글상자가 보이지 않는다. 작은 창을 따로 띄워 그 안에 둔다.
      LodgeForm lodging;Rectangle editorAt=Rectangle.Empty;Color backdrop=Color.White;
      IntPtr before=IntPtr.Zero;                 // 글쇠를 돌려줄 창
      public string At="";                      // 어느 모니터의 것인가(Screen.DeviceName)
      public BoardForm(Rectangle stage,float scale,Presenter owner):base(new Bitmap(stage.Width,stage.Height,System.Drawing.Imaging.PixelFormat.Format1bppIndexed),owner){
        Stage=stage;Ratio=scale;Bounds=stage;Natural=stage;Cursor=Cursors.Cross;
        hefts=new float[3][];for(int i=0;i<3;i++)hefts[i]=new float[]{BoardKit.Hefts[i][0]*scale,BoardKit.Hefts[i][1]*scale};
      }
      public bool Writing {get{return writing;}}
      public string Combo {get{return host.BoardKey;}}
      public string Fresh {get{return host.FreshKey;}}
      // 칠판이 화면을 가리고 있다. 마우스를 쓰는 동안에는 칠판이 비켜 있으므로 뒤의 화면을 확대할 수 있다.
      public bool Slated {get{return writing&&ground>0;}}
      // 도구 상자가 물어보는 것: 지금 모습 한 줄, 켜져 있는 단추, 흐리게 보일 단추
      public string Face(){return tool+"|"+picking+"|"+inkIndex+"|"+heftIndex+"|"+(past.Count>0)+"|"+(future.Count>0)+"|"+ground+"|"+writing+"|"+InkKit.Custom.ToArgb()+"|"+Level;}
      // 상자의 배율 글. 칠판에서는 확대하지 않는다.
      public string Level {get{return (Slated?1f:host.LevelOf(Stage)).ToString("0.0",CultureInfo.InvariantCulture)+"×";}}
      public bool IsOn(string act){
        int n=InkKit.Number(act);
        if(n>=0)return act[0]=='c'?inkIndex==n:act[0]=='h'?heftIndex==n:writing&&!picking&&tool==n;
        return act=="pick"?writing&&picking:act=="ground"&&ground>0;
      }
      public bool IsDim(string act){return act=="undo"&&past.Count==0||act=="redo"&&future.Count==0||(act=="smaller"||act=="actual"||act=="larger")&&Slated||act=="smaller"&&host.LevelOf(Stage)<=1.001f||act=="larger"&&host.LevelOf(Stage)>=Loupe.Most;}
      public int Ground {get{return ground;}}
      Rectangle All {get{return new Rectangle(0,0,Stage.Width,Stage.Height);}}
      protected override bool OnScreen {get{return true;}}
      protected override float[][] Hefts {get{return hefts;}}
      // 확대한 화면에서 지금 보이는 곳. 표시는 늘 원래 크기의 화면 좌표로 담고, 그릴 때와 누를 때만 이 네모로 옮긴다.
      // 그리기 · 고르기 · 지우개 · 글상자가 모두 Box 를 거치므로 함께 맞는다.
      float sight=1;Point sightAt=Point.Empty;bool turned=false;
      public float Sight {get{return sight;}}
      protected override Rectangle Box {get{
        if(ground>0||sight<=1.001f)return All;
        return new Rectangle(-(int)Math.Round(sightAt.X*sight),-(int)Math.Round(sightAt.Y*sight),(int)Math.Round(Stage.Width*sight),(int)Math.Round(Stage.Height*sight));
      }}
      public void Look(float level,Point corner){
        if(level<=1.001f){level=1;corner=Point.Empty;}
        if(sight==level&&sightAt==corner)return;
        if(editor!=null)CloseEditor(true);
        sight=level;sightAt=corner;
        if(marks.Count+ghosts.Count==0&&live==null){if(Kit!=null)Kit.Stir();return;}      // 쓴 것이 없으면 다시 그릴 것도 없다
        turned=true;
        foreach(Ghost ghost in ghosts)ghost.Area=Around(ghost.Mark);
        Repaint();
      }
      Rectangle inked=Rectangle.Empty;           // 종이에 그려 둔 것들이 차지하는 자리
      // 획을 긋거나 무엇을 끌고 있는 중. 그 사이에는 배율을 바꾸지 않는다.
      public bool Busy {get{return leaving||live!=null||rubbing||shifting>=0||stretching>=0||movingText>=0||sizingText>=0;}}
      public void Settled(){if(editor!=null)CloseEditor(true);}
      // WS_EX_LAYERED|WS_EX_TOOLWINDOW, 마우스를 쓰는 동안에는 WS_EX_TRANSPARENT|WS_EX_NOACTIVATE 도.
      protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x00080080|(writing?0:0x08000020);return p;}}
      protected override void WndProc(ref Message m){
        if(m.Msg==0x02E0)return;                 // WM_DPICHANGED: 크기는 우리가 정한다
        if(m.Msg==0x0112&&(m.WParam.ToInt64()&0xFFF0)==0xF100)return;   // SC_KEYMENU: Ctrl+Alt+휠 뒤에 Alt 를 떼도 메뉴로 들어가 글쇠를 먹지 않게 한다
        // 전자칠판 · 펜 태블릿: 꾹 누르면 오른쪽 클릭이 되는 것과 휙 긋기 동작을 끈다. 켜 두면 획의 첫머리가 늦게 나온다.
        if(m.Msg==0x02CC){m.Result=new IntPtr(0x00010019);return;}   // WM_TABLET_QUERYSYSTEMGESTURESTATUS
        base.WndProc(ref m);
      }
      public void Say(string text){Flash(text);}
      public void Begin(){
        if(before==IntPtr.Zero)before=Native.GetForegroundWindow();
        Render();if(gone||broken)return;         // 첫 그림도 그리지 못하면 창을 띄우지 않는다
        Show();if(writing){Activate();Focus();}
        host.ShowBar(At,0);
      }
      // 글상자가 사는 작은 창. 확대 렌즈에서 빼고 겹침 순서를 맞출 때 쓴다.
      public Form LodgeWindow {get{return lodging;}}
      // ── 그리기
      protected override void Repaint(){Add(Rectangle.Union(loose,Loose()));if(Kit!=null)Kit.Stir();}
      protected override void Wet(RectangleF area){Add(ToView(area));}
      Rectangle ToView(RectangleF r){
        Rectangle box=Box;float sx=box.Width/(float)Stage.Width,sy=box.Height/(float)Stage.Height;
        return Rectangle.FromLTRB((int)Math.Floor(box.X+r.Left*sx),(int)Math.Floor(box.Y+r.Top*sy),(int)Math.Ceiling(box.X+r.Right*sx),(int)Math.Ceiling(box.Y+r.Bottom*sy));
      }
      static Rectangle Join(Rectangle a,Rectangle b){return a.Width<=0||a.Height<=0?b:b.Width<=0||b.Height<=0?a:Rectangle.Union(a,b);}
      void Add(Rectangle area){
        if(gone)return;
        if(area.Width>0&&area.Height>0)area.Inflate(4,4);
        wet=Join(wet,area);
        if(queued||!IsHandleCreated)return;
        queued=true;BeginInvoke((Action)Render);
      }
      Rectangle TipBox(Point? at){int r=(int)(26*Ratio);return at.HasValue?new Rectangle(at.Value.X-r,at.Value.Y-r,r*2,r*2):Rectangle.Empty;}
      Rectangle NoteBox {get{int w=Math.Min(Stage.Width,(int)(900*Ratio));return new Rectangle((Stage.Width-w)/2,(int)(50*Ratio),w,(int)(48*Ratio));}}
      // 종이(leaf)에 없는 것들이 차지하는 자리
      Rectangle Loose(){
        Rectangle all=TipBox(tip);
        if(aside>=0&&aside<marks.Count)all=Join(all,Around(marks[aside]));
        if(live!=null)all=Join(all,Around(live));
        if(chosen>=0&&chosen<marks.Count){Rectangle f=ChosenFrame();f.Inflate(18,18);all=Join(all,f);}
        if(editor!=null){all=Join(all,SizeGrip());all=Join(all,DropGrip());}
        if(note.Length>0)all=Join(all,NoteBox);
        foreach(Ghost ghost in ghosts)all=Join(all,ghost.Area);
        return all;
      }
      Rectangle Around(Mark mark){Rectangle r=ToView(MarkBox(mark));r.Inflate(3,3);return r;}
      void Render(){
        queued=false;
        if(gone||broken||(leaving&&!saving))return;
        try{
          if(face==null){face=new Glass(Stage.Width,Stage.Height);leaf=new Glass(Stage.Width,Stage.Height);}
          // 종이에 이미 그려 둔 것과 견주어, 뒤에 더한 것뿐이면 그것만 얹고 아니면 처음부터 다시 그린다.
          // 표시는 고칠 때마다 새로 만들므로(Copy) 같은 물건이면 모습도 같다. 도구나 색만 바꿨을 때는 아무것도 다시 그리지 않는다.
          List<Mark> now=new List<Mark>(marks.Count);bool hide=!writing&&ground>0;
          for(int i=0;i<marks.Count;i++)if(i!=aside&&i!=editing&&!hide)now.Add(marks[i]);
          int same=0,wanted=ground*2+(writing?1:0);while(same<now.Count&&same<drawn.Count&&ReferenceEquals(now[same],drawn[same]))same++;
          if(wanted!=look||same<drawn.Count||turned){
            // 보는 곳만 옮겼으면 글씨가 있던 자리와 옮겨 간 자리만 바뀐다. 화면 전체를 창에 다시 싣지 않는다.
            bool only=wanted==look&&same==drawn.Count&&same==now.Count;Rectangle was=inked;
            turned=false;inked=Rectangle.Empty;foreach(Mark mark in now)inked=Join(inked,Rectangle.Intersect(Around(mark),All));
            using(Graphics g=Graphics.FromImage(leaf.Face)){PaintGround(g,hide);foreach(Mark mark in now)PaintMark(g,Box,mark);}
            wet=only?Join(wet,Join(was,inked)):All;
          }else if(same<now.Count)using(Graphics g=Graphics.FromImage(leaf.Face))for(int i=same;i<now.Count;i++){PaintMark(g,Box,now[i]);wet=Join(wet,Around(now[i]));inked=Join(inked,Rectangle.Intersect(Around(now[i]),All));}
          drawn=now;look=wanted;
          Rectangle area=Rectangle.Intersect(wet,All);wet=Rectangle.Empty;loose=Loose();
          if(area.Width<=0||area.Height<=0)return;
          face.From(leaf,area);
          using(Graphics g=Graphics.FromImage(face.Face)){
            g.SetClip(area);g.SmoothingMode=SmoothingMode.AntiAlias;
            if(!hide){
              PaintLoose(g,Box);
              long ticks=Environment.TickCount64;
              foreach(Ghost ghost in ghosts){
                Mark pale=ghost.Mark.Copy();pale.Ink=Color.FromArgb((int)(255*BoardKit.Light((ticks-ghost.Born)/1000.0)),pale.Ink);PaintMark(g,Box,pale);
              }
            }
            if(writing&&!hushed){PaintHandles(g);if(tip.HasValue)PaintTip(g,tip.Value);if(note.Length>0)PaintNote(g);}
          }
          face.Push(Handle,Stage.Location,area);
        }catch(Exception e){
          // 그리지 못하는 판서 창이 화면을 덮고 클릭을 막으면 컴퓨터를 쓸 수 없다. 스스로 거둔다.
          broken=true;host.BoardBroke(e.Message);
        }
      }
      void PaintGround(Graphics g,bool hide){
        if(ground==0||hide){g.Clear(Color.FromArgb(writing?1:0,0,0,0));return;}
        g.Clear(ground==3?Color.FromArgb(33,84,66):Color.White);
        if(ground!=2)return;
        float step=40*Ratio;
        using(SolidBrush line=new SolidBrush(Color.FromArgb(199,219,230))){
          for(float x=0;x<Stage.Width;x+=step)g.FillRectangle(line,(float)Math.Round(x),0f,1f,(float)Stage.Height);
          for(float y=0;y<Stage.Height;y+=step)g.FillRectangle(line,0f,(float)Math.Round(y),(float)Stage.Width,1f);
        }
      }
      // 지우개가 닿는 크기나 펜의 굵기 · 색을 마우스 자리에 보여 준다.
      void PaintTip(Graphics g,Point at){
        if(tool==8){
          Rectangle ring=new Rectangle(at.X-InkKit.Rub,at.Y-InkKit.Rub,InkKit.Rub*2,InkKit.Rub*2);
          using(SolidBrush wash=new SolidBrush(Color.FromArgb(140,255,255,255)))g.FillEllipse(wash,ring);
          using(Pen edge=new Pen(Deep,1.5f))g.DrawEllipse(edge,ring);
          return;
        }
        if(tool==4)return;
        float heft=hefts[Math.Min(heftIndex,2)][0],r=Math.Max(3,(tool==9?InkShape.MarkerWidth(heft):heft)/2);
        RectangleF dot=new RectangleF(at.X-r,at.Y-r,r*2,r*2);
        using(SolidBrush fill=new SolidBrush(Color.FromArgb(tool==9?128:230,InkKit.Inks[inkIndex])))g.FillEllipse(fill,dot);
        using(Pen edge=new Pen(ground==3?Color.FromArgb(153,255,255,255):Color.FromArgb(153,26,26,26),1f))g.DrawEllipse(edge,dot);
      }
      void PaintNote(Graphics g){
        using(Font big=new Font("Malgun Gothic",15*Ratio,FontStyle.Bold,GraphicsUnit.Pixel))
        using(StringFormat middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap})
        using(SolidBrush back=new SolidBrush(Color.FromArgb(237,Deep)))using(SolidBrush ink=new SolidBrush(Color.White)){
          RectangleF room=NoteBox;float wide=Math.Min(room.Width-4,g.MeasureString(note,big).Width+32*Ratio),tall=36*Ratio;
          RectangleF pill=new RectangleF(room.X+(room.Width-wide)/2,room.Y+(room.Height-tall)/2,wide,tall);
          using(GraphicsPath round=BoxForm.Round(pill,tall/2,tall/2))g.FillPath(back,round);
          g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;g.DrawString(note,big,ink,pill,middle);
        }
      }
      protected override void OnPaint(PaintEventArgs e){}
      protected override void OnPaintBackground(PaintEventArgs e){}
      // ── 마우스 · 글쇠
      protected override void OnMouseEnter(EventArgs e){}
      protected override void OnMouseLeave(EventArgs e){Add(TipBox(tip));tip=null;}
      protected override void Hover(Point place){
        Point? next=picking||editor!=null?(Point?)null:place;
        if(next==tip)return;
        Add(TipBox(tip));Add(TipBox(next));tip=next;
      }
      protected override void OnMouseDown(MouseEventArgs e){if(!writing)return;if(Kit!=null)Kit.Tuck();host.Grip(new Point(e.X+Stage.X,e.Y+Stage.Y));base.OnMouseDown(e);}
      // 발표와 같은 단축키(Ctrl + Alt + 휠). 발표를 켰으면 훅이 먼저 집어 가므로 두 번 바뀌지 않는다. 그냥 휠은 쓰다가 스치기 쉬워 듣지 않는다.
      protected override void OnMouseWheel(MouseEventArgs e){
        if((Control.ModifierKeys&(Keys.Control|Keys.Alt))==(Keys.Control|Keys.Alt))host.BoardWheel(e.Delta);
      }
      // Esc 를 누르는 순간 화면에서 걷고, 뗄 때 진짜로 끝내며 글쇠를 돌려준다. 뗄 때까지 보이면 늦게 꺼지는 것 같고(사용자 보고, 2026-12-26),
      // 누르는 순간 글쇠까지 돌려주면 꾹 누른 Esc 가 쓰던 프로그램에 들어가 전체 화면이나 슬라이드 쇼가 끝난다.
      bool leaving=false;System.Windows.Forms.Timer leaveTimer;
      public bool Leaving {get{return leaving;}}
      void StepOut(){
        leaving=true;armed=Keys.None;PassClicks(true);
        // 창을 숨기면 글쇠가 곧바로 넘어가므로 화면 밖으로 치운다. 화면째 저장하는 중이면 쓴 것이 그림에 담기게 그대로 둔다.
        if(!saving){Location=new Point(-32000,-32000);if(Kit!=null)Kit.Follow();host.BoardLeaving();}      // 연필과 판서 칸이 들어간다. 필통은 남는다
        // 뗐다는 신호를 못 받아도(그사이 다른 프로그램이 앞으로 나왔을 때) 보이지 않는 채로 남지 않는다.
        leaveTimer=new System.Windows.Forms.Timer{Interval=50};
        leaveTimer.Tick+=delegate{if((Native.GetAsyncKeyState(0x1B)&0x8000)==0)host.CloseBoard();};leaveTimer.Start();
      }
      // 마우스로 가는 글쇠(스페이스바 · Enter)는 누를 때가 아니라 뗄 때 듣는다. 누르는 순간 글쇠가 쓰던 프로그램으로
      // 돌아가면, 꾹 누른 글쇠가 거기에 이어서 들어간다(동영상이 멈추고 페이지가 넘어간다).
      Keys armed=Keys.None;bool again=false;
      // 30번 비트: 앞서부터 눌려 있던 글쇠다. 글상자를 닫은 Esc 를 계속 누르고 있어도 판서까지 끝나지 않게, 되풀이해 오는 것은 듣지 않는다.
      protected override bool ProcessCmdKey(ref Message m,Keys keys){again=(m.LParam.ToInt64()&0x40000000)!=0;return base.ProcessCmdKey(ref m,keys);}
      protected override void OnKeyUp(KeyEventArgs e){
        if(leaving){e.Handled=true;if(e.KeyCode==Keys.Escape||e.KeyCode==Keys.ProcessKey)BeginInvoke((Action)host.CloseBoard);return;}
        Keys key=armed;armed=Keys.None;
        if(key==Keys.None||(e.KeyCode!=key&&e.KeyCode!=Keys.ProcessKey)){base.OnKeyUp(e);return;}
        e.Handled=true;
        if(writing&&!Busy&&editor==null)Tap("mouse");
      }
      protected override void OnKeyDown(KeyEventArgs e){
        if(leaving){e.Handled=true;e.SuppressKeyPress=true;return;}
        Keys key=RealKey(e);
        if(editing<0&&(key==Keys.Escape||key==Keys.Enter||key==Keys.Space&&!e.Alt&&!e.Control&&!e.Shift)){
          if(!again){armed=Busy||key==Keys.Escape?Keys.None:key;if(key==Keys.Escape&&writing&&!Busy)StepOut();}
          e.Handled=true;e.SuppressKeyPress=true;return;
        }
        if(editing<0&&!e.Alt&&(!e.Control||key==Keys.Y)){
          string act=BoardKit.Key(key);
          if(act!=""){Tap(act);e.Handled=true;e.SuppressKeyPress=true;return;}
        }
        base.OnKeyDown(e);
      }
      // ── 글상자
      protected override Rectangle EditorBounds {
        get{return editorAt;}
        set{
          editorAt=value;editor.Bounds=new Rectangle(Point.Empty,value.Size);
          if(lodging!=null)lodging.Bounds=new Rectangle(value.X+Stage.X,value.Y+Stage.Y,value.Width,value.Height);
        }
      }
      protected override void Lodge(RichTextBox box){
        lodging=new LodgeForm();lodging.Owner=this;lodging.Controls.Add(box);lodging.Activated+=delegate{Resettle();};
        lodging.Bounds=new Rectangle(editorAt.X+Stage.X,editorAt.Y+Stage.Y,editorAt.Width,editorAt.Height);
        lodging.Show();lodging.Activate();box.Focus();tip=null;
      }
      protected override void Unlodge(RichTextBox box){
        LodgeForm old=lodging;lodging=null;
        if(old!=null)old.Controls.Remove(box);
        box.Dispose();
        if(old!=null){old.Close();old.Dispose();}
        if(writing&&!gone)Activate();
      }
      // 글상자 바탕은 그 자리 화면의 평균색으로 깐다. 글상자가 뜬 뒤에는 자기 자신이 찍히므로 처음 것을 쓴다.
      protected override Color BackdropAt(Rectangle where_){
        if(ground>0)return ground==3?Color.FromArgb(33,84,66):Color.White;
        if(lodging!=null)return backdrop;
        // 렌즈는 캡처에 담기지 않으므로 원래 크기의 화면에서 그 자리를 찾는다.
        Rectangle box=Box;float k=Stage.Width/(float)Math.Max(1,box.Width);
        Rectangle cut=Rectangle.Intersect(Rectangle.Round(new RectangleF((where_.X-box.X)*k,(where_.Y-box.Y)*k,where_.Width*k,where_.Height*k)),All);backdrop=Color.FromArgb(245,247,240);
        if(cut.Width<1||cut.Height<1)return backdrop;
        try{
          using(Bitmap seen=Presenter.Grab(new Rectangle(cut.X+Stage.X,cut.Y+Stage.Y,cut.Width,cut.Height),IntPtr.Zero)){
            long r=0,g=0,b=0,n=0;int stepX=Math.Max(1,seen.Width/12),stepY=Math.Max(1,seen.Height/12);
            for(int y=0;y<seen.Height;y+=stepY)for(int x=0;x<seen.Width;x+=stepX){Color c=seen.GetPixel(x,y);r+=c.R;g+=c.G;b+=c.B;n++;}
            if(n>0)backdrop=Color.FromArgb((int)(r/n),(int)(g/n),(int)(b/n));
          }
        }catch{}
        return backdrop;
      }
      // 모자이크. 그 자리 화면을(판서는 빼고) 찍어 잘게 부순다. 칠판이거나 찍지 못하면 불투명한 무늬로 가린다(Mark.Shut).
      protected override Bitmap MosaicTile(RectangleF area){
        Rectangle cut=Rectangle.Intersect(Rectangle.Round(area),All);
        if(ground>0||cut.Width<4||cut.Height<4)return null;
        try{using(Bitmap piece=Presenter.Grab(new Rectangle(cut.X+Stage.X,cut.Y+Stage.Y,cut.Width,cut.Height),Handle))return Crumble(piece);}
        catch{return null;}
      }
      // ── 사라지는 펜. 되돌리기에도 저장에도 남지 않는다.
      protected override void Haunt(Mark mark){
        ghosts.Add(new Ghost{Mark=mark,Born=Environment.TickCount64,Area=Around(mark)});Repaint();
        if(ghostTimer!=null)return;
        ghostTimer=new System.Windows.Forms.Timer{Interval=33};
        ghostTimer.Tick+=delegate{
          long now=Environment.TickCount64;
          for(int i=ghosts.Count-1;i>=0;i--){
            double age=(now-ghosts[i].Born)/1000.0;
            if(age>BoardKit.Hold)Add(ghosts[i].Area);
            if(age>=BoardKit.Hold+BoardKit.Fade)ghosts.RemoveAt(i);
          }
          if(ghosts.Count==0)StopGhosts();
        };
        ghostTimer.Start();
      }
      void StopGhosts(){ghosts.Clear();if(ghostTimer!=null){ghostTimer.Stop();ghostTimer.Dispose();ghostTimer=null;}}
      // ── 마우스 쓰기 · 바탕 · 단추
      void PassClicks(bool wanted){
        long style=Native.GetWindowLongPtr(Handle,-20).ToInt64();
        if(wanted)style|=0x08000020L;else style&=~0x08000020L;
        Native.SetWindowLongPtr(Handle,-20,new IntPtr(style));
      }
      void GiveBack(){
        if(before!=IntPtr.Zero&&Native.GetForegroundWindow()==Handle)Native.SetForegroundWindow(before);
      }
      // 펜을 내려놓고 마우스를 쓴다. 쓴 것은 화면에 남는다. 칠판은 뒤가 보이지 않으므로 통째로 비켜 준다(투명해진다).
      protected override void Rest(){
        if(!writing)return;
        DropGrab();CloseEditor(true);
        Add(Rectangle.Union(loose,Loose()));
        writing=false;chosen=-1;tip=null;armed=Keys.None;
        PassClicks(true);GiveBack();Repaint();if(Kit!=null)Kit.Tuck();host.BoardRested();
      }
      public void Write(){
        if(writing)return;
        IntPtr front=Native.GetForegroundWindow();if(front!=Handle)before=front;
        writing=true;armed=Keys.None;PassClicks(false);
        Activate();Focus();Repaint();host.BoardChanged();
      }
      // 조각 내기처럼 다른 창이 글쇠를 가져갔다 끝났을 때 되찾는다.
      public void Shy(bool hide){
        hushed=hide;Repaint();
        if(hide){if(editor!=null)CloseEditor(true);Render();}
        else if(writing){Activate();Focus();}
      }
      void SetGround(int next){
        DropGrab();CloseEditor(true);chosen=-1;StopGhosts();
        if((ground==0)!=(next==0)){
          Mark[] nowMarks=marks.ToArray();List<Mark[]> nowPast=new List<Mark[]>(past),nowFuture=new List<Mark[]>(future);
          marks.Clear();marks.AddRange(otherMarks);past.Clear();past.AddRange(otherPast);future.Clear();future.AddRange(otherFuture);spare.Clear();
          otherMarks=nowMarks;otherPast=nowPast;otherFuture=nowFuture;
        }
        ground=next;turned=true;Write();Flash(BoardKit.Grounds[next]);
      }
      public void Tap(string act){
        // 칠판을 치워 둔 채 되돌리거나 지우면 무엇이 바뀌는지 보이지 않는다. 먼저 도로 꺼낸다.
        bool away=!writing&&ground>0;
        if(act=="undo"){if(away)Write();Undo();}
        else if(act=="redo"){if(away)Write();Redo();}
        else if(act=="clear"){if(away)Write();StopGhosts();InkTap("cancel");}
        else if(act=="ground")SetGround((ground+1)%BoardKit.Grounds.Length);
        else if(act=="mouse"){if(writing)Rest();else Write();}
        else if(act=="wipe"){bool going=writing;StopGhosts();InkTap("cancel");if(going){note="";Rest();}else Write();}
        else if(Array.IndexOf(BoardKit.Zooms,act)>=0){if(act=="actual")host.BoardZoom(1,false);else host.BoardZoom(Loupe.Step(host.LevelOf(Stage),act=="larger"),true);}
        else if(act=="save")Save();
        else if(act=="fix"){if(Kit!=null)Kit.SetPinned(!Kit.Pinned);}
        else if(act=="close"){BeginInvoke((Action)host.CloseBoard);return;}   // 상자는 자기 단추를 처리하는 중이다. 다 끝난 뒤에 닫는다
        else {Write();InkTap(act);}
        Repaint();
      }
      // 판서까지 담긴 화면을 그대로 저장하고 복사한다. 도구 상자와 포인터 원은 빼고 찍는다.
      void Save(){
        if(saving)return;
        // 확대 렌즈는 캡처에 담기지 않는다. 찍는 동안만 렌즈를 걷고 판서도 원래 크기로 돌려놓은 뒤, 찍은 그림에서 보이던 곳을 키운다.
        float level=Slated?1:sight;Point corner=sightAt;
        DropGrab();CloseEditor(true);chosen=-1;note="";tip=null;hushed=true;
        if(level>1.001f)Look(1,Point.Empty);
        Repaint();Render();
        saving=true;if(host.Bar!=null)host.Bar.Veil(2,true);host.Shoot(true);
        // 숨긴 것이 화면에서 실제로 사라진 뒤에 찍는다.
        System.Windows.Forms.Timer later=new System.Windows.Forms.Timer{Interval=160};
        later.Tick+=delegate{
          later.Stop();later.Dispose();
          Bitmap shot=null;bool copied=false;string name=null;
          try{if(!gone)shot=Presenter.Grab(Stage,IntPtr.Zero);if(shot!=null&&level>1.001f)shot=Enlarge(shot,level,corner);}catch{if(shot!=null)shot.Dispose();shot=null;}
          saving=false;hushed=false;host.Shoot(false);if(host.Bar!=null)host.Bar.Veil(2,false);      // 그사이 판서를 끝냈어도 막대는 돌아와야 한다
          if(gone)return;
          Repaint();
          if(shot==null){host.Tell("화면을 읽지 못했습니다");return;}
          try{Clipboard.SetImage(shot);copied=true;}catch{}
          name=Presenter.SavePin(shot,BoardKit.Prefix);shot.Dispose();
          host.Tell(name!=null?"판서한 화면을 ‘"+Presenter.ShotsName+"’ 폴더에 저장했습니다"+(copied?" · 복사도 했습니다":""):copied?"폴더에 저장하지 못해 복사만 했습니다":"저장하지 못했습니다");
        };
        later.Start();
      }
      static Bitmap Enlarge(Bitmap whole,float level,Point corner){
        using(whole){
          Bitmap made=new Bitmap(whole.Width,whole.Height);
          using(Graphics g=Graphics.FromImage(made)){
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(whole,new RectangleF(-corner.X*level,-corner.Y*level,whole.Width*level,whole.Height*level));
          }
          return made;
        }
      }
      // 끝낼 때. 쓴 것은 버리지 않고 되돌리기에 넣어 돌려준다 — 다시 켜서 ↶ 를 누르면 살아난다.
      static List<Mark[]> Folded(Mark[] now,List<Mark[]> old){
        List<Mark[]> made=new List<Mark[]>(old);if(now.Length>0)made.Add(now);
        if(made.Count>100)made.RemoveRange(0,made.Count-100);
        return made;
      }
      // 판서 한 벌. 모니터마다 따로 간직한다. 모자이크 조각은 되돌리기에 남은 표시가 계속 쓴다. 치우지 않고 함께 넘긴다.
      public sealed class Kept {
        public string At="";public Size Size;public int Ground=0;
        public Mark[] Marks=new Mark[0],OtherMarks=new Mark[0];
        public List<Mark[]> Past=new List<Mark[]>(),Future=new List<Mark[]>(),OtherPast=new List<Mark[]>(),OtherFuture=new List<Mark[]>();
        public List<Bitmap> Tiles=new List<Bitmap>();
        // 되돌리기로 접은 것. 쓴 것이 마지막 걸음이 되어 ↶ 한 번에 나온다.
        public List<Mark[]> Screen {get{return Ground==0?Folded(Marks,Past):Folded(OtherMarks,OtherPast);}}
        public List<Mark[]> Slate {get{return Ground==0?Folded(OtherMarks,OtherPast):Folded(Marks,Past);}}
      }
      // 두고 온 것을 되돌리기로만 넣는다(다시 켤 때). 되돌리기는 100걸음까지다.
      public void Take(Kept kept){
        past.AddRange(kept.Screen);if(past.Count>100)past.RemoveRange(0,past.Count-100);
        otherPast.AddRange(kept.Slate);if(otherPast.Count>100)otherPast.RemoveRange(0,otherPast.Count-100);
        tiles.AddRange(kept.Tiles);
      }
      // 두고 온 그대로 다시 펼친다(옮겨 온 모니터로 돌아왔을 때). 그 사이 해상도가 바뀌었으면 자리가 어긋나므로 되돌리기로만 넣는다.
      public void Restore(Kept kept){
        if(kept.Size!=Stage.Size){Take(kept);return;}
        ground=kept.Ground;marks.AddRange(kept.Marks);past.AddRange(kept.Past);future.AddRange(kept.Future);
        otherMarks=kept.OtherMarks;otherPast=kept.OtherPast;otherFuture=kept.OtherFuture;tiles.AddRange(kept.Tiles);
      }
      // 옮겨 온 판서에서 도구 · 색 · 굵기와 쓰던 중인지, 글쇠를 돌려줄 창을 이어받는다. 창을 띄우기 전에 부른다.
      public void Follow(BoardForm old,bool going){
        tool=old.tool;picking=old.picking;inkIndex=old.inkIndex;spareInk=old.spareInk;heftIndex=old.heftIndex;writing=going;
        IntPtr front=Native.GetForegroundWindow();before=front==old.Handle?old.before:front;
      }
      public Kept Finish(){
        Kept kept=new Kept();
        if(gone)return kept;
        try{DropGrab();CloseEditor(true);}catch{}
        kept.At=At;kept.Size=Stage.Size;kept.Ground=ground;kept.Marks=marks.ToArray();kept.Past.AddRange(past);kept.Future.AddRange(future);
        kept.OtherMarks=otherMarks;kept.OtherPast=otherPast;kept.OtherFuture=otherFuture;
        kept.Tiles.AddRange(tiles);tiles.Clear();
        GiveBack();gone=true;StopGhosts();if(leaveTimer!=null){leaveTimer.Stop();leaveTimer.Dispose();leaveTimer=null;}
        Close();
        if(face!=null)face.Dispose();if(leaf!=null)leaf.Dispose();face=leaf=null;
        return kept;
      }
      protected override bool ShowWithoutActivation {get{return !writing;}}
      // Alt+F4 로 닫아도 같은 길로 끝낸다.
      protected override void OnFormClosing(FormClosingEventArgs e){
        if(!gone&&e.CloseReason!=CloseReason.WindowsShutDown){e.Cancel=true;BeginInvoke((Action)host.CloseBoard);return;}
        base.OnFormClosing(e);
      }
    }
  }
  // 판서 글상자가 사는 작은 창
  sealed class LodgeForm:Form {
    public LodgeForm(){FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;}
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x80;return p;}}
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
  }
  // 통합앱이 붙는 모니터의 끝. 이름은 단추(@top …) · 저장하는 글과 같다.
  enum BoxEdge {Right,Left,Top,Bottom}
  // 펼친 모습 한 벌. 초록 칸(다있쌤)과, 판서 중이면 남색 칸(판서).
  sealed class BoxSheet {
    public readonly List<KeyValuePair<RectangleF,string>> Cells=new List<KeyValuePair<RectangleF,string>>();public readonly List<RectangleF> Lines=new List<RectangleF>();
    public SizeF Size;public RectangleF Green,Head,Title,Navy,Band;
  }
  // 다있쌤판서통합앱(사용자 요청, 2026-12-26). 화면 끝에 붙는 필통 하나다. 판서를 켜면 그 밑에서 연필이 나오고, 올리면 다있쌤 단추와 판서 도구가 함께 펼쳐진다.
  // 앱의 것이라 판서를 끝내도 남는다. 뒤가 비치는 층 창이고, 늘 우리 창들 맨 위에 있으며, 눌러도 글쇠를 가져오지 않는다. 길이는 96dpi 로 적고 그릴 때 배율을 곱한다.
  sealed class BoxForm:Form {
    static readonly Color Sun=BoardKit.Tint(BoardKit.Sun),Night=BoardKit.Tint(BoardKit.Night),Milk=BoardKit.Tint(BoardKit.Milk);
    readonly Presenter host;Rectangle room;float s=1;
    Glass glass;bool open=false,pinned=false,done=false;BoxEdge edge=BoxEdge.Right;BoxSheet sheet=new BoxSheet();
    float spot=.06f;
    // 판서가 없을 때 붙어 있을 모니터(Screen.DeviceName). 판서 중에는 판서하는 모니터를 따라간다.
    public string Home="";
    // 켜거나 옮긴 뒤에는 펼친 채로 보여 준다. 한 번 들렀다 떠나거나 쓰기 시작하면 숨는다.
    bool greeting=true;
    // 마우스가 스쳐 펼쳐진 때. 펼치려고 누른 것이 그 자리에 온 단추를 누르지 않게 잠깐 듣지 않는다.
    long openedAt=0;public const int Settle=300;
    int hover=-1,veils=0;bool dragging=false,moved=false;int dragFrom=0;float dragTop=0;string seen="",pressed=null;
    System.Windows.Forms.Timer leaving,greeted;
    public TipForm Tip;
    public BoxForm(Presenter owner){
      host=owner;
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
      Load();
      leaving=new System.Windows.Forms.Timer{Interval=260};
      leaving.Tick+=delegate{leaving.Stop();if(!greeting)Fold();};
      greeted=new System.Windows.Forms.Timer();
      greeted.Tick+=delegate{greeted.Stop();if(greeting){greeting=false;Fold();}};
    }
    public bool Pinned {get{return pinned;}}
    public bool Open {get{return open;}}
    public BoxEdge Side {get{return edge;}}
    public BoxSheet Plan {get{return sheet;}}
    bool Flat {get{return BoardKit.Flat(edge);}}
    // Esc 로 걷는 중인 판서는 이미 끝난 것으로 그린다.
    public PinForm.BoardForm Board {get{PinForm.BoardForm now=host.Board;return now==null||now.Leaving?null:now;}}
    public Screen Stage {
      get{
        Screen[] all=Screen.AllScreens;PinForm.BoardForm now=host.Board;
        foreach(Screen one in all)if(now!=null?one.Bounds==now.Stage:one.DeviceName==Home)return one;
        return all[0];                          // 붙어 있던 모니터가 빠졌다. 다시 꽂으면 돌아간다
      }
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    // WS_EX_LAYERED|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW — 글쇠는 판서 창이나 쓰던 프로그램이 계속 받아야 한다. 막대를 눌러도 가져오지 않는다.
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x08080080;return p;}}
    protected override void WndProc(ref Message m){
      if(m.Msg==0x0021){m.Result=new IntPtr(3);return;}      // WM_MOUSEACTIVATE → MA_NOACTIVATE
      if(m.Msg==0x02E0)return;                                // WM_DPICHANGED
      base.WndProc(ref m);
    }
    static string SpotFile {get{return Path.Combine(Presenter.Box,"board-box.txt");}}
    new void Load(){
      try{
        string[] parts=File.ReadAllText(SpotFile).Split(',');float at;BoxEdge side;
        if(parts.Length<2||!float.TryParse(parts[1],NumberStyles.Float,CultureInfo.InvariantCulture,out at))return;
        pinned=parts[0]=="1";spot=Math.Max(0,Math.Min(1,at));
        if(parts.Length>2&&Enum.TryParse(parts[2],true,out side)&&Enum.IsDefined(typeof(BoxEdge),side))edge=side;
      }catch{}
    }
    void Save(){try{File.WriteAllText(SpotFile,(pinned?"1":"0")+","+spot.ToString(CultureInfo.InvariantCulture)+","+edge.ToString().ToLowerInvariant());}catch{}}
    public void Place(){
      if(done)return;
      Screen stage=Stage;if(host.Board!=null)Home=stage.DeviceName;
      s=Presenter.ScaleOf(new Point(stage.Bounds.X+stage.Bounds.Width/2,stage.Bounds.Y+stage.Bounds.Height/2));room=stage.WorkingArea;
      bool flat=Flat,pen=Board!=null;SizeF size;
      if(open){sheet=BoardKit.Sheet(edge,new SizeF(room.Width/s,room.Height/s),pen,Screen.AllScreens.Length>1);size=sheet.Size;}
      else {float along=pen?BoardKit.Whole:BoardKit.Pouch;size=flat?new SizeF(along,BoardKit.Thin):new SizeF(BoardKit.Thin,along);}
      int w=(int)Math.Ceiling(size.Width*s),h=(int)Math.Ceiling(size.Height*s);
      int at=(int)Math.Round(BoardKit.SpotAt((flat?room.Width:room.Height)/s,spot,!open?0:flat?size.Width:size.Height)*s);
      Bounds=new Rectangle(flat?room.Left+at:edge==BoxEdge.Right?room.Right-w:room.Left,!flat?room.Top+at:edge==BoxEdge.Top?room.Top:room.Bottom-h,w,h);
      hover=-1;pressed=null;seen="";Stir();
    }
    // 모습이 달라졌을 때만 다시 그린다. 획을 긋는 동안에도 불리므로 가벼워야 한다.
    public void Stir(){
      if(done)return;
      PinForm.BoardForm board=Board;
      string now=(board==null?"":board.Face())+"|"+host.SuiteFace()+"|"+hover+"|"+open+"|"+pinned+"|"+edge+"|"+Width+"x"+Height;
      if(now==seen)return;
      seen=now;
      try{
        if(glass==null||glass.Wide!=Width||glass.Tall!=Height){if(glass!=null)glass.Dispose();glass=null;glass=new Glass(Width,Height);}
        using(Graphics g=Graphics.FromImage(glass.Face)){
          g.Clear(Color.FromArgb(0,0,0,0));g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
          if(open)PaintOpen(g,board);else PaintShut(g,board);
        }
        glass.Push(Handle,Bounds.Location,Rectangle.Empty);
      }catch{seen="";}
    }
    void SetOpen(bool wanted){if(open==wanted)return;open=wanted;Say(null,RectangleF.Empty,false);Place();}
    // 마우스가 막대 위에 없으면 접는다.
    void Fold(){if(!done&&!pinned&&!dragging&&!Bounds.Contains(Cursor.Position))SetOpen(false);}
    // 판서가 켜지거나 꺼졌다. 연필과 판서 칸이 나오거나 들어간다.
    public void Follow(){
      if(done)return;
      Say(null,RectangleF.Empty,false);
      if(Board==null&&open&&!pinned&&!greeting&&!Bounds.Contains(Cursor.Position))open=false;
      Place();
    }
    // 새로 나타났거나 자리를 옮겼다. 펼친 채로 보여 주고, 마우스가 오지 않으면 seconds 뒤에 접는다(0 이면 쓰기 시작할 때까지).
    public void Greet(double seconds){
      if(done)return;
      greeted.Stop();greeting=true;Say(null,RectangleF.Empty,false);open=true;Place();
      if(veils==0&&!Visible)Show();
      if(seconds>0){greeted.Interval=(int)(seconds*1000);greeted.Start();}
    }
    // 화면을 찍는 동안 비켜 있는다. 조각 내기(1)와 화면째 저장(2)이 겹쳐도 둘 다 끝나야 나온다.
    public void Veil(int why,bool on){
      if(on)veils|=why;else veils&=~why;
      if(done)return;
      if(veils!=0){Say(null,RectangleF.Empty,false);Hide();}else if(!Visible)Show();
    }
    public void SetPinned(bool wanted){pinned=wanted;Save();if(wanted)SetOpen(true);Stir();}
    public void SetEdge(BoxEdge wanted){if(edge==wanted)return;edge=wanted;Save();Greet(4);}
    // 접은 그림에서 연필 쪽인지(막대 안의 자리)
    bool OnPencil(Point at){return Board!=null&&(Flat?at.X:at.Y)/s>=BoardKit.Pouch-4;}
    // 판서를 내려놓고 마우스를 쓰는 동안 연필에 스친 것만으로는 펼치지 않는다. 쓰던 프로그램의 스크롤 막대가 그 자리에 있다. 연필을 누르면 바로 다시 쓴다.
    // 필통에 올리면 언제나 펼친다. 확대해 두었으면 연필에 올려도 펼친다(원래 크기로 돌아갈 단추가 이 안에 있다).
    void Entered(bool pencil){
      leaving.Stop();PinForm.BoardForm board=Board;
      if(!open&&pencil&&board!=null&&!board.Writing&&board.Sight<=1.001f){
        if(Tip==null||!Tip.Visible)Say("누르면 다시 씁니다 ("+host.BoardKey+")"+(host.FreshKey==""?"":" · 지우고 새로 쓰기 ("+host.FreshKey+")"),Flat?new RectangleF(66,0,72,BoardKit.Thin):new RectangleF(0,66,BoardKit.Thin,72),false);
        return;
      }
      greeting=false;
      if(!open){SetOpen(true);openedAt=Environment.TickCount64;}
    }
    public void Tuck(){greeting=false;Fold();}
    // 단추 이름. 막대에서 화면 안쪽으로 띄운다. at 은 막대 안에서의 자리.
    void Say(string text,RectangleF at,bool green){
      if(string.IsNullOrEmpty(text)||done||veils!=0){if(Tip!=null)Tip.Hide();return;}      // 끝낸 뒤에 늦게 온 마우스 신호가 이름표를 새로 띄우면 화면에 남는다
      if(Tip==null){Tip=new TipForm();Tip.Owner=this;}
      Tip.Say(text,edge,Bounds,new Point(Left+(int)((at.X+at.Width/2)*s),Top+(int)((at.Y+at.Height/2)*s)),room,s,green);
    }
    public List<KeyValuePair<RectangleF,string>> Cells(){return open?sheet.Cells:new List<KeyValuePair<RectangleF,string>>();}
    int CellAt(PointF at){List<KeyValuePair<RectangleF,string>> cells=Cells();for(int i=0;i<cells.Count;i++)if(cells[i].Key.Contains(at))return i;return -1;}
    protected override void OnMouseEnter(EventArgs e){Entered(OnPencil(new Point(Control.MousePosition.X-Left,Control.MousePosition.Y-Top)));}
    protected override void OnMouseLeave(EventArgs e){hover=-1;Say(null,RectangleF.Empty,false);Stir();if(!done){leaving.Stop();leaving.Start();}}
    protected override void OnMouseMove(MouseEventArgs e){
      if(dragging){
        // 손을 뗀 것을 놓쳤으면 누르지 않은 채 끌려다니지 않게 여기서 놓는다.
        if((e.Button&MouseButtons.Left)==0){Drop(false);return;}
        int gone=(Flat?Control.MousePosition.X:Control.MousePosition.Y)-dragFrom;
        if(!moved&&Math.Abs(gone)<=4*s)return;
        moved=true;spot=Math.Max(0,Math.Min(1,(dragTop+gone/s-BoardKit.Edge)/Math.Max(1,(Flat?room.Width:room.Height)/s-BoardKit.Whole-BoardKit.Edge*2)));Place();return;
      }
      if(!open){Entered(OnPencil(e.Location));if(!open)return;}
      int next=CellAt(new PointF(e.Location.X/s,e.Location.Y/s));
      if(next==hover)return;
      hover=next;Stir();
      if(next<0){Say(null,RectangleF.Empty,false);return;}
      RectangleF at=sheet.Cells[next].Key;string act=sheet.Cells[next].Value;PinForm.BoardForm board=Board;
      if(act[0]=='@')Say(host.SuiteSay(act.Substring(1),pinned),at,true);
      else if(board!=null)Say(BoardKit.Hint(act,pinned,board.Writing,board.Ground,board.Combo,board.Fresh),at,false);
    }
    protected override void OnMouseDown(MouseEventArgs e){
      if(e.Button!=MouseButtons.Left)return;
      PointF at=new PointF(e.Location.X/s,e.Location.Y/s);int cell=CellAt(at);pressed=null;
      if(cell>=0){
        if(Environment.TickCount64-openedAt<Settle)return;
        Say(null,RectangleF.Empty,false);greeting=false;string act=sheet.Cells[cell].Value;
        // 다있쌤 단추는 뗄 때 듣는다. 누르는 순간 조각을 고르는 창이 뜨면 손을 떼는 신호가 그 창으로 들어가 곧바로 그만둔다.
        if(act[0]=='@')pressed=act;else if(Board!=null)Board.Tap(act);
        return;
      }
      if(open&&!sheet.Head.Contains(at)&&!sheet.Band.Contains(at))return;
      dragTop=BoardKit.SpotAt((Flat?room.Width:room.Height)/s,spot);
      dragging=true;moved=false;dragFrom=Flat?Control.MousePosition.X:Control.MousePosition.Y;
    }
    // 연필이나 판서 칸의 머리를 누르면 다시 쓴다. 필통을 누르면 펼친다(손가락으로 누르면 스치는 일이 없다).
    void Drop(bool pencil){
      dragging=false;
      if(moved){Save();leaving.Stop();leaving.Start();return;}
      if(pencil&&Board!=null){Say(null,RectangleF.Empty,false);Board.Write();}
      Entered(false);
    }
    protected override void OnMouseUp(MouseEventArgs e){
      if(e.Button!=MouseButtons.Left)return;
      PointF at=new PointF(e.Location.X/s,e.Location.Y/s);string act=pressed;pressed=null;
      if(dragging){Drop(open?sheet.Band.Contains(at):OnPencil(e.Location));return;}
      int cell=act==null?-1:CellAt(at);
      // 막대 자신을 치우거나 화면을 찍느라 도는 일이 있다. 누른 일을 다 마친 뒤에 한다.
      if(cell>=0&&sheet.Cells[cell].Value==act)BeginInvoke((Action)(()=>host.SuiteTap(act.Substring(1))));
    }
    // 왼쪽 모서리와 오른쪽 모서리의 둥글기를 따로 준다.
    public static GraphicsPath Round(RectangleF r,float left,float right){
      GraphicsPath path=new GraphicsPath();const float k=.45f;
      PointF a=new PointF(r.Left+left,r.Top),b=new PointF(r.Right-right,r.Top),c=new PointF(r.Right,r.Top+right),d=new PointF(r.Right,r.Bottom-right),
             e=new PointF(r.Right-right,r.Bottom),f=new PointF(r.Left+left,r.Bottom),g=new PointF(r.Left,r.Bottom-left),h=new PointF(r.Left,r.Top+left);
      path.AddLine(a,b);
      if(right>0)path.AddBezier(b,new PointF(r.Right-right*k,r.Top),new PointF(r.Right,r.Top+right*k),c);
      path.AddLine(c,d);
      if(right>0)path.AddBezier(d,new PointF(r.Right,r.Bottom-right*k),new PointF(r.Right-right*k,r.Bottom),e);
      path.AddLine(e,f);
      path.AddBezier(f,new PointF(r.Left+left*k,r.Bottom),new PointF(r.Left,r.Bottom-left*k),g);
      path.AddLine(g,h);
      path.AddBezier(h,new PointF(r.Left,r.Top+left*k),new PointF(r.Left+left*k,r.Top),a);
      path.CloseFigure();return path;
    }
    // 화면 끝에 닿는 쪽은 네모나고 반대쪽만 둥글다. 닿는 쪽을 창 밖으로 늘려 그린다. k 는 배율.
    static GraphicsPath Shell(RectangleF r,float c,BoxEdge edge,float k){
      float past=c+3;
      if(edge==BoxEdge.Right)r.Width+=past;else if(edge==BoxEdge.Left){r.X-=past;r.Width+=past;}else if(edge==BoxEdge.Top){r.Y-=past;r.Height+=past;}else r.Height+=past;
      return Round(new RectangleF(r.X*k,r.Y*k,r.Width*k,r.Height*k),c*k,c*k);
    }
    static void Write(Graphics g,string text,RectangleF box,float size,Color ink){
      using(Font face=new Font("Malgun Gothic",size,FontStyle.Bold,GraphicsUnit.Pixel))using(SolidBrush fill=new SolidBrush(ink))
      using(StringFormat middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap})
        g.DrawString(text,face,fill,new RectangleF(box.X-10,box.Y-6,box.Width+20,box.Height+12),middle);
    }
    // 한 글자씩 아래로
    static void Down(Graphics g,string text,RectangleF box,float size,Color ink){
      float top=box.Y+box.Height/2-text.Length*(size+2)/2;
      for(int i=0;i<text.Length;i++)Write(g,text.Substring(i,1),new RectangleF(box.X,top+i*(size+2),box.Width,size+2),size,ink);
    }
    static void Fill(Graphics g,RectangleF r,Color ink){using(SolidBrush fill=new SolidBrush(ink))g.FillRectangle(fill,r);}
    void PaintShut(Graphics g,PinForm.BoardForm board){
      g.ScaleTransform(s,s);
      // 그림 둘레의 빈 곳도 마우스를 받게 한다(완전히 투명한 점은 마우스가 지나간다). 화면 끝까지 민 마우스가 연필 옆으로 새지 않는다.
      Fill(g,new RectangleF(0,0,Width/s+1,Height/s+1),Color.FromArgb(1,0,0,0));
      GraphicsState keep=g.Save();float[] m=BoardKit.Turn(edge);
      using(Matrix lay=new Matrix(m[0],m[1],m[2],m[3],m[4],m[5]))g.MultiplyTransform(lay);
      if(board!=null){
        // 지우개 쪽은 필통 안에 들어 있다.
        GraphicsState deep=g.Save();g.TranslateTransform(8,54);BoardKit.PaintPencil(g,!board.Writing);g.Restore(deep);
      }
      BoardKit.PaintPurse(g);
      g.Restore(keep);
      if(board==null)return;
      string now=BoardKit.Mode(board.Writing);
      if(Flat)Write(g,now,new RectangleF(71,edge==BoxEdge.Top?0:8,42,22),11,Night);else Down(g,now,new RectangleF(edge==BoxEdge.Left?0:8,71,22,42),11,Night);
    }
    void PaintOpen(Graphics g,PinForm.BoardForm board){
      bool flat=Flat;float wide=Width/s,high=Height/s;RectangleF head=sheet.Head,title=sheet.Title,band=sheet.Band;
      using(GraphicsPath shell=Shell(new RectangleF(1,1,wide-2,high-2),16,edge,s)){
        // 칸을 따로 칠해 둔 뒤 막대 모양으로 한 번에 찍는다. 둥근 모양으로 잘라 내며(SetClip) 칠하면 가장자리가 거칠다.
        using(Bitmap cloth=new Bitmap(Width,Height,System.Drawing.Imaging.PixelFormat.Format32bppPArgb)){
          using(Graphics b=Graphics.FromImage(cloth)){
            b.ScaleTransform(s,s);
            Fill(b,new RectangleF(0,0,wide+1,high+1),BoardKit.Tint(BoardKit.Green,250));Fill(b,head,BoardKit.Tint(BoardKit.Cloth));
            if(board!=null){
              Fill(b,sheet.Navy,BoardKit.Tint(BoardKit.Navy,250));
              // 누운 연필: 몸통 세 면과 지우개
              int[] faces=board.Writing?new int[]{0xFFD75E,0xFFC42E,0xE9A51F}:BoardKit.Faded;float third=(flat?band.Width:band.Height)/3;
              for(int i=0;i<3;i++)Fill(b,flat?new RectangleF(band.X+i*third,band.Y,third+.5f,band.Height):new RectangleF(band.X,band.Y+i*third,band.Width,third+.5f),BoardKit.Tint(faces[i]));
              Fill(b,flat?new RectangleF(band.X,band.Y,band.Width,9):new RectangleF(band.X,band.Y,9,band.Height),BoardKit.Tint(0xF28B9B));
              Fill(b,flat?new RectangleF(band.X,band.Y+9,band.Width,4):new RectangleF(band.X+9,band.Y,4,band.Height),BoardKit.Tint(0xC9CED8));
            }
          }
          using(TextureBrush skin=new TextureBrush(cloth))g.FillPath(skin,shell);
        }
        using(Pen rim=new Pen(BoardKit.Tint(BoardKit.Seam),2f*s))g.DrawPath(rim,shell);
      }
      g.ScaleTransform(s,s);
      // 필통의 지퍼
      using(Pen zip=new Pen(BoardKit.Tint(BoardKit.Lime),2f)){
        zip.DashPattern=new float[]{2,1.5f};
        if(flat)g.DrawLine(zip,head.Right,head.Top+3,head.Right,head.Bottom-3);else g.DrawLine(zip,head.Left+3,head.Bottom,head.Right-3,head.Bottom);
      }
      float mid=title.X+title.Width/2,waist=title.Y+title.Height/2;
      BoardKit.PaintStar(g,mid-25,waist-3,4.6f);Write(g,"다있쌤",new RectangleF(mid-16,waist-12,44,18),13,BoardKit.Tint(BoardKit.Lime));
      // 끌어 옮길 수 있다는 표시
      using(SolidBrush dots=new SolidBrush(BoardKit.Tint(BoardKit.Lime,140)))for(int i=0;i<3;i++)g.FillEllipse(dots,new RectangleF(mid-8+i*6.5f,waist+9,3.4f,3.4f));
      if(board!=null){string now=BoardKit.Mode(board.Writing);if(flat)Down(g,now,new RectangleF(band.X,band.Y+6,band.Width,band.Height),12.5f,Night);else Write(g,now,new RectangleF(band.X+6,band.Y,band.Width,band.Height),12.5f,Night);}
      foreach(RectangleF line in sheet.Lines)Fill(g,line,Color.FromArgb(64,255,255,255));
      for(int i=0;i<sheet.Cells.Count;i++){
        string act=sheet.Cells[i].Value;
        if(act[0]=='@')PaintSuite(g,sheet.Cells[i].Key,act,i==hover);else if(board!=null)PaintCell(g,sheet.Cells[i].Key,act,board,i==hover);
      }
    }
    void PaintSuite(Graphics g,RectangleF r,string act,bool over){
      string name=act.Substring(1);bool on=name=="fix"?pinned:name==edge.ToString().ToLowerInvariant()||host.SuiteOn(name),quiet=name=="home"||name!="fix"&&Array.IndexOf(BoardKit.Pad,name)>=0;
      if(on||over||quiet)using(GraphicsPath chip=Round(r,7,7))using(SolidBrush fill=new SolidBrush(on?BoardKit.Tint(BoardKit.Lime):quiet&&!over?BoardKit.Tint(BoardKit.Moss):Color.FromArgb(56,255,255,255)))g.FillPath(fill,chip);
      Color ink=BoardKit.Tint(on?BoardKit.Ink:BoardKit.Leaf);
      if(name=="home")Write(g,"사이드바로",r,11.5f,ink);else Trace(g,BoardKit.Art(act),r,ink);
    }
    void PaintCell(Graphics g,RectangleF r,string act,PinForm.BoardForm board,bool over){
      if(Array.IndexOf(BoardKit.Wides,act)>=0){
        // 지금 누를 만한 쪽을 가장 밝게 둔다: 쓰는 동안에는 ‘마우스’(크림색), 쉬는 동안에는 ‘다시 쓰기’(노랑).
        bool first=act=="mouse",arrow=first&&board.Writing;string word=BoardKit.Label(act,board.Writing);
        Color back=first?BoardKit.Tint(board.Writing?BoardKit.Milk:BoardKit.Sun,over?255:230):Color.FromArgb(over?77:41,255,255,255),face=first?Night:Milk;
        using(GraphicsPath chip=Round(r,8,8))using(SolidBrush fill=new SolidBrush(back))g.FillPath(fill,chip);
        if(arrow)Trace(g,BoardKit.Art("mouse"),new RectangleF(r.X+7,r.Y,16,r.Height),face);
        Write(g,word,arrow?new RectangleF(r.X+20,r.Y,r.Width-22,r.Height):r,first?13:11,face);return;
      }
      if(Array.IndexOf(BoardKit.Zooms,act)>=0){
        bool middle=act=="actual",grown=middle&&board.Level!="1.0×";
        using(GraphicsPath chip=Round(r,8,8))using(SolidBrush fill=new SolidBrush(grown?BoardKit.Tint(BoardKit.Sun,over?255:230):Color.FromArgb(over?77:41,255,255,255)))g.FillPath(fill,chip);
        Write(g,middle?board.Level:act=="smaller"?"−":"+",r,middle?10.5f:17,grown?Night:board.IsDim(act)?Color.FromArgb(89,Milk):Milk);return;
      }
      int n=InkKit.Number(act);bool on=board.IsOn(act)||act=="fix"&&pinned;
      if(n>=0&&act[0]=='c'){
        using(GraphicsPath chip=Round(r,5,5)){
          using(SolidBrush fill=new SolidBrush(InkKit.Inks[n]))g.FillPath(fill,chip);
          using(Pen edge=new Pen(on?Sun:Color.FromArgb(over?230:77,255,255,255),on?3f:1f))g.DrawPath(edge,chip);
        }
        // 노란색을 골랐을 때도 테두리가 갈리게 안쪽에 남색 줄을 하나 더 긋는다.
        if(on)using(GraphicsPath gap=Round(new RectangleF(r.X+2,r.Y+2,r.Width-4,r.Height-4),3,3))using(Pen inner=new Pen(Night,1.2f))g.DrawPath(inner,gap);
        if(n==InkKit.CustomIndex)Write(g,"+",r,12,Color.White);
        return;
      }
      if(on||over)using(GraphicsPath chip=Round(r,8,8))using(SolidBrush fill=new SolidBrush(on?Sun:Color.FromArgb(51,255,255,255)))g.FillPath(fill,chip);
      Color ink=on?Night:board.IsDim(act)?Color.FromArgb(89,Milk):Milk;
      if(n>=0&&act[0]=='h'){
        float dot=new float[]{2,4,6}[n];
        using(SolidBrush fill=new SolidBrush(ink))g.FillEllipse(fill,new RectangleF(r.X+r.Width/2-dot,r.Y+r.Height/2-dot,dot*2,dot*2));
        return;
      }
      float[][] art=BoardKit.Art(act);
      if(art!=null){Trace(g,art,r,ink);return;}
      if(n>=0&&InkKit.Tools[n].Length==0){
        InkPaint.Icon(g,n,Rectangle.Round(new RectangleF(r.X+r.Width/2-(n==13?15:12),r.Y+r.Height/2-12,24,24)),ink);
        if(n==13){
          RectangleF disc=new RectangleF(r.X+r.Width/2+2,r.Y+r.Height/2-1,12,12);
          using(SolidBrush fill=new SolidBrush(on?Night:Sun))g.FillEllipse(fill,disc);
          Write(g,"1",disc,9,on?Sun:Night);
        }
        return;
      }
      Write(g,n>=0?InkKit.Tools[n]:act=="pick"?"↖":act=="undo"?"↶":act=="redo"?"↷":act=="clear"?"⌫":"✕",r,15,ink);
    }
    // 24칸짜리 그림(BoardKit.Art)을 네모 가운데에 그린다.
    static void Trace(Graphics g,float[][] art,RectangleF r,Color ink){
      float side=Math.Min(20,r.Height-4),k=side/24,x=r.X+r.Width/2-side/2,y=r.Y+r.Height/2-side/2;
      foreach(float[] part in art){
        PointF[] q=new PointF[(part.Length-1)/2];
        for(int i=0;i<q.Length;i++)q[i]=new PointF(x+part[1+i*2]*k,y+part[2+i*2]*k);
        if(part[0]>0)using(SolidBrush fill=new SolidBrush(ink))g.FillPolygon(fill,q);
        else using(Pen pen=new Pen(ink,1.8f)){pen.StartCap=pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;g.DrawLines(pen,q);}
      }
    }
    public void Finish(){
      if(done)return;
      done=true;leaving.Stop();leaving.Dispose();greeted.Stop();greeted.Dispose();
      if(Tip!=null){Tip.Close();Tip.Dispose();Tip=null;}
      Close();Dispose();
      if(glass!=null){glass.Dispose();glass=null;}
    }
    // 막대는 늘 떠 있다. 윈도우를 끄거나 로그아웃하는 것까지 물리치면 ‘이 앱이 종료를 막고 있습니다’ 가 된다.
    protected override void OnFormClosing(FormClosingEventArgs e){
      if(!done&&e.CloseReason!=CloseReason.WindowsShutDown){e.Cancel=true;BeginInvoke((Action)(()=>host.CloseBar()));return;}
      base.OnFormClosing(e);
    }
  }
  // 도구 상자 단추의 이름. 클릭은 뒤로 지나간다.
  sealed class TipForm:Form {
    Glass glass;string text="";
    public TipForm(){FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;}
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {get{CreateParams p=base.CreateParams;p.ExStyle|=0x080800A0;return p;}}
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    // bar 는 막대, at 은 단추의 한가운데, room 은 쓸 수 있는 화면(모두 화면 좌표). 막대가 붙은 끝의 맞은쪽으로 띄운다.
    public void Say(string wanted,BoxEdge edge,Rectangle bar,Point at,Rectangle room,float s,bool green){
      try{
        string now=wanted+"|"+s+"|"+green;
        if(now!=text||glass==null){
          text=now;
          using(Font face=new Font("Malgun Gothic",13*s,FontStyle.Bold,GraphicsUnit.Pixel)){
            int wide;using(Bitmap probe=new Bitmap(1,1))using(Graphics g=Graphics.FromImage(probe))wide=(int)Math.Ceiling(g.MeasureString(wanted,face).Width+22*s);
            if(glass!=null)glass.Dispose();glass=null;glass=new Glass(wide,(int)(30*s));
            using(Graphics g=Graphics.FromImage(glass.Face))using(StringFormat centre=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap}){
              g.Clear(Color.FromArgb(0,0,0,0));g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
              RectangleF all=new RectangleF(s,s,glass.Wide-2*s,glass.Tall-2*s);
              using(GraphicsPath pill=BoxForm.Round(all,10*s,10*s))using(SolidBrush back=new SolidBrush(BoardKit.Tint(green?BoardKit.Green:BoardKit.Navy,245)))using(Pen rim=new Pen(BoardKit.Tint(green?BoardKit.Lime:BoardKit.Sun,217),1.5f*s)){g.FillPath(back,pill);g.DrawPath(rim,pill);}
              using(SolidBrush ink=new SolidBrush(Color.White))g.DrawString(wanted,face,ink,new RectangleF(0,0,glass.Wide,glass.Tall),centre);
            }
          }
        }
        int gap=(int)(8*s),x=edge==BoxEdge.Right?bar.Left-glass.Wide-gap:edge==BoxEdge.Left?bar.Right+gap:at.X-glass.Wide/2,
            y=edge==BoxEdge.Top?bar.Bottom+gap:edge==BoxEdge.Bottom?bar.Top-glass.Tall-gap:at.Y-glass.Tall/2;
        Bounds=new Rectangle(Math.Max(room.Left+gap/2,Math.Min(x,room.Right-glass.Wide-gap/2)),y,glass.Wide,glass.Tall);
        glass.Push(Handle,Bounds.Location,Rectangle.Empty);
        if(!Visible)Show();
      }catch{}
    }
    protected override void OnFormClosed(FormClosedEventArgs e){if(glass!=null)glass.Dispose();glass=null;base.OnFormClosed(e);}
  }
  sealed class SnipForm:Form {
    readonly Bitmap shot;readonly Rectangle stage;
    Point? origin;Point current;
    public Action<Rectangle> Done;public Action Cancelled;
    public SnipForm(Bitmap image,Rectangle area){
      shot=image;stage=area;
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;
      StartPosition=FormStartPosition.Manual;Bounds=area;Cursor=Cursors.Cross;KeyPreview=true;
    }
    // WM_DPICHANGED: 배율이 서로 다른 모니터를 한 창으로 덮으면 윈도우가 창을 제 배율에 맞춰 키우거나 줄인다.
    // 그러면 멈춘 화면이 늘어나 보이고 고른 자리와 다른 곳이 잘렸다. 크기는 우리가 정한다.
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    // 보이는 네모(창 좌표)를 그림의 픽셀로. 창이 그림과 다른 크기가 되어도 눈에 보인 대로 자르고, 그림 밖으로 나간 몫은 뺀다.
    public static Rectangle Pixels(Rectangle box,Size window,Size image){
      float x=image.Width/(float)Math.Max(1,window.Width),y=image.Height/(float)Math.Max(1,window.Height);
      return Rectangle.Intersect(Rectangle.FromLTRB((int)Math.Round(box.Left*x),(int)Math.Round(box.Top*y),(int)Math.Round(box.Right*x),(int)Math.Round(box.Bottom*y)),new Rectangle(0,0,image.Width,image.Height));
    }
    Rectangle Selection {
      get{
        if(!origin.HasValue)return Rectangle.Empty;
        Point a=origin.Value;
        return new Rectangle(Math.Min(a.X,current.X),Math.Min(a.Y,current.Y),Math.Abs(a.X-current.X),Math.Abs(a.Y-current.Y));
      }
    }
    protected override void OnPaint(PaintEventArgs e){
      e.Graphics.DrawImage(shot,0,0,ClientSize.Width,ClientSize.Height);
      Rectangle box=Selection;
      using(SolidBrush dim=new SolidBrush(Color.FromArgb(115,0,0,0))){
        if(box.Width<1||box.Height<1)e.Graphics.FillRectangle(dim,ClientRectangle);
        else {
          e.Graphics.FillRectangle(dim,0,0,ClientSize.Width,box.Top);
          e.Graphics.FillRectangle(dim,0,box.Bottom,ClientSize.Width,ClientSize.Height-box.Bottom);
          e.Graphics.FillRectangle(dim,0,box.Top,box.Left,box.Height);
          e.Graphics.FillRectangle(dim,box.Right,box.Top,ClientSize.Width-box.Right,box.Height);
        }
      }
      if(box.Width>0&&box.Height>0){
        using(Pen edge=new Pen(Color.FromArgb(222,243,155),2))e.Graphics.DrawRectangle(edge,box);
        string label=" "+box.Width+" × "+box.Height+" ";
        using(Font face=new Font("Malgun Gothic",9,FontStyle.Bold))
        using(SolidBrush back=new SolidBrush(Color.FromArgb(222,243,155)))
        using(SolidBrush ink=new SolidBrush(Color.Black)){
          SizeF size=e.Graphics.MeasureString(label,face);
          float y=box.Top-size.Height-4<0?box.Bottom+4:box.Top-size.Height-4;
          e.Graphics.FillRectangle(back,box.Left,y,size.Width,size.Height);
          e.Graphics.DrawString(label,face,ink,box.Left,y);
        }
      }
      using(Font face=new Font("Malgun Gothic",11,FontStyle.Bold))
      using(SolidBrush back=new SolidBrush(Color.FromArgb(200,0,0,0)))
      using(SolidBrush ink=new SolidBrush(Color.White)){
        string guide=" 끌어서 화면 조각을 고르세요 · 고르면 바로 핀으로 붙습니다 · Esc 또는 오른쪽 클릭 취소 ";
        SizeF size=e.Graphics.MeasureString(guide,face);
        // 모니터마다 적는다. 맨 왼쪽 모니터에만 적으면 다른 모니터를 보는 사람은 화면이 왜 어두워졌는지 모른다.
        foreach(Screen one in Screen.AllScreens){
          int x=one.Bounds.Left-stage.Left+40,y=one.Bounds.Top-stage.Top+40;
          e.Graphics.FillRectangle(back,x,y,size.Width,size.Height);
          e.Graphics.DrawString(guide,face,ink,x,y);
        }
      }
    }
    protected override void OnMouseDown(MouseEventArgs e){
      if(e.Button==MouseButtons.Right){if(Cancelled!=null)Cancelled();return;}
      origin=e.Location;current=e.Location;Invalidate();
    }
    // 바뀐 둘레만 다시 그린다. 모니터를 모두 덮는 그림을 움직일 때마다 통째로 그리면 굼뜨다.
    protected override void OnMouseMove(MouseEventArgs e){
      if(!origin.HasValue)return;
      Rectangle old=Zone(Selection);current=e.Location;Invalidate(Rectangle.Union(old,Zone(Selection)));
    }
    // 고른 네모와 그 크기 글씨가 차지하는 자리
    static Rectangle Zone(Rectangle box){return new Rectangle(box.X-4,box.Y-48,Math.Max(box.Width,260)+8,box.Height+96);}
    protected override void OnMouseUp(MouseEventArgs e){
      if(e.Button!=MouseButtons.Left)return;
      Rectangle box=Selection;
      if(origin.HasValue&&box.Width>=6&&box.Height>=6){if(Done!=null)Done(Pixels(box,ClientSize,new Size(shot.Width,shot.Height)));}
      else if(Cancelled!=null)Cancelled();
    }
    protected override void OnKeyDown(KeyEventArgs e){
      if(e.KeyCode==Keys.Escape){if(Cancelled!=null)Cancelled();e.Handled=true;e.SuppressKeyPress=true;return;}
      base.OnKeyDown(e);
    }
    protected override void OnFormClosed(FormClosedEventArgs e){if(shot!=null)shot.Dispose();base.OnFormClosed(e);}
  }
  // 안내 창은 숨어 있어도 메시지 루프를 지닌 창이라, 전역 단축키를 받는 자리로 쓴다.
  // 녹화 표시기 — 녹화 중임을 알리는 작은 창. SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE) 로
  // **화면 녹화에 담기지 않는다.** 아무 곳이나 끌어 옮길 수 있고, 둔 자리를 기억한다.
  // 녹화 중 화면에 뜨는 동그란 카메라 창. 표시기와 달리 이 창은 화면 녹화에 **담겨야** 하므로
  // SetWindowDisplayAffinity 를 걸지 않는다. 카메라를 열지 못하면 Ready 가 오지 않고,
  // 그것을 본 확장이 예전처럼 영상 안에 동그라미를 합쳐 넣는다(둘 다 뜨는 일이 없다).
  sealed class CameraForm:Form {
    // WM_DPICHANGED (PointerWindow 의 설명)
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    static string SpotFile{get{return Path.Combine(Presenter.Box,"camera-spot.txt");}}
    Windows.Media.Capture.MediaCapture capture;
    Windows.Media.Capture.Frames.MediaFrameReader reader;
    Bitmap latest;
    readonly object gate=new object();
    DateTime lastFrame=DateTime.MinValue;
    bool told=false;
    public Action Ready;
    public CameraForm(){
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
      Size=new Size(220,220);BackColor=Color.Black;
      SetStyle(ControlStyles.OptimizedDoubleBuffer|ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint,true);
      MouseDown+=Grab;
    }
    // 둥근 모양은 창 손잡이가 생긴 뒤에 건다. OpenCamera 가 첫 그림을 받으려고 손잡이를
    // 미리 만들어 두므로, 생성자에 있던 것을 이 자리로 옮겼다 — 그 길로도 모양이 살아 있게.
    protected override void OnHandleCreated(EventArgs e){
      base.OnHandleCreated(e);
      Region=Native.RoundRegion(Width+1,Height+1,Width,Height);
    }
    protected override bool ShowWithoutActivation{get{return true;}}
    void Grab(object sender,MouseEventArgs e){
      if(e.Button!=MouseButtons.Left)return;
      Native.ReleaseCapture();Native.SendMessage(Handle,0xA1,2,0);   // WM_NCLBUTTONDOWN · HTCAPTION
      try{File.WriteAllText(SpotFile,Location.X+","+Location.Y);}catch{}
    }
    public void Place(Screen wanted=null){
      string saved=null;try{saved=File.Exists(SpotFile)?File.ReadAllText(SpotFile):null;}catch{}
      // 녹화 중인 모니터(모르면 마우스가 있는 모니터)에 띄운다. 예전에는 늘 주 모니터라
      // 다른 모니터를 녹화하면 화면 밖에 떴다. 지난번 자리는 그 모니터 안일 때만 쓴다.
      Rectangle area=(wanted??Screen.FromPoint(Cursor.Position)).WorkingArea;
      System.Drawing.Point spot=new System.Drawing.Point(area.Right-Width-28,area.Bottom-Height-28);
      if(saved!=null){
        string[] parts=saved.Split(',');int x,y;
        if(parts.Length==2&&int.TryParse(parts[0],out x)&&int.TryParse(parts[1],out y)){
          Rectangle box=new Rectangle(x,y,Width,Height);
          if(area.IntersectsWith(box))spot=new System.Drawing.Point(x,y);
        }
      }
      Location=spot;
    }
    // 카메라를 연다. 무엇 하나라도 어긋나면 조용히 포기한다 — 녹화 자체를 막으면 안 된다.
    public async void Begin(string name){
      try{
        var all=await Windows.Devices.Enumeration.DeviceInformation.FindAllAsync(Windows.Devices.Enumeration.DeviceClass.VideoCapture);
        Windows.Devices.Enumeration.DeviceInformation chosen=null;
        if(!string.IsNullOrEmpty(name))
          foreach(var one in all)
            if(one.Name==name||name.Contains(one.Name)){chosen=one;break;}
        if(chosen==null&&all.Count>0)chosen=all[0];
        if(chosen==null)return;
        capture=new Windows.Media.Capture.MediaCapture();
        var settings=new Windows.Media.Capture.MediaCaptureInitializationSettings();
        settings.VideoDeviceId=chosen.Id;
        settings.StreamingCaptureMode=Windows.Media.Capture.StreamingCaptureMode.Video;
        settings.MemoryPreference=Windows.Media.Capture.MediaCaptureMemoryPreference.Cpu;
        try{ await capture.InitializeAsync(settings); }
        catch{
          // 탭·창을 녹화할 때는 확장(Chrome)도 같은 카메라를 열어 영상 안에 합친다. 윈도우는
          // 기본이 '혼자 쓰기' 라 그때 실패할 수 있다. 같이 읽기로 한 번 더 해 본다.
          capture=new Windows.Media.Capture.MediaCapture();
          settings.SharingMode=Windows.Media.Capture.MediaCaptureSharingMode.SharedReadOnly;
          await capture.InitializeAsync(settings);
        }
        Windows.Media.Capture.Frames.MediaFrameSource source=null;
        foreach(var pair in capture.FrameSources)
          if(pair.Value.Info.SourceKind==Windows.Media.Capture.Frames.MediaFrameSourceKind.Color){source=pair.Value;break;}
        if(source==null)return;
        reader=await capture.CreateFrameReaderAsync(source,Windows.Media.MediaProperties.MediaEncodingSubtypes.Bgra8);
        reader.FrameArrived+=Arrived;
        await reader.StartAsync();
      }catch{}
    }
    void Arrived(Windows.Media.Capture.Frames.MediaFrameReader sender,Windows.Media.Capture.Frames.MediaFrameArrivedEventArgs args){
      try{
        // 초당 15장이면 눈에 충분하다. 매 장 그림을 만들면 메모리만 축낸다.
        if((DateTime.UtcNow-lastFrame).TotalMilliseconds<66)return;
        lastFrame=DateTime.UtcNow;
        using(var frame=sender.TryAcquireLatestFrame()){
          if(frame==null||frame.VideoMediaFrame==null)return;
          var soft=frame.VideoMediaFrame.SoftwareBitmap;
          if(soft==null)return;
          Bitmap made=Convert(soft);
          if(made==null)return;
          lock(gate){if(latest!=null)latest.Dispose();latest=made;}
        }
        if(IsHandleCreated)BeginInvoke(new Action(delegate{
          Invalidate();
          if(!told){told=true;if(Ready!=null)Ready();}
        }));
      }catch{}
    }
    static Bitmap Convert(Windows.Graphics.Imaging.SoftwareBitmap soft){
      Windows.Graphics.Imaging.SoftwareBitmap use=soft;
      if(soft.BitmapPixelFormat!=Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8||soft.BitmapAlphaMode!=Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied)
        use=Windows.Graphics.Imaging.SoftwareBitmap.Convert(soft,Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8,Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied);
      int w=use.PixelWidth,h=use.PixelHeight;
      var buffer=new Windows.Storage.Streams.Buffer((uint)(w*h*4));
      use.CopyToBuffer(buffer);
      byte[] bytes;Windows.Security.Cryptography.CryptographicBuffer.CopyToByteArray(buffer,out bytes);
      Bitmap made=new Bitmap(w,h,System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
      var data=made.LockBits(new Rectangle(0,0,w,h),System.Drawing.Imaging.ImageLockMode.WriteOnly,made.PixelFormat);
      Marshal.Copy(bytes,0,data.Scan0,bytes.Length);
      made.UnlockBits(data);
      if(use!=soft)use.Dispose();
      return made;
    }
    protected override void OnPaint(PaintEventArgs e){
      e.Graphics.Clear(Color.Black);
      lock(gate){
        if(latest!=null){
          e.Graphics.InterpolationMode=InterpolationMode.HighQualityBilinear;
          int side=Math.Min(latest.Width,latest.Height);
          Rectangle from=new Rectangle((latest.Width-side)/2,(latest.Height-side)/2,side,side);
          // 내 모습은 거울이 익숙하다. 좌우를 뒤집어 그린다.
          var kept=e.Graphics.Save();
          e.Graphics.TranslateTransform(Width,0);
          e.Graphics.ScaleTransform(-1,1);
          e.Graphics.DrawImage(latest,new Rectangle(0,0,Width,Height),from,GraphicsUnit.Pixel);
          e.Graphics.Restore(kept);
        }
      }
      using(Pen ring=new Pen(Color.FromArgb(223,243,156),4))
        e.Graphics.DrawEllipse(ring,2,2,Width-5,Height-5);
    }
    protected override void OnFormClosed(FormClosedEventArgs e){
      try{if(reader!=null){reader.FrameArrived-=Arrived;reader.StopAsync().GetAwaiter();reader.Dispose();reader=null;}}catch{}
      try{if(capture!=null){capture.Dispose();capture=null;}}catch{}
      lock(gate){if(latest!=null){latest.Dispose();latest=null;}}
      base.OnFormClosed(e);
    }
  }
  sealed class BadgeForm:Form {
    // WM_DPICHANGED (PointerWindow 의 설명)
    protected override void WndProc(ref Message m){if(m.Msg==0x02E0)return;base.WndProc(ref m);}
    public Action<string> Pressed;
    readonly Label clock=new Label(),note=new Label();
    readonly Button pause=new Button(),stop=new Button(),cancel=new Button();
    readonly System.Windows.Forms.Timer blink=new System.Windows.Forms.Timer();
    readonly Panel dot=new Panel();
    bool on=true,paused=false;
    public BadgeForm(){
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
      Size=new Size(268,46);BackColor=Color.FromArgb(15,41,33);
      Region=Native.RoundRegion(Width,Height,Height,Height);
      dot.SetBounds(14,17,11,11);dot.BackColor=Color.FromArgb(255,90,74);
      dot.Region=Native.RoundRegion(11,11,11,11);
      clock.SetBounds(32,12,64,20);clock.ForeColor=Color.White;clock.Font=new Font("Consolas",13,FontStyle.Bold);clock.Text="00:00";
      note.SetBounds(32,29,100,13);note.ForeColor=Color.FromArgb(170,190,175);note.Font=new Font("Malgun Gothic",7.5f);note.Text="녹화 중";
      int at=134;
      foreach(var item in new[]{new object[]{pause,"❙❙","pause"},new object[]{stop,"■","stop"},new object[]{cancel,"✕","cancel"}}){
        Button button=(Button)item[0];string which=(string)item[2];
        button.Text=(string)item[1];button.SetBounds(at,9,40,28);at+=44;
        button.FlatStyle=FlatStyle.Flat;button.FlatAppearance.BorderSize=0;
        button.BackColor=Color.FromArgb(15,41,33);button.ForeColor=which=="stop"?Color.FromArgb(255,115,98):Color.White;
        button.Font=new Font("Segoe UI Symbol",10,FontStyle.Bold);button.TabStop=false;
        button.Click+=delegate{ if(Pressed!=null)Pressed(which); };
        Controls.Add(button);
      }
      Controls.Add(dot);Controls.Add(clock);Controls.Add(note);
      // 배경 아무 곳이나 끌면 창이 따라온다.
      foreach(Control c in new Control[]{this,clock,note,dot})c.MouseDown+=Grab;
      blink.Interval=700;blink.Tick+=delegate{ if(paused)return; on=!on;dot.BackColor=on?Color.FromArgb(255,90,74):Color.FromArgb(90,45,40); };blink.Start();
    }
    void Grab(object sender,MouseEventArgs e){
      if(e.Button!=MouseButtons.Left)return;
      Native.ReleaseCapture();Native.SendMessage(Handle,0xA1,2,0);   // WM_NCLBUTTONDOWN · HTCAPTION
      Save();
    }
    protected override void OnHandleCreated(EventArgs e){
      base.OnHandleCreated(e);
      // 이 한 줄이 “녹화되지 않는 창” 을 만든다. 안 되는 윈도우에서는 그냥 평범한 창이 된다.
      try{Native.SetWindowDisplayAffinity(Handle,Native.ExcludeFromCapture);}catch{}
    }
    protected override bool ShowWithoutActivation{get{return true;}}   // 누르던 창의 초점을 빼앗지 않는다
    public void Show(string time,bool isPaused,bool camera,Screen wanted=null){
      paused=isPaused;
      clock.Text=time;note.Text=(isPaused?"잠시 멈춤":"녹화 중")+(camera?" · 카메라":"");
      dot.BackColor=isPaused?Color.FromArgb(245,165,36):Color.FromArgb(255,90,74);
      pause.Text=isPaused?"▶":"❙❙";
      if(!Visible){Place(wanted);Show();}
    }
    void Place(Screen wanted=null){
      string saved=null;try{saved=File.Exists(SpotFile)?File.ReadAllText(SpotFile):null;}catch{}
      // 녹화 중인 모니터(모르면 마우스가 있는 모니터)에 띄운다. 지난번 자리는 그 안일 때만.
      Rectangle area=(wanted??Screen.FromPoint(Cursor.Position)).WorkingArea;
      Point spot=new Point(area.Right-Width-28,area.Bottom-Height-28);
      if(saved!=null){
        string[] parts=saved.Split(',');int x,y;
        if(parts.Length==2&&int.TryParse(parts[0],out x)&&int.TryParse(parts[1],out y)){
          Rectangle box=new Rectangle(x,y,Width,Height);
          if(area.IntersectsWith(box))spot=new Point(x,y);
        }
      }
      Location=spot;
    }
    static string SpotFile{get{return Path.Combine(Presenter.Box,"badge-spot.txt");}}
    void Save(){try{File.WriteAllText(SpotFile,Location.X+","+Location.Y);}catch{}}
    protected override void OnFormClosing(FormClosingEventArgs e){Save();blink.Stop();base.OnFormClosing(e);}
  }
  sealed class HelpForm:Form {
    public Action<int> Pressed;
    protected override void WndProc(ref Message m){
      if(m.Msg==0x0312&&Pressed!=null)Pressed((int)m.WParam);   // WM_HOTKEY
      base.WndProc(ref m);
    }
  }
  // 사이드바가 "focus=ctrl+alt+F;snip=ctrl+alt+S;…" 꼴로 보낸다. 맥과 윈도우는 운영체제가
  // 미리 가져간 조합이 서로 달라, 사이드바가 이 컴퓨터용 한 벌만 골라 보낸다. 받은 글은
  // %LOCALAPPDATA%\BrowserSheriff\keys.txt 에 남긴다. 앱만 따로 켰을 때도 지난번에 정한
  // 조합이 그대로 들어야 한다.
  struct Combo {
    public int Mods;   // 1 Ctrl · 2 Alt · 4 Shift · 8 Win
    public int Key;    // 가상 키 코드
    public string Label;
    public bool Matches(int mods,int key){return mods==Mods&&key==Key;}
    // 사이드바의 hotNorm 과 한 글자도 다르지 않아야 한다(ctrl+alt+shift+cmd, 글자는 대문자).
    // 가상 키 코드는 A~Z·0~9 에서 그 글자의 ASCII 값과 같다.
    public string Text(){
      return ((Mods&1)!=0?"ctrl+":"")+((Mods&2)!=0?"alt+":"")+((Mods&4)!=0?"shift+":"")+((Mods&8)!=0?"cmd+":"")+((char)Key).ToString();
    }
  }
  static class Keys2 {
    public static readonly string[] Order={"present","focus","snip","clip","clear","unlock"};
    // 판서(v0.48.0)는 여기 따로 둔다. 확장은 Text() 를 자기가 아는 조합과 글자 그대로 견주므로, 거기에 새 이름이 섞이면
    // 옛 확장이 ‘단축키가 적용되지 않았다’ 고 거듭 알린다. 상태에는 boardKey 로 따로 싣는다.
    public static readonly string[] All={"present","focus","snip","clip","clear","unlock","board"};
    static readonly string[] Spare={"ctrl+alt+shift+W","ctrl+alt+Q"};
    static readonly System.Collections.Generic.Dictionary<string,string> Fallback=
      new System.Collections.Generic.Dictionary<string,string>{
        {"present","ctrl+alt+P"},{"focus","ctrl+alt+F"},{"snip","ctrl+alt+S"},{"clip","ctrl+alt+V"},
        {"clear","ctrl+alt+D"},{"unlock","ctrl+alt+T"},{"board","ctrl+alt+W"}};
    // RegisterHotKey 가 쓰는 깃발: MOD_ALT 1 · MOD_CONTROL 2 · MOD_SHIFT 4 · MOD_WIN 8.
    // 우리 쪽 번호(Ctrl 1 · Alt 2 · Shift 4 · Win 8)와 Ctrl·Alt 가 서로 바뀌어 있다.
    public static uint Flags(int mods){
      return (uint)(((mods&1)!=0?2:0)|((mods&2)!=0?1:0)|((mods&4)!=0?4:0)|((mods&8)!=0?8:0));
    }
    // 글자와 숫자만 받는다. F1~F12 는 도움말·창 닫기 같은 기능이 이미 쓰고 있다.
    static readonly System.Collections.Generic.Dictionary<string,int> Codes=
      new System.Collections.Generic.Dictionary<string,int>{{"A",0x41},{"B",0x42},{"C",0x43},{"D",0x44},{"E",0x45},{"F",0x46},{"G",0x47},{"H",0x48},{"I",0x49},{"J",0x4A},{"K",0x4B},{"L",0x4C},{"M",0x4D},{"N",0x4E},{"O",0x4F},{"P",0x50},{"Q",0x51},{"R",0x52},{"S",0x53},{"T",0x54},{"U",0x55},{"V",0x56},{"W",0x57},{"X",0x58},{"Y",0x59},{"Z",0x5A}, {"0",0x30},{"1",0x31},{"2",0x32},{"3",0x33},{"4",0x34},{"5",0x35},{"6",0x36},{"7",0x37},{"8",0x38},{"9",0x39},};
    public static bool Parse(string text,out Combo combo){
      combo=new Combo();
      int mods=0;string main=null;
      foreach(string piece in (text??"").Split('+')){
        string part=piece.Trim().ToLowerInvariant();
        if(part.Length==0)continue;
        if(part=="ctrl"||part=="control")mods|=1;
        else if(part=="alt"||part=="option"||part=="opt")mods|=2;
        else if(part=="shift")mods|=4;
        else if(part=="cmd"||part=="meta"||part=="win")mods|=8;
        else if(main!=null)return false;
        else main=part.ToUpperInvariant();
      }
      int key;
      if(main==null||!Codes.TryGetValue(main,out key))return false;
      string label=((mods&1)!=0?"Ctrl+":"")+((mods&2)!=0?"Alt+":"")+((mods&4)!=0?"Shift+":"")+((mods&8)!=0?"Win+":"")+main;
      combo=new Combo{Mods=mods,Key=key,Label=label};
      return true;
    }
    // 앱이 지금 실제로 듣고 있는 조합. 사이드바가 이것을 보고 어긋나면 다시 보낸다.
    public static string Text(System.Collections.Generic.Dictionary<string,Combo> set){
      var parts=new System.Collections.Generic.List<string>();
      foreach(string name in Order)parts.Add(name+"="+set[name].Text());
      return string.Join(";",parts);
    }
    // 못 읽은 것은 기본 조합으로 되돌린다. 단축키가 하나도 없는 상태로 남지 않게 한다.
    public static System.Collections.Generic.Dictionary<string,Combo> Read(string text){
      var given=new System.Collections.Generic.Dictionary<string,string>();
      foreach(string entry in (text??"").Split(';')){
        int cut=entry.IndexOf('=');
        if(cut>0)given[entry.Substring(0,cut).Trim()]=entry.Substring(cut+1);
      }
      var made=new System.Collections.Generic.Dictionary<string,Combo>();
      foreach(string name in All){
        Combo combo;string wanted;
        if(!given.TryGetValue(name,out wanted)||!Parse(wanted,out combo))Parse(Fallback[name],out combo);
        made[name]=combo;
      }
      // 사용자가 같은 조합을 다른 기능에 주었으면 그쪽이 먼저다. 판서는 비어 있는 다음 조합으로 비킨다.
      foreach(string next in Spare){
        bool taken=false;foreach(string name in Order)if(made[name].Text()==made["board"].Text())taken=true;
        Combo combo;if(taken&&Parse(next,out combo))made["board"]=combo;
      }
      return made;
    }
  }
  sealed class Presenter:ApplicationContext {
    NotifyIcon tray;HelpForm help;Label helpBody;PointerWindow pointer;SpotlightWindow spot;
    System.Windows.Forms.Timer timer;
    Native.Hook mouseCallback,keyCallback;IntPtr mouseHook,keyHook;
    // quiet: 판서만 켠 채 확대하려고 조용히 켠 확대 화면. 포인터 원 · 훅이 없고 ‘발표 중’ 으로 치지 않는다. 판서를 끝내면 함께 꺼지고, 펜만 내려놓으면 확대는 남는다.
    bool quiet=false;long zoomedAt=0;
    bool active=false,initialized=false;bool exiting=false;bool focus=false;int focusRadius=170; RegisteredWaitHandle activationWait;
    // 모니터마다 렌즈 하나(키는 Screen.DeviceName). 배율도 렌즈가 따로 들고 있어 모니터별로 독립이다.
    readonly System.Collections.Generic.Dictionary<string,ZoomLens> lenses=new System.Collections.Generic.Dictionary<string,ZoomLens>();
    IntPtr[] lensLeave=new IntPtr[0];
    // 저수준 훅 전용 실. Windows 는 콜백이 밀리면 훅을 말없이 떼어 버린다(LowLevelHooksTimeout). 예전에는 UI 실에
    // 걸고 콜백 안에서 화면까지 고쳐, UI 가 잠깐만 멈춰도 휠 확대가 조용히 죽을 수 있었다. 콜백은 판단만 하고 UI 실로 넘긴다.
    Thread hookThread;uint hookThreadId=0;
    string ringHex="#deef9b";int ringSpan=104;double focusDim=.55;
    System.Collections.Generic.Dictionary<string,Combo> combos=Keys2.Read("");
    BadgeForm badge;
    RegisteredWaitHandle recorderWait;
    CameraForm cameraView;
    bool snipSave=false;
    // v0.46.3 확장이 ‘고른 그림을 편집기로’ 열려고 건넨 표. 끝나면(저장 · 그만둠) 상태 파일에 표와 파일 이름을 남긴다 —
    // 확장은 그 표가 나타날 때까지 상태를 물어 보고, 이름으로 그림을 받아 간다(shot-read). 맥과 같은 약속.
    string snipTicket="",lastSnipTicket="",lastSnipFile="";
    void ReportSnip(string ticket,string file){
      if(string.IsNullOrEmpty(ticket))return;
      lastSnipTicket=ticket;lastSnipFile=file??"";
      PublishState();
    }
    // 표는 글자 · 숫자 · 빼기만, 64자까지(확장이 만든 UUID). 다른 것은 표 없이 예전처럼 저장 + 복사만 한다.
    static string CleanTicket(string raw){
      if(string.IsNullOrEmpty(raw)||raw.Length>64)return "";
      foreach(char c in raw)if(!((c>='0'&&c<='9')||(c>='a'&&c<='z')||(c>='A'&&c<='Z')||c=='-'))return "";
      return raw;
    }
    // 확장이 알려 준 '지금 녹화 중인 화면'. 표시기와 카메라 창을 그 모니터에 띄운다.
    string recordDisplay="";
    // 확장에서 1초마다 소식이 온다. 한동안 조용하면 녹화 창이 사라진 것이다 — 스스로 거둔다.
    System.Windows.Forms.Timer badgeWatch;
    // 클릭 통과 핀 위에서 휠로 투명도를 바꾸기 위한 가로채기(통과 핀이 있을 때만 건다).
    IntPtr wheelHook=IntPtr.Zero;
    Native.Hook wheelCallback;
    public const string RecorderEvent="Local\\BrowserSheriffRecorder";
    public static string RecorderFile {get{return Path.Combine(Box,"recorder.json");}}
    public static string RecorderButtonFile {get{return Path.Combine(Box,"recorder-button.json");}}
    public static string KeyFile {get{return Path.Combine(Box,"keys.txt");}}
    // 통합앱에서 크롬에 알릴 것(선택 영역 캡처 · 막대를 닫음)을 도우미에게 건네는 자리
    public const string SuiteEvent="Local\\BrowserSheriffSuite-";
    public static string SuiteFile {get{return Path.Combine(Box,"suite-host.txt");}}
    public static string SuiteButtonFile {get{return Path.Combine(Box,"suite-button.json");}}
    // 화면이 그대로면 다시 그리지 않는다. 창을 옮기는 호출은 바탕화면 전체를 다시
    // 합성하는 무거운 호출이라, 실기기에서는 그래픽 카드가 받아 주지만 가상 머신(VMware 등)
    // 에서는 CPU 가 통째로 떠안는다. 예전에는 16ms 타이머와 마우스 훅이 둘 다 이걸 무조건
    // 불러, 마우스를 가만히 둬도 초당 60번씩 화면을 다시 만들었다.
    int lastX=int.MinValue,lastY=int.MinValue;bool drawnFocus=false;int drawnRadius=-1;
    bool viewDirty=true;string trayText="";
    void Redraw(){viewDirty=true;UpdateView();}
    readonly System.Collections.Generic.List<PinForm> pins=new System.Collections.Generic.List<PinForm>();
    // snipping: 조각 창이 뜨기 전 화면을 찍는 동안(DoEvents 가 도는 틈)에도 렌즈가 되살아나지 않게 막는다.
    SnipForm snipper;bool snipFocus=false,snipping=false;
    const int MaxPins=12;
    // 사이드바의 도크는 확장 -> 네이티브 호스트 -> 이 앱으로 명령을 넘긴다. macOS 는
    // DistributedNotificationCenter 를 쓰지만 Windows 에는 같은 것이 없다. 그래서 이름 있는
    // 이벤트로 깨우고, 명령과 상태는 %LOCALAPPDATA%\BrowserSheriff 의 작은 JSON 두 개로
    // 주고받는다. 호스트는 이벤트를 열 수 있는지로 앱이 떠 있는지도 함께 판단한다.
    public const string CommandEvent="Local\\BrowserSheriffPresenterCommand";
    public static string Box {
      get{
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BrowserSheriff");
        try{Directory.CreateDirectory(dir);}catch{}
        return dir;
      }
    }
    public static string CommandFile {get{return Path.Combine(Box,"command.json");}}
    public static string StateFile {get{return Path.Combine(Box,"state.json");}}
    // 화면에 보이고 서로 견주는 버전. Application.ProductVersion 은 csproj 의
    // InformationalVersion 을 돌려주는데 그 값이 0.31.0 에 멈춰 있어, 0.34.0 을 깔고도
    // 앱과 state.json 과 점검표가 모두 “0.31.0” 이라고 말했다. 그래서 옛 앱이 그대로
    // 남아 있어도 점검표의 ‘설치된 앱이 최신인지’ 가 늘 정상으로 나왔다(실제로 확인).
    // FileVersion 은 csproj 의 <Version> 을 따라 제대로 올라가므로 그쪽을 쓴다.
    public static string Ver {get{return VerOf(SelfInfo);}}
    // 같은 버전이라도 다른 빌드인지 가리는 값. 점검표의 최신 여부는 이것으로 견준다.
    public static string Build {
      get{
        System.Diagnostics.FileVersionInfo me=SelfInfo;
        return (me==null?"":me.FileVersion+" "+me.ProductVersion);
      }
    }
    static System.Diagnostics.FileVersionInfo SelfInfo {
      get{try{return System.Diagnostics.FileVersionInfo.GetVersionInfo(Application.ExecutablePath);}catch{return null;}}
    }
    // 0.34.0.0 → 0.34.0. 읽지 못하면 예전처럼 ProductVersion 을 쓴다.
    public static string VerOf(System.Diagnostics.FileVersionInfo info){
      try{
        string file=(info==null?null:info.FileVersion);
        if(!string.IsNullOrEmpty(file)){
          string[] bits=file.Split('.');
          if(bits.Length>=3)return bits[0]+"."+bits[1]+"."+bits[2];
          return file;
        }
      }catch{}
      return Application.ProductVersion.Split('+')[0];
    }
    public static string BuildOf(System.Diagnostics.FileVersionInfo info){
      return (info==null?"":info.FileVersion+" "+info.ProductVersion);
    }
    RegisteredWaitHandle commandWait;
    // 처리되지 않은 예외가 났을 때 되돌릴 것을 찾기 위한 자리(Program.Guard 가 쓴다).
    public static Presenter Live;
    public Presenter(EventWaitHandle activation,EventWaitHandle command,EventWaitHandle recorder,bool startRequested,bool quiet){
      Live=this;
      tray=new NotifyIcon{Icon=SystemIcons.Information,Text="다있쌤 · 발표 v"+(Presenter.Ver),Visible=true};
      ContextMenuStrip menu=new ContextMenuStrip();menu.Items.Add("발표 시작",null,delegate{Start();});menu.Items.Add("발표 종료 · 원래 크기",null,delegate{Stop();});menu.Items.Add("집중 모드 켜기 · 끄기",null,delegate{ToggleFocus();});menu.Items.Add("화면에 판서하기 켜기 · 끄기",null,delegate{ToggleBoard();});menu.Items.Add("다있쌤판서통합앱 띄우기 · 닫기",null,delegate{ToggleBar();});menu.Items.Add(new ToolStripSeparator());menu.Items.Add("화면 조각 잘라 붙이기",null,delegate{BeginSnip();});menu.Items.Add("화면 조각 저장하기 · 복사",null,delegate{BeginSnip(true);});menu.Items.Add("클립보드 붙이기",null,delegate{PinClipboard();});menu.Items.Add("녹화 카메라 창 미리 보기",null,delegate{PreviewCamera();});menu.Items.Add("클릭 통과 켜기 · 끄기",null,delegate{ThroughPins();});menu.Items.Add("클릭 통과 모두 해제",null,delegate{UnlockPins();});menu.Items.Add("핀 모두 닫기",null,delegate{ClearPins();});menu.Items.Add(new ToolStripSeparator());menu.Items.Add("사용 방법",null,delegate{ShowHelp();});menu.Items.Add("오류 신고…",null,delegate{ReportBug();});menu.Items.Add("앱 종료",null,delegate{ExitThread();});tray.ContextMenuStrip=menu;tray.DoubleClick+=delegate{ShowHelp();};
      combos=Keys2.Read(StoredKeys());
      Application.ApplicationExit+=delegate{Cleanup();};SystemEvents.SessionEnding+=SessionEnding;SystemEvents.DisplaySettingsChanged+=DisplayChanged;SystemEvents.PowerModeChanged+=PowerChanged;SystemEvents.SessionSwitch+=SessionSwitch;
      // 사이드바가 부른 것이라면 도움말 창을 띄우지 않는다. 명령만 조용히 받는다.
      if(quiet)MakeHelp();else ShowHelp();
      activationWait=ThreadPool.RegisterWaitForSingleObject(activation,delegate(object state,bool timedOut){Dispatch(delegate{Start();if(active)help.Hide();});},null,Timeout.Infinite,false);
      commandWait=ThreadPool.RegisterWaitForSingleObject(command,delegate(object state,bool timedOut){Dispatch(TakeCommand);},null,Timeout.Infinite,false);
      recorderWait=ThreadPool.RegisterWaitForSingleObject(recorder,delegate(object state,bool timedOut){Dispatch(TakeRecorder);},null,Timeout.Infinite,false);
      PublishState();
      // 사이드바가 우리를 띄운 것이라면 명령이 이미 적혀 있다. 이벤트를 놓쳤어도 집어 간다.
      if(quiet)help.BeginInvoke((Action)TakeCommand);
      if(startRequested)help.BeginInvoke((Action)(()=>{Start();if(active)help.Hide();}));
    }
    // 처리되지 않은 예외가 났을 때 화면을 사람이 쓸 수 있는 상태로 되돌린다. 확대된 채
    // 커서가 숨겨져 있으면 컴퓨터를 아예 못 쓰므로 그것부터다. 대화상자는 띄우지 않는다.
    public void Rescue(){
      Dispatch(delegate{
        try{CloseBoard();}catch{}                 // 화면을 덮고 클릭을 받는 창이다. 가장 먼저 걷는다
        try{CloseBar();}catch{}
        try{Stop();}catch{}                       // 배율 1배 · 커서 되살리기 · 포인터/집중 창 닫기
        try{StopBadgeWatch();}catch{}
        try{if(badge!=null&&!badge.IsDisposed){badge.Close();badge.Dispose();}badge=null;}catch{}
        try{CloseCamera();}catch{}
      });
    }
    void Dispatch(Action action){
      if(help==null||help.IsDisposed||exiting)return;
      if(!help.IsHandleCreated){IntPtr unused=help.Handle;}
      if(help.InvokeRequired)help.BeginInvoke(action);else action();
    }
    void SessionEnding(object sender,SessionEndingEventArgs args){Dispatch(Stop);}
    void SessionSwitch(object sender,SessionSwitchEventArgs args){if(args.Reason==SessionSwitchReason.SessionLock||args.Reason==SessionSwitchReason.RemoteDisconnect||args.Reason==SessionSwitchReason.ConsoleDisconnect)Dispatch(Stop);}
    // 디스플레이 구성은 모니터가 잠들거나 DPI 가 바뀌어도 '바뀌었다' 고 알려 온다. 예전에는
    // 발표 중이 아니어도 모달 알림을 띄워 일을 멈춰 세웠다(사용자 보고). 발표 중일 때만,
    // 그것도 막지 않는 트레이 알림으로 알린다. 핀 자리는 언제나 다시 잡아 준다(맥과 같다).
    void DisplayChanged(object sender,EventArgs args){
      if(help==null||help.IsDisposed)return;
      help.BeginInvoke((Action)(()=>{
        PlacePins();
        // 판서하던 화면이 사라졌거나 크기가 바뀌면 자리가 어긋난다. 끝내되 쓴 것은 되살릴 수 있게 남긴다.
        if(board!=null){
          bool there=false;foreach(Screen screen in Screen.AllScreens)if(screen.Bounds==board.Stage)there=true;
          if(!there){CloseBoard();Tell("디스플레이가 바뀌어 판서를 끝냈습니다 · 다시 켜서 ↶ 를 누르면 살아납니다");}
        }
        if(bar!=null)bar.Place();      // 작업 표시줄 자리와 ‘다른 모니터’ 단추를 다시 맞춘다. 붙어 있던 모니터가 빠졌으면 남은 화면으로 온다
        if(!active)return;
        Stop();
        Tell("디스플레이가 바뀌어 발표를 끝냈습니다");
      }));
    }
    void PowerChanged(object sender,PowerModeChangedEventArgs args){if(args.Mode==PowerModes.Suspend)Dispatch(Stop);}
    void ShowHelp(){MakeHelp();help.Show();help.Activate();}
    // 오류 · 개선 의견은 사용자의 오류 취합 센터(Google Apps Script)로 모은다(v0.44.0, 맥 reportBug 와 같은 주소).
    // 앱은 아무것도 보내지 않는다 — 기본 브라우저로 주소만 연다. 비밀 키는 없다.
    void ReportBug(){
      string url="https://script.google.com/macros/s/AKfycbxsRD7vRlEP9oKlvlDDPww8cYaDadTTIp1KrqYWSVU5qE5_gUh3bNUskBhHDlXH6FskvA/exec"
        +"?app=daissam-toolkit&v="+Uri.EscapeDataString(Ver)+"&where="+Uri.EscapeDataString("윈도우 발표 도우미 · 트레이");
      try{System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo{FileName=url,UseShellExecute=true});}
      catch{Tell("브라우저를 열지 못했습니다. 확장 사이드바 아래의 ‘오류 신고’ 를 써 주세요.");}
    }
    // help 창은 명령을 옮겨 줄 UI 스레드 자리이기도 하다. 숨겨 두더라도 반드시 만들어 둔다.
    // 안내 창과 트레이 글씨는 사용자가 정한 조합을 그대로 보여 준다.
    string HelpText(){
      return combos["present"].Label+": 발표 시작 · 종료(앱이 켜져 있으면 늘 듣습니다)\n"
        +"Control + Alt + 휠: 1~4배 실시간 확대\nControl + Alt + Shift + 휠: 집중 모드 원 크기\n"
        +combos["focus"].Label+": 집중 모드 켜기 · 끄기\nEsc: 원래대로, 한 번 더 누르면 발표 종료\n"
        +"\n[화면 조각 핀] 트레이 메뉴 또는 발표 중 단축키\n"
        +combos["snip"].Label+": 영역을 끌어 잘라 화면에 붙이기\n"
        +combos["clip"].Label+": 클립보드의 그림·글을 붙이기\n"
        +combos["clear"].Label+": 핀 모두 닫기\n"
        +combos["unlock"].Label+": 클릭 통과 모두 해제\n"
        +"단축키는 사이드바 ‘발표 → 단축키 안내 · 바꾸기’ 에서 바꿉니다.\n"
        +"핀 위에서 휠 크기, Ctrl+휠 투명도, 오른쪽 클릭 메뉴, Esc 닫기.\n"
        +"✎ 그리기(d): 펜 p · 선 l · 화살표 a · 원 o · 사각형 r ·\n모자이크 m · 글자 t · 클릭 표시 c · 지우개 e ·\n고르기 v · 되돌리기 z\n"
        +"\n[화면에 판서하기] "+combos["board"].Label+"\n화면에 바로 씁니다. 도구 상자는 오른쪽 끝 연필에 마우스를\n올리면 나오고, 압정을 누르면 고정됩니다.\n화면을 넘기거나 프로그램을 바꿀 때는 맨 위의 ‘마우스’(스페이스바)나 ‘지우고 마우스’,\n다시 쓸 때는 화면 끝의 연필을 누릅니다.\n켜 둔 동안에는 Alt+A 를 누를 때마다 쓰기와 마우스를 오가고, Alt+D 는 모두 지우고 새로 씁니다. 쓰는 중의 Esc 는 판서를 끝냅니다.\n확대하며 쓰기: 상자의 − 1.0× + 또는 Control + Alt + 휠. 발표를 켜지 않아도 됩니다. 쓰기 시작하면 화면이 그 자리에 멈추고, 마우스로 바꿔도 보던 곳이 그대로 있습니다.\n"
        +"\n[모니터가 여러 대일 때]\n화면 확대·집중 모드·포인터 원·화면 조각 핀은 모든\n"
        +"모니터에서 됩니다. 확대는 커서가 있는 모니터에만 걸리고\n모니터마다 배율이 따로입니다. "
        +"화면 녹화·업로드·계정 연결은 없습니다.";
    }
    // 사이드바가 보낸 단축키를 받아 둔다. 같은 값이면 안내 글을 다시 만들지 않는다.
    void SetHotkeys(string text){
      var next=Keys2.Read(text);
      bool same=true;
      foreach(string name in Keys2.All)
        if(next[name].Mods!=combos[name].Mods||next[name].Key!=combos[name].Key)same=false;
      if(same)return;
      combos=next;
      try{File.WriteAllText(KeyFile,text,Encoding.UTF8);}catch{}
      if(helpBody!=null&&!helpBody.IsDisposed)helpBody.Text=HelpText();
      BindHotKeys();
      PublishState();
      trayText="";viewDirty=true;
    }
    static string StoredKeys(){try{return File.ReadAllText(KeyFile,Encoding.UTF8);}catch{return "";}}
    void MakeHelp(){
      if(help!=null&&!help.IsDisposed)return;
      help=new HelpForm{Text="다있쌤 · 발표 도우미 v"+(Presenter.Ver)+"   만든이 다있쌤 로디",Size=new Size(452,684),StartPosition=FormStartPosition.CenterScreen,BackColor=Color.FromArgb(250,251,245),Font=new Font("Malgun Gothic",10),MaximizeBox=false};
      Label title=new Label{Text="화면은 크게, 설명은 편안하게.",Location=new Point(24,22),Size=new Size(380,35),Font=new Font("Malgun Gothic",15,FontStyle.Bold)};
      helpBody=new Label{Text=HelpText(),Location=new Point(24,68),Size=new Size(396,482)};
      Label body=helpBody;
      Button start=new Button{Text="발표 시작",Location=new Point(24,564),Size=new Size(170,40)};start.Click+=delegate{Start();if(active)help.Hide();};
      Button stop=new Button{Text="발표 종료",Location=new Point(211,564),Size=new Size(170,40)};stop.Click+=delegate{Stop();};help.Controls.AddRange(new Control[]{title,body,start,stop});help.FormClosing+=delegate(object s,FormClosingEventArgs e){if(!exiting){e.Cancel=true;help.Hide();}};
      help.Pressed=HotKey;
      // 창을 띄우지 않으면 핸들이 안 생긴다. 핸들이 없는 Control 은 InvokeRequired 가 false 를
      // 돌려주어, 사이드바 명령이 UI 스레드가 아니라 스레드풀에서 그대로 실행된다. 저수준 훅과
      // Forms 타이머는 부른 스레드의 메시지 루프에 매달리므로, 그러면 발표가 켜진 척만 하고
      // 아무 일도 일어나지 않는다. 숨어 있어도 핸들은 반드시 만들어 둔다.
      IntPtr unused=help.Handle;
      BindHotKeys();
    }
    // 발표 전에도 들어야 하는 단축키를 창에 붙인다. 발표 중에는 저수준 훅이 먼저 집어
    // 삼키므로(핀 단축키) 두 번 실행되지 않는다. 발표 시작 키는 훅이 그냥 흘려보내므로
    // 발표 중에 눌러도 여기로 와서 '종료' 가 된다.
    void BindHotKeys(){
      if(help==null||help.IsDisposed||!help.IsHandleCreated)return;
      for(int i=0;i<Keys2.All.Length;i++)Native.UnregisterHotKey(help.Handle,i+1);
      for(int i=0;i<Keys2.All.Length;i++){
        Combo combo=combos[Keys2.All[i]];
        // 다른 프로그램이 이미 가진 조합이면 실패한다. 그때는 발표 중에만 듣게 된다.
        Native.RegisterHotKey(help.Handle,i+1,Keys2.Flags(combo.Mods)|0x4000,(uint)combo.Key);
      }
    }
    void HotKey(int id){
      if(id==SwapId){SwapBoard();return;}
      if(id==FreshId){FreshBoard();return;}
      if(id==OutId){ZoomOut();return;}
      string name=(id>=1&&id<=Keys2.All.Length)?Keys2.All[id-1]:null;
      if(name=="present"){if(active&&!quiet)Stop();else{Start();if(active)help.Hide();}}
      else if(name=="focus")ToggleFocus();
      else if(name=="snip")BeginSnip();
      else if(name=="clip")PinClipboard();
      else if(name=="clear")ClearPins();
      else if(name=="unlock")ThroughPins();
      else if(name=="board")SwitchBoard();
    }
    void Start(){
      if(active&&!quiet)return;
      if(quiet){Promote();return;}
      if(!Native.MagInitialize()){MessageBox.Show("확대를 초기화하지 못했습니다. 64비트 Windows 10/11에서 실행하세요.");return;}initialized=true;
      if(!StartHooks()){Stop();MessageBox.Show("전역 마우스 입력을 연결하지 못했습니다.");return;}
      pointer=new PointerWindow();pointer.Ink=Colour(ringHex);pointer.Wear(ringSpan,false);pointer.Show();active=true;focus=false;
      lastX=int.MinValue;lastY=int.MinValue;drawnRadius=-1;viewDirty=true;trayText="";
      StartTimer();UpdateView();PublishState();
    }
    void StartTimer(){timer=new System.Windows.Forms.Timer{Interval=16};timer.Tick+=delegate{UpdateView();};timer.Start();}
    // 판서로 확대해 둔 채 발표를 켰다. 렌즈는 이미 돌고 있으니 훅과 포인터 원만 더한다.
    void Promote(){
      if(!StartHooks()){StopHooks();MessageBox.Show("전역 마우스 입력을 연결하지 못했습니다.");return;}
      quiet=false;pointer=new PointerWindow();pointer.Ink=Colour(ringHex);pointer.Wear(ringSpan,false);pointer.Show();
      SettleBoard();viewDirty=true;UpdateView();PublishState();
    }
    bool StartQuiet(){
      if(!Native.MagInitialize()){Tell("이 화면에서는 확대를 쓸 수 없습니다");return false;}
      initialized=true;active=true;quiet=true;focus=false;
      lastX=int.MinValue;lastY=int.MinValue;drawnRadius=-1;viewDirty=true;trayText="";
      StartTimer();return true;
    }
    // 판서 중의 확대. aim 이면(상자의 단추) 쓰기 시작할 때까지 화면이 마우스를 따라간다.
    public float LevelOf(Rectangle stage){foreach(ZoomLens lens in lenses.Values)if(lens.Area==stage)return lens.Level;return 1f;}
    public void BoardWheel(int delta){if(board!=null&&delta!=0)BoardZoom(LevelOf(board.Stage)+(delta>0?.1f:-.1f),false);}
    public void BoardZoom(float wanted,bool aim){
      if(board==null||board.Busy||snipper!=null||snipping||shooting)return;
      if(board.Slated){board.Say(BoardKit.Slate);return;}
      float from=LevelOf(board.Stage),next=(float)Math.Round(Math.Max(1,Math.Min(Loupe.Most,wanted))*10)/10;
      zoomedAt=Environment.TickCount64;
      if(Math.Abs(next-from)<.01f)return;
      if(!active&&!StartQuiet())return;
      board.Settled();
      Rectangle stage=board.Stage;Point mouse=Cursor.Position;
      if(aim||next<=1)held=null;
      else if(held.HasValue)held=new Point(stage.X+(int)Math.Round(Loupe.Hold(held.Value.X-stage.X,mouse.X-stage.X,from,next,stage.Width)),
                                           stage.Y+(int)Math.Round(Loupe.Hold(held.Value.Y-stage.Y,mouse.Y-stage.Y,from,next,stage.Height)));
      SetLevel(Screen.FromRectangle(stage),next,held??mouse);
      if(LevelOf(stage)!=next){SyncBoard();return;}      // 렌즈를 만들지 못했다(까닭은 SetLevel 이 알렸다)
      viewDirty=true;UpdateView();
      string label=next.ToString("0.0",CultureInfo.InvariantCulture)+"×";
      board.Say(next<=1?"원래 크기":aim?label+" · 쓸 곳으로 마우스를 옮긴 뒤 쓰세요":label);
    }
    // 쓰기 시작했다. 여기서부터 화면을 붙들어 둔다. 펜을 따라 화면이 흐르면 글씨를 쓸 수 없다.
    public void Grip(Point at){
      if(!active||board==null||!board.Writing||board.Slated||held.HasValue||LevelOf(board.Stage)<=1.001f)return;
      held=at;viewDirty=true;UpdateView();
    }
    // 펜을 내려놓아도 보던 화면이 그대로 있게 한다(사용자 요청, 2026-12-26). 마우스를 쓰는 동안에는 화면이 마우스를 따라가야 보이는 곳이 곧 눌리는
    // 곳이므로, 붙들었던 화면을 그대로 두는 길은 하나뿐이다 — 마우스를 붙든 자리로 옮긴다. 다른 모니터에 가 있는 마우스는 데려오지 않는다.
    void SettleMouse(){
      if(!active||board==null||!held.HasValue||LevelOf(board.Stage)<=1.001f)return;
      Rectangle stage=board.Stage;Point to=held.Value;if(!stage.Contains(Cursor.Position))return;
      Native.SetCursorPos(Math.Max(stage.Left,Math.Min(stage.Right-1,to.X)),Math.Max(stage.Top,Math.Min(stage.Bottom-1,to.Y)));
    }
    // 판서가 렌즈와 같은 곳을 보게 한다.
    // Esc 를 누르고 있는 동안. 판서로 켠 확대 화면도 함께 걷는다. 나머지는 뗄 때 CloseBoard 가 한다.
    public void BoardLeaving(){if(quiet)ClearZooms();}
    void SyncBoard(){
      if(board==null||shooting)return;
      foreach(ZoomLens lens in lenses.Values)if(active&&snipper==null&&!snipping&&lens.Area==board.Stage&&lens.Level>1.001f&&lens.Visible){board.Look(lens.Level,lens.Corner);return;}
      board.Look(1,Point.Empty);
    }
    bool StartHooks(){
      bool ok=false;boardHeld=escHeld=false;
      ManualResetEvent ready=new ManualResetEvent(false);
      hookThread=new Thread(delegate(){
        hookThreadId=Native.GetCurrentThreadId();
        mouseCallback=MouseHook;keyCallback=KeyHook;IntPtr module=Native.GetModuleHandle(null);
        mouseHook=Native.SetWindowsHookEx(14,mouseCallback,module,0);keyHook=Native.SetWindowsHookEx(13,keyCallback,module,0);
        ok=mouseHook!=IntPtr.Zero&&keyHook!=IntPtr.Zero;
        ready.Set();
        if(ok){Native.Msg waiting;while(Native.GetMessage(out waiting,IntPtr.Zero,0,0)>0){}}
        if(mouseHook!=IntPtr.Zero){Native.UnhookWindowsHookEx(mouseHook);mouseHook=IntPtr.Zero;}
        if(keyHook!=IntPtr.Zero){Native.UnhookWindowsHookEx(keyHook);keyHook=IntPtr.Zero;}
      });
      hookThread.IsBackground=true;hookThread.Priority=ThreadPriority.AboveNormal;hookThread.Start();
      ready.WaitOne(3000);
      return ok;
    }
    void StopHooks(){
      if(hookThread==null)return;
      Thread gone=hookThread;hookThread=null;
      Native.PostThreadMessage(hookThreadId,0x0012,IntPtr.Zero,IntPtr.Zero);   // WM_QUIT
      gone.Join(1000);
    }
    // 아래 두 콜백은 훅 전용 실에서 돈다. 판단만 하고 일은 UI 실로 넘긴다 — 여기서 창을 만지면 안 된다.
    IntPtr MouseHook(int code,IntPtr message,IntPtr data){
      // 조각 내기 화면이 떠 있는 동안은 멈춘 그림이라 배율을 바꿀 이유가 없다.
      if(code>=0&&active&&snipper==null&&!snipping&&message.ToInt32()==0x020A
         &&(Native.GetAsyncKeyState(0x11)&0x8000)!=0&&(Native.GetAsyncKeyState(0x12)&0x8000)!=0){
        Native.Mouse mouse=(Native.Mouse)Marshal.PtrToStructure(data,typeof(Native.Mouse));short delta=(short)(mouse.mouseData>>16);
        bool shift=(Native.GetAsyncKeyState(0x10)&0x8000)!=0;
        Dispatch(delegate{Wheel(delta,shift);});
        return new IntPtr(1);
      }
      return Native.CallNextHookEx(mouseHook,code,message,data);
    }
    void Wheel(short delta,bool shift){
      if(!active||snipper!=null||snipping)return;
      if(focus&&shift){focusRadius=Math.Max(70,Math.Min(460,focusRadius+(delta>0?12:-12)));UpdateView();return;}
      Native.Point p;if(!Native.GetCursorPos(out p))return;
      Point at=new Point(p.X,p.Y);Screen here=Screen.FromPoint(at);
      if(board!=null&&board.Writing&&board.Stage==here.Bounds){BoardWheel(delta);return;}
      SetLevel(here,(float)Math.Round(Math.Max(1,Math.Min(4,LevelAt(here)+(delta>0?.1f:-.1f)))*10)/10,at);
      viewDirty=true;UpdateView();
    }
    float LevelAt(Screen where){ZoomLens lens;return lenses.TryGetValue(where.DeviceName,out lens)?lens.Level:1f;}
    bool AnyZoom(){foreach(ZoomLens lens in lenses.Values)if(lens.Level>1.001f)return true;return false;}
    void SetLevel(Screen where,float level,Point cursor){
      ZoomLens lens;
      if(!lenses.TryGetValue(where.DeviceName,out lens)){
        if(level<=1.001f)return;
        lens=new ZoomLens(where.Bounds);
        IntPtr made=lens.Handle;   // 여기서 창과 Magnifier 컨트롤이 만들어진다
        if(!lens.Ready){lens.Dispose();Tell("이 화면에서는 확대를 쓸 수 없습니다");return;}
        lenses[where.DeviceName]=lens;
        lensLeave=new IntPtr[0];   // 새 렌즈에도 제외 목록을 건넨다
      }
      lens.Level=level;
      if(level<=1.001f){if(lens.Visible)lens.Hide();return;}
      if(!lens.Look(level,cursor)){lens.Level=1;if(lens.Visible)lens.Hide();Tell("확대에 실패해 원래 크기로 되돌렸습니다");return;}
      SyncLensLeave();
      if(!lens.Visible)ShowLens(lens);
    }
    // 렌즈를 보이기 전에 새 그림을 받게 하고, 보인 뒤에는 우리 표시들을 렌즈 위로 다시 올린다.
    void ShowLens(ZoomLens lens){lens.Repaint();TuckLens(lens,RaiseOurs());lens.Show();TuckLenses();}
    void ClearZooms(){foreach(ZoomLens lens in lenses.Values){lens.Level=1;if(lens.Visible)lens.Hide();}}
    IntPtr[] OverlayWindows(bool withLenses){
      System.Collections.Generic.List<IntPtr> ours=new System.Collections.Generic.List<IntPtr>();
      Action<Form> add=delegate(Form form){if(form!=null&&!form.IsDisposed&&form.IsHandleCreated)ours.Add(form.Handle);};
      add(spot);foreach(PinForm pin in pins)add(pin);add(board);add(pointer);add(cameraView);add(badge);add(bar);if(bar!=null)add(bar.Tip);if(board!=null)add(board.LodgeWindow);
      if(withLenses)foreach(ZoomLens lens in lenses.Values)add(lens);
      return ours.ToArray();
    }
    void SyncLensLeave(){
      IntPtr[] wanted=OverlayWindows(true);
      bool same=wanted.Length==lensLeave.Length;
      for(int i=0;same&&i<wanted.Length;i++)if(wanted[i]!=lensLeave[i])same=false;
      if(same)return;
      lensLeave=wanted;
      foreach(ZoomLens lens in lenses.Values)lens.LeaveOut(wanted);
    }
    int LayerOf(IntPtr window){
      if(spot!=null&&spot.IsHandleCreated&&spot.Handle==window)return 2;
      if(pointer!=null&&pointer.IsHandleCreated&&pointer.Handle==window)return 3;
      if(board!=null&&board.IsHandleCreated&&board.Handle==window)return 0;
      foreach(PinForm pin in pins)if(!pin.IsDisposed&&pin.IsHandleCreated&&pin.Handle==window)return 1;
      return 4;
    }
    // 지금 화면에서 앞에 있는 것부터 우리 창들을 훑는다. 다 찾으면 멈추므로 맨 위 창 몇 개만 본다.
    void Stacked(out List<IntPtr> windows,out List<int> layers){
      List<IntPtr> ours=new List<IntPtr>(OverlayWindows(false));
      windows=new List<IntPtr>(ours.Count);layers=new List<int>(ours.Count);
      for(IntPtr window=Native.GetTopWindow(IntPtr.Zero);window!=IntPtr.Zero&&ours.Count>0;window=Native.GetWindow(window,2))   // GW_HWNDNEXT
        if(ours.Remove(window)){windows.Add(window);layers.Add(LayerOf(window));}
      foreach(IntPtr window in ours){windows.Add(window);layers.Add(LayerOf(window));}   // 훑는 사이 자리가 바뀌어 놓친 것
    }
    // 겹침 순서를 아래에서 위로 다시 쌓는다(판서 → 핀 → 집중 덮개 → 포인터 원 → 카메라 · 녹화 표시기 · 통합앱 막대). BringToFront 는 창을 활성화하므로 쓰지 않는다.
    // 핀끼리는 지금 앞뒤를 그대로 둔다. 맨 아래에 놓인 창을 돌려준다.
    // 0x0200(SWP_NOOWNERZORDER): 막대는 판서 중에 판서에 딸린 창이다. 이것이 없으면 하나를 옮길 때 다른 하나가 딸려 와, 판서가 핀을 덮는다.
    const uint Quietly=0x0213;             // 크기 · 자리 · 활성 창은 그대로
    IntPtr RaiseOurs(){
      List<IntPtr> windows;List<int> layers;Stacked(out windows,out layers);
      IntPtr lowest=IntPtr.Zero;
      foreach(int i in InkShape.Restack(layers)){
        if(lowest==IntPtr.Zero)lowest=windows[i];
        Native.SetWindowPos(windows[i],new IntPtr(-1),0,0,0,0,Quietly);
      }
      return lowest;
    }
    // 핀을 누르거나 새로 붙이면 그 핀이 포인터 원 위로 올라온다. 프레임마다 순서만 보고, 어긋났을 때만 바로잡는다.
    // 예전에는 집중 모드에서 마우스가 움직일 때마다 핀을 BringToFront 로 끌어올려, 핀이 글쇠를 빼앗고 원을 가렸다.
    // 핀은 건드리지 않고 위로 갈 것만 올린다 — 핀끼리 앞뒤가 뒤섞이거나 열려 있는 핀 메뉴를 덮으면 안 된다.
    long orderAgain=0;
    void KeepOrder(){
      List<IntPtr> windows;List<int> layers;Stacked(out windows,out layers);
      if(InkShape.Tidy(layers))return;
      long now=Environment.TickCount64;if(now<orderAgain)return;orderAgain=now+100;   // 창이 말을 듣지 않아도 프레임마다 매달리지 않는다
      int desk=layers.IndexOf(0),under=layers.LastIndexOf(1);
      if(desk>=0&&desk<under)Native.SetWindowPos(windows[desk],windows[under],0,0,0,0,Quietly);   // 판서는 맨 아래 핀 바로 밑으로
      foreach(int i in InkShape.Restack(layers))if(layers[i]>=2)Native.SetWindowPos(windows[i],new IntPtr(-1),0,0,0,0,Quietly);
    }
    // 렌즈를 우리 표시들 바로 밑에 끼워 넣는다. 맨 위로 올렸다가 표시들을 다시 올리면 그 찰나에 렌즈가 핀을 덮어 깜박인다
    // (사용자 보고: 확대 중 핀이 깜박임. 실측: 렌즈가 핀 위에 있던 순간이 3초에 2,702번). 이렇게 하면 렌즈가 표시들 위로 가는 순간이 없다.
    void TuckLens(ZoomLens lens,IntPtr lowest){
      Native.SetWindowPos(lens.Handle,lowest!=IntPtr.Zero?lowest:new IntPtr(-1),0,0,0,0,0x0013);
    }
    void TuckLenses(){
      IntPtr lowest=RaiseOurs();
      foreach(ZoomLens lens in lenses.Values)if(lens.Visible)TuckLens(lens,lowest);
    }
    // 실제로 보이면서 보이는 렌즈를 가리는 창인가. 시스템에는 숨김(cloaked) 상태로 늘 맨 위에 있는 창이 있다
    // (ThumbnailDeviceHelperWnd 1x1). 이것까지 낯선 창으로 치면 프레임마다 겹침 순서를 다시 쌓게 된다.
    bool CoversLens(IntPtr window){
      int cloaked;
      if(Native.DwmGetWindowAttribute(window,14,out cloaked,4)==0&&cloaked!=0)return false;   // DWMWA_CLOAKED
      Native.Rect box;if(!Native.GetWindowRect(window,out box))return false;
      Rectangle area=Rectangle.FromLTRB(box.Left,box.Top,box.Right,box.Bottom);
      foreach(ZoomLens lens in lenses.Values)if(lens.Visible&&lens.Area.IntersectsWith(area))return true;
      return false;
    }
    // 프레임마다: 렌즈 그림을 새로 받고, 다른 프로그램의 맨 위 창(메뉴 · 풍선말)이 렌즈 위로 올라왔으면 되찾는다.
    // 위에 있는 창을 훑어 낯선 창이 있을 때만 다시 쌓는다. 그래야 평소에는 SetWindowPos 를 부르지 않는다.
    void KeepLenses(){
      int shown=0;
      foreach(ZoomLens lens in lenses.Values)if(lens.Visible){lens.Repaint();shown++;}
      if(shown==0)return;
      SyncLensLeave();
      uint me=(uint)Environment.ProcessId;bool stranger=false;int left=shown;
      for(IntPtr window=Native.GetTopWindow(IntPtr.Zero);window!=IntPtr.Zero&&left>0&&!stranger;window=Native.GetWindow(window,2)){   // GW_HWNDNEXT
        if(!Native.IsWindowVisible(window))continue;
        bool isLens=false;
        foreach(ZoomLens lens in lenses.Values)if(lens.Visible&&lens.Handle==window)isLens=true;
        if(isLens){left--;continue;}
        uint owner;Native.GetWindowThreadProcessId(window,out owner);
        if(owner!=me&&CoversLens(window))stranger=true;
      }
      if(stranger)TuckLenses();
    }
    void EscapeKey(){
      if(!active)return;
      if(AnyZoom()||focus){ClearZooms();SetFocusMode(false);viewDirty=true;UpdateView();}
      else Stop();
    }
    bool boardHeld=false,escHeld=false;      // 훅에는 꾹 누른 글쇠가 되풀이해 온다. 뗄 때까지 한 번만 듣지 않으면 쓰기와 마우스가 잇달아 뒤집히고, 확대에 이어 발표까지 꺼진다
    IntPtr KeyHook(int code,IntPtr message,IntPtr data){
      if(code>=0&&(message.ToInt32()==0x101||message.ToInt32()==0x105)){int up=Marshal.ReadInt32(data);if(up==combos["board"].Key)boardHeld=false;if(up==0x1B)escHeld=false;}
      if(snipper!=null||snipping)return Native.CallNextHookEx(keyHook,code,message,data);
      if(code>=0&&active&&message.ToInt32()==0x100){
        int key=Marshal.ReadInt32(data);
        // 지금 눌려 있는 수정 키. 정해 둔 것과 **정확히** 같을 때만 우리 단축키로 본다.
        // Ctrl+Alt+F 로 정했다면 Ctrl+Alt+Shift+F 는 다른 조합이고, Windows 키를 함께
        // 누른 것도 우리 것이 아니다(운영체제가 먼저 가져가야 한다).
        int mods=((Native.GetAsyncKeyState(0x11)&0x8000)!=0?1:0)
                |((Native.GetAsyncKeyState(0x12)&0x8000)!=0?2:0)
                |((Native.GetAsyncKeyState(0x10)&0x8000)!=0?4:0)
                |((((Native.GetAsyncKeyState(0x5B)|Native.GetAsyncKeyState(0x5C))&0x8000)!=0)?8:0);
        if(combos["focus"].Matches(mods,key)){Dispatch(ToggleFocus);return new IntPtr(1);}
        if(combos["snip"].Matches(mods,key)){Dispatch(BeginSnip);return new IntPtr(1);}
        if(combos["clip"].Matches(mods,key)){Dispatch(PinClipboard);return new IntPtr(1);}
        if(combos["clear"].Matches(mods,key)){Dispatch(ClearPins);return new IntPtr(1);}
        if(combos["unlock"].Matches(mods,key)){Dispatch(ThroughPins);return new IntPtr(1);}
        if(combos["board"].Matches(mods,key)){if(!boardHeld){boardHeld=true;Dispatch(SwitchBoard);}return new IntPtr(1);}
        if(key==0x1B){
          // 핀을 고른 상태의 Esc 는 그 핀 하나만 닫는다. 여기서 삼키면 핀마다 닫을 길이 없다.
          if(Form.ActiveForm is PinForm||Form.ActiveForm is LodgeForm)return Native.CallNextHookEx(keyHook,code,message,data);
          // 한 번에 한 걸음: 판서 → 확대 · 집중 → 발표.
          if(!escHeld){escHeld=true;if(board!=null&&board.Writing)Dispatch(CloseBoard);else Dispatch(EscapeKey);}
          return new IntPtr(1);
        }
      }
      return Native.CallNextHookEx(keyHook,code,message,data);
    }
    void ToggleFocus(){
      // 집중 모드는 화면을 키워야 그릴 수 있다. 발표를 먼저 켜고 이어서 집중 모드로 들어간다.
      // 예전에는 여기서 막는 경고창을 띄웠고, 그 창이 트레이 조작을 전부 삼켰다.
      if(!active||quiet){Start();if(!active||quiet)return;SetFocusMode(true);UpdateView();return;}
      SetFocusMode(!focus);UpdateView();
    }
    void SetFocusMode(bool wanted){
      if(focus==wanted)return;
      focus=wanted;
      viewDirty=true;
      if(!focus){if(spot!=null){spot.Close();spot.Dispose();spot=null;}PublishState();return;}
      PublishState();
      spot=new SpotlightWindow(Screen.FromPoint(Cursor.Position).Bounds,focusDim);spot.Show();KeepOrder();viewDirty=true;
    }
    void UpdateView(){
      // 조각을 내는 동안에는 발표 표시를 숨겨 둔다. 여기서 막지 않으면 다음 틱에 도로 올라온다.
      if(!active||snipper!=null||snipping||shooting)return;Native.Point p;if(!Native.GetCursorPos(out p))return;
      if(quiet)SyncOut();
      // 원래 크기로 돌아온 채 잠시 지나면 조용히 켠 확대를 끈다.
      if(quiet&&!AnyZoom()&&Environment.TickCount64-zoomedAt>2000){Stop();return;}
      KeepLenses();KeepOrder();
      if(!viewDirty&&p.X==lastX&&p.Y==lastY&&focus==drawnFocus&&focusRadius==drawnRadius)return;
      viewDirty=false;lastX=p.X;lastY=p.Y;drawnFocus=focus;drawnRadius=focusRadius;
      // 모니터가 여러 대면 커서가 있는 모니터를 기준으로 삼는다. 예전에는 주 모니터를 벗어나면
      // 확대를 풀고 표시를 숨겨 버려서, 둘째 모니터에서는 아무것도 쓸 수 없었다.
      Screen here=Screen.FromPoint(new Point(p.X,p.Y));
      Rectangle stage=here.Bounds;
      // 집중 모드에서는 포인터 원이 밝은 구멍의 테두리가 된다. 핀 위에서도 어디를 가리키는지 보인다.
      if(pointer!=null){pointer.Wear(focus?focusRadius*2+PointerWindow.Frame:ringSpan,focus);if(!pointer.Visible)pointer.Show();}
      if(spot!=null&&!spot.Visible)spot.Show();
      if(spot!=null)spot.Cover(stage);
      // 커서가 있는 모니터의 렌즈만 커서를 따라간다. 다른 모니터의 렌즈는 배율과 보던 자리를 그대로 둔다(모니터별 독립).
      float zoom=LevelAt(here);ZoomLens lens;
      Point look=new Point(p.X,p.Y),at=look;
      // 확대한 채 쓰기 시작했으면(Grip) 화면을 붙들어 둔다. 판서하는 모니터를 떠난 동안에도 붙든 자리는 그대로다.
      if(board==null||!board.Writing||LevelOf(board.Stage)<=1.001f)held=null;
      else if(board.Stage==stage&&held.HasValue)look=held.Value;
      if(zoom>1.001f&&lenses.TryGetValue(here.DeviceName,out lens))lens.Look(zoom,look);
      SyncBoard();
      // 화면을 붙들어 두었어도 원과 구멍은 마우스를 따라간다. 덮개가 판서보다 위라, 붙든 자리에 두면 쓰는 곳이 어둡다.
      if(pointer!=null)pointer.Location=new Point(at.X-pointer.Half,at.Y-pointer.Half);
      if(spot!=null)spot.Focus(at,focusRadius);
      // 트레이 글씨는 셸에 알림을 보내는 호출이다. 바뀔 때만 건드린다.
      string wanted="다있쌤 "+zoom.ToString("0.0")+"×"+(focus?" · 집중":"")+" · Esc 종료 · "+combos["focus"].Label+" 집중";
      if(trayText!=wanted){trayText=wanted;tray.Text=wanted;}
    }
    void Stop(){
      active=false;quiet=false;held=null;if(timer!=null){timer.Stop();timer.Dispose();timer=null;}
      StopHooks();
      // 렌즈는 MagUninitialize 전에 치운다. 그 뒤에는 Magnifier 창 클래스가 사라진다.
      foreach(ZoomLens lens in lenses.Values){lens.Close();lens.Dispose();}lenses.Clear();lensLeave=new IntPtr[0];
      if(initialized){Native.MagUninitialize();initialized=false;}
      if(pointer!=null){pointer.Close();pointer.Dispose();pointer=null;}
      if(spot!=null){spot.Close();spot.Dispose();spot=null;}focus=false;
      SyncBoard();PlacePins();
      if(tray!=null)tray.Text="다있쌤 · 발표";
      PublishState();
    }
    // 사이드바가 읽는 현재 상태. 버튼이 켜졌는지 꺼졌는지를 이 파일 하나로 알린다.
    public void PublishState(){
      SyncWheelHook();SyncOut();if(bar!=null)bar.Stir();
      int through=0;foreach(PinForm pin in pins)if(pin.Through)through++;
      try{
        File.WriteAllText(StateFile,JsonSerializer.Serialize(new{
          presenting=active&&!quiet,focus=focus,pins=pins.Count,through=through,hotkeys=active&&!quiet?4:0,keys=Keys2.Text(combos),board=board!=null&&board.Writing,boardKey=combos["board"].Text(),boardSwap=swap!=0?"alt+"+(char)swap:"",boardFresh=fresh!=0?"alt+"+(char)fresh:"",suite=bar!=null,badge=badge!=null&&!badge.IsDisposed,
          camera=cameraView!=null&&!cameraView.IsDisposed&&cameraView.Visible,
          // 앱이 마지막으로 건넨 말. 트레이 풍선이 윈도우 설정 때문에 안 보일 수 있어 여기에도 둔다.
          notice=notice,noticeAt=noticeAt,noticeAtMs=noticeAtMs,
          snipTicket=lastSnipTicket,snipFile=lastSnipFile,
          version=Presenter.Ver,started=DateTime.Now.ToString("HH:mm:ss")}),Encoding.UTF8);
      }catch{}
    }
    // 이벤트로 깨어나 명령 파일을 읽는다. 값은 확장이 모두 문자열로 보낸다.
    void TakeCommand(){
      string raw;
      try{raw=File.ReadAllText(CommandFile,Encoding.UTF8);}catch{return;}
      string action=null,ring=null,ringSize=null,dim=null,at=null,keys=null,ticket=null;
      try{
        using(JsonDocument document=JsonDocument.Parse(raw)){
          JsonElement root=document.RootElement,node;
          if(root.TryGetProperty("action",out node))action=node.GetString();
          if(root.TryGetProperty("ring",out node))ring=node.GetString();
          if(root.TryGetProperty("ringSize",out node))ringSize=node.GetString();
          if(root.TryGetProperty("dim",out node))dim=node.GetString();
          if(root.TryGetProperty("at",out node))at=node.GetString();
          if(root.TryGetProperty("keys",out node))keys=node.GetString();
          if(root.TryGetProperty("ticket",out node)&&node.ValueKind==JsonValueKind.String)ticket=node.GetString();
        }
      }catch{return;}
      // 오래된 명령은 무시한다. 다음에 앱을 직접 켤 때 옛 명령이 되살아나면 안 된다.
      long stamp;
      if(at!=null&&long.TryParse(at,NumberStyles.Integer,CultureInfo.InvariantCulture,out stamp)
         &&DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()-stamp>30000){try{File.Delete(CommandFile);}catch{}return;}
      // 같은 명령을 이벤트와 시작 때 두 번 실행하지 않도록 먼저 치운다.
      try{File.Delete(CommandFile);}catch{}
      float number;
      if(ring!=null)ringHex=ring;
      if(ringSize!=null&&float.TryParse(ringSize,NumberStyles.Float,CultureInfo.InvariantCulture,out number))ringSpan=(int)Math.Max(16,Math.Min(280,Math.Round(number*2)));
      if(dim!=null&&float.TryParse(dim,NumberStyles.Float,CultureInfo.InvariantCulture,out number))focusDim=Math.Max(0f,Math.Min(.9f,number));
      if(keys!=null)SetHotkeys(keys);
      ApplyKnobs();
      switch(action){
        case "start": Start(); break;
        case "stop": Stop(); break;
        case "focus-on": if(!focus)ToggleFocus(); break;
        case "focus-off": if(active&&focus)SetFocusMode(false); break;
        case "focus": ToggleFocus(); break;
        case "snip": BeginSnip(); break;
        // 도크의 ‘선택 영역 캡처’. 브라우저 탭이 아니라 화면 전체에서 고른다(다른 앱·다른 모니터도).
        case "snip-save": BeginSnip(true,CleanTicket(ticket)); break;
        case "board": ToggleBoard(); break;
        case "suite": if(bar==null)ShowBar(Screen.FromPoint(Cursor.Position).DeviceName,6);else bar.Greet(4); break;
        case "suite-off": CloseBar(); break;
        case "pin-clip": PinClipboard(); break;
        case "pins-clear": ClearPins(); break;
        case "pins-unlock": UnlockPins(); break;
        case "pins-through": ThroughPins(); break;
      }
      if(active)UpdateView();
      PublishState();
    }
    // 확장이 녹화를 시작·갱신·끝낼 때 온다. 표시기 창은 화면 녹화에 담기지 않는다.
    void TakeRecorder(){
      string raw;
      try{raw=File.ReadAllText(RecorderFile,Encoding.UTF8);}catch{return;}
      try{File.Delete(RecorderFile);}catch{}
      string action="update",time="00:00",cameraName="",cameraView=null;bool paused=false,camera=false;
      try{
        using(JsonDocument document=JsonDocument.Parse(raw)){
          JsonElement root=document.RootElement,node;
          if(root.TryGetProperty("action",out node))action=node.GetString();
          if(root.TryGetProperty("time",out node))time=node.GetString();
          if(root.TryGetProperty("paused",out node))paused=node.GetString()=="1";
          if(root.TryGetProperty("camera",out node))camera=node.GetString()=="1";
          if(root.TryGetProperty("cameraView",out node))cameraView=node.GetString();
          if(root.TryGetProperty("cameraName",out node))cameraName=node.GetString();
          if(root.TryGetProperty("display",out node)){string where_=node.GetString();if(!string.IsNullOrEmpty(where_))recordDisplay=where_;}
        }
      }catch{return;}
      if(action=="hide"){
        StopBadgeWatch();
        if(badge!=null&&!badge.IsDisposed){badge.Close();badge.Dispose();}
        badge=null;CloseCamera();recordDisplay="";PublishState();return;
      }
      if(badge==null||badge.IsDisposed){
        badge=new BadgeForm();
        badge.Pressed=delegate(string which){
          // 앱과 확장은 서로 다른 프로세스다. 누른 것을 파일로 남기면 도우미가 집어 올린다.
          try{File.WriteAllText(RecorderButtonFile,"{\"button\":\""+which+"\"}",Encoding.UTF8);}catch{}
          if(which=="stop"||which=="cancel"){if(badge!=null&&!badge.IsDisposed){badge.Close();badge.Dispose();}badge=null;PublishState();}
        };
      }
      badge.Show(time,paused,camera,ScreenForCapture(recordDisplay));
      // 녹화 창이 말없이 사라지면 표시기와 카메라 창이 화면에 그대로 남는다. 12초 동안
      // 소식이 없으면 스스로 거둔다.
      StopBadgeWatch();
      badgeWatch=new System.Windows.Forms.Timer{Interval=12000};
      // 녹화가 도는 동안의 기준은 위의 12초 그대로다. 그런데 'show' 를 받은 뒤 첫 'update'
      // 가 오기까지는 확장이 recorder 알림을 하나도 보내지 않는다(record.js: badge('show')
      // → appCameraUp() → countdown() → 창 내리기 → recorder.start() → 그때 비로소 tick 이
      // badge('update') 를 보낸다). 그 공백은 윈도우에서 실측 기준 appCameraUp() 최악 12.4초
      // (상태 질의 한 번이 프로세스 하나라 12×220ms 가정이 성립하지 않는다) + 카운트다운
      // 최대 10초 + 0.42초다. 12초로 두면 이 시계가 그 공백 안에서 울어, 녹화가 막 시작되는
      // 순간 표시기와 카메라 창을 거둬 버린다 — 녹화본에 카메라가 안 담기고 멈출 자리도
      // 없어진다. 그래서 첫 소식까지만 넉넉히 둔다. 창이 갑자기 사라지는 경우는 record.js 의
      // pagehide 와 서비스 워커의 windows.onRemoved 가 즉시 처리한다(v0.36.1 의 세 겹).
      if(action=="show")badgeWatch.Interval=30000;
      badgeWatch.Tick+=delegate{
        StopBadgeWatch();
        if(badge!=null&&!badge.IsDisposed){badge.Close();badge.Dispose();}
        badge=null;CloseCamera();recordDisplay="";PublishState();
      };
      badgeWatch.Start();
      // 전체 화면 녹화에서 카메라를 켜면 동그란 카메라 창을 띄운다. 이 창은 녹화에 담긴다.
      // 값이 없는 알림(1초마다 오는 시간 갱신)에는 손대지 않는다. 건드리면 띄운 창이 바로 닫힌다.
      if(cameraView=="1")OpenCamera(cameraName);else if(cameraView!=null)CloseCamera();
      PublishState();
    }
    void StopBadgeWatch(){
      if(badgeWatch==null)return;
      try{badgeWatch.Stop();badgeWatch.Dispose();}catch{}
      badgeWatch=null;
    }
    // 확장이 준 "<크롬이 부르는 이름>|<가로>x<세로>(픽셀)" 로 그 모니터를 찾는다.
    // ① 픽셀 크기가 같은 모니터 ② 이름 안의 번호로 고른 모니터. 둘 다 아니면 null
    // (그때는 마우스가 있는 모니터에 띄운다).
    public static Screen ScreenForCapture(string text){
      if(string.IsNullOrEmpty(text))return null;
      try{
        string[] parts=text.Split('|');
        if(parts.Length>1){
          string[] wh=parts[1].Split('x');
          int w,h;
          if(wh.Length==2&&int.TryParse(wh[0],out w)&&int.TryParse(wh[1],out h)&&w>0){
            List<Screen> fitting=new List<Screen>();
            foreach(Screen one in Screen.AllScreens)
              if(Math.Abs(one.Bounds.Width-w)<=4&&Math.Abs(one.Bounds.Height-h)<=4)fitting.Add(one);
            if(fitting.Count==1)return fitting[0];
            // 똑같은 크기의 모니터가 여럿이면 마우스가 있는 쪽을 고른다.
            if(fitting.Count>1){
              System.Drawing.Point here=Cursor.Position;
              foreach(Screen one in fitting)if(one.Bounds.Contains(here))return one;
              return fitting[0];
            }
          }
        }
        string[] bits=parts[0].Split(':');
        int at;
        if(bits.Length>1&&int.TryParse(bits[1],out at)&&at>=0&&at<Screen.AllScreens.Length)return Screen.AllScreens[at];
      }catch{}
      return null;
    }
    void OpenCamera(string name){
      if(cameraView!=null&&!cameraView.IsDisposed)return;
      // 확장이 '화면 전체를 담는다' 고 알려 줬는데(recordDisplay 가 있음) 그 모니터를 못
      // 가렸으면 띄우지 않는다(엉뚱한 모니터에 뜨면 영상에 카메라가 안 남는다).
      // 탭·창을 담을 때는 recordDisplay 가 비어 있다 — 그때는 어디 떠 있어도 되므로 띄운다.
      Screen onScreen=ScreenForCapture(recordDisplay);
      if(!string.IsNullOrEmpty(recordDisplay)&&Screen.AllScreens.Length>1&&onScreen==null){
        Tell("녹화 중인 모니터를 가리지 못해 카메라를 영상 안에 담습니다");
        return;
      }
      CameraForm view=new CameraForm();
      // 첫 그림은 BeginInvoke 로 UI 실로 건너와야 한다. 그런데 Form 은 Show() 를 하기 전까지
      // 창 손잡이가 없고(IsHandleCreated=false), 그림이 오는 자리가 손잡이가 없으면 건너오기를
      // 통째로 건너뛴다. 그래서 Ready 가 한 번도 불리지 않고 — Ready 가 바로 Show() 를 부르는
      // 자리다 — 2.2초 뒤 giveUp 이 거두었다. 윈도우에서 동그란 카메라 창이 한 번도 뜨지 않은
      // 까닭이다. 손잡이를 먼저 만들어 둔다. 창은 아직 보이지 않는다(Visible 은 Show() 에서 켜진다).
      if(view.Handle==IntPtr.Zero){view.Dispose();return;}
      // 첫 그림이 들어와야 창을 띄우고 '띄웠다' 고 알린다. 확장은 그 표시를 보고 영상에
      // 합칠지 정한다. 늦게 뜨면 둘 다 보이므로, 2.2초 안에 못 열면 아예 포기한다.
      view.Ready=delegate{
        if(cameraView!=view)return;
        view.Place(onScreen);view.Show();PublishState();
      };
      cameraView=view;
      view.Begin(name);
      System.Windows.Forms.Timer giveUp=new System.Windows.Forms.Timer{Interval=2200};
      giveUp.Tick+=delegate{
        giveUp.Stop();giveUp.Dispose();
        if(cameraView==view&&!view.Visible)CloseCamera();
      };
      giveUp.Start();
    }
    // 녹화 전에 한 번 열어 보는 자리. 카메라를 쓸 수 있는지 미리 확인할 수 있다.
    void PreviewCamera(){
      if(cameraView!=null&&!cameraView.IsDisposed){CloseCamera();return;}
      OpenCamera("");
      System.Windows.Forms.Timer shut=new System.Windows.Forms.Timer{Interval=6000};
      shut.Tick+=delegate{shut.Stop();shut.Dispose();CloseCamera();};
      shut.Start();
    }
    void CloseCamera(){
      if(cameraView==null)return;
      CameraForm gone=cameraView;cameraView=null;
      try{if(!gone.IsDisposed){gone.Close();gone.Dispose();}}catch{}
    }
    // 사이드바의 조절값을 지금 떠 있는 창에 반영한다.
    void ApplyKnobs(){
      if(pointer!=null)pointer.Ink=Colour(ringHex);   // 크기는 UpdateView 가 모드에 맞춰 입힌다
      if(spot!=null)spot.Opacity=focusDim;
      viewDirty=true;
    }
    static Color Colour(string hex){
      string text=(hex??"").Trim();
      if(text.StartsWith("#"))text=text.Substring(1);
      int value;
      if(text.Length!=6||!int.TryParse(text,NumberStyles.HexNumber,CultureInfo.InvariantCulture,out value))return Color.FromArgb(222,243,155);
      return Color.FromArgb((value>>16)&0xff,(value>>8)&0xff,value&0xff);
    }
    // 화면에 판서하기 ----------------------------------------------------------
    PinForm.BoardForm board;List<PinForm.BoardForm.Kept> boardLeft=new List<PinForm.BoardForm.Kept>();Point? held;bool shooting=false;      // boardLeft: 끝냈거나 다른 모니터로 옮기면서 그 화면에 두고 온 것
    // 쉬고 있을 때 도크의 ✎ 나 단축키를 누르면 끝내지 않고 이어 쓴다. 상태의 board 도 ‘지금 쓰는 중’ 이라는 뜻이다.
    // 마우스가 다른 모니터로 갔으면 판서를 그 화면으로 데려온다.
    void ToggleBoard(){
      if(board==null)OpenBoard();
      else if(board.Writing)CloseBoard();
      else if(Screen.FromPoint(Cursor.Position).Bounds!=board.Stage)MoveBoard(Screen.FromPoint(Cursor.Position),true);
      else board.Write();
    }
    // 단축키(Ctrl+Alt+W, 켜 둔 동안에는 Alt+A 도). 켜고 나면 쓰기와 마우스를 오간다. 끝내는 것은 Esc 와 상자의 ✕, 그리고 도크 · 메뉴의 ✎.
    void SwitchBoard(){
      if(board==null||!board.Writing){
        PinForm.BoardForm old=board;ToggleBoard();
        // 글쇠로 돌아오면 보던 화면을 그대로 붙든다(사용자 요청, 2026-12-26). 연필을 눌러 돌아오면 마우스가 화면 끝에 있으므로 쓰기 시작할 때까지 따라간다.
        if(old!=null&&board==old)Grip(Cursor.Position);
      }else if(snipper==null&&!snipping&&!board.Busy)board.Tap("mouse");
    }
    // 판서를 켜 둔 동안에만 듣는 짧은 글쇠(사용자 요청, 2026-12-26). 왼손 엄지와 A 로 쓰기와 마우스를 오간다. 끝내면 곧바로 돌려준다 —
    // 늘 쥐고 있으면 다른 프로그램의 같은 글쇠를 빼앗는다. 다른 프로그램이 이미 가졌으면 Alt+Q, 그것도 안 되면 Ctrl+Alt+W 만 남는다.
    // 쓰기와 마우스를 오갈 때는 건드리지 않는다. 누르고 있는 사이에 놓으면 되풀이 신호가 뒤의 앱으로 들어간다.
    const int SwapId=40;static readonly int[] SwapKeys={0x41,0x51};int swap=0;
    // 같은 때만 듣는 ‘모두 지우고 새로 쓰기’(사용자 요청, 2026-12-26). A 에 바로 붙은 S 는 빗눌리면 쓴 것이 지워지므로 한 칸 건너 D 다. 못 얻으면 Alt+E.
    const int FreshId=42;static readonly int[] FreshKeys={0x44,0x45};int fresh=0;
    void SyncSwap(){
      if(help==null||help.IsDisposed||!help.IsHandleCreated)return;
      swap=TakeKey(SwapId,swap,SwapKeys);fresh=TakeKey(FreshId,fresh,FreshKeys);
    }
    int TakeKey(int id,int now,int[] list){
      if((board!=null)==(now!=0))return now;
      if(board==null){Native.UnregisterHotKey(help.Handle,id);return 0;}
      foreach(int key in list)if(Native.RegisterHotKey(help.Handle,id,0x4001,(uint)key))return key;   // MOD_NOREPEAT|MOD_ALT
      return 0;
    }
    // 펜을 내려놓은 채 확대해 둔 동안의 Esc(사용자 요청, 2026-12-26). 판서 창에는 글쇠가 오지 않으므로 이때만 Esc 를 빌려 원래 크기로 돌린다.
    // 발표 중의 Esc 와 같은 차례다(확대부터). 원래 크기면 빌리지 않는다 — 글 입력 · 슬라이드 쇼의 Esc 는 쓰던 프로그램의 것이다.
    const int OutId=41;bool outKey=false,outTried=false;System.Windows.Forms.Timer outWait;
    void SyncOut(){
      if(help==null||help.IsDisposed||!help.IsHandleCreated)return;
      Form front=Form.ActiveForm;bool pinned=front is PinForm&&front!=board;      // 고른 핀의 Esc 는 그 핀을 닫는다
      if(active&&quiet&&board!=null&&!board.Writing&&LevelOf(board.Stage)>1.001f&&snipper==null&&!snipping&&!pinned){
        if(!outTried){outTried=true;outKey=Native.RegisterHotKey(help.Handle,OutId,0x4000,0x1B);}      // MOD_NOREPEAT
        return;
      }
      outTried=outKey;
      // 누르고 있는 사이에 돌려주면 되풀이 신호가 뒤의 앱으로 들어간다.
      if(outKey&&snipper==null&&!snipping&&(Native.GetAsyncKeyState(0x1B)&0x8000)!=0){
        if(outWait==null){outWait=new System.Windows.Forms.Timer{Interval=50};outWait.Tick+=delegate{SyncOut();};outWait.Start();}
        return;
      }
      if(outWait!=null){outWait.Stop();outWait.Dispose();outWait=null;}
      if(outKey){Native.UnregisterHotKey(help.Handle,OutId);outKey=outTried=false;}
    }
    void ZoomOut(){if(board!=null&&!board.Writing)BoardZoom(1,false);}
    // 글자는 우리가 가져가므로 쓰던 프로그램에는 Alt 만 눌렀다 뗀 것으로 보이고, 그러면 메뉴 막대가 열린다.
    // 아무 뜻도 없는 글쇠(0xE8, 비어 있는 번호)를 Alt 를 누르고 있는 사이에 끼워 막는다.
    static void CalmAlt(){if((Native.GetAsyncKeyState(0x12)&0x8000)!=0){Native.keybd_event(0xE8,0,0,UIntPtr.Zero);Native.keybd_event(0xE8,0,2,UIntPtr.Zero);}}
    void SwapBoard(){CalmAlt();SwitchBoard();}
    // 단축키(켜 둔 동안 Alt+D): 모두 지우고 새로 쓴다. 마우스를 쓰는 중이었으면 Alt+A 와 같은 길로 쓰기로 돌아온 뒤 지운다. ↶ 로 살아난다.
    void FreshBoard(){
      CalmAlt();
      if(board==null||snipper!=null||snipping||shooting||board.Busy)return;
      if(!board.Writing)SwitchBoard();
      if(board!=null&&board.Writing)board.Tap("clear");
    }
    public string BoardKey {get{return swap!=0?"Alt+"+(char)swap:combos["board"].Label;}}      // 켜 둔 동안에는 짧은 것을 알려 준다
    public string FreshKey {get{return fresh!=0?"Alt+"+(char)fresh:"";}}
    void OpenBoard(){
      if(board!=null)return;
      if(snipper!=null||snipping){Tell("화면 조각을 고른 뒤에 켜 주세요");return;}
      Screen here=Screen.FromPoint(Cursor.Position);
      try{
        board=new PinForm.BoardForm(here.Bounds,ScaleOf(Cursor.Position),this);board.At=here.DeviceName;
        // 이 모니터에 썼던 것이 ↶ 한 번에 나오게 맨 뒤에 둔다. 다른 모니터에 썼던 것도 더 되돌리면 나온다.
        bool again=false;
        foreach(bool mine in new bool[]{false,true})foreach(PinForm.BoardForm.Kept kept in boardLeft)if((kept.At==here.DeviceName)==mine){again|=kept.Screen.Count>0;board.Take(kept);}
        boardLeft.Clear();
        board.Begin();
        if(board==null)return;                    // 첫 그림을 그리지 못해 스스로 닫혔다
        SyncSwap();board.Say("화면에 바로 쓰세요 · "+BoardKey+": 마우스 ↔ 쓰기 · "+(fresh==0?"":FreshKey+": 지우고 새로 쓰기 · ")+(again?"↶: 지난 판서":"Esc: 끝내기"));
      }catch(Exception e){BoardBroke(e.Message);return;}
      SettleBoard();PublishState();
    }
    public void CloseBoard(){
      if(board==null)return;
      if(!quiet)SettleMouse();                    // 발표를 켠 채 확대해 둔 화면은 판서가 끝나도 남는다. 보던 곳에서 튀지 않게
      PinForm.BoardForm old=board;board=null;held=null;shooting=false;SyncSwap();
      Leave(old);if(bar!=null)bar.Follow();
      if(quiet){Stop();return;}                   // 여기서 상태도 알린다
      viewDirty=true;PublishState();
    }
    // 막대를 먼저 떼어 낸다. 딸린 채로 주인 창을 닫으면 막대까지 함께 사라진다.
    void Leave(PinForm.BoardForm old){if(bar!=null&&bar.Owner==old)bar.Owner=null;try{boardLeft.Add(old.Finish());}finally{try{old.Dispose();}catch{}}}
    // 막대의 ‘다른 모니터’. 모니터가 셋 이상이면 차례로 돈다.
    public void NextBoard(){
      if(bar==null)return;
      Screen[] all=Screen.AllScreens;if(all.Length<2)return;
      Rectangle here=bar.Stage.Bounds;int at=-1;for(int i=0;i<all.Length;i++)if(all[i].Bounds==here)at=i;
      Screen next=all[(at+1)%all.Length];
      if(board!=null)MoveBoard(next,board.Writing);else ShowBar(next.DeviceName,4);
    }
    // 판서를 막대째 다른 모니터로 옮긴다. 쓴 것은 그 화면에 두고 가고, 돌아오면 그대로 다시 보인다.
    // 도구 · 색 · 굵기와 쓰던 중인지는 그대로다. 판서로 켠 확대는 그 화면에 매인 것이라 원래 크기로 돌린다.
    void MoveBoard(Screen next,bool writing){
      if(board==null||board.Busy||shooting||snipper!=null||snipping||next.Bounds==board.Stage)return;
      PinForm.BoardForm old=board,made;
      try{made=new PinForm.BoardForm(next.Bounds,ScaleOf(new Point(next.Bounds.X+next.Bounds.Width/2,next.Bounds.Y+next.Bounds.Height/2)),this);}
      catch(Exception e){Tell("판서를 옮기지 못했습니다 · "+e.Message);return;}      // 쓰던 판서는 그대로 있다
      made.At=next.DeviceName;made.Follow(old,writing);
      int kept=boardLeft.FindIndex(k=>k.At==next.DeviceName);
      if(kept>=0){made.Restore(boardLeft[kept]);boardLeft.RemoveAt(kept);}
      board=made;held=null;string wrong=null;
      try{made.Begin();}catch(Exception e){wrong=e.Message;}
      Leave(old);                                // 새 창이 글쇠를 받은 뒤에 내린다. 그 사이 다른 프로그램이 앞으로 나오지 않는다
      if(wrong!=null){BoardBroke(wrong);return;}
      if(board==null)return;                      // 첫 그림을 그리지 못해 스스로 닫혔다
      if(quiet)Stop();
      if(writing)board.Say("판서를 이 모니터로 옮겼습니다");
      viewDirty=true;SettleBoard();PublishState();
    }
    // 다있쌤판서통합앱(BoxForm) -------------------------------------------------
    public PinForm.BoardForm Board {get{return board;}}
    BoxForm bar;public BoxForm Bar {get{return bar;}}
    // 크롬의 ⧉ 나 판서를 켤 때 나타난다. at 은 모니터 이름, seconds 는 펼친 채 보여 줄 시간(0 이면 쓰기 시작할 때까지).
    public void ShowBar(string at,double seconds){
      if(board==null&&(snipper!=null||snipping)){Tell("화면 조각을 고른 뒤에 켜 주세요");return;}
      if(bar==null||bar.IsDisposed)bar=new BoxForm(this);
      bar.Home=at;bar.Owner=board;                // 딸린 창은 늘 주인 창 위에 있다. 판서를 눌러 앞으로 와도 막대를 덮지 않는다
      bar.Greet(seconds);SettleBoard();PublishState();
    }
    public bool CloseBar(){
      if(bar==null)return false;
      if(board!=null)CloseBoard();                // 도구 없이 판서만 남지 않게. 쓴 것은 다시 켜서 ↶ 로 살린다
      BoxForm old=bar;bar=null;old.Finish();PublishState();return BrowserSay("closed");
    }
    void ToggleBar(){if(bar==null)ShowBar(Screen.FromPoint(Cursor.Position).DeviceName,6);else CloseBar();}
    public bool SuiteOn(string name){
      if(name=="start")return active&&!quiet;
      if(name=="focus")return active&&focus;
      if(name=="board")return bar!=null&&bar.Board!=null&&bar.Board.Writing;
      if(name=="through")foreach(PinForm pin in pins)if(pin.Through)return true;
      return false;
    }
    // 켜져 있는 단추 한 줄. 막대가 다시 그릴지 가릴 때 쓴다.
    public string SuiteFace(){return SuiteOn("start")+" "+SuiteOn("focus")+" "+SuiteOn("through");}
    // 단추 설명에 지금 쓰는 단축키를 붙인다. 사용자가 바꾼 것까지 그대로다.
    public string SuiteSay(string name,bool pinned){
      string text=BoardKit.Say(name,SuiteOn(name),bar!=null&&bar.Board!=null,pinned),key=name=="start"?"present":name=="pins"?"clear":name;
      return key=="present"||key=="focus"||key=="board"||key=="snip"||key=="clip"||key=="clear"?text+" ("+combos[key].Label+")":text;
    }
    public void SuiteTap(string name){
      switch(name){
        case "start": Start(); break;
        case "stop": Stop(); break;
        case "focus": ToggleFocus(); break;
        case "board": ToggleBoard(); break;
        case "snip": BeginSnip(); break;
        case "clip": PinClipboard(); break;
        case "through": ThroughPins(); break;
        case "pins": ClearPins(); break;
        // 크롬이 이어져 있으면 캡처 탭의 ‘캡처 후’ 설정대로 하고, 아니면 앱이 골라 저장하고 복사한다.
        case "area": if(!BrowserSay(name))BeginSnip(true); break;
        case "home": Tell(CloseBar()?"크롬으로 돌아갔습니다 · 크롬의 다있쌤 단추(✳)나 페이지 끝의 책갈피로 사이드바를 엽니다":"통합앱을 닫았습니다 · 작업 표시줄 오른쪽의 다있쌤에서 다시 띄웁니다"); break;
        case "next": NextBoard(); break;
        case "fix": if(bar!=null)bar.SetPinned(!bar.Pinned); break;
        case "top": case "bottom": case "left": case "right": if(bar!=null)bar.SetEdge((BoxEdge)Enum.Parse(typeof(BoxEdge),name,true)); break;
      }
      if(bar!=null)bar.Stir();
    }
    public void BoardBroke(string why){CloseBoard();Tell("판서를 켜지 못했습니다 · "+why);}
    // 마우스 쓰기와 판서를 오갔다. 확대한 화면을 붙들거나 놓고, 핀이 판서를 덮었으면 바로잡는다.
    public void BoardChanged(){viewDirty=true;SettleBoard();PublishState();}
    // 펜을 내려놓았다. 확대는 그대로 둔다. 여기서부터 화면이 마우스를 따라가므로 보이는 곳이 곧 눌리는 곳이다. 원래 크기면 렌즈만 치운다.
    public void BoardRested(){SettleMouse();if(quiet&&!AnyZoom())Stop();BoardChanged();}
    public void SettleBoard(){orderAgain=0;KeepOrder();}
    // 저장하려고 화면을 찍는 동안 포인터 원 · 집중 덮개 · 확대 렌즈를 감춘다. 다음 틱에 도로 올라오지 않게 UpdateView 도 멈춘다.
    public void Shoot(bool on){
      shooting=on;
      foreach(ZoomLens lens in lenses.Values)if(on&&lens.Visible)lens.Hide();else if(!on&&lens.Level>1.001f&&!lens.Visible)ShowLens(lens);
      if(!on){SyncBoard();viewDirty=true;}
      if(spot!=null){if(on)spot.Hide();else spot.Show();}
      if(pointer!=null){if(on)pointer.Hide();else pointer.Show();}
      if(!on)SettleBoard();
    }
    public static float ScaleOf(Point at){
      try{
        uint across,down;
        if(Native.GetDpiForMonitor(Native.MonitorFromPoint(new Native.Point{X=at.X,Y=at.Y},2),0,out across,out down)==0&&across>0)return Math.Max(1f,Math.Min(4f,across/96f));
      }catch{}
      return 1f;
    }
    // 크롬에서 할 일을 건넨다. 듣는 도우미가 없으면 거짓. 통로를 연 도우미가 자기 번호를 적어 두고 그 번호의 이벤트를 쥐고 있다(프로필이 둘이면 나중에 연 쪽이 받는다).
    bool BrowserSay(string what){
      try{
        using(EventWaitHandle door=EventWaitHandle.OpenExisting(SuiteEvent+File.ReadAllText(SuiteFile).Trim())){
          File.WriteAllText(SuiteButtonFile,"{\"button\":\""+what+"\"}",Encoding.UTF8);door.Set();return true;
        }
      }catch{return false;}
    }
    // 화면의 한 자리를 그대로 찍는다. 층 창(판서)도 담는다(CAPTUREBLT). without 창은 찍는 동안만 캡처에서 뺀다.
    public static Bitmap Grab(Rectangle area,IntPtr without){
      bool off=without!=IntPtr.Zero&&Native.SetWindowDisplayAffinity(without,Native.ExcludeFromCapture);
      Bitmap shot=null;IntPtr screen=IntPtr.Zero;
      try{
        if(off){Native.DwmFlush();Native.DwmFlush();}
        shot=new Bitmap(area.Width,area.Height);screen=Native.GetDC(IntPtr.Zero);bool ok=false;
        using(Graphics g=Graphics.FromImage(shot)){
          IntPtr dc=g.GetHdc();
          try{ok=Native.BitBlt(dc,0,0,area.Width,area.Height,screen,area.X,area.Y,0x40CC0020);}finally{g.ReleaseHdc(dc);}
        }
        if(!ok)throw new InvalidOperationException("화면을 읽지 못했습니다");
        return shot;
      }catch{if(shot!=null)shot.Dispose();throw;}
      finally{if(screen!=IntPtr.Zero)Native.ReleaseDC(IntPtr.Zero,screen);if(off)Native.SetWindowDisplayAffinity(without,0);}
    }
    // 화면 조각 핀 ------------------------------------------------------------
    public void PlacePins(){foreach(PinForm pin in pins)pin.Place();}
    public void Forget(PinForm pin){pins.Remove(pin);PublishState();}
    public void ClearPins(){
      PinForm[] all=pins.ToArray();pins.Clear();
      foreach(PinForm pin in all){pin.Close();pin.Dispose();}
      PublishState();
    }
    // 통과를 켠 핀은 클릭을 받지 않는다. 그래서 바깥에서 켜고 끄는 길을 둘 다 둔다.
    // 클릭 통과를 켠 핀은 마우스를 받지 않는다(WS_EX_TRANSPARENT). 그래도 그 핀 위에서
    // 휠을 굴리면 투명도가 바뀌어야 한다(사용자 요청). 통과 핀이 있는 동안만 휠을 가로챈다.
    // 판서를 내려놓고 마우스를 쓰는 동안에는 판서 창이 휠을 받지 못한다. Ctrl + Alt + 휠(확대)도 여기서 듣는다. 발표를 켰으면 발표의 훅이 듣는다.
    PinForm.BoardForm RestingBoard {get{return board!=null&&!board.Writing&&(!active||quiet)?board:null;}}
    public void SyncWheelHook(){
      bool need=RestingBoard!=null;
      foreach(PinForm pin in pins)if(pin.Through&&!pin.IsDisposed)need=true;
      if(need&&wheelHook==IntPtr.Zero){
        wheelCallback=WheelHook;
        wheelHook=Native.SetWindowsHookEx(14,wheelCallback,Native.GetModuleHandle(null),0);
      }else if(!need&&wheelHook!=IntPtr.Zero){
        try{Native.UnhookWindowsHookEx(wheelHook);}catch{}
        wheelHook=IntPtr.Zero;wheelCallback=null;
      }
    }
    IntPtr WheelHook(int code,IntPtr message,IntPtr data){
      if(code>=0&&message.ToInt32()==0x020A&&snipper==null){
        Native.Mouse mouse=(Native.Mouse)Marshal.PtrToStructure(data,typeof(Native.Mouse));
        short delta=(short)(mouse.mouseData>>16);
        System.Drawing.Point where=new System.Drawing.Point(mouse.pt.X,mouse.pt.Y);
        PinForm.BoardForm resting=RestingBoard;Rectangle stage=resting==null?Rectangle.Empty:resting.Stage;
        if(resting!=null&&!snipping&&stage.Contains(where)&&(Native.GetAsyncKeyState(0x11)&0x8000)!=0&&(Native.GetAsyncKeyState(0x12)&0x8000)!=0){
          try{ resting.BeginInvoke(new Action(delegate{ BoardWheel(delta); })); }catch{}
          return new IntPtr(1);
        }
        // 나중에 띄운 핀이 위에 있다. 뒤에서부터 본다.
        for(int at=pins.Count-1;at>=0;at--){
          PinForm pin=pins[at];
          if(pin.IsDisposed||!pin.Through||!pin.Visible)continue;
          if(!pin.Bounds.Contains(where))continue;
          PinForm target=pin;double by=delta>0?.06:-.06;
          try{ pin.BeginInvoke(new Action(delegate{ target.NudgeShade(by); })); }catch{}
          return new IntPtr(1);    // 아래 앱으로 내려보내지 않는다(같이 스크롤되면 안 된다)
        }
      }
      return Native.CallNextHookEx(wheelHook,code,message,data);
    }
    public void UnlockPins(){foreach(PinForm pin in pins)if(pin.Through)pin.SetThrough(false);PublishState();}
    public void ThroughPins(){
      if(pins.Count==0)return;
      bool wanted=true;
      foreach(PinForm pin in pins)if(pin.Through)wanted=false;
      foreach(PinForm pin in pins)pin.SetThrough(wanted);
      PublishState();
    }
    public void AddPin(Bitmap image,Point centre){
      if(image==null)return;
      if(pins.Count>=MaxPins){image.Dispose();MessageBox.Show("핀은 "+MaxPins+"개까지 띄울 수 있습니다. 쓰지 않는 핀을 닫아 주세요.");return;}
      PinForm pin=new PinForm(image,this,centre);
      pins.Add(pin);pin.Show();pin.Place();pin.BringToFront();SettleBoard();viewDirty=true;PublishState();
    }
    void PinClipboard(){
      try{
        if(Clipboard.ContainsImage()){using(Image image=Clipboard.GetImage())if(image!=null){AddPin(new Bitmap(image),Control.MousePosition);return;}}
        if(Clipboard.ContainsText()){string text=Clipboard.GetText();if(!string.IsNullOrWhiteSpace(text)){AddPin(Card(text),Control.MousePosition);return;}}
      }catch{}
      MessageBox.Show("클립보드에 붙일 그림이나 글이 없습니다. 먼저 복사해 주세요.");
    }
    // 글도 붙일 수 있어야 한다. 창 하나로 다루려고 글을 카드 그림으로 그려 둔다.
    static Bitmap Card(string text){
      string body=text.Length>1200?text.Substring(0,1200):text;
      using(Font face=new Font("Malgun Gothic",11)){
        SizeF size;
        using(Bitmap probe=new Bitmap(1,1))using(Graphics probeG=Graphics.FromImage(probe))size=probeG.MeasureString(body,face,520);
        int w=Math.Min(560,Math.Max(180,(int)Math.Ceiling(size.Width)+32));
        int h=Math.Min(1440,Math.Max(64,(int)Math.Ceiling(size.Height)+28));
        Bitmap made=new Bitmap(w,h);
        using(Graphics g=Graphics.FromImage(made)){
          g.Clear(Color.FromArgb(255,252,235));
          using(SolidBrush ink=new SolidBrush(Color.Black))g.DrawString(body,face,ink,new RectangleF(16,14,w-32,h-28));
        }
        return made;
      }
    }
    // 캡처와 핀은 바탕화면을 어지르지 않도록 바탕화면 아래 ‘캡처이미지’ 폴더에 모은다.
    // 폴더는 처음 저장할 때 만든다. 만들지 못하면 예전처럼 바탕화면에 남긴다.
    public const string ShotsName="캡처이미지";
    public static string DesktopPath {get{return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);}}
    public static string ShotsPath {
      get{
        string desk=DesktopPath;
        try{
          string target=Path.Combine(desk,ShotsName);
          if(File.Exists(target))return desk;
          if(!Directory.Exists(target))Directory.CreateDirectory(target);
          return target;
        }catch{return desk;}
      }
    }
    // 바탕화면 감시기가 다시 가져가지 않도록 캡처와 다른 이름을 쓴다.
    public static string SavePin(Image image,string prefix="다있쌤-핀-"){
      try{
        string folder=ShotsPath;
        string stamp=DateTime.Now.ToString("yyyyMMdd-HHmmss");
        string name=prefix+stamp+".png";
        string file=Path.Combine(folder,name);
        int counter=1;
        while(File.Exists(file)){counter++;name=prefix+stamp+"-"+counter+".png";file=Path.Combine(folder,name);}
        image.Save(file,System.Drawing.Imaging.ImageFormat.Png);
        return name;
      }catch{return null;}
    }
    void BeginSnip(){BeginSnip(false);}
    // save 면 고른 조각을 핀으로 띄우지 않고 ‘캡처이미지’ 폴더에 저장하고 복사한다(도크의 선택 영역 캡처).
    void BeginSnip(bool save,string ticket=""){
      // 이미 고르는 중이면 새 표는 곧바로 ‘그만둠’ 으로 알린다(확장이 기다리다 멈추지 않게).
      // 화면을 찍는 동안(snipping)에도 막는다. DoEvents 사이에 단축키가 또 들어오면 덮개가 두 벌 떠서 하나가 남는다.
      if(snipper!=null||snipping){ReportSnip(ticket,"");return;}
      snipSave=save;
      // 모니터를 전부 덮는다. 다른 모니터 위의 앱도 고를 수 있어야 한다(사용자 보고).
      Rectangle area=SystemInformation.VirtualScreen;
      // 확대 중이면 보이는 자리와 실제 화면이 어긋난다. 조각 내는 동안만 렌즈를 걷는다(배율은 렌즈가 기억한다).
      snipFocus=focus;snipping=true;SyncOut();
      foreach(ZoomLens lens in lenses.Values)if(lens.Visible)lens.Hide();
      if(active)SetFocusMode(false);
      // Windows 는 화면을 그대로 복사하므로 macOS 의 sharingType 처럼 특정 창만 뺄 수 없다.
      // 발표 표시와 기존 핀을 잠시 감춰 조각 그림에 끼어들지 않게 한다.
      if(pointer!=null)pointer.Hide();
      if(spot!=null)spot.Hide();
      foreach(PinForm pin in pins)pin.Hide();
      SyncBoard();if(board!=null)board.Shy(true);if(bar!=null)bar.Veil(1,true);      // 판서는 자료라 함께 담고, 막대만 치운다
      Application.DoEvents();Thread.Sleep(140);
      Bitmap shot=null;
      try{
        if(board!=null)shot=Grab(area,IntPtr.Zero);   // 층 창(판서)까지 담는다
        else {shot=new Bitmap(area.Width,area.Height);using(Graphics g=Graphics.FromImage(shot))g.CopyFromScreen(area.Left,area.Top,0,0,area.Size);}
      }catch{
        if(shot!=null)shot.Dispose();
        shot=null;
      }
      foreach(PinForm pin in pins)pin.Show();
      if(shot==null){RestoreAfterSnip();ReportSnip(ticket,"");MessageBox.Show("화면을 읽지 못했습니다.");return;}
      snipTicket=save?ticket:"";
      Bitmap held=shot;
      snipper=new SnipForm(held,area);
      snipper.Done=delegate(Rectangle box){FinishSnip(box,held,area);};
      snipper.Cancelled=delegate{EndSnip();};
      snipper.Show();if(snipper.Bounds!=area)snipper.Bounds=area;snipper.Activate();
    }
    void FinishSnip(Rectangle box,Bitmap shot,Rectangle area){
      bool saving=snipSave;
      // EndSnip 이 ‘그만둠’ 으로 알리지 않게 표를 먼저 가져온다. 결과는 아래에서 한 번만 알린다.
      string ticket=snipTicket;snipTicket="";
      Bitmap cut=null;
      try{cut=shot.Clone(box,shot.PixelFormat);}catch{cut=null;}
      EndSnip();
      if(cut==null){ReportSnip(ticket,"");MessageBox.Show("조각을 잘라내지 못했습니다. 조금 더 넓게 끌어 주세요.");return;}
      if(saving){SaveShot(cut,ticket);return;}
      AddPin(cut,new Point(area.Left+box.Left+box.Width/2,area.Top+box.Top+box.Height/2));
    }
    // 고른 조각을 폴더에 저장하고 클립보드에도 올린다. 둘 중 하나만 돼도 그렇게 알린다.
    void SaveShot(Bitmap image,string ticket=""){
      bool copied=false;
      try{Clipboard.SetImage(image);copied=true;}catch{}
      string name=Presenter.SavePin(image);
      try{image.Dispose();}catch{}
      ReportSnip(ticket,name??"");
      if(name!=null&&copied)Tell("‘"+ShotsName+"’ 폴더에 저장하고 클립보드에 복사했습니다");
      else if(name!=null)Tell("‘"+ShotsName+"’ 폴더에 저장했습니다");
      else if(copied)Tell("클립보드에 복사했습니다 · 폴더에 저장하지 못했습니다");
      else Tell("저장도 복사도 하지 못했습니다");
    }
    // 사용자에게 한 마디 건네는 유일한 자리다. 그런데 트레이 풍선은 윈도우 알림 설정이
    // 꺼져 있으면 아무것도 보여 주지 않는다 — 이 기기에서 실제로 그랬다(HKCU\SOFTWARE\
    // Microsoft\Windows\CurrentVersion\PushNotifications\ToastEnabled=0, 사용자도 못 봄).
    // 그러면 '저장도 복사도 하지 못했습니다' 같은 소식까지 통째로 사라진다. 그래서 세 갈래로 둔다.
    //   ① 풍선 — 설정이 켜져 있을 때.
    //   ② 트레이 글씨 — 설정과 무관하게 아이콘에 올려 두면 보인다(63글자 한도).
    //   ③ state.json 의 notice — 사이드바가 읽어 보여 줄 수 있다(확장 쪽 반영 필요).
    // noticeAtMs 는 날짜가 든 숫자다. noticeAt(HH:mm:ss)만으로는 사이드바가 어제 소식과
    // 방금 소식을 가릴 수 없어서, 가리는 데 쓰는 값은 이쪽이다(v0.39.6 계약).
    string notice="";string noticeAt="";long noticeAtMs=0;
    public void Tell(string text){
      notice=text;noticeAt=DateTime.Now.ToString("HH:mm:ss",CultureInfo.InvariantCulture);
      noticeAtMs=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
      try{
        if(tray!=null){
          string tip="다있쌤 · "+text;
          tray.Text=tip.Length>62?tip.Substring(0,62):tip;
          tray.BalloonTipTitle="다있쌤 발표 도우미";tray.BalloonTipText=text;tray.ShowBalloonTip(2500);
        }
      }catch{}
      PublishState();
    }
    void EndSnip(){
      // Esc 등으로 그만두었다 — 기다리는 확장에 알린다.
      if(snipTicket!=""){string gone=snipTicket;snipTicket="";ReportSnip(gone,"");}
      snipSave=false;
      if(snipper!=null){SnipForm gone=snipper;snipper=null;gone.Close();gone.Dispose();}
      RestoreAfterSnip();
    }
    void RestoreAfterSnip(){
      snipping=false;
      foreach(PinForm pin in pins)pin.Show();
      if(bar!=null)bar.Veil(1,false);
      if(board!=null)board.Shy(false);
      if(bar!=null||board!=null)SettleBoard();
      if(!active)return;
      if(snipFocus)SetFocusMode(true);
      if(pointer!=null)pointer.Show();
      foreach(ZoomLens lens in lenses.Values)if(lens.Level>1.001f&&!lens.Visible)ShowLens(lens);
      Redraw();
    }
    void Cleanup(){
      // 전역 단축키를 먼저 돌려준다. 남겨 두면 다음에 켤 때 등록이 실패한다.
      if(help!=null&&!help.IsDisposed&&help.IsHandleCreated){
        for(int i=0;i<Keys2.All.Length;i++)Native.UnregisterHotKey(help.Handle,i+1);
      }
      if(badge!=null&&!badge.IsDisposed){try{badge.Close();badge.Dispose();}catch{}}badge=null;
      EndSnip();CloseBoard();CloseBar();ClearPins();StopBadgeWatch();CloseCamera();if(wheelHook!=IntPtr.Zero){try{Native.UnhookWindowsHookEx(wheelHook);}catch{}wheelHook=IntPtr.Zero;}Stop();if(recorderWait!=null){recorderWait.Unregister(null);recorderWait=null;}if(commandWait!=null){commandWait.Unregister(null);commandWait=null;}try{File.Delete(StateFile);}catch{}if(activationWait!=null){activationWait.Unregister(null);activationWait=null;}SystemEvents.SessionEnding-=SessionEnding;SystemEvents.DisplaySettingsChanged-=DisplayChanged;SystemEvents.PowerModeChanged-=PowerChanged;SystemEvents.SessionSwitch-=SessionSwitch;if(tray!=null){tray.Visible=false;tray.Dispose();tray=null;}}
    protected override void ExitThreadCore(){exiting=true;Cleanup();if(help!=null)help.Dispose();base.ExitThreadCore();}
  }

  // Chrome launches this same executable with the caller origin as an argument. In that mode there is no
  // tray app: the process watches the clipboard for as long as the extension keeps the port open.
  static class NativeHost {
    public const string HostName="app.browsersheriff.presenter";
    // 확장 ID 는 두 가지다 — 개발자 모드로 올린 판과 크롬 웹 스토어(비공개) 판. 둘 다 같은
    // 도우미를 쓴다(v0.38.0, 맥의 NativeHost.extensionIDs 와 같은 일). 식별자는 계약이므로
    // 값을 바꾸지 말 것 — 바꾸면 이미 깔린 확장이 앱을 찾지 못한다.
    public const string ExtensionID="ehgodopakibamgeopmelemjmjdjhbdgm";        // 개발자 모드 판
    // 게시된 스토어 판은 penkl… 이다(v0.40.2). 처음에 적은 cgefng… 은 먼저 만들었다가 쓰지 않은
    // 다른 항목이었다 — 그 항목으로 깐 사람이 있을 수 있어 계속 받는다. 순서는 맥과 같다.
    public const string StoreExtensionID="penklhfehmfoebmeolplklmjjcjhhnpi";   // 게시된 크롬 웹 스토어 판
    public const string OldStoreExtensionID="cgefngalkalghipmhijniclmlpimpmhf"; // 먼저 만들었던 스토어 항목
    public static readonly string[] ExtensionIDs=new[]{ExtensionID,StoreExtensionID,OldStoreExtensionID};
    // native-host.json 의 allowed_origins 에 넣을 주소들.
    public static string[] Origins(){
      string[] list=new string[ExtensionIDs.Length];
      for(int i=0;i<ExtensionIDs.Length;i++)list[i]="chrome-extension://"+ExtensionIDs[i]+"/";
      return list;
    }
    const string Prefix="다있쌤-캡처-";
    const string OldPrefix="보완관-캡처-";        // 이름을 바꾸기 전 파일
    static Stream output;
    static readonly object writeLock=new object();
    static bool collecting=false;
    static uint lastSequence;
    static string lastText="";
    static string Desktop {get{return Presenter.DesktopPath;}}
    static string Shots {get{return Presenter.ShotsPath;}}

    // 확장이 포트를 닫으면 우리가 쓰는 통로의 읽는 쪽이 사라진다. 그 뒤에 쓰면 IOException 이다.
    // 맥에서는 바로 이 자리에서 실제로 네 번 죽었다(v0.36.3~0.37.0 — 녹화가 끝나 포트가 닫히는
    // 순간 늦게 도착한 소식에 답하다가 SIGABRT). 윈도우는 부르는 곳이 모두 try 안이라 지금
    // 알려진 충돌은 없지만, 새 호출부가 생겨도 안전하도록 여기서 막는다. 한 번 막히면 더
    // 쓰지 않는다 — 읽을 사람이 이미 없다.
    static bool pipeGone=false;
    static void Send(object value){
      if(pipeGone||output==null)return;
      byte[] body=JsonSerializer.SerializeToUtf8Bytes(value);
      byte[] header=BitConverter.GetBytes(body.Length);
      try{
        lock(writeLock){output.Write(header,0,4);output.Write(body,0,body.Length);output.Flush();}
      }
      catch(IOException){pipeGone=true;}
      catch(ObjectDisposedException){pipeGone=true;}
      catch(NotSupportedException){pipeGone=true;}
    }
    static string Thumb(Image image){
      double factor=Math.Min(1.0,240.0/Math.Max(image.Width,image.Height));
      int w=Math.Max(1,(int)(image.Width*factor)),h=Math.Max(1,(int)(image.Height*factor));
      using(Bitmap small=new Bitmap(w,h))using(Graphics g=Graphics.FromImage(small))using(MemoryStream stream=new MemoryStream()){
        g.InterpolationMode=InterpolationMode.HighQualityBicubic;g.DrawImage(image,0,0,w,h);
        small.Save(stream,System.Drawing.Imaging.ImageFormat.Png);
        return Convert.ToBase64String(stream.ToArray());
      }
    }
    static void SendImage(Image image){
      string folder=Shots;
      string name=Prefix+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".png";
      string file=Path.Combine(folder,name);
      int counter=1;
      while(File.Exists(file)){counter++;name=Prefix+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+counter+".png";file=Path.Combine(folder,name);}
      try{image.Save(file,System.Drawing.Imaging.ImageFormat.Png);}
      catch{Send(new{kind="error",message="바탕화면의 ‘캡처이미지’ 폴더에 저장하지 못했습니다."});return;}
      Send(new{kind="image",file=file,name=name,width=image.Width,height=image.Height,thumb=Thumb(image)});
    }
    static void Poll(){
      uint sequence=Native.GetClipboardSequenceNumber();
      if(sequence==lastSequence)return;
      lastSequence=sequence;
      if(!collecting)return;
      try{
        if(Clipboard.ContainsImage()){using(Image image=Clipboard.GetImage()){if(image!=null)SendImage(image);}return;}
        if(Clipboard.ContainsText()){
          string text=Clipboard.GetText();
          if(!string.IsNullOrEmpty(text)&&text!=lastText){lastText=text;Send(new{kind="text",text=text.Length>2000?text.Substring(0,2000):text});}
        }
      }catch{}
    }
    // Only our own captures may be read back, so a stray request cannot open other files.
    // 예전 메모는 바탕화면 경로를 들고 있으므로 두 폴더를 모두 허용한다.
    static bool Allowed(string file){
      try{
        string full=Path.GetFullPath(file);
        string leaf=Path.GetFileName(full);
        if(!leaf.StartsWith(Prefix,StringComparison.Ordinal)&&!leaf.StartsWith(OldPrefix,StringComparison.Ordinal))return false;
        if(!full.EndsWith(".png",StringComparison.OrdinalIgnoreCase)||!File.Exists(full))return false;
        string home=Path.GetDirectoryName(full)+Path.DirectorySeparatorChar;
        foreach(string folder in new[]{Desktop,Shots}){
          if(string.Equals(home,Path.GetFullPath(folder)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))return true;
        }
        return false;
      }catch{return false;}
    }
    // 확장의 캡처 도구가 만든 그림을 바탕화면 ‘캡처이미지’ 폴더에 저장하고 클립보드에 올린다.
    // 이름은 ‘다있쌤-스크린샷-’ — ‘다있쌤-캡처-’ 는 메모 자동 가져오기가 읽는 이름이라 피한다.
    static byte[] Picture(JsonElement root){
      JsonElement node;
      if(!root.TryGetProperty("image",out node)||node.ValueKind!=JsonValueKind.String)return null;
      try{return Convert.FromBase64String(node.GetString());}catch{return null;}
    }
    static bool Flag(JsonElement root,string key){JsonElement node;return !root.TryGetProperty(key,out node)||node.ValueKind!=JsonValueKind.False;}
    static void Shot(JsonElement root){
      byte[] bytes=Picture(root);
      if(bytes==null){Send(new{kind="shot",ok=false,message="그림을 읽지 못했습니다."});return;}
      JsonElement node;
      bool jpg=root.TryGetProperty("ext",out node)&&node.ValueKind==JsonValueKind.String&&node.GetString()=="jpg";
      string saved="";
      if(Flag(root,"save")){
        string folder=Shots,ext=jpg?".jpg":".png";
        string name="다있쌤-스크린샷-"+DateTime.Now.ToString("yyyy-MM-dd HH.mm.ss",CultureInfo.InvariantCulture);
        string target=Path.Combine(folder,name+ext);
        for(int n=2;File.Exists(target);n++)target=Path.Combine(folder,name+" ("+n+")"+ext);
        try{File.WriteAllBytes(target,bytes);saved=target;}
        catch{Send(new{kind="shot",ok=false,message="바탕화면의 ‘캡처이미지’ 폴더에 저장하지 못했습니다."});return;}
      }
      bool copied=false;
      if(Flag(root,"copy")){
        try{
          using(MemoryStream memory=new MemoryStream(bytes))
          using(Image image=Image.FromStream(memory)){
            // 그림 그대로(PNG)와 비트맵을 함께 올린다. 투명한 곳을 아는 프로그램은 PNG 를 쓴다.
            DataObject data=new DataObject();
            data.SetImage(image);
            data.SetData("PNG",false,new MemoryStream(bytes));
            Clipboard.SetDataObject(data,true);
          }
          lastSequence=Native.GetClipboardSequenceNumber();copied=true;
        }catch{}
      }
      Send(new{kind="shot",ok=true,path=saved,copied=copied});
    }
    // 그림 속 글자를 Windows 에 들어 있는 글자 인식(Windows.Media.Ocr)으로 읽는다. 기기 밖으로 보내지 않는다.
    static void Ocr(JsonElement root){
      byte[] bytes=Picture(root);
      if(bytes==null){Send(new{kind="ocr",ok=false,message="그림을 읽지 못했습니다."});return;}
      try{
        Windows.Media.Ocr.OcrEngine engine=Windows.Media.Ocr.OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language("ko"))
          ??Windows.Media.Ocr.OcrEngine.TryCreateFromUserProfileLanguages();
        if(engine==null){Send(new{kind="ocr",ok=false,message="Windows 에 한국어 글자 인식이 설치되어 있지 않습니다. 설정 → 시간 및 언어 → 언어 및 지역 → 한국어 → 언어 옵션에서 ‘광학 문자 인식’ 을 설치해 주세요."});return;}
        using(Windows.Storage.Streams.InMemoryRandomAccessStream stream=new Windows.Storage.Streams.InMemoryRandomAccessStream()){
          using(Windows.Storage.Streams.DataWriter writer=new Windows.Storage.Streams.DataWriter(stream)){
            writer.WriteBytes(bytes);writer.StoreAsync().AsTask().Wait();writer.DetachStream();
          }
          stream.Seek(0);
          Windows.Graphics.Imaging.BitmapDecoder decoder=Windows.Graphics.Imaging.BitmapDecoder.CreateAsync(stream).AsTask().Result;
          // 글자 인식에는 한 변의 한도가 있다(보통 10000px). 넘으면 비율대로 줄인다.
          uint limit=Windows.Media.Ocr.OcrEngine.MaxImageDimension;
          double scale=Math.Min(1.0,(double)limit/Math.Max(decoder.PixelWidth,decoder.PixelHeight));
          Windows.Graphics.Imaging.BitmapTransform transform=new Windows.Graphics.Imaging.BitmapTransform{
            ScaledWidth=(uint)Math.Max(1,Math.Floor(decoder.PixelWidth*scale)),ScaledHeight=(uint)Math.Max(1,Math.Floor(decoder.PixelHeight*scale))};
          using(Windows.Graphics.Imaging.SoftwareBitmap bitmap=decoder.GetSoftwareBitmapAsync(
              Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8,Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied,transform,
              Windows.Graphics.Imaging.ExifOrientationMode.IgnoreExifOrientation,Windows.Graphics.Imaging.ColorManagementMode.DoNotColorManage).AsTask().Result){
            Windows.Media.Ocr.OcrResult result=engine.RecognizeAsync(bitmap).AsTask().Result;
            List<string> lines=new List<string>();
            foreach(Windows.Media.Ocr.OcrLine line in result.Lines)lines.Add(line.Text);
            Send(new{kind="ocr",ok=true,text=string.Join("\n",lines)});
          }
        }
      }catch{Send(new{kind="ocr",ok=false,message="글자를 읽지 못했습니다."});}
    }
    // 녹화 표시기(화면 녹화에 담기지 않는 작은 창)를 앱에 띄우라고 알린다.
    static bool watchingRecorder=false;
    static void Recorder(JsonElement root){
      var payload=new Dictionary<string,string>();
      foreach(string key in new[]{"action","time","paused","camera","cameraView","cameraName","display"}){
        JsonElement node;
        if(root.TryGetProperty(key,out node)&&node.ValueKind==JsonValueKind.String)payload[key]=node.GetString();
      }
      // 앱이 꺼져 있으면 표시기를 그릴 곳이 없다. 조용히 한 번 띄운다(끄는 명령이면 그냥 둔다).
      string action;payload.TryGetValue("action",out action);
      if(!Alive()){
        if(action=="hide"){Send(new{kind="recorder",ok=true});return;}
        try{
          System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo{
            FileName=System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName,Arguments="--quiet",UseShellExecute=false});
        }catch{}
        for(int waited=0;waited<60&&!Alive();waited++)Thread.Sleep(100);
      }
      try{File.WriteAllText(Presenter.RecorderFile,JsonSerializer.Serialize(payload),Encoding.UTF8);}
      catch{Send(new{kind="recorder",ok=false});return;}
      try{using(EventWaitHandle door=EventWaitHandle.OpenExisting(Presenter.RecorderEvent))door.Set();}catch{}
      Send(new{kind="recorder",ok=true});
    }
    // 표시기의 단추를 누르면 앱이 파일로 남긴다. 그것을 집어 확장에 올린다.
    static void PollRecorder(){
      if(!watchingRecorder)return;
      string raw;
      try{ if(!File.Exists(Presenter.RecorderButtonFile))return; raw=File.ReadAllText(Presenter.RecorderButtonFile,Encoding.UTF8); }
      catch{return;}
      try{File.Delete(Presenter.RecorderButtonFile);}catch{}
      try{
        using(JsonDocument document=JsonDocument.Parse(raw)){
          JsonElement node;
          if(document.RootElement.TryGetProperty("button",out node))Send(new{kind="recorder",button=node.GetString()});
        }
      }catch{}
    }
    // 통합앱의 단추 가운데 크롬에서 할 일을 이 통로로 넘겨받는다. 확장은 막대가 떠 있는 동안에만 이 통로를 연다.
    static EventWaitHandle suiteDoor;static int suiteTick=0;
    static void WatchSuite(){
      string mine=Environment.ProcessId.ToString(CultureInfo.InvariantCulture);
      if(suiteDoor==null)suiteDoor=new EventWaitHandle(false,EventResetMode.AutoReset,Presenter.SuiteEvent+mine);
      try{File.WriteAllText(Presenter.SuiteFile,mine);}catch{}
      Send(new{kind="suite",watching=true});
    }
    static void TakeSuite(){
      try{
        string raw=File.ReadAllText(Presenter.SuiteButtonFile,Encoding.UTF8);try{File.Delete(Presenter.SuiteButtonFile);}catch{}
        using(JsonDocument document=JsonDocument.Parse(raw)){JsonElement node;if(document.RootElement.TryGetProperty("button",out node))Send(new{kind="suite",button=node.GetString()});}
      }catch{}
    }
    // 앱이 꺼지면 막대도 없다. 확장이 페이지의 책갈피를 되돌리게 알린다(3초마다 본다).
    static void PollSuite(){
      if(suiteDoor==null||++suiteTick%10!=0)return;
      bool? now=ReadState().Suite;if(now==true||now==null&&Alive())return;      // 앱이 상태를 쓰는 사이에 읽었으면 모르는 것이다. 닫힌 것으로 치지 않는다
      Send(new{kind="suite",button="closed"});
    }
    // v0.46.3 앱이 화면에서 고른 조각(다있쌤-핀-….png)을 확장에 나눠 보낸다. 편집기로 열기 위해서다.
    // 이 이름 모양 · ‘캡처이미지’ 폴더 안 · 64MB 까지만. 다른 파일은 절대 읽지 않는다. 무엇이 터져도 답은 한다.
    static readonly System.Text.RegularExpressions.Regex SnipName=new System.Text.RegularExpressions.Regex("^다있쌤-핀-[0-9]{8}-[0-9]{6}(-[0-9]{1,4})?\\.png\\z");
    static void ShotRead(JsonElement root){
      try{
        JsonElement node;
        string name=root.TryGetProperty("name",out node)&&node.ValueKind==JsonValueKind.String?node.GetString():null;
        if(name==null||name.Length>=80){Send(new{kind="shot-read",ok=false,message="그림 이름이 올바르지 않습니다."});return;}
        name=name.Normalize(NormalizationForm.FormC);
        if(!SnipName.IsMatch(name)){Send(new{kind="shot-read",ok=false,message="그림 이름이 올바르지 않습니다."});return;}
        string file=Path.Combine(Shots,name);
        FileInfo info=new FileInfo(file);
        if(!info.Exists||info.Length<=0||info.Length>64L*1048576){Send(new{kind="shot-read",ok=false,message="고른 그림을 찾지 못했습니다."});return;}
        long total=info.Length;
        long offset=0;
        if(root.TryGetProperty("offset",out node)&&node.ValueKind==JsonValueKind.Number&&node.TryGetInt64(out offset))offset=Math.Max(0,Math.Min(total,offset));
        else offset=0;
        byte[] chunk=new byte[(int)Math.Min(512*1024,total-offset)];
        int got=0;
        using(FileStream stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
          stream.Seek(offset,SeekOrigin.Begin);
          while(got<chunk.Length){int step=stream.Read(chunk,got,chunk.Length-got);if(step<=0)break;got+=step;}
        }
        Send(new{kind="shot-read",ok=true,name=name,offset=offset,size=total,chunk=Convert.ToBase64String(chunk,0,got)});
      }catch{Send(new{kind="shot-read",ok=false,message="고른 그림을 읽지 못했습니다."});}
    }
    static void CopyFile(string file){
      if(!Allowed(file)){Send(new{kind="error",message="바탕화면과 ‘캡처이미지’ 폴더의 캡처 파일만 클립보드에 올릴 수 있습니다."});return;}
      try{
        using(Image image=Image.FromFile(file))Clipboard.SetImage(image);
        lastSequence=Native.GetClipboardSequenceNumber();
        Send(new{kind="copied",file=file});
      }catch{Send(new{kind="error",message="이미지를 클립보드에 올리지 못했습니다."});}
    }
    // 앱이 떠 있으면 그 앱이 이름 있는 이벤트를 만들어 두었다. 열리면 살아 있는 것이다.
    static bool Alive(){
      try{using(EventWaitHandle.OpenExisting(Presenter.CommandEvent))return true;}
      catch{return false;}
    }
    // Notice/NoticeAtMs: 앱이 마지막으로 건넨 말. 윈도우는 알림이 꺼져 있으면 트레이 풍선이
    // 안 보이므로(실기기 확인) 사이드바가 대신 보여 줄 수 있게 답에 실어 보낸다(v0.39.6 계약).
    sealed class Shown {public bool Presenting,Focus,Running,Camera;public int Pins,Through;public string Keys,Notice,SnipTicket,SnipFile,BoardKey,BoardSwap,BoardFresh;public bool Board;public bool? Suite;public long NoticeAtMs;}
    static int Count(JsonElement root,string key){
      JsonElement node;int value;
      if(!root.TryGetProperty(key,out node)||!node.TryGetInt32(out value))return 0;
      return value;
    }
    // 앱이 상태 파일을 다시 썼는지 보는 표. 파일이 없으면 DateTime.MinValue 가 돌아온다.
    static DateTime StateStamp(){
      try{return File.GetLastWriteTimeUtc(Presenter.StateFile);}catch{return DateTime.MinValue;}
    }
    static Shown ReadState(){
      Shown now=new Shown();
      if(!Alive())return now;
      try{
        using(JsonDocument document=JsonDocument.Parse(File.ReadAllText(Presenter.StateFile,Encoding.UTF8))){
          JsonElement root=document.RootElement,node;
          now.Presenting=root.TryGetProperty("presenting",out node)&&node.ValueKind==JsonValueKind.True;
          now.Focus=root.TryGetProperty("focus",out node)&&node.ValueKind==JsonValueKind.True;
          now.Pins=Count(root,"pins");now.Through=Count(root,"through");
          now.Camera=root.TryGetProperty("camera",out node)&&node.ValueKind==JsonValueKind.True;
          now.Running=true;
          if(root.TryGetProperty("keys",out node)&&node.ValueKind==JsonValueKind.String)now.Keys=node.GetString();
          // 판서를 아는 앱만 쓴다(v0.48.0). 확장은 이것이 없으면 새 앱을 받으라고 알린다.
          if(root.TryGetProperty("boardKey",out node)&&node.ValueKind==JsonValueKind.String){
            now.BoardKey=node.GetString();now.Board=root.TryGetProperty("board",out node)&&node.ValueKind==JsonValueKind.True;
            if(root.TryGetProperty("boardSwap",out node)&&node.ValueKind==JsonValueKind.String)now.BoardSwap=node.GetString();
            if(root.TryGetProperty("boardFresh",out node)&&node.ValueKind==JsonValueKind.String)now.BoardFresh=node.GetString();
          }
          // 통합앱을 아는 앱만 싣는다
          if(root.TryGetProperty("suite",out node))now.Suite=node.ValueKind==JsonValueKind.True;
          // 앱이 건넨 말. 시각은 날짜가 든 숫자여야 오래된 소식을 가릴 수 있다.
          if(root.TryGetProperty("notice",out node)&&node.ValueKind==JsonValueKind.String)now.Notice=node.GetString();
          long at;
          if(root.TryGetProperty("noticeAtMs",out node)&&node.ValueKind==JsonValueKind.Number&&node.TryGetInt64(out at))now.NoticeAtMs=at;
          // 표를 아는 앱만 쓴다(v0.46.3). 옛 앱이 떠 있으면 없으므로 확장은 예전 길로 간다.
          if(root.TryGetProperty("snipTicket",out node)&&node.ValueKind==JsonValueKind.String){
            now.SnipTicket=node.GetString();
            now.SnipFile=root.TryGetProperty("snipFile",out node)&&node.ValueKind==JsonValueKind.String?node.GetString():"";
          }
        }
      }catch{return new Shown();}
      return now;
    }
    static void Reply(bool launched){
      Shown now=ReadState();
      // running: 앱이 떠 있는지. keys: 앱이 지금 듣고 있는 조합(옛 앱이면 빠진다).
      bool running=now.Running||Alive();
      // notice/noticeAtMs: 앱이 건넨 말. 사이드바가 1분 안의 새 소식만 한 번 보여 준다.
      Dictionary<string,object> answer=new Dictionary<string,object>{
        {"kind","presenter"},{"ok",true},{"launched",launched},{"running",running},
        {"presenting",now.Presenting},{"focus",now.Focus},{"pins",now.Pins},{"through",now.Through},{"camera",now.Camera},
        {"notice",now.Notice},{"noticeAtMs",now.NoticeAtMs}};
      if(now.Keys!=null)answer["keys"]=now.Keys;
      if(now.BoardKey!=null){answer["board"]=now.Board;answer["boardKey"]=now.BoardKey;if(now.BoardSwap!=null)answer["boardSwap"]=now.BoardSwap;if(now.BoardFresh!=null)answer["boardFresh"]=now.BoardFresh;}else if(!running)answer["board"]=false;
      if(now.Suite!=null)answer["suite"]=now.Suite.Value;else if(!running)answer["suite"]=false;
      // 앱이 꺼져 있으면 곧 뜰 앱은 이 판(표를 안다)이다. 떠 있는 앱이 옛 판이면 두 값을 빼서 확장이 예전 길로 가게 한다.
      if(now.SnipTicket!=null){answer["snipTicket"]=now.SnipTicket;answer["snipFile"]=now.SnipFile??"";}
      // 떠 있는데 상태를 못 읽었으면 어느 판인지 모르니 빼 둔다(확장이 오지 않을 그림을 기다리지 않게).
      else if(!running){answer["snipTicket"]="";answer["snipFile"]="";}
      Send(answer);
    }
    // 사이드바 도크의 명령을 트레이 앱으로 넘긴다. Chrome 이 띄운 이 프로세스와 앱은 별개다.
    static void Forward(JsonElement root){
      Dictionary<string,string> payload=new Dictionary<string,string>();
      // 여기 적힌 이름만 앱까지 간다. 'keys' 를 빠뜨려 사용자가 바꾼 단축키가 윈도우에서는
      // 한 번도 앱에 닿지 않았다. 확장 background.js 에도 같은 목록이 있다 — 둘 다 고칠 것.
      foreach(string key in new[]{"action","ring","ringSize","dim","blur","keys","ticket"}){
        JsonElement node;
        if(root.TryGetProperty(key,out node)&&node.ValueKind==JsonValueKind.String)payload[key]=node.GetString();
      }
      string action;payload.TryGetValue("action",out action);
      // 상태만 묻는 호출은 아무 것도 바꾸지 않는다.
      if(action=="state"){Reply(false);return;}
      // 명령을 먼저 적어 둔다. 가상 머신에서는 앱이 뜨는 데 10초가 넘게 걸리기도 하는데,
      // 그때 명령을 버리면 도크가 죽은 것처럼 보인다. 앱은 시작하면서 갓 적힌 명령을 집어 간다.
      payload["at"]=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture);
      // 앱은 같은 파일을 ReadAllText 로 읽고 지운다. 그 짧은 사이에 쓰면 공유 위반이 난다.
      // 확장이 통로 하나를 오래 열어 쓰게 된 뒤로 명령이 지체 없이 잇달아 와서(실측: 12건이
      // 70ms 안에) 실제로 부딪혔다 — 한 건이 '명령을 전달하지 못했습니다' 로 돌아왔다.
      // 짧게 다시 시도한다. 최악 12×15ms=180ms 이고, 보통은 첫 번째에 끝난다.
      bool wrote=false;
      for(int attempt=0;attempt<12&&!wrote;attempt++){
        try{File.WriteAllText(Presenter.CommandFile,JsonSerializer.Serialize(payload),Encoding.UTF8);wrote=true;}
        catch(IOException){Thread.Sleep(15);}
        catch(UnauthorizedAccessException){Thread.Sleep(15);}
      }
      if(!wrote){Send(new{kind="presenter",ok=false,message="명령을 전달하지 못했습니다."});return;}
      bool launched=false;
      if(!Alive()){
        try{
          // 이 프로세스와 트레이 앱은 같은 실행 파일이다. 스스로를 조용히 한 번 더 띄운다.
          System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo{
            FileName=System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName,
            Arguments="--quiet",UseShellExecute=false});
        }catch{Send(new{kind="presenter",ok=false,message="발표 도우미 앱을 켜지 못했습니다."});return;}
        launched=true;
        // 트레이 앱이 창과 이벤트를 만들 때까지 기다린다.
        for(int waited=0;waited<100&&!Alive();waited++)Thread.Sleep(100);
        if(!Alive()){Send(new{kind="presenter",ok=false,message="발표 도우미 앱이 뜨지 않았습니다. 설치된 앱이 옛 버전이면 명령 통로가 없습니다. Check.cmd 를 실행해 확인하고, 트레이에서 ‘앱 종료’ 후 Install.cmd 를 다시 실행해 주세요."});return;}
        // 앱이 시작하며 이미 집어 갔다면 더 보낼 것이 없다.
        Thread.Sleep(400);
        if(!File.Exists(Presenter.CommandFile)){Reply(true);return;}
      }
      DateTime before=StateStamp();
      try{using(EventWaitHandle door=EventWaitHandle.OpenExisting(Presenter.CommandEvent))door.Set();}
      catch{Send(new{kind="presenter",ok=false,message="발표 도우미 앱에 연결하지 못했습니다."});return;}
      // 앱이 상태 파일을 고쳐 쓸 틈을 준 뒤 답한다. 예전에는 무조건 400ms 를 잤다. 사이드바의
      // 조절값(어둡기·흐림·고리 색·고리 크기)은 끌 때마다 input 마다 한 번씩 오고, 그 한 번마다
      // 이 프로세스가 새로 뜨므로 그 400ms 가 그대로 손에 느껴지는 지연이 되었다. 이제 앱이
      // 상태를 다시 쓰는 즉시 답하고 400ms 는 한도로만 쓴다(못 쓰면 예전과 같이 400ms 기다린다).
      // 조절값만 온 메시지(action 이 없다)는 앱이 상태 파일을 다시 쓰지 않는다 — 그래서 아래
      // 기다림이 매번 400ms 한도를 다 쓴다(실측: 한 건에 762ms 중 400ms 가 이것이었다).
      // 사이드바도 이 답의 내용을 쓰지 않으므로 곧바로 답한다(맥도 v0.37.0 에서 같게 고쳤다).
      if(string.IsNullOrEmpty(action)){Reply(launched);return;}
      for(int waited=0;waited<20&&StateStamp()==before;waited++)Thread.Sleep(20);
      Reply(launched);
    }
    // 자동 백업 — 문서\다있쌤 백업 폴더 (v0.41.0, 맥 NativeHost.backup 과 같은 계약)
    // 확장은 문서 폴더에 쓸 수 없어 이 도우미가 쓴다. 확장을 지웠다 다시 깔아도 파일은 남는다.
    // 이름은 확장이 정하고 여기서는 정해진 모양만 받는다(폴더 밖으로 나가는 이름 · 다른 파일은 절대 건드리지 않는다).
    // .NET 의 '$' 는 끝의 줄바꿈 앞에서도 맞으므로 '\z' 로 끝을 못 박는다.
    // 시험에서는 DAISSAM_BACKUP_DIR 로 다른 폴더를 쓴다(사용자의 문서 폴더를 어지럽히지 않게).
    static readonly System.Text.RegularExpressions.Regex BackupPattern=new System.Text.RegularExpressions.Regex(
      @"^daissam-backup_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}_(daily|change|manual|before-restore)_[0-9a-f]{6}\.json\z",
      System.Text.RegularExpressions.RegexOptions.CultureInvariant);
    static string BackupName(JsonElement value){
      if(value.ValueKind!=JsonValueKind.String)return null;
      string name=value.GetString();
      return name!=null&&name.Length<120&&BackupPattern.IsMatch(name)?name:null;
    }
    static string BackupFolder(){
      string custom=Environment.GetEnvironmentVariable("DAISSAM_BACKUP_DIR");
      if(!string.IsNullOrEmpty(custom))return custom;
      string documents=Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      return string.IsNullOrEmpty(documents)?null:Path.Combine(documents,"다있쌤 백업");
    }
    static long Number(JsonElement root,string key,long fallback){
      JsonElement node;long whole;
      if(!root.TryGetProperty(key,out node)||node.ValueKind!=JsonValueKind.Number)return fallback;
      if(node.TryGetInt64(out whole))return whole;
      try{return (long)node.GetDouble();}catch{return fallback;}
    }
    static void Backup(JsonElement root,string type){
      string op=type.Substring("backup-".Length);
      const string denied="문서 폴더의 ‘다있쌤 백업’ 에 쓰지 못했습니다. 문서 폴더가 있는지 확인하고, Windows 보안 → 바이러스 및 위협 방지 → 랜섬웨어 방지의 ‘제어된 폴더 액세스’ 가 켜져 있으면 발표 도우미(Presenter.exe)를 허용 앱에 넣어 주세요.";
      try{
        string folder=BackupFolder();
        if(folder==null){Send(new{kind="backup",op=op,ok=false,message="문서 폴더를 찾지 못했습니다."});return;}
        JsonElement node;
        if(op=="save"){
          string name=root.TryGetProperty("name",out node)?BackupName(node):null;
          string text=root.TryGetProperty("text",out node)&&node.ValueKind==JsonValueKind.String?node.GetString():null;
          byte[] data=text==null?null:Encoding.UTF8.GetBytes(text);
          bool shaped=false;
          if(name!=null&&data!=null&&data.Length>0&&data.Length<=64*1048576){
            try{using(JsonDocument parsed=JsonDocument.Parse(data)){JsonElement format;
              shaped=parsed.RootElement.ValueKind==JsonValueKind.Object&&parsed.RootElement.TryGetProperty("format",out format)
                &&format.ValueKind==JsonValueKind.String&&format.GetString()=="daissam-backup";}}catch{}
          }
          if(!shaped){Send(new{kind="backup",op=op,ok=false,message="백업 내용이 올바르지 않습니다."});return;}
          string target=Path.Combine(folder,name);
          // 임시 파일에 다 쓴 뒤 바꿔 넣는다 — 중간에 끊겨도 반쪽 백업이 남지 않는다. 임시 이름은 '.' 로
          // 시작하고 이름 규칙에 맞지 않으므로 목록 · 읽기 · 지우기 어디에도 걸리지 않는다.
          string part=Path.Combine(folder,"."+name+".part");
          try{
            Directory.CreateDirectory(folder);
            using(FileStream stream=new FileStream(part,FileMode.Create,FileAccess.Write,FileShare.None)){stream.Write(data,0,data.Length);stream.Flush(true);}
            File.Move(part,target,true);
          }catch{try{File.Delete(part);}catch{}Send(new{kind="backup",op=op,ok=false,message=denied});return;}
          // 다시 재 본다. 급할 때 열리지 않는 백업이면 없는 것만 못하다.
          long size=-1;try{size=new FileInfo(target).Length;}catch{}
          if(size!=data.Length){Send(new{kind="backup",op=op,ok=false,message="백업을 저장했지만 크기가 맞지 않습니다("+size+"/"+data.Length+")."});return;}
          Send(new{kind="backup",op=op,ok=true,name=name,path=target,bytes=data.Length});
        }
        else if(op=="list"){
          List<object> files=new List<object>();
          if(Directory.Exists(folder)){
            IEnumerable<string> entries;
            try{entries=Directory.EnumerateFiles(folder);}catch{Send(new{kind="backup",op=op,ok=false,message=denied});return;}
            foreach(string entry in entries){
              if(files.Count>=3000)break;
              string name=Path.GetFileName(entry);
              if(name.Length>=120||!BackupPattern.IsMatch(name))continue;
              FileInfo info=new FileInfo(entry);
              files.Add(new{name=name,bytes=info.Length,mtime=new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds()});
            }
          }
          Send(new{kind="backup",op=op,ok=true,folder=folder,files=files});
        }
        else if(op=="read"){
          string name=root.TryGetProperty("name",out node)?BackupName(node):null;
          if(name==null){Send(new{kind="backup",op=op,ok=false,message="백업 이름이 올바르지 않습니다."});return;}
          // 도우미 → Chrome 한 메시지는 1MB 까지다. 512KB(base64 로 약 700KB)씩 나눠 준다.
          long offset=Math.Max(0,Number(root,"offset",0));
          int length=(int)Math.Min(512*1024,Math.Max(1,Number(root,"length",512*1024)));
          long total;byte[] chunk;
          try{
            using(FileStream stream=new FileStream(Path.Combine(folder,name),FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
              total=stream.Length;
              stream.Seek(Math.Min(offset,total),SeekOrigin.Begin);
              byte[] buffer=new byte[(int)Math.Min(length,Math.Max(0,total-Math.Min(offset,total)))];
              int got=0;
              while(got<buffer.Length){int step=stream.Read(buffer,got,buffer.Length-got);if(step<=0)break;got+=step;}
              chunk=got==buffer.Length?buffer:buffer[..got];
            }
          }catch{Send(new{kind="backup",op=op,ok=false,message="그 백업 파일을 읽지 못했습니다."});return;}
          Send(new{kind="backup",op=op,ok=true,name=name,offset=offset,size=total,chunk=Convert.ToBase64String(chunk)});
        }
        else if(op=="delete"){
          int deleted=0;
          if(root.TryGetProperty("names",out node)&&node.ValueKind==JsonValueKind.Array){
            int seen=0;
            foreach(JsonElement value in node.EnumerateArray()){
              if(seen++>=500)break;
              string name=BackupName(value);
              if(name==null)continue;
              string file=Path.Combine(folder,name);
              try{if(File.Exists(file)){File.Delete(file);deleted++;}}catch{}
            }
          }
          Send(new{kind="backup",op=op,ok=true,deleted=deleted});
        }
        else if(op=="open"){
          bool opened=false;
          try{
            Directory.CreateDirectory(folder);
            string explorer=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe");
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo{FileName=explorer,Arguments="\""+folder+"\"",UseShellExecute=false});
            opened=true;
          }catch{}
          Send(new{kind="backup",op=op,ok=opened,folder=folder});
        }
        else Send(new{kind="backup",op=op,ok=false,message="모르는 백업 명령입니다."});
      }
      // 무엇이 터져도 답은 한다. 답하지 않으면 확장이 끝없이 기다린다.
      catch(Exception why){Send(new{kind="backup",op=op,ok=false,message="백업 처리 중 오류: "+why.Message});}
    }
    static void Handle(string raw){
      try{
        using(JsonDocument document=JsonDocument.Parse(raw)){
          JsonElement root=document.RootElement;JsonElement typeNode;
          if(!root.TryGetProperty("type",out typeNode))return;
          string type=typeNode.GetString();
          // ready 를 띄우자마자 보내면 안 된다. sendNativeMessage 는 "첫 번째" 답만 받고
          // 포트를 닫으므로, 발표 상태 대신 ready 가 확장에 전달되어 사이드바가 늘 빈손이었다.
          // 오래 열어 두는 포트(클립보드 도우미)만 start 를 보내므로 그때만 알린다.
          if(type=="start"){collecting=true;lastSequence=Native.GetClipboardSequenceNumber();Send(new{kind="ready",platform="windows",desktop=Shots});Send(new{kind="state",collecting=true});}
          else if(type=="stop"){collecting=false;Send(new{kind="state",collecting=false});}
          else if(type=="copy-file"){JsonElement fileNode;if(root.TryGetProperty("file",out fileNode))CopyFile(fileNode.GetString());}
          else if(type=="presenter")Forward(root);
          else if(type=="shot")Shot(root);
          else if(type=="shot-read")ShotRead(root);
          else if(type=="ocr")Ocr(root);
          else if(type=="recorder")Recorder(root);
          else if(type=="recorder-watch"){watchingRecorder=true;Send(new{kind="recorder",watching=true});}
          else if(type=="suite-watch")WatchSuite();
          else if(type!=null&&type.StartsWith("backup-",StringComparison.Ordinal))Backup(root,type);
          else if(type=="screen-settings")Send(new{kind="screen-settings",ok=true,message="윈도우에서는 따로 권한을 주지 않아도 됩니다."});
          // 모르는 명령에도 반드시 답한다. 답하지 않으면 확장이 끝없이 기다린다.
          else Send(new{kind="unknown",ok=false,message="이 도우미가 모르는 명령입니다. 새 버전을 설치해 주세요."});
        }
      }catch{}
    }
    static string ReadMessage(Stream input){
      byte[] header=new byte[4];int read=0;
      while(read<4){int step=input.Read(header,read,4-read);if(step<=0)return null;read+=step;}
      int length=BitConverter.ToInt32(header,0);
      // 캡처 그림(전체 페이지는 수십 MB)을 받으므로 넉넉히 둔다. Chrome 이 보내는 쪽 한도는 4GB.
      if(length<=0||length>96*1048576)return null;
      byte[] body=new byte[length];read=0;
      while(read<length){int step=input.Read(body,read,length-read);if(step<=0)return null;read+=step;}
      return Encoding.UTF8.GetString(body);
    }
    public static void Run(string[] args){
      bool trusted=false;
      // 확장 ID 는 32글자 고정이라 접두사가 맞으면 사실상 같은 ID 다. 둘 중 하나면 통과한다.
      foreach(string argument in args)
        foreach(string id in ExtensionIDs)
          if(argument.StartsWith("chrome-extension://"+id,StringComparison.Ordinal))trusted=true;
      if(!trusted)return;
      output=Console.OpenStandardOutput();
      Stream input=Console.OpenStandardInput();
      lastSequence=Native.GetClipboardSequenceNumber();
      ConcurrentQueue<string> inbox=new ConcurrentQueue<string>();
      bool closed=false;
      // 읽기 실이 메시지를 넣으면 곧바로 깨운다. 예전에는 아래 루프가 무조건 300ms 를 자고
      // 일어나 큐를 봤다 — 확장이 통로 하나를 오래 열어 쓰게 된 v0.37.0 부터는 그 300ms 가
      // 그대로 한 건당 지연이 되었다(실측: 조절값 한 건 평균 295ms, 최대 313ms).
      AutoResetEvent nudge=new AutoResetEvent(false);
      Thread reader=new Thread(delegate(){
        try{while(true){string message=ReadMessage(input);if(message==null)break;inbox.Enqueue(message);nudge.Set();}}catch{}
        closed=true;nudge.Set();
      });
      reader.IsBackground=true;reader.Start();
      // chrome.runtime.sendNativeMessage 는 메시지를 쓰자마자 stdin 을 닫는다. 예전에는
      // while(!closed) 가 그 순간 바로 빠져나가, 방금 큐에 들어온 명령을 한 번도 처리하지
      // 않고 프로세스가 끝났다. 300ms 를 자고 깨면 늘 닫힌 뒤였으므로 사이드바의 발표·핀
      // 명령은 Windows 에서 100% 버려지고 있었다. 반드시 큐를 비우고 나서 끝낸다.
      DateTime leaveAt=DateTime.MaxValue,nextPoll=DateTime.UtcNow;
      while(true){
        string raw;
        while(inbox.TryDequeue(out raw))Handle(raw);
        if(closed){
          // 큐를 비운 뒤 잠깐만 더 머문다. 예전에는 1초였는데, 사이드바 조절값처럼 잇달아
          // 오는 명령에서는 그 1초 동안 프로세스가 겹겹이 쌓인다(실측: 0.7초 동안 12번
          // 보내면 도우미 13개가 동시에 떠 합쳐 465MB). closed 는 읽기 실이 다 넣고 나서
          // 켜지므로 큐가 빈 것만 확인하면 놓치는 명령은 없다 — 1초는 여유였을 뿐이다.
          if(leaveAt==DateTime.MaxValue)leaveAt=DateTime.UtcNow.AddMilliseconds(250);
          if(inbox.IsEmpty&&DateTime.UtcNow>=leaveAt)break;
        }
        // 클립보드 감시와 표시기 단추 집기는 300ms 주기면 충분하다. 메시지 때문에 일찍
        // 깨어났다고 이것들까지 매번 돌리면 공연히 CPU 만 쓴다 — 주기를 따로 지킨다.
        if(DateTime.UtcNow>=nextPoll){
          if(collecting)Poll();
          PollRecorder();PollSuite();
          nextPoll=DateTime.UtcNow.AddMilliseconds(300);
        }
        // 메시지가 들어오면 곧바로, 아니면 300ms 뒤에 깨어난다.
        if(suiteDoor==null)nudge.WaitOne(closed?50:300);
        else if(WaitHandle.WaitAny(new WaitHandle[]{nudge,suiteDoor},closed?50:300)==1)TakeSuite();
      }
    }
  }
  public static class Program {
    static void Line(System.Text.StringBuilder report,string label,bool ok,string detail){
      report.AppendLine((ok?"[ 정상 ] ":"[ 문제 ] ")+label+(detail.Length>0?"\r\n           "+detail:""));
    }
    // 실행 중인 발표 도우미를 먼저 내리고 실행 파일을 덮어쓴다.
    static bool Replace(string target){
      for(int round=0;round<3;round++){
        try{File.Copy(Application.ExecutablePath,target,true);return true;}
        catch(IOException){}
        catch(UnauthorizedAccessException){}
        if(round==0){
          if(MessageBox.Show("발표 도우미가 실행 중이라 새 버전으로 바꿀 수 없습니다.\r\n지금 종료하고 업데이트할까요?",
                "다있쌤 설치",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){
            MessageBox.Show("업데이트를 멈췄습니다. 트레이 아이콘에서 ‘앱 종료’ 를 누른 뒤 Install.cmd 를 다시 실행하세요.");
            return false;
          }
          StopRunning(target);
        }
        Thread.Sleep(900);
      }
      MessageBox.Show("실행 파일을 바꾸지 못했습니다.\r\n트레이 아이콘에서 ‘앱 종료’ 를 누르고 Install.cmd 를 다시 실행해 주세요.\r\n\r\n"+target);
      return false;
    }
    static void StopRunning(string target){
      int mine=System.Diagnostics.Process.GetCurrentProcess().Id;
      foreach(System.Diagnostics.Process other in System.Diagnostics.Process.GetProcessesByName("Presenter")){
        try{
          if(other.Id==mine)continue;
          string path=null;try{path=other.MainModule.FileName;}catch{}
          // 우리가 설치한 그 파일만 내린다. 이름이 같은 남의 프로그램은 건드리지 않는다.
          if(path==null||!String.Equals(path,target,StringComparison.OrdinalIgnoreCase))continue;
          if(!other.CloseMainWindow()||!other.WaitForExit(2500))other.Kill();
          other.WaitForExit(2500);
        }catch{}
        finally{try{other.Dispose();}catch{}}
      }
    }
    static void SelfCheck(){
      System.Text.StringBuilder r=new System.Text.StringBuilder();
      r.AppendLine("다있쌤 · 발표 도우미 점검");
      r.AppendLine("버전 "+Presenter.Ver+"   "+DateTime.Now.ToString("yyyy-MM-dd HH:mm"));
      r.AppendLine(new string('-',58));

      string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BrowserSheriff");
      string target=Path.Combine(dir,"Presenter.exe");
      bool copied=File.Exists(target);
      Line(r,"앱 파일 설치",copied,copied?target:"Install.cmd 를 먼저 실행하세요.");
      if(copied){
        var info=System.Diagnostics.FileVersionInfo.GetVersionInfo(target);
        // 예전에는 양쪽 ProductVersion 의 '+' 앞만 견줬다. 그 값은 InformationalVersion
        // 이라 0.31.0 에 멈춰 있었고, 0.31.0 짜리 옛 앱이 깔려 있어도 늘 '정상' 이 나왔다.
        // 버전이 올라갔는지(FileVersion)와 같은 빌드인지(+커밋)를 함께 본다.
        bool same=Presenter.BuildOf(info)==Presenter.Build;
        Line(r,"설치된 앱이 최신인지",same,"설치본 "+Presenter.VerOf(info)+" / 지금 실행 "+Presenter.Ver
          +(same?"":"\r\n           → 설치본과 지금 실행 중인 파일이 다른 빌드입니다. Install.cmd 를 다시 실행하세요."));
      }

      string manifestPath=Path.Combine(dir,"native-host.json");
      bool hasManifest=File.Exists(manifestPath);
      Line(r,"도우미 설명 파일",hasManifest,hasManifest?manifestPath:"Install.cmd 를 실행하세요.");

      string registered=null;
      try{using(RegistryKey key=Registry.CurrentUser.OpenSubKey(@"Software\Google\Chrome\NativeMessagingHosts\"+NativeHost.HostName))
        if(key!=null)registered=Convert.ToString(key.GetValue(""));}catch{}
      bool regOk=!string.IsNullOrEmpty(registered)&&File.Exists(registered);
      Line(r,"Chrome 등록",regOk,regOk?registered:"레지스트리에 없습니다. Install.cmd 를 실행하고 Chrome 을 다시 켜세요.");

      if(hasManifest){
        string text="";try{text=File.ReadAllText(manifestPath);}catch{}
        // 개발자 모드 판과 웹 스토어 판 ID 가 모두 등록되어 있어야 한다(v0.38.0, 스토어 판 정정 v0.40.2).
        bool idOk=true;string missing="";
        foreach(string id in NativeHost.ExtensionIDs)
          if(!text.Contains(id)){idOk=false;missing+=(missing.Length>0?", ":"")+id;}
        Line(r,"확장 번호 일치",idOk,
          idOk?"개발자 모드 판과 웹 스토어 판 모두 등록됨\r\n           "+string.Join("\r\n           ",NativeHost.ExtensionIDs)
              :"빠진 확장 번호: "+missing+"\r\n           Install.cmd 를 다시 실행하세요.");
      }

      bool alive=false;
      try{using(EventWaitHandle.OpenExisting(Presenter.CommandEvent))alive=true;}catch{}
      Line(r,"발표 도우미 앱 실행 중",alive,alive?"명령 통로 열림":"꺼져 있습니다. 사이드바 버튼이 자동으로 켜거나, 직접 Presenter.exe 를 실행하세요.");
      if(alive&&File.Exists(Presenter.StateFile)){
        string state="";try{state=File.ReadAllText(Presenter.StateFile);}catch{}
        string running=null;
        try{using(JsonDocument d=JsonDocument.Parse(state)){JsonElement n;if(d.RootElement.TryGetProperty("version",out n))running=n.GetString();}}catch{}
        bool fresh=running!=null&&running==Presenter.Ver;
        Line(r,"지금 떠 있는 앱의 버전",fresh,
          (running==null?"옛 버전입니다(버전을 알리지 않습니다).":"실행 중 "+running+" / 지금 점검 "+Presenter.Ver)
          +(fresh?"":"\r\n           → 트레이에서 ‘앱 종료’ 후 Install.cmd 를 다시 실행하세요."));
        Line(r,"앱이 알려 온 상태",true,state);
      }

      // 여기가 갈림길이다. 확대가 안 되면 발표만 못 하고 핀은 된다.
      bool magInit=false,magMove=false;
      try{
        magInit=Native.MagInitialize();
        if(magInit){
          // 발표 때 쓰는 것과 같은 렌즈를 화면 밖 작은 크기로 만들어 본다. 보이지는 않는다.
          using(ZoomLens probe=new ZoomLens(new Rectangle(-32000,-32000,64,64))){IntPtr made=probe.Handle;magMove=probe.Ready&&probe.Look(1.5f,new Point(-31990,-31990));}
          Native.MagUninitialize();
        }
      }catch{}
      Line(r,"화면 확대 기능(발표)",magInit&&magMove,
        magInit&&magMove?"이 화면에서 확대가 됩니다."
        :(!magInit?"확대를 초기화하지 못했습니다."
                  :"확대 초기화는 됐지만 확대 창을 만들지 못했습니다.")
        +"\r\n           → 가상 머신(VMware 등)의 화면 드라이버는 이 기능을 지원하지 않는 경우가"
        +"\r\n              많습니다. 이때 발표(확대)는 못 하지만 화면 조각 핀은 정상입니다."
        +"\r\n              VMware 설정에서 3D 그래픽 가속을 켜면 되는 경우가 있습니다.");

      r.AppendLine(new string('-',58));
      r.AppendLine(magInit&&magMove
        ? "확대까지 됩니다. 발표·핀 모두 쓸 수 있어야 합니다."
        : "핀(화면 조각)은 쓸 수 있고, 발표(확대)만 이 화면에서 막힙니다.");
      string outPath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"다있쌤-점검.txt");
      try{File.WriteAllText(outPath,r.ToString(),Encoding.UTF8);r.AppendLine();r.AppendLine("이 내용을 바탕화면 ‘다있쌤-점검.txt’ 에도 저장했습니다.");}catch{}
      MessageBox.Show(r.ToString(),"발표 도우미 점검");
    }
    // 처리되지 않은 예외가 나도 대화상자를 띄우지 않는다. 화면을 사람이 쓸 수 있는 상태로
    // 되돌리고 까닭은 파일로만 남긴다(%LOCALAPPDATA%\BrowserSheriff\error.log).
    static void Guard(Exception why){
      // 렌즈는 앱의 창이라 프로세스가 끝나면 함께 사라진다. 화면에 남는 것이 없다.
      try{if(Presenter.Live!=null)Presenter.Live.Rescue();}catch{}
      Note(why);
    }
    // 예외를 파일에 남긴다. CatchException 이라 앱은 계속 도므로, 타이머 Tick 처럼 되풀이되는
    // 자리에서 같은 예외가 나면 파일이 끝없이 커질 수 있다(맥 세션 지적, v0.39.4). 두 겹으로 막는다 —
    // ① 바로 앞과 똑같은 예외면 적지 않는다 ② 1MB 를 넘으면 error.old.log 로 한 번 넘기고 새로 시작한다.
    //    남는 파일은 늘 두 벌뿐이다.
    static string lastTrouble="";
    static void Note(Exception why){
      string text=why==null?"(알 수 없는 예외)":why.ToString();
      if(text==lastTrouble)return;
      lastTrouble=text;
      try{
        string path=Path.Combine(Presenter.Box,"error.log");
        try{
          FileInfo info=new FileInfo(path);
          if(info.Exists&&info.Length>1048576){
            string old=Path.Combine(Presenter.Box,"error.old.log");
            try{File.Delete(old);}catch{}
            File.Move(path,old);
          }
        }catch{}
        File.AppendAllText(path,
          DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture)+"  v"+Presenter.Ver+"\r\n"
          +text+"\r\n\r\n",Encoding.UTF8);
      }catch{}
    }
    // 앱이 켜질 때마다 클립보드 도우미 등록을 맞춰 둔다(맥 keepHostRegistered 와 같은 일, v0.40.2).
    // 설명 파일이 없거나, 경로가 이 exe 가 아니거나, allowed_origins 가 Origins() 와 다르거나,
    // 레지스트리가 그 파일을 가리키지 않으면 조용히 다시 쓴다. 같으면 손대지 않는다.
    // 예전에는 Install.cmd 를 다시 돌려야만 고쳐져, 확장 ID 가 바뀐 뒤에도 옛 목록이 남아 스토어 판이 막혔다.
    // 설치된 자리(%LOCALAPPDATA%\BrowserSheriff\Presenter.exe)에서 돌 때만 한다 — 내려받은 폴더에서
    // 잠깐 켠 exe 가 등록을 그쪽으로 옮겨 가면, 그 폴더를 지운 뒤 연결이 끊긴다.
    static void KeepHostRegistered(){
      try{
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BrowserSheriff");
        string target=Path.Combine(dir,"Presenter.exe");
        if(!String.Equals(Application.ExecutablePath,target,StringComparison.OrdinalIgnoreCase))return;
        string manifestPath=Path.Combine(dir,"native-host.json");
        string[] origins=NativeHost.Origins();
        bool same=false;
        try{
          using(JsonDocument d=JsonDocument.Parse(File.ReadAllText(manifestPath))){
            JsonElement root=d.RootElement,p,o;
            if(root.TryGetProperty("path",out p)&&p.ValueKind==JsonValueKind.String
               &&String.Equals(p.GetString(),target,StringComparison.OrdinalIgnoreCase)
               &&root.TryGetProperty("allowed_origins",out o)&&o.ValueKind==JsonValueKind.Array
               &&o.GetArrayLength()==origins.Length){
              same=true;int i=0;
              foreach(JsonElement e in o.EnumerateArray()){if(e.ValueKind!=JsonValueKind.String||e.GetString()!=origins[i]){same=false;break;}i++;}
            }
          }
        }catch{}
        if(!same)File.WriteAllText(manifestPath,JsonSerializer.Serialize(new{
          name=NativeHost.HostName,description="다있쌤 클립보드 도우미",path=target,type="stdio",
          allowed_origins=origins}));
        string key=@"Software\Google\Chrome\NativeMessagingHosts\"+NativeHost.HostName;
        string registered=null;
        using(RegistryKey k=Registry.CurrentUser.OpenSubKey(key))if(k!=null)registered=Convert.ToString(k.GetValue(""));
        if(!String.Equals(registered,manifestPath,StringComparison.OrdinalIgnoreCase))
          using(RegistryKey k=Registry.CurrentUser.CreateSubKey(key)){k.SetValue("",manifestPath);}
      }catch(Exception why){Note(why);}
    }
    [STAThread] public static void Main(string[] args){
      if(args.Length>0&&args[0].StartsWith("chrome-extension://",StringComparison.Ordinal)){NativeHost.Run(args);return;}
      // 어디서 막히는지 한 번에 알려 준다. VMware 같은 가상 화면에서는 확대 API 자체가
      // 없을 수 있는데, 그때도 핀은 되어야 한다. 둘을 따로 재서 원인을 갈라 준다.
      if(args.Length>0&&args[0]=="--check"){SelfCheck();return;}
      if(args.Length>0&&args[0]=="--reset"){if(Native.MagInitialize()){Native.MagSetFullscreenTransform(1,0,0);Native.MagShowSystemCursor(true);Native.MagUninitialize();}return;}
      if(args.Length>0&&args[0]=="--install"){
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BrowserSheriff");Directory.CreateDirectory(dir);string target=Path.Combine(dir,"Presenter.exe");
        // 예전 앱이 떠 있으면 File.Copy 가 "다른 프로세스가 사용 중" 으로 터진다. 예전에는
        // 여기서 그대로 죽어, 등록만 새로 되고 실행 파일은 옛 것이 그대로 남았다. 그러면
        // 도크를 눌러도 명령 통로가 없는 옛 앱이 떠서 "아직 준비되지 않았습니다" 만 나온다.
        if(!String.Equals(Application.ExecutablePath,target,StringComparison.OrdinalIgnoreCase)){
          if(!Replace(target))return;
        }
        using(RegistryKey key=Registry.CurrentUser.CreateSubKey(@"Software\Classes\browsersheriff")){key.SetValue("","URL:Browser Sheriff Presenter");key.SetValue("URL Protocol","");using(RegistryKey command=key.CreateSubKey(@"shell\open\command")){command.SetValue("","\""+target+"\" \"%1\"");}}
        string manifestPath=Path.Combine(dir,"native-host.json");
        File.WriteAllText(manifestPath,JsonSerializer.Serialize(new{
          name=NativeHost.HostName,description="다있쌤 클립보드 도우미",path=target,type="stdio",
          allowed_origins=NativeHost.Origins()}));
        using(RegistryKey key=Registry.CurrentUser.CreateSubKey(@"Software\Google\Chrome\NativeMessagingHosts\"+NativeHost.HostName)){key.SetValue("",manifestPath);}
        MessageBox.Show("설치했습니다 — 버전 "+Presenter.Ver+"\r\n\r\n"
          +"Chrome 을 다시 시작한 뒤 확장의 발표 탭에서 쓸 수 있습니다.\r\n"
          +"잘 안 되면 Check.cmd 를 실행해 어디서 막히는지 확인하세요.");return;
      }
      if(args.Length>0&&args[0]=="--uninstall"){
        using(RegistryKey key=Registry.CurrentUser.OpenSubKey(@"Software\Classes\browsersheriff\shell\open\command")){if(key!=null&&!Convert.ToString(key.GetValue("")).Contains(@"BrowserSheriff\Presenter.exe")){MessageBox.Show("다른 앱의 연결이므로 삭제하지 않았습니다.");return;}}
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\browsersheriff",false);
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Google\Chrome\NativeMessagingHosts\"+NativeHost.HostName,false);
        try{File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BrowserSheriff","native-host.json"));}catch{}
        MessageBox.Show("확장 연결과 클립보드 도우미 등록을 해제했습니다. 앱 파일과 바탕화면 캡처는 직접 삭제할 수 있습니다.");return;
      }
      bool quiet=args.Length>0&&args[0]=="--quiet";
      bool created;using(Mutex mutex=new Mutex(true,"Local\\BrowserSheriffPresenter",out created)){
        // --quiet 는 사이드바가 부른 것이다. 앱이 이미 떠 있으면 명령은 명령 이벤트로 따로
        // 가므로 조용히 물러난다. 여기서 Activate 를 울리면 누르지도 않은 발표가 시작된다.
        if(!created&&quiet)return;
        if(!created){try{using(EventWaitHandle signal=EventWaitHandle.OpenExisting("Local\\BrowserSheriffPresenterActivate")){signal.Set();}}catch(WaitHandleCannotBeOpenedException){MessageBox.Show("발표 도우미가 시작 중입니다. 트레이에서 발표 시작을 선택하세요.");}return;}
        KeepHostRegistered();
        bool startRequested=args.Length>0&&args[0].StartsWith("browsersheriff://presenter",StringComparison.OrdinalIgnoreCase);
        using(EventWaitHandle activation=new EventWaitHandle(false,EventResetMode.AutoReset,"Local\\BrowserSheriffPresenterActivate"))
        using(EventWaitHandle command=new EventWaitHandle(false,EventResetMode.AutoReset,Presenter.CommandEvent))
        using(EventWaitHandle recorder=new EventWaitHandle(false,EventResetMode.AutoReset,Presenter.RecorderEvent)){
          Native.SetProcessDpiAwarenessContext(new IntPtr(-4));Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
          // WinForms 는 처리되지 않은 예외에 '처리되지 않은 예외' 대화상자를 띄운다. 발표·집중·핀
          // 중에 그 창이 뜨면 화면이 확대된 채 멈춰 사람이 빠져나오지 못한다(맥 세션 요청, v0.39.3).
          Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
          Application.ThreadException+=delegate(object who,ThreadExceptionEventArgs e){Guard(e.Exception);};
          AppDomain.CurrentDomain.UnhandledException+=delegate(object who,UnhandledExceptionEventArgs e){Guard(e.ExceptionObject as Exception);};
          Application.Run(new Presenter(activation,command,recorder,startRequested,quiet));
        }
      }
    }
  }
}
