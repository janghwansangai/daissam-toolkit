// tests/e2e/suite.e2e.mjs 가 쓰는 통합앱(필통) 검사 본문. 창을 화면에 올리지 않고 자리 셈과 그림만 본다.
setvbuf(stdout,nil,_IOLBF,0); var bad=0
func check(_ name: String,_ ok: Bool,_ more: String="") { print((ok ? "PASS " : "FAIL ")+name+(ok || more.isEmpty ? "" : "  "+more)); if !ok { bad+=1 } }
let app=NSApplication.shared; app.setActivationPolicy(.accessory)
for key in ["boardFixed","boardSpot","boardEdge"] { UserDefaults.standard.removeObject(forKey:key) }
Presenter.carry={ _ in }                // 사용자의 마우스를 옮기지 않는다
let host=Presenter(), shots=CommandLine.arguments.count>1 ? CommandLine.arguments[1] : ""
// 1. 자리: 어떤 화면 크기 · 네 끝 · 판서 켬/끔 · 모니터 수에서도 단추가 겹치지 않고 칸과 화면 안에 있다
var tried=0, dump:[String]=[]
for edge in BoxEdge.allCases { for w in stride(from:CGFloat(800),through:3840,by:80) { for h in stride(from:CGFloat(520),through:2200,by:40) { for pen in [false,true] { for many in [false,true] {
    if edge.flat ? h != 520 : w != 800 { continue }
    tried+=1; let s=BoxKit.sheet(edge,NSSize(width:w,height:h),pen:pen,many:many), r=s.cells.map{$0.0}, name="\(edge.rawValue) \(Int(w))x\(Int(h)) 판서 \(pen) 모니터 \(many)"
    let far=edge.flat ? w : h, long=edge.flat ? s.size.width : s.size.height
    if long>far-16+0.01 { check("화면을 넘친다",false,name+" \(long)") }
    let all=NSRect(origin:.zero,size:s.size)
    for i in r.indices {
        if !all.contains(r[i]) { check("단추가 막대를 벗어난다",false,name+" \(s.cells[i])") }
        let act: Bool; if case .act=s.cells[i].1 { act=true } else { act=false }
        if !(act ? s.green : s.navy).insetBy(dx:-0.01,dy:-0.01).contains(r[i]) { check("단추가 제 칸을 벗어난다",false,name+" \(s.cells[i])") }
        if (r[i].width<15 || r[i].height<13) { check("단추가 너무 작다",false,name+" \(s.cells[i])") }
        for j in r.indices where j>i && r[i].insetBy(dx:0.01,dy:0.01).intersects(r[j]) { check("단추가 겹친다",false,name+" \(s.cells[i]) \(s.cells[j])") }
        if r[i].intersects(edge.flat ? s.title : s.head) || r[i].intersects(s.band) && !act { check("단추가 머리를 덮는다",false,name+" \(s.cells[i])") }
    }
    for spot in stride(from:CGFloat(0),through:1,by:0.1) {
        let shut=BoxKit.spotAt(far,spot), at=BoxKit.spotAt(far,spot,long:long), short=pen ? BoxKit.whole : BoxKit.pouch
        if shut<8 || shut+BoxKit.whole>far-7.9 || at<7.9 || at+long>far-7.9 { check("화면을 벗어난다",false,name+" 자리 \(spot)") }
        if at>shut+0.01 || at+long<shut+short-0.01 { check("접은 자리가 펼친 것 밖이다",false,name+" 자리 \(spot) \(shut) \(at) \(long)") }
    }
    if pen && s.cells.count != 9+(many ? 6 : 5)+1+5+16+10+6 || !pen && s.cells.count != 9+(many ? 6 : 5)+1 { check("단추 수가 다르다",false,name+" \(s.cells.count)") }
    dump.append("\(edge.rawValue) \(Int(w)) \(Int(h)) \(pen ? 1 : 0) \(many ? 1 : 0) \(Int(s.size.width)) \(Int(s.size.height)) "+r.map{ String(format:"%.1f,%.1f,%.1f,%.1f",Double($0.minX),Double($0.minY),Double($0.width),Double($0.height)) }.joined(separator:";"))
} } } } }
check("네 끝 · 모든 크기에서 단추가 제자리 (\(tried)가지)",bad==0)
if !shots.isEmpty { try? dump.joined(separator:"\n").write(toFile:shots+"/layout.txt",atomically:true,encoding:.utf8) }
// 2. 그림과 설명
for hit in BoxKit.suite+BoxKit.pad.map({$0.0}) { check("그림과 설명이 있다: \(hit)",!BoxKit.art(.act(hit)).isEmpty && !BoxKit.say(hit,on:false,writing:false,fixed:false).isEmpty) }
let screen=NSScreen.main!, box=BoardBox(host:host,on:screen); host.box=box; box.greeting=false
func snap(_ name: String) {
    guard !shots.isEmpty else { return }
    let view=box.face, back=NSView(frame:NSRect(x:0,y:0,width:view.frame.width+24,height:view.frame.height+24)); _=back
    let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds)!; view.cacheDisplay(in:view.bounds,to:rep)
    let out=NSImage(size:NSSize(width:view.bounds.width+20,height:view.bounds.height+20)); out.lockFocus(); NSColor(calibratedWhite:0.92,alpha:1).setFill(); NSRect(origin:.zero,size:out.size).fill()
    rep.draw(in:NSRect(x:10,y:10,width:view.bounds.width,height:view.bounds.height)); out.unlockFocus()
    try? NSBitmapImageRep(data:out.tiffRepresentation!)!.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:shots+"/"+name+".png"))
}
let room=screen.visibleFrame
func stuck()->Bool { let f=box.frame; switch box.edge { case .right: return f.maxX==room.maxX; case .left: return f.minX==room.minX; case .top: return f.maxY==room.maxY; case .bottom: return f.minY==room.minY } }
for edge in BoxEdge.allCases {
    box.edge=edge; host.board=nil; box.open=false; box.place(); check("필통이 화면 끝에 붙는다: \(edge.rawValue)",stuck() && room.contains(box.frame),"\(box.frame) \(room)"); snap("shut-\(edge.rawValue)")
    box.open=true; box.place(); check("펼쳐도 화면 안: \(edge.rawValue)",stuck() && room.contains(box.frame) && box.board==nil,"\(box.frame)"); snap("open-\(edge.rawValue)")
    let board=BoardWindow(screen:screen,host:host); host.board=board
    box.open=false; box.place(); check("판서를 켜면 연필만큼 길어진다: \(edge.rawValue)",max(box.frame.width,box.frame.height)==BoxKit.whole && stuck()); snap("pen-shut-\(edge.rawValue)")
    box.open=true; box.place(); check("판서까지 펼쳐도 화면 안: \(edge.rawValue)",stuck() && room.contains(box.frame),"\(box.frame)"); snap("pen-open-\(edge.rawValue)")
    board.writing=false; box.open=false; box.place(); snap("rest-shut-\(edge.rawValue)"); box.open=true; box.place(); snap("rest-open-\(edge.rawValue)"); board.writing=true
}
print("DONE \(bad) 실패"); exit(bad==0 ? 0 : 1)
