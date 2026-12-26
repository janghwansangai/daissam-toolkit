// 집중 모드 > 화면 조각 > 판서(사용자 결정, 2026-12-26). focus-order.e2e.mjs 가 앱 코드와 pin-ink.swift 의 앞머리 뒤에 붙여 컴파일한다.
// 화면에 실제로 나온 색을 읽는다. 마우스는 가짜(TestMouse)라 사용자의 마우스를 건드리지 않는다. 화면이 10초쯤 어두워졌다 돌아온다.
guard CGPreflightScreenCaptureAccess() else { print("SKIP 화면 기록 권한이 없다"); exit(0) }
let full=screen.frame, folder=shots
func cpu()->Double { var u=rusage(); getrusage(RUSAGE_SELF,&u); return Double(u.ru_utime.tv_sec+u.ru_stime.tv_sec)+Double(u.ru_utime.tv_usec+u.ru_stime.tv_usec)/1e6 }
func wait(_ most: Double,_ done: ()->Bool)->Bool { let end=Date(timeIntervalSinceNow:most); while !done() && Date()<end { pump(0.02) }; return done() }
// 화면 전체를 우리 창까지 담아 찍는다
func shoot(_ name: String="")->NSBitmapImageRep {
    var got: CGImage?, over=false
    Task { @MainActor in if #available(macOS 14.0,*) { got=await host.photo(of:screen,hiding:[]) }; over=true }
    _=wait(5){ over }; guard let got=got else { print("FAIL 화면을 찍지 못함"); exit(1) }
    let rep=NSBitmapImageRep(cgImage:got); if !name.isEmpty { try? rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:folder+"/"+name+".png")) }
    return rep
}
// 화면 좌표(왼아래가 0)의 네모에서 밝기의 평균과 가장 밝은 곳 - 어두운 곳, 붉은 정도의 평균
func look(_ rep: NSBitmapImageRep,_ r: NSRect)->(mean: CGFloat,span: CGFloat,red: CGFloat) {
    let k=CGFloat(rep.pixelsWide)/full.width; var low: CGFloat=9, high: CGFloat = -9, sum: CGFloat=0, red: CGFloat=0, n: CGFloat=0
    for i in 0..<24 { for j in 0..<24 {
        let x=Int((r.minX-full.minX+r.width*CGFloat(i)/23)*k), y=Int((full.maxY-r.minY-r.height*CGFloat(j)/23)*k)
        guard let c=rep.colorAt(x:min(rep.pixelsWide-1,max(0,x)),y:min(rep.pixelsHigh-1,max(0,y)))?.usingColorSpace(.sRGB) else { continue }
        let v=(c.redComponent+c.greenComponent+c.blueComponent)/3; low=min(low,v); high=max(high,v); sum+=v; red+=c.redComponent-(c.greenComponent+c.blueComponent)/2; n+=1
    } }
    return (sum/n,high-low,red/n)
}
// 2pt 바둑무늬: 또렷하면 흑백이 갈리고, 흐리면 고른 회색이 된다
func checker(_ w: Int,_ h: Int)->NSImage {
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:w,pixelsHigh:h,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    for x in 0..<w { for y in 0..<h { let v: UInt8=(x/2+y/2)%2==0 ? 255 : 0; let at=rep.bitmapData!+y*rep.bytesPerRow+x*4; at[0]=v; at[1]=v; at[2]=v; at[3]=255 } }
    let im=NSImage(size:NSSize(width:w,height:h)); im.addRepresentation(rep); return im
}
func num(_ v: CGFloat)->String { String(format:"%.2f",Double(v)) }

// 판서 → 발표 → 집중. 앱과 같은 길로 화면 읽기를 켠다(입력 감시만 없다)
let near=NSPoint(x:full.minX+full.width*0.3,y:full.midY), farAt=NSPoint(x:full.minX+full.width*0.72,y:full.midY)
TestMouse.at=near
host.openBoard(); let b=host.board!; b.ignoresMouseEvents=true
host.boardZoom(1.5,aim:true); check("화면 읽기가 켜진다",wait(4){ host.active && host.view?.picture != nil })
host.quiet=false; host.view?.plain=false; host.scale=1; host.focusDim=0.45; host.focus=true; host.view?.focus=true
// 핀 둘(원 안 · 원 밖)과, 두 핀 위를 가로지르는 굵은 빨간 획
let inner=PinWindow(image:checker(160,160),host:host,centre:near), outer=PinWindow(image:checker(300,200),host:host,centre:farAt)
host.pins=[inner,outer]; for pin in host.pins { pin.orderFrontRegardless() }
var stroke=Mark(kind:.pen,color:NSColor(srgbRed:1,green:0,blue:0,alpha:1),width:40)
stroke.points=(0...40).map{ NSPoint(x:near.x-full.minX-60+CGFloat($0)/40*(farAt.x-near.x+240),y:full.height/2) }
b.marks.append(stroke); b.canvas!.note=""; b.canvas!.needsDisplay=true
let started=CFAbsoluteTimeGetCurrent(); host.updatePointer()
check("켜는 순간 곧바로 어두워진다",host.veil?.isVisible==true && host.veil!.alphaValue==1 && host.view!.words.contains("집중 모드"))
check("핀 · 판서까지 담긴 흐린 배경이 온다",wait(3){ host.view?.blurImage != nil && host.view!.blurWhole },String(format:"%.2f초",CFAbsoluteTimeGetCurrent()-started)); pump(0.4)
func rank(_ w: NSWindow?)->Int { w.flatMap{ order().firstIndex(of:$0.windowNumber) } ?? -1 }
let stack=[b.kit,host.ring,host.veil,outer,b,host.window].map(rank); check("위에서부터 도구 상자 · 원 · 집중 · 핀 · 판서 · 확대",stack==stack.sorted() && stack[0]>=0,"\(stack)")
check("덮개는 누름을 받지 않는다",host.veil!.ignoresMouseEvents && !host.veil!.canBecomeKey)
var rep=shoot("focus-1x")
let pinIn=NSRect(x:near.x-60,y:near.y-60,width:120,height:120), pinOut=NSRect(x:farAt.x-120,y:farAt.y-70,width:240,height:140)
var a=look(rep,pinIn), z=look(rep,pinOut)
check("원 안의 핀은 또렷하고 획은 그 아래에 있다",a.span>0.9 && a.red<0.05 && abs(a.mean-0.5)<0.12,"밝기 \(num(a.mean)) 갈림 \(num(a.span)) 붉기 \(num(a.red))")
check("원 밖의 핀은 흐리고 어둡다",z.span<0.2 && z.mean<0.4 && z.mean>0.12 && z.red<0.05,"밝기 \(num(z.mean)) 갈림 \(num(z.span)) 붉기 \(num(z.red))")
let line=NSRect(x:farAt.x+165,y:farAt.y-6,width:40,height:12), clear=NSRect(x:near.x+95,y:near.y-6,width:40,height:12)
a=look(rep,clear); z=look(rep,line)
check("원 안의 판서는 그대로, 원 밖의 판서는 어둡다",a.red>0.6 && z.red<a.red*0.75 && z.red>0.15,"안 \(num(a.red)) 밖 \(num(z.red))")
b.kit!.setOpen(true); let kit=b.kit!.frame; host.veil!.alphaValue=0; pump(0.1); let bare=shoot(); host.veil!.alphaValue=1; pump(0.1); let kept=look(rep,kit.insetBy(dx:3,dy:10)), was=look(bare,kit.insetBy(dx:3,dy:10))
check("도구 상자는 어두워지지 않는다",abs(kept.mean-was.mean)<0.04,"\(num(was.mean)) → \(num(kept.mean))")
// 되먹임이 없는가: 가만히 두어도 점점 어두워지지 않는다
let dull=look(rep,pinOut).mean; pump(1.2); rep=shoot(); check("시간이 지나도 더 어두워지지 않는다",abs(look(rep,pinOut).mean-dull)<0.03,"\(num(dull)) → \(num(look(rep,pinOut).mean))")
// 마우스를 밖의 핀으로 옮기면 그 핀이 또렷해진다
TestMouse.at=farAt; host.updatePointer(); pump(0.4); rep=shoot(); a=look(rep,pinOut.insetBy(dx:60,dy:20)); z=look(rep,pinIn)
check("원이 옮겨 가면 그 핀이 또렷하고 떠난 핀은 흐리다",a.span>0.9 && z.span<0.25,"\(num(a.span)) / \(num(z.span))")
// 확대: 핀은 제 크기, 원 밖은 보이는 그대로 흐리다
TestMouse.at=near; host.scale=2; host.updatePointer(); pump(0.7); rep=shoot("focus-2x"); a=look(rep,pinIn); z=look(rep,pinOut)
check("확대해도 순서가 같다",a.span>0.9 && z.span<0.2 && z.mean<0.4 && host.view!.blurWhole,"안 \(num(a.span)) 밖 \(num(z.span))")
// 쓰느라 화면을 붙들어도 원은 펜을 따라간다
host.held=near; TestMouse.at=farAt; host.updatePointer(); pump(0.2)
check("붙든 화면에서도 원은 마우스에 있다",abs(host.ring!.frame.midX-farAt.x)<2 && host.view!.pointer.x==near.x-full.minX && host.view!.spot.x==farAt.x-full.minX)
rep=shoot(); check("그 자리가 또렷하다",look(rep,pinOut.insetBy(dx:60,dy:20)).span>0.9); host.held=nil
// 움직이는 동안의 일의 양(핀 · 판서가 있을 때 / 없을 때)
func load(_ name: String,_ seconds: Double=1.2){
    let from=CFAbsoluteTimeGetCurrent(), used=cpu(); let hand=Timer(timeInterval:1.0/120,repeats:true){ _ in let t=CFAbsoluteTimeGetCurrent()-from; TestMouse.at=NSPoint(x:full.midX+CGFloat(sin(t*4))*full.width*0.3,y:full.midY+CGFloat(sin(t*3))*full.height*0.25); host.updatePointer() }
    RunLoop.main.add(hand,forMode:.common); pump(seconds); hand.invalidate(); print("INFO CPU \(name): \(String(format:"%.1f",(cpu()-used)/(CFAbsoluteTimeGetCurrent()-from)*100))%")
}
host.scale=1; host.updatePointer(); load("집중 1배 · 핀과 판서"); host.scale=2; load("집중 2배 · 핀과 판서"); host.scale=1; TestMouse.at=near; host.updatePointer(); pump(0.2)
// 화면을 찍는 동안에는 걷는다
host.snipping=true; host.syncVeil(); check("조각을 낼 때는 덮개를 걷고 읽기도 멈춘다",!host.veil!.isVisible && host.under==nil); host.snipping=false; host.updatePointer()
check("끝나면 돌아온다",host.veil!.isVisible && wait(3){ host.under?.picture != nil })
// 핀과 판서가 없어지면 확대용 화면만으로 흐린다
for pin in host.pins { pin.close() }; host.closeBoard(); host.quiet=false
check("핀 · 판서가 없으면 따로 읽지 않는다",wait(2){ host.updatePointer(); return host.under==nil && host.view?.blurWhole==false && host.view?.blurImage != nil } && host.active)
load("집중 1배 · 아무것도 없음"); host.scale=2; load("집중 2배 · 아무것도 없음"); host.scale=1; TestMouse.at=near; host.updatePointer()
let fresh=PinWindow(image:checker(200,200),host:host,centre:farAt); host.pins=[fresh]; fresh.orderFrontRegardless(); host.updatePointer()
check("집중 중에 붙인 핀도 흐려진다",wait(3){ host.updatePointer(); return host.view!.blurWhole }); pump(0.3); rep=shoot(); z=look(rep,NSRect(x:farAt.x-70,y:farAt.y-70,width:140,height:140)); check("새 핀이 사라지지 않고 흐리게 보인다",z.span<0.2 && z.mean>0.12 && z.mean<0.4,"\(num(z.mean)) \(num(z.span))")
// 다른 모니터로 가면 덮개도 옮겨 가고, 거기 핀도 흐려진다. 떠난 모니터의 핀은 밝게 돌아온다
if let next=NSScreen.screens.first(where:{ $0.frame != full }) {
    let there=NSPoint(x:next.frame.midX,y:next.frame.midY); TestMouse.at=there
    check("다른 모니터로 덮개가 옮겨 간다",wait(4){ host.updatePointer(); return host.veil?.frame==next.frame && host.veil!.alphaValue==1 && host.view?.blurImage != nil }); pump(0.3)
    let left=look(shoot(),NSRect(x:farAt.x-70,y:farAt.y-70,width:140,height:140)); check("떠난 모니터의 핀은 다시 또렷하다",left.span>0.9)
    let guest=PinWindow(image:checker(200,200),host:host,centre:NSPoint(x:there.x+next.frame.width*0.3,y:there.y)); host.pins.append(guest); guest.orderFrontRegardless()
    check("그 모니터의 핀까지 담아 흐린다",wait(4){ host.updatePointer(); return host.view!.blurWhole && host.under?.display==host.displayID }); check("그 모니터에서도 덮개가 핀 위다",rank(host.veil)<rank(guest) && rank(host.ring)<rank(host.veil))
    guest.close(); host.pins=[fresh]; TestMouse.at=near; check("돌아오면 덮개도 돌아온다",wait(4){ host.updatePointer(); return host.veil?.frame==full && host.view?.blurWhole==true }); pump(0.3)
} else { print("INFO 모니터가 한 대라 옮겨 가기는 건너뜀") }
// 끄면 모두 걷힌다
host.focus=false; host.view?.focus=false; host.view?.blurImage=nil; host.updatePointer(); pump(0.2); rep=shoot(); z=look(rep,NSRect(x:farAt.x-70,y:farAt.y-70,width:140,height:140))
check("끄면 핀이 다시 또렷하다",!host.veil!.isVisible && host.under==nil && z.span>0.9)
host.focus=true; host.updatePointer(); host.stopAction(); pump(0.2); check("발표를 끝내면 덮개도 사라진다",host.veil==nil && host.under==nil && !NSApp.windows.contains{ $0 is VeilWindow && $0.isVisible })
print("DONE \(bad) 실패"); exit(bad==0 ? 0 : 1)
