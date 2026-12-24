// tests/e2e/pin-ink.e2e.mjs 가 쓰는 화면 판서 검사 본문. pin-ink.swift 의 앞머리(도우미 함수)에 이어 붙여 컴파일한다.
// 판서 창은 화면을 다 덮으므로, 검사하는 동안 사용자의 클릭은 뒤로 흘려보낸다(이벤트는 창에 직접 넣는다).
UserDefaults.standard.removeObject(forKey:"boardFixed"); UserDefaults.standard.removeObject(forKey:"boardSpot")
host.combos=Keys.read("")
let pin=PinWindow(image:picture(300,200),host:host,centre:mid);host.pins=[pin];pin.orderFrontRegardless()
func open()->BoardWindow { host.openBoard(); let b=host.board!; b.ignoresMouseEvents=true; pump(0.1); return b }
func state()->[String:Any]{ (try? JSONSerialization.jsonObject(with:Data(contentsOf:Presenter.stateFile!))) as? [String:Any] ?? [:] }
func press(_ board: BoardWindow,_ hit: BoxHit) {
    let box=board.kit!, face=box.face; box.setOpen(true)
    guard let r=face.cells().first(where:{ $0.1==hit })?.0 else { check("단추를 찾지 못함 \(hit)",false); return }
    let p=face.convert(NSPoint(x:r.midX,y:r.midY),to:nil)
    face.mouseDown(with:NSEvent.mouseEvent(with:.leftMouseDown,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!)
    face.mouseUp(with:NSEvent.mouseEvent(with:.leftMouseUp,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!)
    board.ignoresMouseEvents=true
}
func shifted(_ pin: PinWindow,_ a: (CGFloat,CGFloat),_ b: (CGFloat,CGFloat)) {
    func e(_ t: NSEvent.EventType,_ p: NSPoint)->NSEvent { NSEvent.mouseEvent(with:t,location:p,modifierFlags:[.shift],timestamp:0,windowNumber:pin.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)! }
    let p=at(pin,a.0,a.1), q=at(pin,b.0,b.1)
    pin.canvas!.mouseDown(with:e(.leftMouseDown,p)); for i in 1...6 { let t=CGFloat(i)/6; pin.canvas!.mouseDragged(with:e(.leftMouseDragged,NSPoint(x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t))) }; pin.canvas!.mouseUp(with:e(.leftMouseUp,q))
}

// 1. 켜기 · 겹침 순서 · 상태
host.publishState();check("꺼져 있으면 상태도 꺼짐",state()["board"] as? Bool==false && state()["boardKey"] as? String=="ctrl+alt+W","\(state()["boardKey"] ?? "-")")
check("확장이 견주는 단축키 글에는 섞이지 않는다",!(state()["keys"] as? String ?? "board").contains("board"))
var board=open()
check("켜면 상태에 실린다",state()["board"] as? Bool==true)
check("화면 전체를 덮는다",board.frame==board.stage && board.canvas!.box.size==board.stage.size,"\(board.frame)")
let ringWin=RingWindow(); ringWin.orderFrontRegardless(); pump(0.05)
func above(_ a: NSWindow,_ b: NSWindow)->Bool { let o=order(); guard let i=o.firstIndex(of:a.windowNumber),let j=o.firstIndex(of:b.windowNumber) else { return false }; return i<j }
check("핀 < 판서 < 포인터 원 < 도구 상자",above(board,pin) && above(ringWin,board) && above(board.kit!,ringWin))
check("쓰는 동안 글쇠는 판서가 받고 상자는 가져가지 않는다",board.canBecomeKey && !board.kit!.canBecomeKey)

// 2. 도구 상자의 자리
for room in stride(from:CGFloat(560),through:2200,by:20) { for spot in stride(from:CGFloat(0),through:1,by:0.05) {
    let plan=BoxKit.plan(room:room,spot:spot), cells=BoxKit.cells(plan.button), rects=cells.list.map{$0.0}
    let top=plan.below ? plan.open : plan.open-cells.tall, bottom=top+BoxKit.head+cells.tall
    if top<0 || bottom>room || abs(plan.open-plan.top)>BoxKit.head+cells.tall { check("상자가 화면을 벗어난다",false,"높이 \(room) 자리 \(spot) \(top)…\(bottom)"); break }
    for i in rects.indices { if rects[i].minX<0 || rects[i].maxX>BoxKit.wide || rects[i].maxY>cells.tall { check("단추가 상자를 벗어난다",false) }; for j in rects.indices where j>i && rects[i].intersects(rects[j]) { check("단추가 겹친다",false,"\(i) \(j) 단추 \(plan.button)") } }
} }
check("높이 560~2200 어디에 두어도 상자가 화면 안",bad==0)
check("상자가 화면 오른쪽 끝에 붙는다",abs(board.kit!.frame.maxX-board.display.visibleFrame.maxX)<1 && board.display.visibleFrame.insetBy(dx:-1,dy:-1).contains(board.kit!.frame),"\(board.kit!.frame)")
check("도구가 빠짐없이 있다",Set(BoxKit.tools.map{"\($0)"}).count==14 && BoxKit.acts.count==8)
snap(board.kit!.face,"box-open")

// 3. 도구
press(board,.tool(.marker));check("형광펜은 노랑에서 시작",board.tool == .marker && board.inkIndex==1)
drag(board,[(200,500),(500,500)]);check("형광펜은 펜보다 굵고 비친다",board.marks.last?.kind == .marker && board.marks.last!.width==InkShape.markerWidth(6))
press(board,.tool(.under));check("다른 도구로 가면 펜 색으로",board.inkIndex==0)
drag(board,[(200,460),(500,440)]);check("밑줄은 늘 반듯하다",board.marks.last?.kind == .line && board.marks.last!.from.y==board.marks.last!.to.y)
key(board,1);click(board,600,500);check("s → 중요 표시",board.marks.last?.kind == .star && board.marks.count==3)
key(board,35);drag(board,[(200,300),(260,360),(320,280),(380,340)]);check("p → 펜",board.marks.last?.kind == .pen)
shifted(board,(200,200),(400,215));check("Shift + 펜은 곧은 선",board.marks.last!.points.count==2 && abs(board.marks.last!.points[1].y-200)<0.01)
key(board,37);shifted(board,(420,200),(520,290));let l=board.marks.last!;check("Shift + 선은 45도",abs(abs(l.to.x-l.from.x)-abs(l.to.y-l.from.y))<0.01)
key(board,15);shifted(board,(560,200),(700,260));let q=board.marks.last!.box;check("Shift + 사각형은 정사각형",abs(q.width-q.height)<0.01)
key(board,31);shifted(board,(740,200),(800,290));let o=board.marks.last!.box;check("Shift + 원은 동그라미",abs(o.width-o.height)<0.01)
key(board,0);drag(board,[(740,460),(860,520)]);key(board,8);click(board,900,460)
press(board,.tool(.mosaic));drag(board,[(900,200),(1050,280)]);check("모자이크는 찍기 전에도 가린다",board.marks.last?.veil != nil)
key(board,17);click(board,740,380);board.editor?.insertText("중요한 내용",replacementRange:NSRange(location:NSNotFound,length:0));board.closeEditor(keep:true)
check("글자",board.marks.last?.text=="중요한 내용" && board.marks.last!.size==40)
check("표시 열둘",board.marks.count==12,"\(board.marks.count)");pump(0.1)
snap(board.canvas!,"board-tools");snap(board.kit!.face,"box-text")
for (code,index) in [(18,0),(19,1),(20,2),(21,3),(23,4),(22,5)] { key(board,UInt16(code)); if board.inkIndex != index { check("숫자 글쇠 색",false,"\(code)") } }
key(board,18)

// 4. 되돌리기 · 다시 하기 · 지우개 · 고르기 · 모두 지우기
let count=board.marks.count
key(board,6);key(board,6);check("z 두 번",board.marks.count==count-2,"\(board.marks.count)")
key(board,16);key(board,16);check("y 두 번이면 제자리",board.marks.count==count && board.marks.last?.text=="중요한 내용")
key(board,16);check("더 다시 할 것이 없어도 멀쩡",board.marks.count==count)
key(board,6);let ahead=board.future.count;key(board,14);click(board,1150,600);check("빈 곳 지우개질은 다시 하기를 버리지 않는다",board.future.count==ahead)
key(board,35);drag(board,[(100,100),(150,120)]);check("새로 쓰면 다시 하기는 비운다",board.future.isEmpty)
key(board,14);drag(board,[(350,480),(350,520)]);check("지우개로 형광펜",!board.marks.contains{$0.kind == .marker});key(board,6)
key(board,14);click(board,600,500);check("지우개로 중요 표시",!board.marks.contains{$0.kind == .star});key(board,6)
press(board,.pick);drag(board,[(600,500),(640,540)]);let star=board.marks.first{$0.kind == .star}!;check("별을 골라 옮기기",hypot(star.from.x-640,star.from.y-540)<1,"\(star.from)")
let before=star.size, corner=board.cornerGrips()[1];let cp=NSPoint(x:corner.midX,y:corner.midY)
board.canvas!.mouseDown(with:ev(board,.leftMouseDown,cp));board.canvas!.mouseDragged(with:ev(board,.leftMouseDragged,NSPoint(x:cp.x+30,y:cp.y-30)));board.canvas!.mouseUp(with:ev(board,.leftMouseUp,NSPoint(x:cp.x+30,y:cp.y-30)))
check("별 크기 바꾸기",board.marks.first{$0.kind == .star}!.size>before);snap(board.canvas!,"board-pick")
let all=board.marks.count;press(board,.clear);check("모두 지우기",board.marks.isEmpty);press(board,.undo);check("모두 지우기 되돌리기",board.marks.count==all)

// 5. 칠판
press(board,.ground);check("칠판으로 바꾸면 화면에 쓴 것은 비켜난다",board.ground == .white && board.marks.isEmpty)
key(board,35);drag(board,[(300,300),(500,400)]);press(board,.ground);check("모눈 칠판도 같은 칠판",board.ground == .grid && board.marks.count==1);snap(board.canvas!,"board-grid")
press(board,.ground);snap(board.canvas!,"board-green");press(board,.ground);check("화면으로 돌아오면 그대로",board.ground == .clear && board.marks.count==all)

// 6. 마우스 쓰기
key(board,53);check("Esc → 마우스 쓰기",!board.writing && board.ignoresMouseEvents && !board.canBecomeKey && board.isVisible && !board.isKeyWindow)
check("쓴 것은 남는다",board.marks.count==all && host.board===board)
press(board,.mouse);check("다시 누르면 판서",board.writing && board.canBecomeKey)
press(board,.mouse);press(board,.tool(.pen));check("도구를 눌러도 판서로 돌아온다",board.writing && board.tool == .pen)
press(board,.ground);press(board,.mouse);pump(0.1);check("칠판은 비켜 준다",!board.isVisible && !order().contains(board.windowNumber));press(board,.undo);check("칠판을 치운 채 되돌리면 도로 나온다",board.isVisible && board.writing)
while board.ground != .clear { press(board,.ground) }

// 7. 사라지는 펜
key(board,3);let had=board.marks.count,steps=board.past.count;drag(board,[(300,600),(500,650)])
check("사라지는 펜은 되돌리기에 남지 않는다",board.marks.count==had && board.past.count==steps && board.ghosts.count==1)
check("처음에는 또렷하고 끝에는 없다",Board.light(0)==1 && Board.light(Board.hold)==1 && abs(Board.light(Board.hold+Board.fade/2)-0.5)<0.01 && Board.light(9)==0)
pump(Board.hold+Board.fade+0.2);check("저절로 없어지고 시계도 멈춘다",board.ghosts.isEmpty && board.ghostTimer==nil)

// 8. 숨김과 고정
let box=board.kit!
box.greeting=false;box.setOpen(false);check("숨으면 얇은 막대",box.frame.width==BoxKit.thin && box.frame.height==BoxKit.head && abs(box.frame.maxX-board.display.visibleFrame.maxX)<1);snap(box.face,"box-thin")
let far = !box.frame.insetBy(dx:-100,dy:-600).contains(NSEvent.mouseLocation)
box.entered();check("마우스를 올리면 펼쳐진다",box.open && box.frame.width==BoxKit.wide)
if far { box.left();pump(0.4);check("떠나면 숨는다",!box.open) } else { print("INFO 커서가 상자 위에 있어 숨김 검사는 건너뜀") }
press(board,.fix);check("압정을 누르면 고정",box.fixed && UserDefaults.standard.bool(forKey:"boardFixed"));box.left();pump(0.4);check("고정하면 떠나도 그대로",box.open)
board.kit!.tuck();check("고정하면 쓰기 시작해도 그대로",box.open);snap(box.face,"box-fixed");press(board,.fix);check("다시 누르면 풀린다",!box.fixed)
let topBefore=box.frame.maxY;box.move(to:300);check("머리를 끌어 옮긴다",abs(box.frame.maxY-topBefore)>5 || box.frame.minY>=board.display.visibleFrame.minY)
box.move(to:99999);box.setOpen(true);check("맨 아래에 두면 위로 펼친다",!box.below && board.display.visibleFrame.insetBy(dx:0,dy:-1).contains(box.frame));snap(box.face,"box-up");box.move(to:0)

// 화면을 찍는 동안에는 펜 끝 점 · 고른 테두리 · 알림을 그리지 않는다. 마우스가 움직여도 되살아나지 않는다.
func face(_ view: NSView)->Data { let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds)!; view.cacheDisplay(in:view.bounds,to:rep); return rep.tiffRepresentation! }
key(board,35); if let paper=board.canvas as? BoardView {
    paper.tipAt=nil;paper.note="";let bare=face(paper);paper.point(at:NSPoint(x:500,y:500),board);let dotted=face(paper)
    board.hushed=true;paper.point(at:NSPoint(x:520,y:510),board);let hushed=face(paper);board.hushed=false
    check("펜 끝 점이 보인다",dotted != bare);check("찍는 동안에는 점을 그리지 않는다",hushed==bare);check("끝나면 다시 보인다",face(paper) != bare);paper.tipAt=nil
}

// 9. 한 부분만 다시 그려도 찌꺼기가 없다: 그린 자국이 다시 그리는 네모 안에 드는가
func inked(_ mark: Mark)->NSRect {
    let w=700,h=500, ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=NSGraphicsContext(cgContext:ctx,flipped:false);board.paint(mark,in:NSRect(origin:.zero,size:board.stage.size));NSGraphicsContext.restoreGraphicsState()
    let d=ctx.data!.assumingMemoryBound(to:UInt8.self);var a=w,b=h,c=0,e=0
    for y in 0..<h { for x in 0..<w where d[(y*w+x)*4+3]>8 { a=min(a,x);c=max(c,x+1);b=min(b,h-y-1);e=max(e,h-y) } }
    return NSRect(x:a,y:b,width:c-a,height:e-b)
}
for kind in [Mark.Kind.pen,.marker,.line,.arrow,.ellipse,.rect,.star,.stamp,.mosaic] { for (thick,size) in Board.hefts {
    var m=Mark(kind:kind,color:.red,width:kind == .marker ? InkShape.markerWidth(thick) : thick,size:size); m.from=NSPoint(x:220,y:200);m.to=NSPoint(x:420,y:290);m.points=[m.from,NSPoint(x:300,y:330),NSPoint(x:310,y:180),m.to]
    if kind == .mosaic { m.veil=Veil() }
    let real=inked(m), wet=board.toView(board.markBox(m)).insetBy(dx:-3,dy:-3)
    if !wet.contains(real) { check("다시 그리는 자리가 모자란다 \(kind) \(thick)",false,"자국 \(real) 자리 \(wet)") }
} }
check("모든 도구의 자국이 다시 그리는 자리 안",true)

// 10. 끝내도 되살릴 수 있다
let kept=board.marks.count;press(board,.close);pump(0.1);check("끝내면 창이 모두 사라진다",host.board==nil && !order().contains(board.windowNumber) && !order().contains(box.windowNumber) && state()["board"] as? Bool==false)
board=open();check("다시 켜면 깨끗하고 ↶ 로 되살아난다",board.marks.isEmpty && board.past.count>0);key(board,6);check("되살아난다",board.marks.count==kept)
check("핀은 그대로",host.pins.count==1 && !pin.drawing)
host.apply(["action":"board"]);check("확장에서 온 명령으로 끈다",host.board==nil);host.apply(["action":"board"]);check("확장에서 온 명령으로 켠다",host.board != nil);board=host.board!;board.ignoresMouseEvents=true

// 11. 무작위
var seed: UInt64=20261224
func rnd(_ n: Int)->Int { seed=seed &* 6364136223846793005 &+ 1442695040888963407; return Int(seed>>33)%n }
let keys:[UInt16]=[6,16,9,35,4,32,1,3,37,0,31,15,46,17,8,14,51,53,11,18,19,20]
let W=Int(board.stage.width),H=Int(board.stage.height)
for step in 0..<1500 {
    if !board.writing && rnd(2)==0 { board.write();board.ignoresMouseEvents=true }
    switch rnd(6) {
    case 0: key(board,keys[rnd(keys.count)])
    case 1: let all=BoxKit.cells(30).list.map{$0.1}.filter{ $0 != .close && $0 != .save && $0 != .color(Ink.customIndex) }; press(board,all[rnd(all.count)])
    case 2,3: if board.writing { drag(board,[(CGFloat(rnd(W)),CGFloat(rnd(H))),(CGFloat(rnd(W)),CGFloat(rnd(H)))],steps:3,up:rnd(6)>0) }
    case 4: if board.writing { click(board,CGFloat(rnd(W)),CGFloat(rnd(H))) }
    default: if let e=board.editor { e.insertText("가a",replacementRange:NSRange(location:NSNotFound,length:0)) } else if rnd(40)==0 { host.closeBoard();board=host.board ?? { host.openBoard();return host.board! }();board.ignoresMouseEvents=true }
    }
    if board.canvas!.subviews.count>(board.editor==nil ? 0 : 1) { check("글상자 찌꺼기",false,"\(step)");break }
    if board.past.count>100 { check("되돌리기 길이",false,"\(board.past.count)");break }
    if step%60==0 { autoreleasepool { board.canvas!.display() };pump(0.001) }
}
check("무작위 1500걸음",true)
while board.ground != .clear || !board.writing { press(board,.ground) }

// 12. 속도
func cpu()->Double{ var u=rusage(); getrusage(RUSAGE_SELF,&u); return Double(u.ru_utime.tv_sec+u.ru_stime.tv_sec)+Double(u.ru_utime.tv_usec+u.ru_stime.tv_usec)/1e6 }
func load(_ hz: Double,_ sec: Double,_ f: @escaping ()->Void)->Double{ let t=Timer(timeInterval:1/hz,repeats:true){_ in f()}; RunLoop.main.add(t,forMode:.common); let a=cpu(),b=CFAbsoluteTimeGetCurrent(); pump(sec); t.invalidate(); return (cpu()-a)/(CFAbsoluteTimeGetCurrent()-b)*100 }
press(board,.clear);for k in 0..<60 { var m=Mark(kind:.pen,color:.red,width:6); m.points=(0..<200).map{ NSPoint(x:100+CGFloat($0)*4,y:100+CGFloat(k)*9+sin(CGFloat($0)/8)*20) }; board.marks.append(m) }
key(board,35);board.canvas!.display();_=load(60,1.2){}
print(String(format:"INFO 판서를 켜 두기만: CPU %.1f%%",load(60,1.5){}))
board.canvas!.mouseDown(with:ev(board,.leftMouseDown,at(board,200,300)));var turn=0.0
print(String(format:"INFO 60획 쓴 화면에 새 획 긋기 60/초: CPU %.1f%%",load(60,2.5){ turn+=0.05;board.canvas!.mouseDragged(with:ev(board,.leftMouseDragged,at(board,500+cos(turn)*200,400+sin(turn*1.3)*150))) }))
let t0=CFAbsoluteTimeGetCurrent();board.canvas!.mouseUp(with:ev(board,.leftMouseUp,at(board,500,400)));board.canvas!.display();print(String(format:"INFO 손을 떼고 다시 그리기: %.1f ms",(CFAbsoluteTimeGetCurrent()-t0)*1000))
host.closeBoard();ringWin.vanish();pump(0.2)
UserDefaults.standard.removeObject(forKey:"boardFixed"); UserDefaults.standard.removeObject(forKey:"boardSpot")
check("남은 창이 없다",order().filter{ $0 != pin.windowNumber && $0 != host.status.button?.window?.windowNumber }.isEmpty)
print(bad==0 ? "DONE 0 실패" : "DONE \(bad) 실패");exit(bad==0 ? 0 : 1)
