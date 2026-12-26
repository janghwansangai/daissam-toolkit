// tests/e2e/monitors.e2e.mjs 가 모니터마다 띄우는 색 카드. 앱과 다른 프로그램이어야 화면 읽기에 담긴다.
// 화면마다 네 색 카드(400×300)를 왼쪽 위에서 (60,120) 자리에, 옆 모니터와 맞닿은 끝에는 폭 200 · 높이 200 의 단색 카드를 둔다.
import AppKit
setvbuf(stdout,nil,_IONBF,0)
let app=NSApplication.shared; app.setActivationPolicy(.accessory)
final class Card: NSView {
    var tints:[NSColor]=[]
    override func draw(_ r: NSRect) {
        if tints.count==1 { tints[0].setFill(); bounds.fill(); return }
        let w=bounds.width/2, h=bounds.height/2
        for (i,c) in tints.enumerated() { c.setFill(); NSRect(x:CGFloat(i%2)*w,y:i<2 ? h : 0,width:w,height:h).fill() }
    }
}
func rgb(_ r: CGFloat,_ g: CGFloat,_ b: CGFloat)->NSColor { NSColor(srgbRed:r,green:g,blue:b,alpha:1) }
var kept:[NSWindow]=[]
func show(_ frame: NSRect,_ tints: [NSColor]) {
    let window=NSWindow(contentRect:frame,styleMask:[.borderless],backing:.buffered,defer:false); window.colorSpace = .sRGB
    let card=Card(frame:NSRect(origin:.zero,size:frame.size)); card.tints=tints; window.contentView=card
    window.level=NSWindow.Level(rawValue:NSWindow.Level.screenSaver.rawValue-1); window.ignoresMouseEvents=true; window.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
    window.setFrame(frame,display:true); window.orderFrontRegardless(); kept.append(window)
}
let all=NSScreen.screens
for (i,s) in all.enumerated() {
    let f=s.frame, shade: CGFloat = i==0 ? 1 : 0.6
    show(NSRect(x:f.minX+60,y:f.maxY-120-300,width:400,height:300),[rgb(shade,0,0),rgb(0,shade,0),rgb(0,0,shade),rgb(shade,shade,0)])
    for other in all where other !== s {
        let y=max(f.minY,other.frame.minY)+200
        if abs(other.frame.maxX-f.minX)<1 { show(NSRect(x:f.minX,y:y,width:200,height:200),[rgb(0,0.8,0.8)]) }
        if abs(other.frame.minX-f.maxX)<1 { show(NSRect(x:f.maxX-200,y:y,width:200,height:200),[rgb(0.8,0,0.8)]) }
    }
}
RunLoop.main.run(until:Date(timeIntervalSinceNow:0.4)); print("READY")
RunLoop.main.run(until:Date(timeIntervalSinceNow:120))
