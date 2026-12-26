// tests/e2e/pin-ink.e2e.mjs 가 쓰는 검사 본문. Presenter.swift 에서 앱을 켜는 마지막 부분만 떼고 이 글을 붙여 컴파일한다.
// 실제 창을 띄우고 실제 마우스 · 글쇠 이벤트 객체를 넣는다. 사용자의 커서와 떠 있는 발표 도우미는 건드리지 않는다.
setvbuf(stdout,nil,_IONBF,0)
let app=NSApplication.shared; app.setActivationPolicy(.accessory)
let shots=CommandLine.arguments.count>1 ? CommandLine.arguments[1] : NSTemporaryDirectory()
func pump(_ s: Double=0.05){ RunLoop.main.run(until:Date(timeIntervalSinceNow:s)) }
var bad=0
func check(_ name: String,_ ok: Bool,_ more: String=""){ if !ok { bad+=1 }; print((ok ? "PASS " : "FAIL ")+name+(more.isEmpty ? "" : " — "+more)) }
func picture(_ w: CGFloat,_ h: CGFloat)->NSImage {
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:Int(w*2),pixelsHigh:Int(h*2),bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    rep.size=NSSize(width:w,height:h); NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
    NSColor(calibratedWhite:0.97,alpha:1).setFill(); NSRect(x:0,y:0,width:w,height:h).fill()
    NSColor(calibratedRed:0.75,green:0.85,blue:0.95,alpha:1).setFill(); NSRect(x:0,y:0,width:w,height:h*0.25).fill()
    ("화면 조각 ABC" as NSString).draw(at:NSPoint(x:20,y:h*0.4),withAttributes:[.font:NSFont.systemFont(ofSize:min(28,h/3))])
    NSGraphicsContext.restoreGraphicsState(); let im=NSImage(size:NSSize(width:w,height:h)); im.addRepresentation(rep); return im
}
let host=Presenter()
Presenter.carry={ _ in }                // 확대한 채 펜을 내려놓으면 앱이 마우스를 옮긴다. 시험이 사용자의 마우스를 옮기면 안 된다
host.status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
let screen=NSScreen.main!, mid=NSPoint(x:screen.frame.midX,y:screen.frame.midY)
func snap(_ view: NSView,_ name: String){ let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds)!; view.cacheDisplay(in:view.bounds,to:rep); try? rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:shots+"/"+name+".png")) }
func ev(_ pin: PinWindow,_ type: NSEvent.EventType,_ p: NSPoint)->NSEvent { NSEvent.mouseEvent(with:type,location:p,modifierFlags:[],timestamp:0,windowNumber:pin.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)! }
// 그림 좌표(왼아래가 0)를 창 좌표로
func at(_ pin: PinWindow,_ x: CGFloat,_ y: CGFloat)->NSPoint { let b=pin.inkBox; return NSPoint(x:b.minX+x*b.width/pin.shown.size.width,y:b.minY+y*b.height/pin.shown.size.height) }
func drag(_ pin: PinWindow,_ path: [(CGFloat,CGFloat)],steps: Int=8,up: Bool=true) {
    var place=path.map{ at(pin,$0.0,$0.1) }; pin.canvas!.mouseDown(with:ev(pin,.leftMouseDown,place[0])); let first=place.removeFirst(); var last=first
    for p in place { for i in 1...steps { let t=CGFloat(i)/CGFloat(steps); pin.canvas!.mouseDragged(with:ev(pin,.leftMouseDragged,NSPoint(x:last.x+(p.x-last.x)*t,y:last.y+(p.y-last.y)*t))) }; last=p }
    if up { pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,last)) }
}
func click(_ pin: PinWindow,_ x: CGFloat,_ y: CGFloat){ drag(pin,[(x,y)]) }
func key(_ pin: PinWindow,_ code: UInt16){ pin.canvas!.keyDown(with:NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],timestamp:0,windowNumber:pin.windowNumber,context:nil,characters:"",charactersIgnoringModifiers:"",isARepeat:false,keyCode:code)!) }
func tap(_ pin: PinWindow,_ test: (Ink)->Bool){ for (r,a) in pin.inkHits() where test(a) { let p=NSPoint(x:r.midX,y:r.midY); pin.canvas!.mouseDown(with:ev(pin,.leftMouseDown,p)); if pin.drawing { pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,p)) }; return } }
func order()->[Int]{ (CGWindowListCopyWindowInfo([.optionOnScreenOnly],kCGNullWindowID) as! [[String:Any]]).filter{ ($0[kCGWindowOwnerPID as String] as! Int32)==getpid() }.map{ $0[kCGWindowNumber as String] as! Int } }
// 마우스는 움직이지 않는다. 지금 커서가 있는 곳에 원이 떠야 한다.

// 1. 원이 핀 위에 있는가
let panel=NSPanel(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
panel.level = .screenSaver;panel.isOpaque=false;panel.backgroundColor = .clear;panel.ignoresMouseEvents=true
let live=LiveView(frame:NSRect(origin:.zero,size:screen.frame.size));panel.contentView=live;live.ready=true
host.window=panel;host.view=live;host.screen=screen;host.active=true;panel.orderFrontRegardless()
let pin=PinWindow(image:picture(560,360),host:host,centre:mid);host.pins=[pin];pin.orderFrontRegardless()
host.updatePointer();pump(0.3)
func front(_ a: NSWindow?,_ b: NSWindow)->Bool { let o=order(); guard let a=a,let i=o.firstIndex(of:a.windowNumber),let j=o.firstIndex(of:b.windowNumber) else{return false}; return i<j }
check("발표 모드: 원이 핀보다 앞",front(host.ring,pin))
let wantedSide=ceil((host.ringSize+8)*2)
check("발표 모드: 원 크기",host.ring!.frame.width==wantedSide,"\(host.ring!.frame.width)")
let near=hypot(host.ring!.frame.midX-NSEvent.mouseLocation.x,host.ring!.frame.midY-NSEvent.mouseLocation.y)
check("발표 모드: 원이 커서를 따라감",near<3,"거리 \(near)")
check("원은 클릭을 받지 않는다",host.ring!.ignoresMouseEvents && !host.ring!.canBecomeKey)
snap(host.ring!.contentView!,"ring-present")
host.focus=true;host.updatePointer();pin.orderFrontRegardless();pin.makeKeyAndOrderFront(nil);pump(0.2)
check("집중 모드: 핀을 눌러 앞으로 가져와도 원 > 덮개 > 핀",front(host.ring,pin) && front(host.ring,host.veil!) && front(host.veil,pin))
check("집중 모드: 원 크기",host.ring!.frame.width==ceil((host.focusRadius+8)*2))
snap(host.ring!.contentView!,"ring-focus")
let second=PinWindow(image:picture(200,120),host:host,centre:NSPoint(x:mid.x+80,y:mid.y));host.pins.append(second);second.orderFrontRegardless();pump(0.1)
check("새 핀을 붙여도 원 · 덮개가 앞",front(host.ring,second) && front(host.veil,second))
second.close();host.focus=false;host.updatePointer();pump(0.1)
host.scale=1

// 2. 도구
pin.beginDraw();pump()
let shownBox=pin.inkBox
check("도구 줄이 그림을 가리지 않는다",pin.inkHits().allSatisfy{ !$0.0.intersects(shownBox) } && shownBox.size==pin.picture,"그림 \(shownBox)")
check("단추가 모두 창 안에 있고 겹치지 않는다",{ let r=pin.inkHits().map{$0.0}; for i in r.indices { if !pin.canvas!.bounds.insetBy(dx:3,dy:3).contains(r[i]) { return false }; for j in r.indices where j>i && r[i].intersects(r[j]) { return false } }; return true }())
key(pin,0);drag(pin,[(60,300),(200,240)])
check("a → 화살표",pin.marks.last?.kind == .arrow && pin.marks.count==1)
key(pin,15);drag(pin,[(250,300),(380,220)])
check("r → 사각형",pin.marks.last?.kind == .rect && pin.marks.count==2)
key(pin,8);click(pin,450,250)
check("c → 클릭 표시",pin.marks.last?.kind == .stamp && pin.marks.count==3)
check("손끝이 누른 자리",hypot(pin.marks[2].from.x-450,pin.marks[2].from.y-250)<1)
key(pin,35);drag(pin,[(60,60),(120,100),(180,50),(240,100)])
key(pin,31);drag(pin,[(300,40),(400,110)])
key(pin,37);drag(pin,[(420,60),(520,100)])
check("펜 · 원 · 선",pin.marks.map{$0.kind}.suffix(3)==[.pen,.ellipse,.line])
snap(pin.canvas!,"tools")
key(pin,14);pin.canvas!.mouseMoved(with:ev(pin,.mouseMoved,at(pin,150,150)))
snap(pin.canvas!,"eraser")
check("지우개 도구",pin.tool == .eraser)
drag(pin,[(350,75)]);check("원의 빈 속은 지워지지 않는다",pin.marks.count==6)
drag(pin,[(345,20),(345,60)],steps:1);check("빨리 문질러도 원 선에 닿으면 지운다",pin.marks.count==5 && !pin.marks.contains{$0.kind == .ellipse})
drag(pin,[(20,330),(480,180)],steps:2)
let leftKinds=pin.marks.map{$0.kind}
check("한 번 문질러 여럿 지우기",leftKinds.count<5,"\(leftKinds.count)개 남음")
key(pin,6);check("한 번 문지른 것은 한 번에 되돌아온다",pin.marks.count==5)
key(pin,6);check("그 앞 지우기도 되돌아온다",pin.marks.count==6)
for _ in 0..<6 { key(pin,6) }
check("그린 순서대로 모두 되돌리기",pin.marks.isEmpty && pin.past.isEmpty)
key(pin,6);check("더 되돌릴 것이 없어도 멀쩡",pin.marks.isEmpty)
key(pin,14);click(pin,100,100);check("빈 곳 지우개질은 되돌리기에 쌓이지 않는다",pin.past.isEmpty)

// 3. 고르기 · 옮기기 · 크기 · 되돌리기
key(pin,0);drag(pin,[(100,200),(200,200)]);key(pin,15);drag(pin,[(300,300),(400,200)])
key(pin,9);check("v → 고르기",pin.picking)
drag(pin,[(150,200),(150,150)]);check("화살표 옮기기",abs(pin.marks[0].from.y-150)<1 && abs(pin.marks[0].from.x-100)<1)
key(pin,6);check("옮기기를 되돌린다",abs(pin.marks[0].from.y-200)<1)
click(pin,300,250);check("사각형 테두리를 눌러 고른다",pin.chosen==1)
let beforeW=pin.marks[1].width, grip=pin.cornerGrips()[1]
let gp=NSPoint(x:grip.midX,y:grip.midY);pin.canvas!.mouseDown(with:ev(pin,.leftMouseDown,gp))
for i in 1...30 { pin.canvas!.mouseDragged(with:ev(pin,.leftMouseDragged,NSPoint(x:gp.x+CGFloat(i)*2,y:gp.y-CGFloat(i)))) }
pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,NSPoint(x:gp.x+60,y:gp.y-30)))
check("늘려도 선 굵기는 그대로",pin.marks[1].width==beforeW,"\(beforeW)→\(pin.marks[1].width)")
check("모퉁이를 끈 만큼 늘어난다",abs(pin.marks[1].box.width-160)<2 && abs(pin.marks[1].box.height-130)<2,"\(pin.marks[1].box.size)")
key(pin,6);check("크기도 되돌린다",abs(pin.marks[1].box.width-100)<1)
click(pin,300,250);tap(pin){ if case .color(3)=$0 {return true};return false }
check("고른 표시의 색이 바뀐다",pin.marks[1].color==Ink.inks[3]);key(pin,6);check("색도 되돌린다",pin.marks[1].color==Ink.inks[0])
click(pin,300,250);key(pin,51);check("Delete",pin.marks.count==1);key(pin,6);check("Delete 되돌리기",pin.marks.count==2)
// 끌다가 되돌리면
drag(pin,[(150,200),(150,120)],up:false);key(pin,6);pin.canvas!.mouseDragged(with:ev(pin,.leftMouseDragged,at(pin,150,60)));pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,at(pin,150,60)))
check("끌다가 되돌리면 제자리",pin.marks.count==2 && abs(pin.marks[0].from.y-200)<1,"\(pin.marks.map{$0.from})")
tap(pin){ if case .cancel=$0 {return true};return false };check("모두 지우기",pin.marks.isEmpty);key(pin,6);check("모두 지우기를 되돌린다",pin.marks.count==2)

// 4. 글자
key(pin,17);click(pin,80,80);check("t → 누르면 바로 글상자",pin.editor != nil && pin.marks.count==3)
pin.editor!.insertText("안녕 😀",replacementRange:NSRange(location:NSNotFound,length:0));pin.closeEditor(keep:true)
check("글을 남긴다",pin.marks.last?.text=="안녕 😀");let steps=pin.past.count
key(pin,9);drag(pin,[(90,88),(190,88)]);check("글을 옮기고 떼어도 글상자가 열리지 않는다",pin.editor==nil && abs(pin.marks[2].from.x-180)<2,"\(pin.marks[2].from)")
click(pin,190,88);check("제자리에서 누르면 고쳐 쓰기",pin.editor != nil);key(pin,53);pin.closeEditor(keep:true)
check("열어 보기만 한 것은 쌓이지 않는다",pin.past.count==steps+1,"\(steps)→\(pin.past.count)")
click(pin,190,88);pin.editor!.insertText("하세요",replacementRange:NSRange(location:NSNotFound,length:0));pin.closeEditor(keep:true)
check("글을 고친다",pin.marks[2].text=="안녕 😀하세요",pin.marks[2].text);key(pin,6);check("고친 글을 되돌린다",pin.marks[2].text=="안녕 😀")
key(pin,17);click(pin,400,60);tap(pin){ if case .undo=$0 {return true};return false }
check("글상자가 열린 채 되돌려도 상자가 남지 않는다",pin.editor==nil && pin.canvas!.subviews.isEmpty)
key(pin,17);click(pin,400,60);key(pin,9);tap(pin){ if case .pick=$0 {return true};return false };check("빈 글상자는 흔적이 없다",pin.marks.allSatisfy{ $0.kind != .text || !$0.text.isEmpty })

// 5. 마치고 다시 들어가기
key(pin,46);drag(pin,[(20,180),(150,120)]);let total=pin.marks.count
let centreBefore=pin.pictureCentre
snap(pin.canvas!,"before-done")
key(pin,36);pump()
check("Return → 그림에 넣고 나온다",!pin.drawing && pin.marks.isEmpty && pin.desk==0 && pin.baked != nil)
check("자리와 크기가 그대로",abs(pin.pictureCentre.x-centreBefore.x)<1.5 && abs(pin.pictureCentre.y-centreBefore.y)<1.5 && pin.inkBox.size==NSSize(width:560,height:360),"\(pin.inkBox)")
snap(pin.canvas!,"done")
pin.beginDraw();check("다시 들어가면 표시가 살아 있다",pin.marks.count==total,"\(pin.marks.count)")
key(pin,14);drag(pin,[(300,320),(300,180)],steps:3);check("앞서 그린 것도 지우개로 지운다",pin.marks.count==total-1)
key(pin,53);pin.rotate(1);pin.beginDraw();check("돌린 뒤에는 그림의 일부가 된다",pin.marks.isEmpty && pin.baked==nil);key(pin,53);pin.rotate(-1)
// 그리는 중에 클릭 통과
pin.beginDraw();key(pin,0);drag(pin,[(50,50),(150,150)]);pin.setThrough(true)
check("그리는 중 클릭 통과를 켜도 그린 것이 남는다",!pin.drawing && pin.baked?.marks.count==1);pin.setThrough(false)

// 6. 낮은 핀과 화면보다 큰 핀
let low=PinWindow(image:picture(300,50),host:host,centre:NSPoint(x:mid.x,y:mid.y-250));host.pins.append(low);low.orderFrontRegardless();low.beginDraw()
check("낮은 핀(300×50)도 그림 전체에 그릴 수 있다",low.inkBox.height==50 && low.inkHits().allSatisfy{ !$0.0.intersects(low.inkBox) })
key(low,0);drag(low,[(20,10),(280,40)]);check("낮은 핀에 화살표",low.marks.count==1);low.canvas!.mouseMoved(with:ev(low,.mouseMoved,{ let r=low.inkHits()[8].0; return NSPoint(x:r.midX,y:r.midY) }()));snap(low.canvas!,"low");key(low,36)
check("마치면 원래 크기",low.frame.width==300+Pin.edge*2,"\(low.frame.size)");low.close()
let room=screen.visibleFrame.size
let huge=PinWindow(image:picture(room.width,room.height),host:host,centre:mid);host.pins.append(huge);huge.orderFrontRegardless();let was=huge.zoom;huge.beginDraw()
check("화면만 한 핀도 도구 줄까지 화면 안",screen.visibleFrame.insetBy(dx:-2,dy:-2).contains(huge.frame),"\(huge.frame)")
key(huge,53);check("마치면 원래 배율",huge.zoom==was);huge.close()
let edge=PinWindow(image:picture(300,200),host:host,centre:NSPoint(x:screen.visibleFrame.maxX-40,y:screen.visibleFrame.minY+20));host.pins.append(edge);edge.orderFrontRegardless();let home=edge.frame;edge.beginDraw()
check("화면 귀퉁이 핀은 안으로 들어왔다가",screen.visibleFrame.insetBy(dx:-1,dy:-1).contains(edge.frame));key(edge,53);check("마치면 제자리",hypot(edge.frame.minX-home.minX,edge.frame.minY-home.minY)<2,"\(home)→\(edge.frame)");edge.close()

// 7. 무작위로 마구 눌러도 죽지 않는다
var seed: UInt64=20261224
func rnd(_ n: Int)->Int { seed=seed &* 6364136223846793005 &+ 1442695040888963407; return Int(seed>>33)%n }
let keys:[UInt16]=[6,9,35,37,0,31,15,46,17,8,14,51,36,53,2]
for step in 0..<2500 {
    if !pin.drawing { pin.beginDraw() }
    switch rnd(5) {
    case 0: key(pin,keys[rnd(keys.count)])
    case 1: let h=pin.inkHits(), r=h[rnd(h.count)]; if case .color(Ink.customIndex)=r.1 {} else { let p=NSPoint(x:r.0.midX,y:r.0.midY); pin.canvas!.mouseDown(with:ev(pin,.leftMouseDown,p)); pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,p)) }
    case 2: drag(pin,[(CGFloat(rnd(560)),CGFloat(rnd(360))),(CGFloat(rnd(560)),CGFloat(rnd(360)))],steps:3,up:rnd(6)>0)
    case 3: drag(pin,[(CGFloat(rnd(560)),CGFloat(rnd(360)))])
    default: if let e=pin.editor { e.insertText("가a",replacementRange:NSRange(location:NSNotFound,length:0)) } else if pin.picking, let g=pin.cornerGrips().randomElement() { let p=NSPoint(x:g.midX,y:g.midY); pin.canvas!.mouseDown(with:ev(pin,.leftMouseDown,p)); pin.canvas!.mouseDragged(with:ev(pin,.leftMouseDragged,NSPoint(x:p.x+CGFloat(rnd(80)-40),y:p.y+CGFloat(rnd(80)-40)))); pin.canvas!.mouseUp(with:ev(pin,.leftMouseUp,p)) }
    }
    if pin.drawing, pin.canvas!.subviews.count>(pin.editor==nil ? 0 : 1) { check("글상자 찌꺼기",false,"\(step)"); break }
    if pin.past.count>100 { check("되돌리기 길이",false); break }
    if step%50==0 { autoreleasepool { pin.canvas!.display() }; pump(0.001) }
}
check("무작위 2500걸음",true)
if pin.drawing { pin.endDraw(keep:true) }

// 8. 속도
func cpu()->Double{ var u=rusage(); getrusage(RUSAGE_SELF,&u); return Double(u.ru_utime.tv_sec+u.ru_stime.tv_sec)+Double(u.ru_utime.tv_usec+u.ru_stime.tv_usec)/1e6 }
func load(_ hz: Double,_ sec: Double,_ f: @escaping ()->Void)->Double{ let t=Timer(timeInterval:1/hz,repeats:true){_ in f()}; RunLoop.main.add(t,forMode:.common); let a=cpu(),b=CFAbsoluteTimeGetCurrent(); pump(sec); t.invalidate(); return (cpu()-a)/(CFAbsoluteTimeGetCurrent()-b)*100 }
_=load(60,1.5){}   // 앞 검사에서 밀린 일이 끝나기를 기다린다
print(String(format:"INFO 발표 1배, 마우스 갱신 60/초: CPU %.1f%%",load(60,2.5){ host.updatePointer() }))
let wide=PinWindow(image:picture(900,600),host:host,centre:mid);host.pins.append(wide);wide.orderFrontRegardless();wide.beginDraw()
for k in 0..<40 { var m=Mark(kind:.pen); m.points=(0..<200).map{ NSPoint(x:100+CGFloat($0)*3,y:100+CGFloat(k)*9+sin(CGFloat($0)/8)*20) }; wide.marks.append(m) }
print(String(format:"INFO 핀 900x600 펜 40획 위에 새 획 그리기 60/초: CPU %.1f%%",load(60,2.5){ wide.canvas!.needsDisplay=true }))
let t0=CFAbsoluteTimeGetCurrent();for i in 0..<100 { wide.rub(from:NSPoint(x:50,y:CGFloat(i)),to:NSPoint(x:51,y:CGFloat(i))) };print(String(format:"INFO 지우개 한 번 문지르기(8000점): %.3f ms",(CFAbsoluteTimeGetCurrent()-t0)*10))

// 9. 끄면 원도 사라진다
let ringNumber=host.ring!.windowNumber
host.stopAction();pump(0.3)
check("발표를 끄면 원 창이 사라진다",host.ring==nil && !order().contains(ringNumber))
print(bad==0 ? "DONE 0 실패" : "DONE \(bad) 실패");exit(bad==0 ? 0 : 1)
