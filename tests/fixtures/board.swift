// tests/e2e/pin-ink.e2e.mjs 가 쓰는 화면 판서 검사 본문. pin-ink.swift 의 앞머리(도우미 함수)에 이어 붙여 컴파일한다.
// 판서 창은 화면을 다 덮으므로, 검사하는 동안 사용자의 클릭은 뒤로 흘려보낸다(이벤트는 창에 직접 넣는다).
UserDefaults.standard.removeObject(forKey:"boardFixed"); UserDefaults.standard.removeObject(forKey:"boardSpot"); UserDefaults.standard.removeObject(forKey:"boardEdge")
host.combos=Keys.read("")
let pin=PinWindow(image:picture(300,200),host:host,centre:mid);host.pins=[pin];pin.orderFrontRegardless()
func open()->BoardWindow { host.openBoard(); let b=host.board!; b.ignoresMouseEvents=true; pump(0.1); return b }
func state()->[String:Any]{ (try? JSONSerialization.jsonObject(with:Data(contentsOf:Presenter.stateFile!))) as? [String:Any] ?? [:] }
func press(_ board: BoardWindow,_ hit: BoxHit) {
    let box=board.kit!, face=box.face; box.setOpen(true); box.openedAt=0      // 펼치자마자 누른 것은 듣지 않는다
    guard let r=face.cells().first(where:{ $0.1==hit })?.0 else { check("단추를 찾지 못함 \(hit)",false); return }
    let p=face.convert(NSPoint(x:r.midX,y:r.midY),to:nil)
    face.mouseDown(with:NSEvent.mouseEvent(with:.leftMouseDown,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!)
    face.mouseUp(with:NSEvent.mouseEvent(with:.leftMouseUp,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!)
    board.ignoresMouseEvents=true
}
// 글쇠. 누르고(되풀이 again 번) 뗀다. press 만 하려면 up: false
func strike(_ board: BoardWindow,_ code: UInt16,again: Int=0,down: Bool=true,up: Bool=true,flags: NSEvent.ModifierFlags=[]) {
    guard let view=board.canvas else { return }
    func e(_ t: NSEvent.EventType,_ more: Bool)->NSEvent { NSEvent.keyEvent(with:t,location:.zero,modifierFlags:flags,timestamp:0,windowNumber:board.windowNumber,context:nil,characters:"",charactersIgnoringModifiers:"",isARepeat:more,keyCode:code)! }
    if down { view.keyDown(with:e(.keyDown,false)) }; for _ in 0..<again { view.keyDown(with:e(.keyDown,true)) }; if up { view.keyUp(with:e(.keyUp,false)) }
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
let veilWin=VeilWindow(); veilWin.cover(screen.frame,clear:true); pump(0.05)
check("판서 < 핀 < 집중 덮개 < 포인터 원 < 도구 상자",above(pin,board) && above(veilWin,pin) && above(ringWin,veilWin) && above(board.kit!,ringWin)); veilWin.vanish()
check("쓰는 동안 글쇠는 판서가 받고 상자는 가져가지 않는다",board.canBecomeKey && !board.kit!.canBecomeKey)

// 2. 도구 상자의 자리(모든 크기의 자리 셈은 suite.swift 가 본다)
check("상자가 화면 오른쪽 끝에 붙는다",abs(board.kit!.frame.maxX-board.display.visibleFrame.maxX)<1 && board.display.visibleFrame.insetBy(dx:-1,dy:-1).contains(board.kit!.frame),"\(board.kit!.frame)")
check("도구가 빠짐없이 있다",Set((BoxKit.wides+BoxKit.zooms+BoxKit.tools+BoxKit.acts).map{"\($0)"}).count==27 && BoxKit.zooms.count==3 && BoxKit.tools.count==16 && BoxKit.acts.count==6)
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
// 번호 클릭: 누를 때마다 1 2 3, 지우면 앞에서부터 다시 매기고, 되돌리면 그대로
func tags()->[Int] { board.marks.filter{$0.n>0}.map{$0.n} }
let ahead0=board.marks.count
key(board,45);for x in [980,1060,1140] { click(board,CGFloat(x),620) };check("n → 번호 클릭 1 2 3",tags()==[1,2,3] && board.marks.last!.kind == .stamp && board.tool == .count,"\(tags())")
check("번호 자리까지 표시의 네모에 든다",board.markBox(board.marks.last!).width>InkShape.stampBox(.zero,size:40).width);snap(board.canvas!,"board-count")
key(board,14);click(board,1060,620);check("가운데를 지우면 다시 매긴다",tags()==[1,2],"\(tags())");key(board,6);check("되돌리면 1 2 3",tags()==[1,2,3])
press(board,.pick);click(board,980,620);key(board,51);check("골라 지워도 다시 매긴다",tags()==[1,2]);key(board,6)
key(board,8);click(board,1140,420);check("보통 클릭 표시에는 번호가 없다",board.marks.last!.n==0 && tags()==[1,2,3]);key(board,45);click(board,980,420);check("이어서 4",tags()==[1,2,3,4])
while board.marks.count>ahead0 { key(board,6) };board.future=[]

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
strike(board,49);check("스페이스바 → 마우스 쓰기",!board.writing && board.ignoresMouseEvents && !board.canBecomeKey && board.isVisible && !board.isKeyWindow)
check("쓴 것은 남는다",board.marks.count==all && host.board===board);check("쉬는 동안 상태는 꺼짐",state()["board"] as? Bool==false)
// 연필을 누르면 바로 다시 쓴다. 스치기만 해서는 펼치지 않는다.
func tapPencil() { let f=board.kit!.face;if !board.writing { board.kit!.setOpen(false) };let down=board.kit!.open ? board.kit!.plan.band.midY : 100;func e(_ t: NSEvent.EventType)->NSEvent { NSEvent.mouseEvent(with:t,location:NSPoint(x:19,y:board.kit!.frame.height-down),modifierFlags:[],timestamp:0,windowNumber:board.kit!.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)! };f.mouseDown(with:e(.leftMouseDown));f.mouseUp(with:e(.leftMouseUp));board.ignoresMouseEvents=true }
board.kit!.setOpen(false);snap(board.kit!.face,"box-idle");board.kit!.entered(pencil:true);check("쉬는 동안 연필에 스치면 이름만 뜬다",!board.kit!.open && board.kit!.tip?.isVisible==true)
board.write();board.ignoresMouseEvents=true;board.kit!.entered();check("이어 쓰면 이름표를 걷는다",board.kit!.open && board.kit!.tip?.isVisible != true);press(board,.mouse)
tapPencil();check("연필을 누르면 바로 다시 쓴다",board.writing && board.kit!.open && board.canBecomeKey && state()["board"] as? Bool==true)
tapPencil();check("쓰는 중에 머리를 눌러도 그대로",board.writing)
press(board,.mouse);check("‘마우스’ 단추",!board.writing);board.kit!.setOpen(true);snap(board.kit!.face,"box-rest")
host.boardAction();board.ignoresMouseEvents=true;check("쉬는 중에 도크 · 단축키를 누르면 끝내지 않고 이어 쓴다",host.board===board && board.writing)
// 글쇠(사용자 요청, 2026-12-25): 스페이스바 · Return 은 마우스로, ⌃⌥W 는 양쪽으로, Esc 는 끝내기. 누를 때가 아니라 뗄 때 바뀐다
func flip() { host.hotKey(6);host.board?.ignoresMouseEvents=true }
for code in [UInt16(49),36,76] { board.write();strike(board,code,again:5,up:false);let early=board.writing;strike(board,code,down:false);check("글쇠: 뗄 때 마우스로 (\(code))",early && !board.writing && host.board===board && !board.isKeyWindow) }
flip();check("글쇠: 단축키로 다시 쓰기",board.writing && board.canBecomeKey);flip();check("글쇠: 단축키로 마우스",!board.writing && host.board===board);flip()
strike(board,49,flags:[.shift]);strike(board,49,flags:[.control]);check("글쇠: 다른 글쇠와 함께 누른 스페이스바는 듣지 않는다",board.writing);strike(board,49,down:false);strike(board,53,down:false);strike(board,53,again:3,down:false);check("글쇠: 다른 곳에서 누르기 시작한 글쇠는 듣지 않는다",board.writing && host.board===board)
do { key(board,35);board.canvas!.mouseDown(with:ev(board,.leftMouseDown,at(board,300,200)));board.canvas!.mouseDragged(with:ev(board,.leftMouseDragged,at(board,340,220)));strike(board,49);strike(board,53);flip();let kept=board.writing && host.board===board && board.live != nil
    board.canvas!.mouseUp(with:ev(board,.leftMouseUp,at(board,360,230)));check("글쇠: 긋는 중에는 바꾸지도 끝내지도 않고 획이 남는다",kept && board.marks.count==all+1);key(board,6) }
do { key(board,17);click(board,400,300);let text=board.editor as? InkText;text?.insertText("가 나",replacementRange:NSRange(location:NSNotFound,length:0));strike(board,49,up:false);let same=board.writing && board.editor != nil && board.armed==nil
    text?.keyDown(with:NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],timestamp:0,windowNumber:board.windowNumber,context:nil,characters:"",charactersIgnoringModifiers:"",isARepeat:false,keyCode:53)!);strike(board,53,again:4,down:false)
    check("글쇠: 글을 쓰는 동안의 스페이스바는 글자이고, Esc 는 꾹 눌러도 글만 마친다",same && text != nil && host.board===board && board.writing && board.editor==nil && board.marks.count==all+1,"\(board.marks.count) \(all)");key(board,6);key(board,35) }
check("글쇠: 상자가 글쇠를 알려 준다",BoxKit.hint(.mouse,fixed:false,writing:true,ground:.clear,key:host.boardKey).contains("스페이스바 · ⌥A") && BoxKit.hint(.mouse,fixed:false,writing:false,ground:.clear,key:host.boardKey).contains("(⌥A)") && BoxKit.hint(.close,fixed:false,writing:true,ground:.clear,key:"").contains("Esc"),host.boardKey)
press(board,.mouse);strike(board,53);check("글쇠: 마우스를 쓰는 동안 Esc 는 판서를 끝내지 않는다",host.board===board && !board.writing);flip()
// 누르는 순간 화면에서 사라지고, 글쇠는 뗄 때 돌려준다(사용자 보고, 2026-12-26)
let reallyHeld=BoardWindow.escHeld; BoardWindow.escHeld={ true }
strike(board,53,again:5,up:false);pump(0.35);check("Esc: 누르는 순간 화면에서 사라지고 필통만 남는다",board.alphaValue==0 && host.box!.isVisible && host.box!.alphaValue==1 && host.box!.board==nil && (host.box!.open || host.box!.frame.height==BoxKit.pouch),"\(host.box!.frame)")
strike(board,49);flip();host.moveBoard(to:screen);pump(0.2);check("Esc: 누르고 있는 동안 글쇠는 판서가 쥐고, 다른 글쇠는 듣지 않는다",host.board===board && board.writing && board.isKeyWindow && board.alphaValue==0)
strike(board,53,down:false);pump(0.1);check("글쇠: Esc 를 떼면 판서를 끝낸다",host.board==nil && !order().contains(board.windowNumber) && state()["board"] as? Bool==false)
// 글쇠 상태를 읽지 못해도(늘 뗀 것으로 보여도) 되풀이 신호가 오는 동안은 글쇠를 놓지 않는다
BoardWindow.escHeld={ false };flip();board=host.board!;pump(0.1);strike(board,53,up:false);for _ in 0..<12 { pump(0.08);strike(board,53,again:1,down:false,up:false) }
check("Esc: 글쇠 상태를 읽지 못해도 꾹 누른 Esc 가 새지 않는다",host.board===board && board.alphaValue==0);strike(board,53,down:false);pump(0.1)
flip();board=host.board!;pump(0.1);strike(board,53,up:false);let hidden=board.alphaValue==0 && host.board===board;pump(BoardWindow.quietEnough+0.25);check("Esc: 뗐다는 신호가 오지 않아도 곧 끝난다",hidden && host.board==nil && !order().contains(board.windowNumber));BoardWindow.escHeld=reallyHeld
flip();check("글쇠: 단축키로 켠다",host.board != nil && host.board!.writing && host.board!.marks.isEmpty);board=host.board!;pump(0.1);key(board,6);check("글쇠: Esc 로 끝낸 것도 되살아난다",board.marks.count==all,"\(board.marks.count) \(all)")
// 짧은 글쇠(사용자 요청, 2026-12-26): 판서를 켜 둔 동안에만 ⌥A 를 갖는다. 오갈 때는 다시 걸지 않는다. 운영체제가 보내는 신호를 그대로 넣는다
func swap(_ which: UInt32=7) { var made: EventRef?, id=EventHotKeyID(signature:OSType(0x42534846),id:which);CreateEvent(nil,OSType(kEventClassKeyboard),UInt32(kEventHotKeyPressed),0,0,&made);SetEventParameter(made,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),MemoryLayout<EventHotKeyID>.size,&id);SendEventToEventTarget(made,GetApplicationEventTarget());pump(0.05);host.board?.ignoresMouseEvents=true }
do { let ref=host.swapRef;check("짧은 글쇠: 켜 둔 동안 ⌥A 를 갖고 상태로 알린다",ref != nil && host.swapKey?.text=="alt+A" && state()["boardSwap"] as? String=="alt+A" && state()["boardKey"] as? String=="ctrl+alt+W")
    if !host.hotKeyHandler { host.installHotKeys() }
    swap();let rest = !board.writing && host.board===board;swap();check("짧은 글쇠: 누를 때마다 쓰기와 마우스를 오간다",rest && board.writing && host.swapRef==ref)
    host.closeBoard();check("짧은 글쇠: 끝내면 곧바로 돌려준다",host.swapRef==nil && host.boardKey=="⌃⌥W" && state()["boardSwap"] as? String=="");host.openBoard();board=host.board!;pump(0.1);while board.marks.count<all && !board.past.isEmpty { key(board,6) }
    check("짧은 글쇠: 다시 켜면 다시 갖는다",host.swapRef != nil && board.marks.count==all,"\(board.marks.count) \(all)") }
// 모두 지우고 새로 쓰기 ⌥D(사용자 요청, 2026-12-26)
do { let ref=host.freshRef;check("새로 쓰기: 켜 둔 동안 ⌥D 를 갖고 상태로 알린다",ref != nil && host.freshKey?.text=="alt+D" && host.freshLabel=="⌥D" && state()["boardFresh"] as? String=="alt+D")
    let kept=board.marks.count, steps=board.past.count
    swap(9);check("새로 쓰기: 쓰는 중에 누르면 모두 지우고 그대로 쓴다",kept>0 && board.marks.isEmpty && board.writing && board.isKeyWindow && board.past.count==steps+1,"\(kept) \(board.marks.count)")
    swap(9);check("새로 쓰기: 지울 것이 없으면 되돌리기 걸음을 늘리지 않는다",board.writing && board.past.count==steps+1);key(board,6);check("새로 쓰기: ↶ 로 되살아난다",board.marks.count==kept)
    swap();let rest = !board.writing;swap(9);check("새로 쓰기: 마우스를 쓰는 중에 누르면 지우고 쓰기로 돌아온다",rest && board.writing && board.marks.isEmpty && board.canBecomeKey && host.board===board && host.freshRef==ref);key(board,6);check("새로 쓰기: 그래도 되살아난다",board.marks.count==kept)
    key(board,35);board.canvas!.mouseDown(with:ev(board,.leftMouseDown,at(board,300,200)));board.canvas!.mouseDragged(with:ev(board,.leftMouseDragged,at(board,340,220)));swap(9);let live=board.live != nil && board.marks.count==kept
    board.canvas!.mouseUp(with:ev(board,.leftMouseUp,at(board,360,230)));check("새로 쓰기: 긋는 중에는 듣지 않는다",live && board.marks.count==kept+1);key(board,6)
    let really=BoardWindow.escHeld;BoardWindow.escHeld={ true };strike(board,53,up:false);swap(9);check("새로 쓰기: 끝내는 Esc 를 누르고 있는 동안에는 듣지 않는다",board.marks.count==kept && host.board===board);strike(board,53,down:false);BoardWindow.escHeld=really;pump(0.1)
    check("새로 쓰기: 끝내면 곧바로 돌려주고, 꺼져 있으면 아무 일도 없다",host.board==nil && host.freshRef==nil && host.freshLabel.isEmpty && state()["boardFresh"] as? String=="" && { swap(9);return host.board==nil }())
    host.openBoard();board=host.board!;board.ignoresMouseEvents=true;pump(0.1);while board.marks.count<all && !board.past.isEmpty { key(board,6) }
    let write=BoxKit.hint(.clear,fixed:false,writing:true,ground:.clear,key:"",fresh:"⌥D"), idle=BoxKit.hint(.wipe,fixed:false,writing:false,ground:.clear,key:"",fresh:"⌥D"), leave=BoxKit.hint(.wipe,fixed:false,writing:true,ground:.clear,key:"",fresh:"⌥D")
    check("새로 쓰기: 이름표가 글쇠를 알려 준다",write.hasPrefix("모두 지우고 새로 쓰기 (⌥D)") && idle.hasPrefix("모두 지우고 새로 쓰기 (⌥D)") && leave.hasSuffix("⌥D") && !BoxKit.hint(.clear,fixed:false,writing:true,ground:.clear,key:"").contains("("),write+" / "+idle+" / "+leave)
    board.rest();board.kit!.setOpen(false);board.kit!.entered(pencil:true);check("새로 쓰기: 쉬는 연필의 이름표에도 있다",board.kit!.tip?.isVisible==true && (board.kit!.tip?.contentView as? NoticeView).map{ "\($0.text)" }?.contains("지우고 새로 쓰기 (⌥D)")==true);board.write();board.ignoresMouseEvents=true
    check("새로 쓰기: 쓴 것은 그대로",board.marks.count==all,"\(board.marks.count) \(all)") }
// 상자는 글쇠로 바꾼 것도 곧바로 보여 준다(사용자 요청, 2026-12-26). 그림을 새로 그려 보면 늘 맞으므로, 화면에 실제로 올라간 창에서 색을 읽는다
typealias Glance=@convention(c) (CGRect,UInt32,UInt32,UInt32)->Unmanaged<CGImage>?
let glance=dlsym(UnsafeMutableRawPointer(bitPattern:-2),"CGWindowListCreateImage").map{ unsafeBitCast($0,to:Glance.self) }
func ink(_ x: CGFloat,_ y: CGFloat)->(red: CGFloat,blue: CGFloat)? { guard let box=board.kit, let im=glance?(.null,8,UInt32(box.windowNumber),1)?.takeRetainedValue() else { return nil }; let k=CGFloat(im.width)/box.frame.width, c=NSBitmapImageRep(cgImage:im).colorAt(x:Int(x*k),y:Int(y*k)); return c.map{ ($0.redComponent,$0.blueComponent) } }
do { let box=board.kit!;box.setFixed(true);pump(0.1);let cells=box.face.cells(), wide=cells.first(where:{ $0.1 == .mouse })!.0, pen=cells.first(where:{ $0.1 == .tool(.marker) })!.0
    if ink(20,5)==nil { print("INFO 창 그림을 읽지 못해 건너뜀: 상자의 상태 표시") } else {
        // 넓은 단추는 쓰는 동안 크림색(마우스), 쉬는 동안 노랑(다시 쓰기). 연필은 쓰는 동안 노랑(판서), 쉬는 동안 흰색(마우스)
        func button()->Bool { ink(wide.maxX-5,wide.midY)!.blue<0.5 }; func pencil()->Bool { ink(12.5,110)!.blue<0.6 }
        var open=[button()], thin:[Bool]=[];for _ in 0..<4 { swap();pump(0.1);open.append(button()) };check("상태 표시: 펼쳐 둔 상자의 단추가 글쇠를 따라 바뀐다",open==[false,true,false,true,false],"\(open)")
        key(board,35);pump(0.1);let before=ink(pen.minX+4,pen.minY+5)!.red;key(board,4);pump(0.1);let after=ink(pen.minX+4,pen.minY+5)!.red;check("상태 표시: 글쇠로 고른 도구도 곧바로 켜진다",before<0.5 && after>0.8,"\(before) \(after)");key(board,35)
        box.setFixed(false);box.setOpen(false);pump(0.1);thin=[pencil()];for _ in 0..<4 { swap();pump(0.1);thin.append(pencil()) };check("상태 표시: 접힌 연필도 글쇠를 따라 바뀐다",thin==[true,false,true,false,true] && !box.open,"\(thin)")
    }
    box.setFixed(false);check("상태 표시: 머리와 연필은 지금 상태를 적는다",BoxKit.mode(writing:true)=="판서" && BoxKit.mode(writing:false)=="마우스" && board.writing) }
// 지우고 마우스 → 연필 → 새로 쓰기
press(board,.wipe);pump(0.05);check("지우고 마우스: 다 지우고 화면을 덮는 창도 없다",board.marks.isEmpty && !board.writing && !board.isVisible && board.kit!.isVisible)
press(board,.undo);check("쉬면서 되돌리면 쓴 것이 보인다",board.marks.count==all && board.isVisible && !board.writing);press(board,.redo);check("다시 하기로 도로 빈 화면",board.marks.isEmpty)
tapPencil();check("연필을 누르면 빈 화면에 바로 쓴다",board.writing && board.isVisible && board.marks.isEmpty)
press(board,.undo);check("되돌리면 지운 것이 살아난다",board.marks.count==all)
press(board,.mouse);press(board,.wipe);check("쉬면서 누르면 새로 쓰기",board.writing && board.marks.isEmpty);press(board,.undo);press(board,.mouse)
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
box.greeting=false;box.setOpen(false);check("숨으면 필통과 연필만 남는다",box.frame.width==BoxKit.thin && box.frame.height==BoxKit.whole && abs(box.frame.maxX-board.display.visibleFrame.maxX)<1);snap(box.face,"box-thin")
let far = !box.frame.insetBy(dx:-100,dy:-600).contains(NSEvent.mouseLocation)
box.entered();check("마우스를 올리면 펼쳐진다",box.open && box.frame.width==BoxKit.wide)
if far { box.left();pump(0.4);check("떠나면 숨는다",!box.open) } else { print("INFO 커서가 상자 위에 있어 숨김 검사는 건너뜀") }
press(board,.fix);check("압정을 누르면 고정",box.fixed && UserDefaults.standard.bool(forKey:"boardFixed"));box.left();pump(0.4);check("고정하면 떠나도 그대로",box.open)
board.kit!.tuck();check("고정하면 쓰기 시작해도 그대로",box.open);snap(box.face,"box-fixed");press(board,.fix);check("다시 누르면 풀린다",!box.fixed)
let topBefore=box.frame.maxY;box.move(to:300);check("머리를 끌어 옮긴다",abs(box.frame.maxY-topBefore)>5 || box.frame.minY>=board.display.visibleFrame.minY)
box.move(to:99999);box.setOpen(true);check("맨 아래에 두어도 펼치면 화면 안",board.display.visibleFrame.insetBy(dx:0,dy:-1).contains(box.frame));snap(box.face,"box-up");box.move(to:0)

// 화면을 찍는 동안에는 펜 끝 점 · 고른 테두리 · 알림을 그리지 않는다. 마우스가 움직여도 되살아나지 않는다.
func face(_ view: NSView)->Data { let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds)!; view.cacheDisplay(in:view.bounds,to:rep); return rep.tiffRepresentation! }
key(board,35); if let paper=board.canvas as? BoardView {
    paper.tipAt=nil;paper.note="";let bare=face(paper);paper.point(at:NSPoint(x:500,y:500),board);let dotted=face(paper)
    board.hushed=true;paper.point(at:NSPoint(x:520,y:510),board);let hushed=face(paper);board.hushed=false
    check("펜 끝 점이 보인다",dotted != bare);check("찍는 동안에는 점을 그리지 않는다",hushed==bare);check("끝나면 다시 보인다",face(paper) != bare);paper.tipAt=nil
}

// 8-1. 확대. 발표를 켜지 않고 판서만으로 된다
check("반 배씩 오르내린다",[1,1.5,2.7,3.6,4].map{ Loupe.step($0,up:true) }==[1.5,2,3,4,4] && [4,2.7,1.5,1.2,1].map{ Loupe.step($0,up:false) }==[3.5,2.5,1,1,1])
do { var worst=CGFloat(0); for level in stride(from:CGFloat(1.1),through:4,by:0.3) { for next in stride(from:CGFloat(1.1),through:4,by:0.3) { for mouse in stride(from:CGFloat(0),through:1500,by:125) {
    let held=CGFloat(700), under=Loupe.corner(held,level)+mouse/level, fresh=Loupe.hold(held,mouse,from:level,to:next,room:1500), left=Loupe.corner(fresh,next)
    if left < -0.01 || left>1500*(1-1/next)+0.01 { check("화면 밖을 비춘다",false,"\(level)→\(next) \(mouse)") }
    if left>0.5 && left<1500*(1-1/next)-0.5 { worst=max(worst,abs((under-left)*next-mouse)) }
} } }; check("휠로 키우면 마우스 밑의 그림이 그대로 있다",worst<0.01,"\(worst)") }
func wheel(_ up: Int32,_ held: Bool=true) { let e=CGEvent(scrollWheelEvent2Source:nil,units:.line,wheelCount:1,wheel1:up,wheel2:0,wheel3:0)!; e.flags=held ? [.maskControl,.maskAlternate] : []; board.canvas!.scrollWheel(with:NSEvent(cgEvent:e)!) }
func level()->CGFloat { board.sight.scale }
@discardableResult func reach(_ want: CGFloat)->Bool { let end=Date(timeIntervalSinceNow:4); while level() != want && Date()<end { pump(0.02) }; return level()==want }
let mine=board.marks,trail=board.past;press(board,.clear);key(board,35);board.canvas!.display()
wheel(1,false);check("그냥 휠은 듣지 않는다",host.scale==1 && !host.active && !host.starting)
if CGPreflightScreenCaptureAccess() {
    host.boardZoom(2,aim:true);host.closeBoard();pump(0.6);check("켜자마자 끝내면 확대 창을 만들지 않는다",host.window==nil && host.ring==nil && !host.active && !host.starting);board=open();key(board,6)
    host.boardZoom(2,aim:true);pump(0.01);host.closeBoard();pump(0.6);check("켜는 중에 끝내도 확대 창이 남지 않는다",host.window==nil && host.ring==nil && !host.active && !host.starting);board=open();key(board,6)
}
let locked=(CGSessionCopyCurrentDictionary() as? [String:Any])?["CGSSessionScreenIsLocked"] as? Bool ?? false
if locked || !CGPreflightScreenCaptureAccess() { print("INFO 화면이 잠겨 있거나 화면 기록 권한이 없어 실제 확대는 재지 않음") } else {
    press(board,.larger);check("단추 → 1.5×, 발표는 켜지 않는다",reach(1.5) && host.quiet && (host.ring?.alphaValue ?? 0)==0 && host.tap==nil && state()["presenting"] as? Bool==false,"\(level()) 원 \(host.ring?.alphaValue ?? 0)")
    check("쓰기 전에는 화면을 붙들지 않는다",host.held==nil);press(board,.larger);reach(2)
    let had0=board.marks.count      // 앞에서 판서를 껐다 켜며 되살린 것이 있을 수 있다
    // 누르는 순간 화면을 그 점에 붙드므로, 그 점의 표시 좌표는 화면 좌표와 같다. 그 뒤로는 at 이 확대한 자리로 옮겨 준다
    let start=NSPoint(x:700,y:400), finish=NSPoint(x:800,y:460)
    board.canvas!.mouseDown(with:ev(board,.leftMouseDown,start));board.canvas!.mouseDragged(with:ev(board,.leftMouseDragged,finish));let grip=board.sight;check("쓰기 시작하면 화면을 붙든다",host.held != nil);board.canvas!.mouseUp(with:ev(board,.leftMouseUp,finish));pump(0.3);check("손을 떼도 붙들고 있다",board.sight.corner==grip.corner && board.sight.scale==2)
    let stroke=board.marks.last!;check("펜은 보이는 굵기 그대로",abs(stroke.width*2-Board.hefts[board.heftIndex].0)<0.01,"\(stroke.width)")
    check("누른 곳에 써진다",abs(stroke.points[0].x-700)<1.5 && abs(stroke.points[0].y-400)<1.5,"\(stroke.points[0])")
    let tail=stroke.points.last!;check("표시는 원래 크기의 화면 좌표로 담는다",abs(tail.x-750)<1.5 && abs(tail.y-430)<1.5,"\(tail)");board.kit!.setOpen(true);snap(board.canvas!,"board-zoom");snap(board.kit!.face,"box-zoom")
    wheel(1);wheel(1);check("⌃⌥ + 휠은 한 칸에 0.1",abs(level()-2.2)<0.001,"\(level())");for _ in 0..<30 { wheel(1) };check("네 배까지",level()==4);press(board,.larger);check("더 커지지 않는다",level()==4)
    host.held=start;host.updatePointer();                       // 휠은 실제 마우스를 축으로 키우므로, 쓴 곳이 보이게 되돌려 놓는다
    key(board,14);drag(board,[(702,401),(704,402)]);check("지우개도 보이는 자리에서 지운다",board.marks.count==had0,"\(board.marks.count)/\(had0)");key(board,6);check("되돌리기",board.marks.count==had0+1)
    press(board,.ground);check("칠판에서는 원래 크기로 쓴다",board.canvas!.box==board.canvas!.bounds);press(board,.larger);check("칠판에서는 까닭을 말한다",board.canvas!.note==BoxKit.slate);while board.ground != .clear { press(board,.ground) };check("화면으로 돌아오면 보던 배율 그대로",level()==4 && board.canvas!.box.width==board.stage.width*4)
    press(board,.actual);check("가운데를 누르면 원래 크기",level()==1 && host.scale==1 && board.canvas!.box.origin == .zero);pump(2.4);check("원래 크기로 두면 화면 읽기를 끈다",!host.active && !host.quiet && host.stream==nil && board.writing)
    // 펜을 내려놓아도 확대는 남는다(사용자 요청, 2026-12-25). 화면은 마우스를 따라가고, 보이는 곳이 곧 눌리는 곳이다
    func follows()->Bool { host.updatePointer(); let m=NSEvent.mouseLocation, k=level(), c=board.sight.corner; return abs(c.x-Loupe.corner(m.x-board.stage.minX,k))<1.5 && abs(c.y-Loupe.corner(m.y-board.stage.minY,k))<1.5 }
    func struck()->[Int] { [(0.3,0.3),(0.5,0.6),(0.8,0.2)].map{ NSWindow.windowNumber(at:NSPoint(x:board.stage.minX+board.stage.width*$0.0,y:board.stage.minY+board.stage.height*$0.1),belowWindowWithWindowNumber:0) } }      // 거기서 누르면 받을 창
    let trusted=AXIsProcessTrusted(), both:CGEventFlags=[.maskControl,.maskAlternate], centre=NSPoint(x:board.stage.midX,y:board.stage.midY)
    var carried:[CGPoint]=[], top=NSScreen.screens[0].frame.maxY; Presenter.carry={ carried.append($0); TestMouse.put=NSPoint(x:$0.x,y:top-$0.y) }
    func steady(_ was: NSPoint)->Bool { abs(board.sight.corner.x-was.x)<1.5 && abs(board.sight.corner.y-was.y)<1.5 }
    TestMouse.put=NSPoint(x:board.stage.minX+500,y:board.stage.minY+300)
    press(board,.larger);press(board,.larger);reach(2);click(board,300,300);check("쉬는 확대: 쓰는 동안에는 붙들려 있다",host.held != nil && host.wheelTap==nil)
    board.ignoresMouseEvents=false;pump(0.1);let caught=struck();board.rest();pump(0.1);let through=struck()
    check("쉬는 확대: 마우스를 써도 확대가 남는다",host.active && host.quiet && host.scale==2 && level()==2 && !board.writing && host.window?.isVisible==true,"\(level()) \(host.active)")
    check("쉬는 확대: 붙들었던 화면을 놓고 마우스를 따라간다",host.held==nil && follows(),"\(board.sight)")
    // 쓰기 ↔ 마우스를 오가도 보던 자리가 그대로다(사용자 요청, 2026-12-26)
    let lefty=NSPoint(x:board.stage.minX+board.stage.width*0.12,y:board.stage.minY+board.stage.height*0.7), far=NSPoint(x:board.stage.midX+90,y:board.stage.midY-60)
    TestMouse.put=lefty;host.updatePointer();host.boardSwitch();board.ignoresMouseEvents=true;let look=board.sight.corner
    check("자리 유지: 글쇠로 다시 쓰면 그 자리에서 붙든다",board.writing && host.held==lefty && abs(look.x-Loupe.corner(lefty.x-board.stage.minX,2))<1.5);TestMouse.put=far;pump(0.1);check("자리 유지: 쓰는 동안 마우스가 멀리 가도 그대로",steady(look),"\(look) \(board.sight.corner)")
    carried=[];host.boardSwitch();let at0=board.sight.corner;host.updatePointer();let at1=board.sight.corner;pump(0.35)
    check("자리 유지: 마우스로 바꾸는 순간부터 끝까지 화면이 움직이지 않는다",!board.writing && [at0,at1].allSatisfy{ abs($0.x-look.x)<1.5 && abs($0.y-look.y)<1.5 } && steady(look),"\(look) → \(at0) \(at1) \(board.sight.corner)")
    check("자리 유지: 마우스를 보던 자리로 한 번 옮기고, 보이는 곳이 곧 눌리는 곳이다",carried.count==1 && TestMouse.put==lefty && host.held==nil && host.leftAt==nil && follows(),"\(carried) \(host.held as Any)")
    TestMouse.put=NSPoint(x:lefty.x+300,y:lefty.y-200);host.updatePointer();check("자리 유지: 그 뒤로는 마우스를 따라간다",!steady(look) && follows())
    let back=board.sight.corner;swap(9);check("자리 유지: 지우고 새로 쓰기(⌥D)도 보던 자리 그대로",board.writing && board.marks.isEmpty && steady(back) && host.held != nil);key(board,6)
    // 옮긴 마우스가 늦게 읽혀도 그 사이 화면이 튀지 않는다
    TestMouse.put=far;pump(0.05);var late: NSPoint?;Presenter.carry={ late=NSPoint(x:$0.x,y:top-$0.y) };host.boardSwitch();pump(0.08);let waiting=steady(back) && host.held != nil;TestMouse.put=late;pump(0.1);check("자리 유지: 옮긴 마우스가 늦게 읽혀도 튀지 않는다",late != nil && waiting && steady(back) && host.held==nil && follows())
    // 끝내 옮기지 못하면(운영체제가 거절) 붙들지 않고 마우스를 따라간다. 보이는 곳과 눌리는 곳이 어긋나면 안 된다
    host.boardSwitch();board.ignoresMouseEvents=true;TestMouse.put=far;pump(0.05);Presenter.carry={ _ in };host.boardSwitch();pump(0.4);check("자리 유지: 옮기지 못하면 마우스를 따라간다",!board.writing && host.held==nil && follows())
    // 다른 모니터에 가 있는 마우스는 데려오지 않는다. 보던 곳은 돌아올 때까지 그대로다
    Presenter.carry={ carried.append($0); TestMouse.put=NSPoint(x:$0.x,y:top-$0.y) };host.boardSwitch();board.ignoresMouseEvents=true;let stay=board.sight.corner;carried=[];TestMouse.put=NSPoint(x:board.stage.maxX+400,y:board.stage.midY);pump(0.05);board.rest();pump(0.3)
    check("자리 유지: 다른 모니터의 마우스는 데려오지 않고 화면만 그대로 둔다",carried.isEmpty && steady(stay) && !board.writing);TestMouse.put=lefty;pump(0.05);check("자리 유지: 돌아오면 마우스를 따라간다",host.held==nil && follows());board.kit!.orderFrontRegardless()
    check("쉬는 확대: 누르면 쓰던 프로그램이 받는다",caught.contains(board.windowNumber) && caught.allSatisfy{ $0==board.windowNumber || $0==pin.windowNumber } && !through.contains(board.windowNumber) && !through.contains(host.window?.windowNumber ?? -1),"\(caught) → \(through)")
    press(board,.larger);check("쉬는 확대: 단추로 더 키워도 쓰기로 돌아가지 않는다",level()==2.5 && !board.writing && follows());press(board,.smaller);check("쉬는 확대: 줄이기도 된다",level()==2 && !board.writing)
    check("쉬는 확대: 휠 감시는 권한이 있을 때만",(host.wheelTap != nil)==trusted,"권한 \(trusted)")
    check("쉬는 확대: 그냥 휠과 다른 모니터의 휠은 넘긴다",!host.restingWheel(1,[],at:centre) && !host.restingWheel(1,.maskControl,at:centre) && !host.restingWheel(1,both,at:NSPoint(x:board.stage.maxX+50,y:centre.y)))
    let taken=host.restingWheel(1,both,at:centre) && host.restingWheel(1,both,at:NSPoint(x:centre.x,y:board.stage.maxY)) && host.restingWheel(0,both,at:centre) && host.restingWheel(-1,both,at:centre);pump(0.1)
    check("쉬는 확대: ⌃⌥ + 휠은 배율만 바꾼다",taken && abs(level()-2.1)<0.001 && !board.writing && follows(),"\(level())")
    board.kit!.setOpen(false);board.kit!.entered(pencil:true);check("쉬는 확대: 스치면 펼쳐져 배율 단추가 보인다",board.kit!.open && !board.writing);snap(board.kit!.face,"box-rest-zoom")
    var cut=false;Task { @MainActor in await host.beginSnip();cut=true };let until=Date(timeIntervalSinceNow:4);while !cut && Date()<until { pump(0.02) }
    check("쉬는 확대: 조각을 고르는 동안에는 원래 크기",host.snip != nil && level()==1);host.endSnip();pump(0.1);check("쉬는 확대: 조각을 낸 뒤 보던 배율로",abs(level()-2.1)<0.001 && !board.writing && host.window?.isVisible==true)
    press(board,.actual);check("쉬는 확대: 가운데를 누르면 원래 크기, 마우스는 그대로",level()==1 && host.scale==1 && !board.writing);pump(2.4);check("쉬는 확대: 원래 크기로 두면 화면 읽기를 끈다",!host.active && !host.quiet && host.stream==nil && !board.writing)
    board.kit!.setOpen(false);board.kit!.entered(pencil:true);check("쉬는 확대: 원래 크기에서는 스친 것만으로 펼치지 않는다",!board.kit!.open);_=host.restingWheel(1,both,at:centre);pump(0.02);check("쉬는 확대: 마우스를 쓰다가도 휠로 확대를 시작한다",reach(1.1) && host.quiet && !board.writing,"\(level())")
    press(board,.larger);board.write();board.ignoresMouseEvents=true;check("쉬는 확대: 다시 쓰면 확대 그대로, 휠 감시는 푼다",board.writing && level()==1.5 && host.held==nil && host.wheelTap==nil && follows())
    press(board,.wipe);pump(0.05);check("쉬는 확대: 지우고 마우스도 확대는 남고 덮는 창은 없다",!board.writing && board.marks.isEmpty && !board.isVisible && level()==1.5 && host.window?.isVisible==true && follows());press(board,.undo);check("쉬는 확대: 되돌리면 쓴 것이 보인다",!board.marks.isEmpty && board.isVisible && !board.writing)
    press(board,.ground);check("쉬는 확대: 칠판을 쓰는 동안에는 확대하지 않는다",board.slated);press(board,.mouse);pump(0.05);check("쉬는 확대: 칠판이 비키면 화면의 배율",!board.slated && level()==1.5 && BoxKit.hint(.larger,fixed:false,writing:false,ground:board.ground,key:"") != BoxKit.slate);press(board,.larger);check("쉬는 확대: 그 화면도 키운다",level()==2 && !board.writing);board.write();board.ignoresMouseEvents=true;while board.ground != .clear { press(board,.ground) }
    press(board,.actual);press(board,.mouse);check("쉬는 확대: 원래 크기에서 내려놓으면 화면 읽기를 바로 끈다",!host.active && host.scale==1 && level()==1 && !board.writing);board.write();board.ignoresMouseEvents=true
    // 확대와 판서가 함께 켜졌을 때의 Esc(사용자 요청, 2026-12-26)
    let held=BoardWindow.escHeld; BoardWindow.escHeld={ false }
    press(board,.larger);press(board,.larger);check("Esc · 확대: 쓰는 동안에는 판서 창이 받으므로 따로 빌리지 않는다",reach(2) && host.outRef==nil && board.writing)
    board.rest();pump(0.1);check("Esc · 확대: 마우스를 쓰며 확대해 둔 동안만 Esc 를 빌린다",host.outRef != nil && level()==2)
    host.hotKey(8);pump(0.1);check("Esc · 확대: 누르면 원래 크기로, 쓴 것과 마우스는 그대로",level()==1 && host.scale==1 && host.board===board && !board.writing && host.outRef != nil)
    pump(BoardWindow.quietEnough+0.2);check("Esc · 확대: 떼고 나면 돌려준다",host.outRef==nil && host.outWait==nil)
    press(board,.larger);check("Esc · 확대: 다시 확대하면 다시 빌린다",reach(1.5) && { pump(0.1);return host.outRef != nil }());board.write();board.ignoresMouseEvents=true;pump(0.2);check("Esc · 확대: 다시 쓰면 돌려준다",host.outRef==nil && level()==1.5)
    let rows=board.marks.count;strike(board,53,up:false);check("Esc · 확대: 쓰는 중에는 누르는 순간 판서와 확대가 함께 걷힌다",board.alphaValue==0 && host.scale==1 && (host.window==nil || host.window!.alphaValue==0))
    strike(board,53,down:false);pump(0.2);check("Esc · 확대: 떼면 둘 다 꺼진다",host.board==nil && !host.active && !host.quiet && host.window==nil && host.outRef==nil);BoardWindow.escHeld=held;board=open();key(board,6);check("Esc · 확대: 쓴 것은 되살아난다",board.marks.count==rows,"\(board.marks.count)/\(rows)")
    press(board,.larger);board.rest();check("쉬는 확대: 켜는 사이에 내려놓아도 확대된다",reach(1.5) && !board.writing && host.active && follows(),"\(level()) \(host.scale)")
    host.closeBoard();check("쉬는 확대: 쉬다가 끝내면 확대도 끝난다",!host.active && host.scale==1 && host.window==nil && host.wheelTap==nil);pump(0.2);board=open();key(board,6)
    host.boardZoom(2,aim:true);board.rest();pump(0.01);host.closeBoard();pump(0.6);check("쉬는 확대: 켜는 중에 내려놓고 끝내도 창이 남지 않는다",host.window==nil && host.ring==nil && !host.active && !host.starting && host.wheelTap==nil);board=open();key(board,6)
    press(board,.larger);board.rest();board.write();board.ignoresMouseEvents=true;press(board,.larger);check("켜는 사이에 내려놓았다 다시 쓰고 더 키워도 된다",reach(2),"\(level()) \(host.scale)")
    host.closeBoard();check("끝내면 확대도 끝난다",!host.active && host.scale==1);pump(0.2);board=open();key(board,6)
    // 발표를 켠 채 확대해 쓰다가 끝내면 확대는 남는다. 그때도 보던 자리다
    press(board,.larger);reach(1.5);host.quiet=false;host.view?.plain=false;TestMouse.put=NSPoint(x:board.stage.minX+200,y:board.stage.minY+600);host.updatePointer();host.grip(at:TestMouse.at);let sees=host.view!.pointer;TestMouse.put=NSPoint(x:board.stage.midX,y:board.stage.midY);host.updatePointer();carried=[]
    host.closeBoard();host.updatePointer();let after=host.view!.pointer;pump(0.3);check("자리 유지: 발표 중에 판서를 끝내도 보던 자리",host.active && host.scale==1.5 && carried.count==1 && [after,host.view!.pointer].allSatisfy{ hypot($0.x-sees.x,$0.y-sees.y)<1.5 },"\(sees) \(after) \(host.view!.pointer)")
    host.stopAction();TestMouse.put=nil;Presenter.carry={ _ in };pump(0.2);board=open();key(board,6)
}
board.marks=mine;board.past=trail;board.future=[]

// 9. 한 부분만 다시 그려도 찌꺼기가 없다: 그린 자국이 다시 그리는 네모 안에 드는가
func inked(_ mark: Mark)->NSRect {
    let w=700,h=500, ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=NSGraphicsContext(cgContext:ctx,flipped:false);board.paint(mark,in:NSRect(origin:.zero,size:board.stage.size));NSGraphicsContext.restoreGraphicsState()
    let d=ctx.data!.assumingMemoryBound(to:UInt8.self);var a=w,b=h,c=0,e=0
    for y in 0..<h { for x in 0..<w where d[(y*w+x)*4+3]>8 { a=min(a,x);c=max(c,x+1);b=min(b,h-y-1);e=max(e,h-y) } }
    return NSRect(x:a,y:b,width:c-a,height:e-b)
}
for kind in [Mark.Kind.pen,.marker,.line,.arrow,.ellipse,.rect,.star,.stamp,.count,.mosaic] { for (thick,size) in Board.hefts {
    var m=Mark(kind:kind,color:.red,width:kind == .marker ? InkShape.markerWidth(thick) : thick,size:size); m.from=NSPoint(x:220,y:200);m.to=NSPoint(x:420,y:290);m.points=[m.from,NSPoint(x:300,y:330),NSPoint(x:310,y:180),m.to]
    if kind == .mosaic { m.veil=Veil() }; if kind == .count { m.kind = .stamp;m.n=128 }
    let real=inked(m), wet=board.toView(board.markBox(m)).insetBy(dx:-3,dy:-3)
    if !wet.contains(real) { check("다시 그리는 자리가 모자란다 \(kind) \(thick)",false,"자국 \(real) 자리 \(wet)") }
} }
check("모든 도구의 자국이 다시 그리는 자리 안",true)

// 10. 끝내도 되살릴 수 있다
let kept=board.marks.count;press(board,.close);pump(0.1);check("끝내면 판서 창과 연필이 사라지고 필통은 남는다",host.board==nil && !order().contains(board.windowNumber) && host.box === box && box.board==nil && state()["board"] as? Bool==false)
board=open();check("다시 켜면 깨끗하고 ↶ 로 되살아난다",board.marks.isEmpty && board.past.count>0);key(board,6);check("되살아난다",board.marks.count==kept)
check("핀은 그대로",host.pins.count==1 && !pin.drawing)
host.apply(["action":"board"]);check("확장에서 온 명령으로 끈다",host.board==nil);host.apply(["action":"board"]);check("확장에서 온 명령으로 켠다",host.board != nil);board=host.board!;board.ignoresMouseEvents=true

// 이름표가 떠 있을 때 끝내도, 끝낸 뒤에 마우스 신호가 늦게 와도 화면에 남지 않는다. 앱이 아니라 화면(윈도우 서버)에 물어본다
func labels()->Int { let shown=Set(order()); return NSApp.windows.filter{ shown.contains($0.windowNumber) && $0.contentView is NoticeView && $0.level==Pin.snipLevel }.count }
for step in 0..<4 {
    board.rest();board.kit!.setOpen(false);board.kit!.entered(pencil:true);if step%2==1 { pump(0.05) };let late=board.kit!
    if step==0 { pump(0.05);check("이름표가 화면에 뜬다",labels()==1) }
    host.closeBoard();if step>1 { late.entered(pencil:true) };pump(0.05);check("끝내면 연필 이름표를 걷는다 \(step)",labels()==0 && late.board==nil);board=open()
}
board.kit!.say("이름",at:NSRect(x:0,y:20,width:10,height:10));pump(0.05);board.kit!.say(nil);host.closeBoard();pump(0.4);check("끝낸 뒤 이름표가 화면에 남지 않는다",labels()==0,"\(labels())")
board=open()

// 10-1. 통합앱(사용자 요청, 2026-12-26): 판서를 끝내도 필통은 남고, 화살표로 네 끝에 붙고, ‘사이드바로’ 로 닫힌다
do {
    let box=host.box!, room=board.display.visibleFrame; check("통합앱: 상태로 알린다",state()["suite"] as? Bool==true)
    host.closeBoard();pump(0.1);check("통합앱: 판서를 끝내도 필통은 남는다",host.box===box && box.isVisible && box.board==nil && order().contains(box.windowNumber) && state()["suite"] as? Bool==true)
    for (name,stuck) in [("left",{ box.frame.minX==room.minX }),("top",{ box.frame.maxY==room.maxY }),("bottom",{ box.frame.minY==room.minY }),("right",{ box.frame.maxX==room.maxX })] as [(String,()->Bool)] {
        host.suiteTap(name);check("통합앱: 화살표로 옮긴다 \(name)",stuck() && box.open && box.greeting && room.contains(box.frame) && UserDefaults.standard.string(forKey:"boardEdge")==name,"\(box.frame)");pump(0.05);snap(box.face,"suite-\(name)")
    }
    box.greeting=false;box.setOpen(false);check("통합앱: 접으면 필통만",box.frame.size==NSSize(width:BoxKit.thin,height:BoxKit.pouch));box.entered();check("통합앱: 스치면 펼친다",box.open)
    func click(_ name: String) { let r=box.face.cells().first{ $0.1 == .act(name) }!.0, p=box.face.convert(NSPoint(x:r.midX,y:r.midY),to:nil);for t in [NSEvent.EventType.leftMouseDown,.leftMouseUp] { let e=NSEvent.mouseEvent(with:t,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!;if t == .leftMouseDown { box.face.mouseDown(with:e) } else { box.face.mouseUp(with:e) } };host.board?.ignoresMouseEvents=true }
    click("board");check("통합앱: 펼쳐지자마자 누른 것은 단추로 보지 않는다",host.board==nil);pump(BoardBox.settle+0.05);click("board");check("통합앱: ✎ 를 누르면 판서가 켜지고 같은 막대에 연필이 나온다",host.board != nil && host.box===box && box.board===host.board && box.plan.navy.height>0)
    click("board");check("통합앱: 다시 누르면 끝난다",host.board==nil && host.box===box)
    host.showBox(on:board.display,0.2);pump(0.5);check("통합앱: 켜고 두면 저절로 접힌다",!box.open || box.frame.contains(NSEvent.mouseLocation))
    host.openBoard();host.board!.ignoresMouseEvents=true;host.suiteTap("home");pump(0.4);check("통합앱: 사이드바로 → 판서도 막대도 걷힌다",host.board==nil && host.box==nil && !order().contains(box.windowNumber) && state()["suite"] as? Bool==false)
    host.apply(["action":"suite"]);check("통합앱: 크롬의 ⧉ 로 띄운다",host.box?.isVisible==true && host.box !== box && host.board==nil);host.apply(["action":"suite"]);pump(0.1);check("통합앱: 두 번 눌러도 하나",order().filter{ n in NSApp.windows.contains{ $0.windowNumber==n && $0 is BoardBox } }.count==1)
    host.apply(["action":"suite-off"]);pump(0.3);check("통합앱: 크롬에서 닫는다",host.box==nil);board=open()
}

// 11. 무작위
var seed: UInt64=20261224
func rnd(_ n: Int)->Int { seed=seed &* 6364136223846793005 &+ 1442695040888963407; return Int(seed>>33)%n }
let keys:[UInt16]=[45,45,6,16,9,35,4,32,1,3,37,0,31,15,46,17,8,14,51,53,49,49,36,11,18,19,20]
let W=Int(board.stage.width),H=Int(board.stage.height)
for step in 0..<1500 {
    if !board.writing && rnd(2)==0 { board.write();board.ignoresMouseEvents=true }
    switch rnd(6) {
    case 0: strike(board,keys[rnd(keys.count)]);if host.board==nil || rnd(12)==0 { flip() };board=host.board!
    case 1: let all=BoxKit.sheet(.right,NSSize(width:1440,height:900),pen:true,many:false).cells.map{$0.1}.filter{ if case .act=$0 { return false };return $0 != .close && $0 != .save && $0 != .color(Ink.customIndex) }
        if rnd(9)==0 { host.suiteTap(["left","right","top","bottom","fix","through","board","home"][rnd(8)]);if host.board==nil { host.openBoard() };board=host.board!;board.ignoresMouseEvents=true } else { press(board,all[rnd(all.count)]) }
    case 2,3: if board.writing { drag(board,[(CGFloat(rnd(W)),CGFloat(rnd(H))),(CGFloat(rnd(W)),CGFloat(rnd(H)))],steps:3,up:rnd(6)>0) }
    case 4: if board.writing { click(board,CGFloat(rnd(W)),CGFloat(rnd(H))) }
    default: if let e=board.editor { e.insertText("가a",replacementRange:NSRange(location:NSNotFound,length:0)) } else if rnd(40)==0 { host.closeBoard();board=host.board ?? { host.openBoard();return host.board! }();board.ignoresMouseEvents=true }
    }
    if board.canvas!.subviews.count>(board.editor==nil ? 0 : 1) { check("글상자 찌꺼기",false,"\(step)");break }
    if board.past.count>100 { check("되돌리기 길이",false,"\(board.past.count)");break }
    if (host.wheelTap != nil) != ((host.restingBoard != nil || host.pins.contains{ $0.through }) && AXIsProcessTrusted()) { check("휠 감시가 어긋남",false,"\(step)");break }
    if step%60==0 { autoreleasepool { board.canvas!.display() };pump(0.001) }
}
check("무작위 1500걸음",true)
check("번호가 늘 1부터 이어진다",tags()==Array(1..<(tags().count+1)),"\(tags())")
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
host.closeBoard();host.closeBox();ringWin.vanish();pump(0.2)
UserDefaults.standard.removeObject(forKey:"boardFixed"); UserDefaults.standard.removeObject(forKey:"boardSpot"); UserDefaults.standard.removeObject(forKey:"boardEdge")
let stray=order().filter{ $0 != pin.windowNumber && $0 != host.status.button?.window?.windowNumber }
check("남은 창이 없다",stray.isEmpty,stray.compactMap{ number in NSApp.windows.first{ $0.windowNumber==number }.map{ "\(type(of:$0)) \($0.frame) \(($0.contentView as? NoticeView)?.text ?? "")" } }.joined(separator:" | "))
print(bad==0 ? "DONE 0 실패" : "DONE \(bad) 실패");exit(bad==0 ? 0 : 1)
