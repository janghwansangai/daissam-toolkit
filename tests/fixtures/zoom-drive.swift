// 확대한 채 마우스를 옮긴다(zoom-follow.e2e.mjs 가 앱 코드와 pin-ink.swift 의 앞머리 뒤에 붙여 컴파일한다).
// 마우스는 가짜(TestMouse)라 사용자의 마우스를 건드리지 않는다. 구간마다 marks.csv 에 한 줄: 상태,배율,움직임,시작,끝,CPU,멈춘 자리
setvbuf(stdout,nil,_IOLBF,0)
let folder=CommandLine.arguments[1], full=NSScreen.screens[0].frame
func cpu()->Double { var u=rusage(); getrusage(RUSAGE_SELF,&u); return Double(u.ru_utime.tv_sec+u.ru_stime.tv_sec)+Double(u.ru_utime.tv_usec+u.ru_stime.tv_usec)/1e6 }
func tick()->Double { CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock())) }
guard CGPreflightScreenCaptureAccess() else { print("SKIP 화면 기록 권한이 없다"); exit(0) }
var marks:[String]=[]
Presenter.carry={ TestMouse.at=NSPoint(x:$0.x,y:NSScreen.screens[0].frame.maxY-$0.y) }          // 앱이 옮기는 것도 가짜 마우스다
TestMouse.at=NSPoint(x:full.midX,y:full.midY)
let inset=full.insetBy(dx:1,dy:1)
func path(_ kind: String,_ t: Double)->NSPoint {
    switch kind {
    case "slow": return NSPoint(x:full.midX-150+CGFloat(t)*200,y:full.midY-80+CGFloat(t)*110)
    case "fast": return NSPoint(x:full.midX+CGFloat(sin(t*6.5))*full.width*0.42,y:full.midY+CGFloat(sin(t*4.7+0.6))*full.height*0.4)
    case "inner": return NSPoint(x:full.midX+CGFloat(sin(t*6.5))*full.width*0.34,y:full.midY+CGFloat(sin(t*4.7+0.6))*full.height*0.28)      // 집중 원이 화면에서 잘리지 않는 곳
    default:
        let c=[NSPoint(x:inset.minX,y:inset.minY),NSPoint(x:inset.maxX,y:inset.minY),NSPoint(x:inset.maxX,y:inset.maxY),NSPoint(x:inset.minX,y:inset.maxY)]
        let s=t/0.4, i=Int(s), f=CGFloat(min(1,(s-Double(i))*1.6)), a=c[i%4], z=c[(i+1)%4]; return NSPoint(x:a.x+(z.x-a.x)*f,y:a.y+(z.y-a.y)*f)
    }
}
// 실제 마우스처럼 1초에 120번 자리를 바꾼다. 발표는 입력 감시가 움직일 때마다 updatePointer 를 부르고, 판서만 켰을 때는 앱의 시계만 돈다.
func move(_ mode: String,_ level: CGFloat,_ kind: String) {
    host.ring?.face.isHidden=true; pump(0.2)
    let from=tick(), used=cpu(), hand=Timer(timeInterval:1.0/120,repeats:true){ _ in TestMouse.at=path(kind,tick()-from); if mode != "quiet" && mode != "rest" { host.updatePointer() } }
    RunLoop.main.add(hand,forMode:.common); pump(0.9); hand.invalidate(); let to=tick(), load=(cpu()-used)/(to-from)*100
    pump(0.2); marks.append("\(mode),\(level),\(kind),\(from),\(to),\(load),\(TestMouse.at.x-full.minX),\(TestMouse.at.y-full.minY)")
}
host.openBoard(); let b=host.board!; b.ignoresMouseEvents=true; b.kit!.alphaValue=0; b.kit!.ignoresMouseEvents=true
var dot=Mark(kind:.pen,color:NSColor(srgbRed:1,green:0,blue:0,alpha:1),width:16); dot.points=[NSPoint(x:full.width/2+30,y:(full.height*0.28).rounded()),NSPoint(x:full.width/2+30.5,y:(full.height*0.28).rounded())]; b.marks.append(dot); pump(0.3)
for mode in ["quiet","present"] { for level in [CGFloat(1.5),2,4] { for kind in ["slow","fast","corner"] {
    TestMouse.at=path(kind,0); host.boardZoom(level,aim:true)
    let end=Date(timeIntervalSinceNow:3); while b.sight.scale != level && Date()<end { pump(0.02) }
    if b.sight.scale != level { print("FAIL 확대되지 않음 \(mode) \(level)") }
    if mode=="present" { host.quiet=false; host.view?.plain=false; host.updatePointer() }
    b.canvas!.note=""; b.canvas!.needsDisplay=true; move(mode,level,kind)
} } }
// 쓰던 화면을 붙든 채 ‘마우스’ 로 바꾼다. 확대가 남고, 멈추면 마우스 밑의 점이 제자리에 있어야 눌리는 곳이 보이는 곳이다.
host.stopAction(); TestMouse.at=NSPoint(x:full.midX-300,y:full.midY+200); host.boardZoom(3,aim:true)
do { let end=Date(timeIntervalSinceNow:3); while b.sight.scale != 3 && Date()<end { pump(0.02) }; host.grip(at:TestMouse.at); if host.held==nil { print("FAIL 붙들지 못함") }; b.rest(); pump(0.1) }
if b.sight.scale != 3 || !host.active { print("FAIL 마우스로 바꾸면 확대가 풀린다 \(b.sight.scale)") }
for level in [CGFloat(3),1.5] { for kind in ["slow","fast","corner"] { TestMouse.at=path(kind,0); host.boardZoom(level,aim:true); pump(0.1); if b.sight.scale != level { print("FAIL 확대되지 않음 rest \(level)") }; move("rest",level,kind) } }
if b.writing { print("FAIL 배율을 바꾸자 쓰기로 돌아갔다") }
b.write(); b.ignoresMouseEvents=true
// 판서 없이 발표만, 그리고 집중 모드
host.quiet=false; host.view?.plain=false; host.closeBoard()
for level in [CGFloat(1),1.5,2,4] { host.scale=level; TestMouse.at=path("fast",0); host.updatePointer(); move("solo",level,"fast") }
host.focus=true; host.view?.focus=true
for level in [CGFloat(1),2,4] { host.scale=level; TestMouse.at=path("inner",0); host.updatePointer(); pump(0.2); move("focus",level,"inner") }
// 화면이 잇달아 바뀌고 멈춘 뒤: 흐린 배경도 마지막 화면이어야 한다
host.scale=1; TestMouse.at=NSPoint(x:full.midX,y:full.midY); host.updatePointer(); pump(0.5)
let calm=tick(); pump(0.05); var flips=[calm]
if CommandLine.arguments.count>2, let other=Int32(CommandLine.arguments[2]) { for _ in 0..<8 { kill(other,SIGUSR1); pump(0.5); flips.append(tick()) } }
print("FLIPS "+flips.map{ "\($0)" }.joined(separator:","))
print("RADIUS \(host.focusRadius)")
try? marks.joined(separator:"\n").write(toFile:folder+"/marks.csv",atomically:true,encoding:.utf8)
host.stopAction(); pump(0.2); print("DRIVEN"); exit(0)
