// 확대 화면이 움직이는 동안 화면에 실제로 나온 프레임을 하나하나 본다(zoom-follow.e2e.mjs 가 따로 띄우는 프로그램).
//   zoom-watch <폴더>      SIGINT 를 받으면 frames.csv 를 쓰고 끝난다. 이상한 프레임은 그림으로 남긴다.
// 앱은 자기 창을 확대에서 빼므로 무늬는 다른 프로그램이 깔아야 한다. 무늬의 색이 곧 자리다(R=가로, G=세로, B=110).
import AppKit
import ScreenCaptureKit
setvbuf(stdout,nil,_IOLBF,0)
let folder=CommandLine.arguments[1], app=NSApplication.shared; app.setActivationPolicy(.accessory)
let screen=NSScreen.screens[0], size=screen.frame.size
let panel=NSPanel(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
panel.level = .popUpMenu; panel.ignoresMouseEvents=true; panel.hidesOnDeactivate=false; panel.isOpaque=true; panel.hasShadow=false; panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary]
final class Pattern: NSView {
    let art: CGImage = { let w=Int(size.width),h=Int(size.height); var d=[UInt8](repeating:255,count:w*h*4)
        for y in 0..<h { for x in 0..<w { let p=(y*w+x)*4; d[p]=UInt8(60+x*140/w); d[p+1]=UInt8(60+(h-1-y)*140/h); d[p+2]=110 } }
        return CGContext(data:&d,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!.makeImage()! }()
    var flat=false
    override func draw(_ r: NSRect) {
        if flat { NSColor(srgbRed:0.8,green:0.2,blue:0.43,alpha:1).setFill(); bounds.fill(); return }
        NSGraphicsContext.current!.cgContext.draw(art,in:bounds)
        NSColor(srgbRed:0,green:0,blue:1,alpha:1).setFill(); NSRect(x:bounds.midX-38,y:(bounds.height*0.28).rounded()-8,width:16,height:16).fill()      // 필기(빨강)와 견줄 표
    }
}
let face=Pattern(frame:NSRect(origin:.zero,size:size)); panel.contentView=face; panel.orderFrontRegardless()
// SIGUSR1: 잠깐(0.04초) 다른 화면을 보였다가 돌아온다. 웹페이지를 넘길 때처럼 잇달아 바뀌고 멈춘다.
signal(SIGUSR1,SIG_IGN); let flipper=DispatchSource.makeSignalSource(signal:SIGUSR1,queue:.main)
flipper.setEventHandler { face.flat=true; face.needsDisplay=true; DispatchQueue.main.asyncAfter(deadline:.now()+0.04) { face.flat=false; face.needsDisplay=true } }; flipper.resume()
final class Eye: NSObject, SCStreamOutput {
    var rows:[String]=[], saved=0, plain:[[(Int,Int)]]=[]      // plain: 확대하기 전 네 변의 색
    func stream(_ s: SCStream,didOutputSampleBuffer b: CMSampleBuffer,of t: SCStreamOutputType) {
        guard t == .screen, let buf=b.imageBuffer else { return }
        CVPixelBufferLockBaseAddress(buf,.readOnly); defer { CVPixelBufferUnlockBaseAddress(buf,.readOnly) }
        let w=CVPixelBufferGetWidth(buf),h=CVPixelBufferGetHeight(buf),row=CVPixelBufferGetBytesPerRow(buf),d=CVPixelBufferGetBaseAddress(buf)!.assumingMemoryBound(to:UInt8.self)
        func px(_ x: Int,_ y: Int)->(Int,Int,Int) { let p=y*row+x*4; return (Int(d[p+2]),Int(d[p+1]),Int(d[p])) }
        // 가장자리에서 안으로 걸어 들어가며 색이 튀는 곳을 찾는다. 확대한 그림이 덮지 못한 띠는 그 끝에서 색이 튄다. 무늬는 어디서나 B 가 110 쯤이므로, 다른 것(필기 · 안내 글 · 다른 프로그램의 알림 창과 그 그림자)을 만난 줄은 버린다.
        // 덮이지 않은 띠에는 확대하기 전의 무늬가 그대로 보인다. 끝의 색이 그것과 다르면 띠가 아니다(쓰는 사람이 띄워 둔 다있쌤 막대의 그림자가 확대되어 비친 것, 2026-12-26).
        func strip(_ at: (Int)->(Int,Int),_ room: Int,_ bare:(Int,Int)?)->Int {
            if let bare { let q=at(0), c=px(q.0,q.1); if abs(c.2-110)<=14, max(abs(c.0-bare.0),abs(c.1-bare.1))>12 { return 0 } }
            var line:[(Int,Int)]=[]; line.reserveCapacity(room/2)
            for i in stride(from:0,to:room,by:2) { let q=at(i), c=px(q.0,q.1); if abs(c.2-110)>14 { return -1 }; line.append((c.0,c.1)) }
            for i in 1..<(line.count-3) {
                let a=max(0,i-3), n=Double(i-a); var r=0.0,g=0.0
                for k in a..<i { r-=Double(line[k].0)/n; g-=Double(line[k].1)/n }; for k in i..<(i+3) { r+=Double(line[k].0)/3; g+=Double(line[k].1)/3 }
                if max(abs(r),abs(g))>4 { return i*2 }
            }
            return 0
        }
        // 띠는 변 전체에 걸친다. 다른 것에 가리지 않은 줄이 (하나만 빼고) 모두 튀어야 센다 — 다른 프로그램의 풍선 도움말이나 알림 창에 속지 않는다.
        var sides:[[Int]]=[[],[],[],[]]
        let ways=[0.2,0.4,0.6,0.8].map{ f->[(Int)->(Int,Int)] in let y=Int(Double(h)*f), x=Int(Double(w)*f); return [{ ($0,y) },{ (w-1-$0,y) },{ (x,h-1-$0) },{ (x,$0) }] }
        if plain.isEmpty { plain=ways.map{ $0.map{ let q=$0(0), c=px(q.0,q.1); return (c.0,c.1) } } }
        for (way,bare) in zip(ways,plain) { for i in 0..<4 { sides[i].append(strip(way[i],(i<2 ? w : h)/2-20,bare[i])) } }
        let wide=sides.map{ side->Int in let clear=side.filter{ $0>=0 }.sorted(); return clear.count<2 ? 0 : clear[clear.count>2 ? 1 : 0] }
        // 표(파랑)와 필기(빨강)의 한가운데, 그리고 어둡지 않은 넓이(집중 모드의 원)
        var blue=(0.0,0.0,0.0), red=(0.0,0.0,0.0), light=0, edge=false, other=false, box=(w,h,0,0)
        for y in stride(from:0,to:h,by:2) { for x in stride(from:0,to:w,by:2) { let c=px(x,y)
            if y<30 && x>w-60 { continue }      // macOS 의 화면 기록 표시점
            let kind = c.2>200 && c.0<90 && c.1<90 ? 1 : c.0>200 && c.1<90 && c.2<80 ? 2 : 0
            if kind==1 { blue.0+=Double(x);blue.1+=Double(y);blue.2+=1;box=(min(box.0,x),min(box.1,y),max(box.2,x),max(box.3,y)) } else if kind==2 { red.0+=Double(x);red.1+=Double(y);red.2+=1 } else if c.2>92 { light+=4 }
            if kind>0, x<4 || y<4 || x>w-5 || y>h-5 { if kind==1 { edge=true } else { other=true } } } }
        // 화면 끝에 걸려 잘린 것은 한가운데를 믿을 수 없다. 다른 프로그램의 창(다있쌤 막대 등)에 가려 네모가 아니게 된 것도 그렇다
        if blue.2>0, abs((box.2-box.0)-(box.3-box.1))>4 || blue.2*4<0.85*Double((box.2-box.0+2)*(box.3-box.1+2)) { edge=true }
        func middle(_ m:(Double,Double,Double),_ cut: Bool)->String { m.2<20 || cut ? "-1,-1" : "\(m.0/m.2),\(Double(h-1)-m.1/m.2)" }
        var r=0,g=0,n=0; for i in 0..<40 { let c=px(w/2+60+i*8,h/2-60-i*4); if abs(c.2-110)<=45 { r+=c.0;g+=c.1;n+=1 } }
        rows.append("\(CMTimeGetSeconds(b.presentationTimeStamp)),\(wide.map(String.init).joined(separator:",")),\(n>0 ? Double(r)/Double(n) : -1),\(n>0 ? Double(g)/Double(n) : -1),\(middle(blue,edge)),\(middle(red,other)),\(light),\(px(w*9/10,h/3).0),\(px(w*9/10,h/3).1)")
        if wide.max()!>8, rows.count>100, saved<6 { saved+=1; save(buf,"strip-\(saved)") }
        if rows.count%300==0 { save(buf,"frame-\(rows.count)") }
    }
    func save(_ buf: CVImageBuffer,_ name: String) {
        let image=CIImage(cvPixelBuffer:buf); guard let cg=CIContext().createCGImage(image,from:image.extent) else { return }
        try? NSBitmapImageRep(cgImage:cg).representation(using:.jpeg,properties:[.compressionFactor:0.6])?.write(to:URL(fileURLWithPath:"\(folder)/\(name).jpg"))
    }
}
let eye=Eye(), lane=DispatchQueue(label:"eye")
var capture: SCStream?      // 붙들고 있지 않으면 바로 멈춘다
func finish() { lane.sync { try? eye.rows.joined(separator:"\n").write(toFile:folder+"/frames.csv",atomically:true,encoding:.utf8) }; exit(0) }
signal(SIGINT,SIG_IGN); let stopper=DispatchSource.makeSignalSource(signal:SIGINT,queue:.main); stopper.setEventHandler { finish() }; stopper.resume()
Task { @MainActor in
    do {
        try await Task.sleep(nanoseconds:400_000_000)
        let shown=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true), id=(screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as! NSNumber).uint32Value
        let config=SCStreamConfiguration(); config.width=Int(size.width);config.height=Int(size.height);config.minimumFrameInterval=CMTime(value:1,timescale:120);config.queueDepth=8;config.showsCursor=false;config.pixelFormat=kCVPixelFormatType_32BGRA
        let s=SCStream(filter:SCContentFilter(display:shown.displays.first{ $0.displayID==id }!,excludingWindows:[]),configuration:config,delegate:nil)
        try s.addStreamOutput(eye,type:.screen,sampleHandlerQueue:lane); try await s.startCapture(); capture=s; print("READY")
    } catch { print("NO \(error)"); exit(2) }
    try? await Task.sleep(nanoseconds:90_000_000_000); finish()      // 부른 쪽이 죽어도 화면을 덮은 채 남지 않는다
}
app.run()
