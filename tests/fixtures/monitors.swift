// tests/e2e/monitors.e2e.mjs 가 쓰는 검사 본문. 연결된 모니터 두 대에서 조각 내기 · 판서 옮기기 · 확대 · 저장을 진짜 창으로 해 본다.
// 화면 읽기로 얻은 그림의 색과 크기를 재므로 화면 기록 권한이 있어야 한다. 마우스 자리(TestMouse)와 모니터 목록(TestScreens)만 가짜다.
let all=NSScreen.screens
guard all.count>1 else { print("SKIP 모니터가 한 대라 재지 않음"); exit(0) }
if (CGSessionCopyCurrentDictionary() as? [String:Any])?["CGSSessionScreenIsLocked"] as? Bool == true { print("SKIP 화면이 잠겨 있어 재지 않음"); exit(0) }
guard CGPreflightScreenCaptureAccess() else { print("SKIP 화면 기록 권한이 없어 재지 않음"); exit(0) }
UserDefaults.standard.removeObject(forKey:"boardFixed"); UserDefaults.standard.removeObject(forKey:"boardSpot"); host.combos=Keys.read("")
NSApp.finishLaunching()
func live(_ sec: Double) { let end=Date(timeIntervalSinceNow:sec); while Date()<end { if let e=NSApp.nextEvent(matching:.any,until:Date(timeIntervalSinceNow:0.01),inMode:.default,dequeue:true), ![.leftMouseDown,.leftMouseUp,.rightMouseDown,.keyDown,.keyUp].contains(e.type) { NSApp.sendEvent(e) } } }
func until(_ most: Double=4,_ test: ()->Bool)->Bool { let end=Date(timeIntervalSinceNow:most); while !test() && Date()<end { live(0.02) }; return test() }
func centre(_ s: NSScreen)->NSPoint { NSPoint(x:s.frame.midX,y:s.frame.midY) }
func rgb(_ im: NSImage,_ fx: CGFloat,_ fy: CGFloat)->[CGFloat] { let cg=im.cgImage(forProposedRect:nil,context:nil,hints:nil)!, c=NSBitmapImageRep(cgImage:cg).colorAt(x:min(cg.width-1,Int(fx*CGFloat(cg.width))),y:min(cg.height-1,Int(fy*CGFloat(cg.height))))!.usingColorSpace(.sRGB)!; return [c.redComponent,c.greenComponent,c.blueComponent] }
// 카드의 색인가. 모니터 색 보정 때문에 조금 달라지므로 켜진 빛과 꺼진 빛만 가른다.
func like(_ c: [CGFloat],_ on: [Bool])->Bool { let top=c.max()!; return top>0.3 && zip(c,on).allSatisfy{ $1 ? $0>top*0.75 : $0<top*0.62 } }
// 진짜 창이 받는 길 그대로 넣는다(첫 클릭이 버려지는지도 이래야 드러난다). 좌표는 화면 좌표.
Presenter.carry={ TestMouse.at=NSPoint(x:$0.x,y:NSScreen.screens[0].frame.maxY-$0.y) }          // 앱이 옮기는 것도 가짜 마우스다
func send(_ w: NSWindow,_ t: NSEvent.EventType,_ p: NSPoint) { TestMouse.at=p; NSApp.sendEvent(NSEvent.mouseEvent(with:t,location:NSPoint(x:p.x-w.frame.minX,y:p.y-w.frame.minY),modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:w.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!) }
func pull(_ w: NSWindow,_ a: NSPoint,_ b: NSPoint) { send(w,.leftMouseDown,a); for i in 1...6 { let t=CGFloat(i)/6; send(w,.leftMouseDragged,NSPoint(x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t)) }; send(w,.leftMouseUp,b); live(0.05) }
func covers()->[SnipOverlay] { [host.snip].compactMap{$0}+host.snipMore }
func begin(from s: NSScreen) { TestMouse.at=centre(s); host.clearPins(); var up=false; Task { @MainActor in await host.beginSnip(); up=true }; _=until(6){ up }; live(0.1) }

// 1. 조각 내기: 마우스가 어느 모니터에 있든, 어느 모니터에서 끌든 첫 끌기에 그 자리가 잘린다
let quarters=[(0.25,0.25,[true,false,false]),(0.75,0.25,[false,true,false]),(0.25,0.75,[false,false,true]),(0.75,0.75,[true,true,false])] as [(CGFloat,CGFloat,[Bool])]
for (i,s) in all.enumerated() { for (j,t) in all.enumerated() {
    begin(from:s)
    guard let w=covers().first(where:{ $0.frame==t.frame }) else { check("조각: 모니터 \(j+1) 에 덮개",false); host.endSnip(); continue }
    let a=NSPoint(x:t.frame.minX+60,y:t.frame.maxY-120); pull(w,a,NSPoint(x:a.x+400,y:a.y-300))
    guard let pin=host.pins.first else { check("조각: 마우스 \(i+1) → 모니터 \(j+1) 첫 끌기에 잘린다",false,"덮개 \(covers().count)"); host.endSnip(); continue }
    let cg=pin.shown.cgImage(forProposedRect:nil,context:nil,hints:nil)!, k=t.backingScaleFactor
    check("조각: 마우스 \(i+1) → 모니터 \(j+1) 첫 끌기에 그 자리가 그 크기로",pin.shown.size==NSSize(width:400,height:300) && cg.width==Int(400*k) && cg.height==Int(300*k) && quarters.allSatisfy{ like(rgb(pin.shown,$0.0,$0.1),$0.2) },"\(pin.shown.size) \(cg.width)x\(cg.height)")
    check("조각: 잘린 핀은 그 자리에 뜬다",abs(pin.frame.midX-(a.x+200))<4 && abs(pin.frame.midY-(a.y-150))<4 && covers().isEmpty,"\(pin.frame)")
} }
// 2. 경계를 넘겨 끌면 두 화면이 이어 붙는다(어느 쪽에서 시작하든)
if let l=all.first(where:{ s in all.contains{ abs($0.frame.minX-s.frame.maxX)<1 } }), let r=all.first(where:{ abs($0.frame.minX-l.frame.maxX)<1 }) {
    let x=l.frame.maxX, y=max(l.frame.minY,r.frame.minY)+200, most=max(l.backingScaleFactor,r.backingScaleFactor)
    for (from,a,b) in [(l,NSPoint(x:x-150,y:y+180),NSPoint(x:x+150,y:y+20)),(r,NSPoint(x:x+150,y:y+20),NSPoint(x:x-150,y:y+180))] {
        begin(from:from); pull(covers().first{ $0.frame==from.frame }!,a,b)
        guard let pin=host.pins.first else { check("조각: 경계를 넘겨도 잘린다",false); host.endSnip(); continue }
        let cg=pin.shown.cgImage(forProposedRect:nil,context:nil,hints:nil)!
        check("조각: 경계를 넘기면 두 화면이 이어 붙는다",pin.shown.size==NSSize(width:300,height:160) && cg.width==Int(300*most) && like(rgb(pin.shown,0.25,0.5),[true,false,true]) && like(rgb(pin.shown,0.48,0.5),[true,false,true]) && like(rgb(pin.shown,0.52,0.5),[false,true,true]) && like(rgb(pin.shown,0.75,0.5),[false,true,true]),"\(pin.shown.size) \(cg.width)x\(cg.height)")
    }
    // 화면 밖까지 끌어도 늘어나지 않는다
    begin(from:l); pull(covers().first{ $0.frame==l.frame }!,NSPoint(x:l.frame.minX+60,y:l.frame.maxY-120),NSPoint(x:l.frame.minX-300,y:l.frame.maxY+200))
    if let pin=host.pins.first { let cg=pin.shown.cgImage(forProposedRect:nil,context:nil,hints:nil)!; check("조각: 화면 밖은 빼고 자른다",pin.shown.size==NSSize(width:60,height:120) && cg.width==Int(60*l.backingScaleFactor),"\(pin.shown.size) \(cg.width)x\(cg.height)") } else { check("조각: 화면 밖은 빼고 자른다",false) }
}
begin(from:all[1]); let cover=covers().first{ $0.frame==all[1].frame }!; send(cover,.leftMouseDown,centre(all[1])); send(cover,.leftMouseUp,centre(all[1])); check("조각: 끌지 않고 누르기만 하면 그만둔다",covers().isEmpty && host.pins.isEmpty)
host.clearPins()

// 3. 판서 상자의 ‘다른 모니터’
let first=all[0], second=all[1]
func press(_ hit: BoxHit) {
    guard let board=host.board, let box=board.kit else { check("상자가 없다 \(hit)",false); return }
    box.setOpen(true); box.openedAt=0; let face=box.face
    guard let r=face.cells().first(where:{ $0.1==hit })?.0 else { check("단추를 찾지 못함 \(hit)",false); return }
    let p=face.convert(NSPoint(x:r.midX,y:r.midY),to:nil)
    for t in [NSEvent.EventType.leftMouseDown,.leftMouseUp] { let e=NSEvent.mouseEvent(with:t,location:p,modifierFlags:[],timestamp:0,windowNumber:box.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!; t == .leftMouseDown ? face.mouseDown(with:e) : face.mouseUp(with:e) }
    quietly(); live(0.05)
}
// 검사하는 동안 사용자의 클릭은 뒤로 흘려보낸다
func quietly() { host.board?.ignoresMouseEvents=true }
func strike(_ code: UInt16) { guard let b=host.board, let view=b.canvas else { return }; for t in [NSEvent.EventType.keyDown,.keyUp] { let e=NSEvent.keyEvent(with:t,location:.zero,modifierFlags:[],timestamp:0,windowNumber:b.windowNumber,context:nil,characters:"",charactersIgnoringModifiers:"",isARepeat:false,keyCode:code)!; t == .keyDown ? view.keyDown(with:e) : view.keyUp(with:e) }; quietly() }
func fits(_ b: BoardWindow,_ s: NSScreen)->Bool { b.frame==s.frame && b.stage==s.frame && b.kit!.frame.maxX==s.visibleFrame.maxX && s.visibleFrame.insetBy(dx:-1,dy:-1).contains(b.kit!.frame) }
func boards()->Int { NSApp.windows.filter{ $0 is BoardWindow && $0.isVisible }.count }
TestMouse.at=centre(first); host.openBoard(); quietly(); live(0.1); let was=host.board!
check("판서: 모니터가 두 대면 상자에 ‘다른 모니터’ 가 있다",was.kit!.many && was.kit!.face.cells().contains{ $0.1 == .act("next") } && fits(was,first),"\(was.kit!.frame)")
press(.tool(.marker)); press(.color(3)); press(.heft(2)); drag(was,[(200,500),(500,500)]); drag(was,[(200,400),(500,420)]); let wrote=was.marks
press(.act("next")); let there=host.board!
check("판서: 누르면 상자째 다른 모니터로 간다",there !== was && fits(there,second) && !was.isVisible && boards()==1,"\(there.frame) 창 \(boards())")
check("판서: 도구 · 색 · 굵기와 쓰던 중인 것이 그대로",there.writing && there.tool == .marker && there.inkIndex==3 && there.heftIndex==2 && there.marks.isEmpty && there.canBecomeKey)
check("판서: 옮긴 창이 글쇠를 받는다",until{ there.isKeyWindow })
drag(there,[(100,300),(300,300)]); check("판서: 옮긴 화면에 써진다",there.marks.count==1)
// 저장한 그림에 그 모니터의 판서가 담기는가. 왼쪽 위 카드는 판서 밑에 그대로 있다.
let folder=FileManager.default.urls(for:.desktopDirectory,in:.userDomainMask)[0].appendingPathComponent("캡처이미지")
func photoOf(_ s: NSScreen)->NSImage? { var made: CGImage?, done=false; if #available(macOS 14.0,*) { Task { @MainActor in made=await host.photo(of:s,hiding:host.ownTools); done=true }; _=until(5){ done } }; return made.map{ NSImage(cgImage:$0,size:s.frame.size) } }
if let shot=photoOf(second) { let c=rgb(shot,(60+100)/second.frame.width,(120+75)/second.frame.height), pen=rgb(shot,200/second.frame.width,1-300/second.frame.height), away=rgb(shot,200/second.frame.width,1-240/second.frame.height)
    check("판서: 저장할 그림은 판서가 있는 모니터이고 쓴 것이 담긴다",like(c,[true,false,false]) && zip(pen,away).contains{ abs($0-$1)>0.05 },"카드 \(c) 글씨 \(pen) 바탕 \(away)") } else { check("판서: 옮긴 모니터를 읽는다",false) }
press(.act("next")); let back=host.board!
check("판서: 돌아오면 두고 온 것이 그대로 보인다",fits(back,first) && back.marks.count==wrote.count && zip(back.marks,wrote).allSatisfy{ $0.points==$1.points && $0.width==$1.width } && back.tool == .marker)
press(.undo); check("판서: 돌아온 뒤에도 되돌리기가 이어진다",back.marks.count==1); press(.redo); check("판서: 다시 하기도",back.marks.count==2)
press(.ground); press(.act("next")); check("판서: 칠판은 그 모니터에 두고 간다",host.board!.ground == .clear && host.board!.marks.count==1); press(.act("next")); check("판서: 돌아오면 칠판도 그대로",host.board!.ground != .clear); press(.ground); press(.ground); press(.ground)
check("판서: 바탕을 되돌리면 화면 위에 쓴 것이 나온다",host.board!.ground == .clear && host.board!.marks.count==2)
// 마우스를 쓰는 중에 옮기기
press(.mouse); press(.act("next")); let resting=host.board!
check("판서: 마우스를 쓰는 중에 옮기면 마우스를 쓰는 채로",!resting.writing && !resting.canBecomeKey && resting.ignoresMouseEvents && resting.kit!.isVisible && fits(resting,second) && resting.isVisible && !resting.isKeyWindow)
TestMouse.at=centre(first); host.boardSwitch(); quietly(); check("판서: 마우스가 있는 모니터에서 ⌃⌥W 를 누르면 그리로 와서 쓴다",host.board!.stage==first.frame && host.board!.writing && host.board!.marks.count==2)
strike(49); check("판서: 스페이스바 → 마우스",!host.board!.writing); host.boardSwitch(); quietly(); check("판서: ⌃⌥W → 쓰기",host.board!.writing)
// 끝냈다 다시 켜기: 이 모니터에 쓴 것이 먼저, 다른 모니터에 쓴 것도 잃지 않는다
strike(53); check("판서: Esc 로 끝난다",host.board==nil && boards()==0 && host.boardLeft.count==2)
TestMouse.at=centre(second); host.openBoard(); quietly(); live(0.05); let again=host.board!
press(.undo); check("판서: 다시 켠 모니터에 썼던 것이 ↶ 한 번에",fits(again,second) && again.marks.count==1 && again.marks[0].points.first==there.marks.first?.points.first,"\(again.marks.count)")
var seen=false; for _ in 0..<12 where !seen { press(.undo); seen=again.marks.count==2 && again.marks.last?.points.count==wrote.last?.points.count }; check("판서: 더 되돌리면 다른 모니터에 썼던 것도 나온다",seen && host.boardLeft.isEmpty)
host.closeBoard()

// 4. 확대: 모니터마다 판서의 확대가 그 모니터에서 켜지고, 옮기면 원래 크기로 돌아간다
for (i,s) in all.enumerated() {
    TestMouse.at=centre(s); host.openBoard(); quietly(); live(0.05); let b=host.board!; press(.larger)
    check("확대: 모니터 \(i+1) 에서 켜진다",until{ host.active && b.sight.scale>1 && host.window?.frame==s.frame } && host.quiet && host.displayID==b.number,"\(b.sight.scale) \(host.window?.frame ?? .zero)")
    let corner=b.sight.corner; TestMouse.at=NSPoint(x:s.frame.minX+s.frame.width*0.75,y:centre(s).y); check("확대: 모니터 \(i+1) 에서 마우스를 따라간다",until{ b.sight.corner.x>corner.x+20 },"\(b.sight.corner)")
    press(.mouse); live(0.1); check("확대: 모니터 \(i+1) 에서 마우스를 써도 그대로",b.sight.scale>1 && host.active)
    press(.act("next")); let n=host.board!; check("확대: 옮기면 원래 크기로 돌아가고 남는 창이 없다",n !== b && host.scale==1 && !host.active && host.window==nil && n.sight.scale==1 && !b.isVisible)
    host.closeBoard(); host.boardLeft=[]; live(0.05)
}
// 5. 발표 중(판서가 켜진 채)에 마우스가 다른 모니터로 가면 발표가 따라가고, 떠난 모니터의 확대는 남는다
TestMouse.at=centre(first); host.startAction(); check("발표: 켜진다",until(8){ host.active }); host.openBoard(); quietly(); host.scale=2; host.updatePointer(); live(0.1)
check("발표: 판서가 확대한 화면과 맞는다",until{ host.board!.sight.scale==2 })
TestMouse.at=centre(second); check("발표: 마우스를 따라 옮겨 간다",until(8){ host.screen?.frame==second.frame && !host.moving && host.parked.count==1 },"\(host.parked.count)"); check("발표: 떠난 모니터의 판서는 확대한 채 남는다",until{ host.board!.sight.scale==2 })
press(.act("next")); check("발표: 판서를 옮겨도 발표와 떠난 모니터의 확대는 그대로",host.active && !host.quiet && host.board!.stage==second.frame && host.parked.count==1 && host.board!.sight.scale==1)
host.stopAction(); host.closeBoard(); check("발표: 끄면 창이 남지 않는다",boards()==0 && host.parked.isEmpty && host.window==nil)
// 6. 모니터를 뺐을 때
host.boardLeft=[]; TestMouse.at=centre(second); host.openBoard(); quietly(); live(0.05); drag(host.board!,[(100,300),(300,300)])
TestScreens.gone=host.board!.number; TestMouse.at=centre(first); host.displayChanged(); check("분리: 판서하던 모니터가 빠지면 끝나고 쓴 것은 남는다",host.board==nil && boards()==0 && host.boardLeft.count==1)
host.openBoard(); quietly(); live(0.05); check("분리: 한 대뿐이면 ‘다른 모니터’ 가 없다",!host.board!.kit!.many && !host.board!.kit!.face.cells().contains{ $0.1 == .act("next") }); press(.undo); check("분리: ↶ 로 되살아난다",host.board!.marks.count==1 && host.board!.stage==first.frame)
TestScreens.gone=nil; host.displayChanged(); check("연결: 다시 꽂으면 단추가 돌아온다",host.board!.kit!.many)
// 7. 판서 없이 필통만 옮기기(사용자 요청, 2026-12-26)
host.closeBoard(); let bar=host.box!; host.showBox(on:first,4); check("필통: 이 모니터에 붙는다",bar===host.box && first.visibleFrame.contains(bar.frame) && bar.board==nil)
host.suiteTap("next"); check("필통: 가운데를 누르면 다른 모니터로",second.visibleFrame.contains(bar.frame) && bar.home==Presenter.number(of:second)); for name in ["left","top","bottom","right"] { host.suiteTap(name); if !second.visibleFrame.contains(bar.frame) { check("필통: 다른 모니터의 \(name)",false,"\(bar.frame)") } }
host.suiteTap("next"); check("필통: 한 번 더 누르면 돌아온다",first.visibleFrame.contains(bar.frame)); host.suiteTap("next")
TestScreens.gone=Presenter.number(of:second); host.displayChanged(); check("필통: 붙어 있던 모니터가 빠지면 남은 화면으로 온다",first.visibleFrame.contains(bar.frame) && bar.isVisible); TestScreens.gone=nil; host.displayChanged()
check("필통: 다시 꽂으면 있던 모니터로 돌아간다",second.visibleFrame.contains(bar.frame),"\(bar.frame)"); host.closeBox()
host.closeBoard(); live(0.1); check("시험을 마치면 창이 남지 않는다",boards()==0 && covers().isEmpty)
print(bad==0 ? "DONE 0 실패" : "DONE \(bad) 실패"); exit(bad==0 ? 0 : 1)
