import AppKit
import ScreenCaptureKit
import CoreMedia
import CoreImage
import Carbon.HIToolbox
import Vision
import AVFoundation

// 창을 화면에서 확실히 내린다. orderOut 만으로는 남는 경우가 있었다(디스플레이 구성이
// 바뀐 뒤 등 — 녹화가 끝났는데 카메라 창만 남는 증상). close() 까지 불러 쐐기를 박는다.
// 우리 창은 모두 isReleasedWhenClosed=false 라 객체는 살아 있다(여기서 한 번 더 확인한다).
extension NSWindow {
    func vanish() {
        // 사라지는 효과가 도는 동안 닫으면 창이 화면에 그대로 남는다(2026-12-25 실측: 효과를 켜 둔 이름표는 12번에 12번, 끄면 0번).
        animationBehavior = .none
        orderOut(nil)
        if isReleasedWhenClosed { isReleasedWhenClosed=false }
        close()
    }
}

// MARK: 단축키
// 사이드바가 "focus=ctrl+alt+F;snip=ctrl+alt+S;…" 꼴로 보낸다. 맥과 윈도우는 운영체제가
// 미리 가져간 조합이 서로 달라, 사이드바가 이 컴퓨터용 한 벌만 골라 보낸다. 받은 글은
// UserDefaults 에 남긴다. 앱만 따로 켰을 때도 지난번에 정한 조합이 그대로 들어야 한다.
struct Combo: Equatable {
    var mods: UInt32          // controlKey|optionKey|shiftKey|cmdKey
    var code: UInt32          // kVK_ANSI_…
    var label: String         // "⌃⌥F"
    var key: String = ""      // "F"
    // 사이드바의 hotNorm 과 한 글자도 다르지 않아야 한다(ctrl+alt+shift+cmd 순서, 글자는 대문자).
    var text: String {
        var parts: [String]=[]
        if mods & UInt32(controlKey) != 0 { parts.append("ctrl") }
        if mods & UInt32(optionKey) != 0 { parts.append("alt") }
        if mods & UInt32(shiftKey) != 0 { parts.append("shift") }
        if mods & UInt32(cmdKey) != 0 { parts.append("cmd") }
        return (parts+[key]).joined(separator:"+")
    }
    // 이벤트 탭이 보는 값. 다른 수정 키가 함께 눌린 것은 다른 조합이므로 정확히 견준다.
    var flags: CGEventFlags {
        var mask=CGEventFlags()
        if mods & UInt32(controlKey) != 0 { mask.insert(.maskControl) }
        if mods & UInt32(optionKey) != 0 { mask.insert(.maskAlternate) }
        if mods & UInt32(shiftKey) != 0 { mask.insert(.maskShift) }
        if mods & UInt32(cmdKey) != 0 { mask.insert(.maskCommand) }
        return mask
    }
    func matches(_ event: CGEvent) -> Bool {
        let care: CGEventFlags=[.maskControl,.maskAlternate,.maskShift,.maskCommand]
        return event.flags.intersection(care)==flags
            && UInt32(event.getIntegerValueField(.keyboardEventKeycode))==code
    }
}
enum Keys {
    static let order=["present","focus","snip","clip","clear","unlock"]
    // 판서(v0.48.0)는 여기 따로 둔다. 확장은 text() 를 자기가 아는 조합과 글자 그대로 견주므로, 거기에 새 이름이 섞이면
    // 옛 확장이 ‘단축키가 적용되지 않았다’ 고 거듭 알린다. 상태에는 boardKey 로 따로 싣는다.
    static let extra=["board"], spare=["ctrl+alt+shift+W","ctrl+alt+Q"]
    // 판서를 켜 둔 동안에만 듣는 짧은 글쇠(사용자 요청, 2026-12-26). 앞의 것부터 등록해 보고 되는 하나만 쓴다.
    // macOS 15 의 일부 판은 ⌥ 만 쓰는 단축키를 받지 않는다(-9868). 그때는 ⌃A 로 비킨다.
    static let swap=["alt+A","ctrl+A"]
    // 같은 때만 듣는 ‘모두 지우고 새로 쓰기’(사용자 요청, 2026-12-26). A 에 바로 붙은 S 는 빗눌리면 쓴 것이 지워지므로 한 칸 건너 D 다.
    static let fresh=["alt+D","ctrl+E"]
    static let fallback=["board":"ctrl+alt+W","present":"ctrl+alt+P","focus":"ctrl+alt+F","snip":"ctrl+alt+S",
                         "clip":"ctrl+alt+V","clear":"ctrl+alt+D","unlock":"ctrl+alt+T"]
    // 글자와 숫자만 받는다. F1~F12 는 밝기·미션 컨트롤·VoiceOver 가 이미 쓰고 있다.
    static let codes: [String:Int]=["A":kVK_ANSI_A,"B":kVK_ANSI_B,"C":kVK_ANSI_C,"D":kVK_ANSI_D,"E":kVK_ANSI_E,"F":kVK_ANSI_F,"G":kVK_ANSI_G,"H":kVK_ANSI_H,"I":kVK_ANSI_I,"J":kVK_ANSI_J,"K":kVK_ANSI_K,"L":kVK_ANSI_L,"M":kVK_ANSI_M,"N":kVK_ANSI_N,"O":kVK_ANSI_O,"P":kVK_ANSI_P,"Q":kVK_ANSI_Q,"R":kVK_ANSI_R,"S":kVK_ANSI_S,"T":kVK_ANSI_T,"U":kVK_ANSI_U,"V":kVK_ANSI_V,"W":kVK_ANSI_W,"X":kVK_ANSI_X,"Y":kVK_ANSI_Y,"Z":kVK_ANSI_Z, "0":kVK_ANSI_0,"1":kVK_ANSI_1,"2":kVK_ANSI_2,"3":kVK_ANSI_3,"4":kVK_ANSI_4,"5":kVK_ANSI_5,"6":kVK_ANSI_6,"7":kVK_ANSI_7,"8":kVK_ANSI_8,"9":kVK_ANSI_9,]
    static func parse(_ text: String) -> Combo? {
        var mods: UInt32=0, main=""
        for piece in text.split(separator:"+") {
            let part=piece.trimmingCharacters(in:.whitespaces).lowercased()
            if part.isEmpty { continue }
            switch part {
            case "ctrl","control": mods |= UInt32(controlKey)
            case "alt","option","opt": mods |= UInt32(optionKey)
            case "shift": mods |= UInt32(shiftKey)
            case "cmd","meta","win": mods |= UInt32(cmdKey)
            default:
                if !main.isEmpty { return nil }
                main=part.uppercased()
            }
        }
        guard let code=codes[main] else { return nil }
        var signs=""
        if mods & UInt32(controlKey) != 0 { signs += "⌃" }
        if mods & UInt32(optionKey) != 0 { signs += "⌥" }
        if mods & UInt32(shiftKey) != 0 { signs += "⇧" }
        if mods & UInt32(cmdKey) != 0 { signs += "⌘" }
        return Combo(mods:mods,code:UInt32(code),label:signs+main,key:main)
    }
    // 앱이 지금 실제로 듣고 있는 조합. 사이드바가 이것을 보고 어긋나면 다시 보낸다.
    static func text(_ set: [String:Combo]) -> String {
        order.map{ $0+"="+(set[$0]?.text ?? "") }.joined(separator:";")
    }
    // 못 읽은 것은 기본 조합으로 되돌린다. 단축키가 하나도 없는 상태로 남지 않게 한다.
    static func read(_ text: String) -> [String:Combo] {
        var given: [String:String]=[:]
        for entry in text.split(separator:";") {
            let pair=entry.split(separator:"=",maxSplits:1)
            if pair.count==2 { given[pair[0].trimmingCharacters(in:.whitespaces)]=String(pair[1]) }
        }
        var out: [String:Combo]=[:]
        for name in order+extra { out[name]=parse(given[name] ?? "") ?? parse(fallback[name]!)! }
        // 사용자가 같은 조합을 다른 기능에 주었으면 그쪽이 먼저다. 판서는 비어 있는 다음 조합으로 비킨다.
        for next in spare where order.contains(where:{ out[$0]!.text==out["board"]!.text }) { out["board"]=parse(next)! }
        return out
    }
}

// Every frame comes from ScreenCaptureKit. No screenshots are saved or sent.
// 확대 화면. 화면 전체 그림 한 장(프레임)을 그대로 들고 있고, 보이는 곳은 그래픽 장치가 골라(contentsRect) 키운다.
// 예전에는 보이는 만큼만 잘라 둔 조각을 그렸다. 마우스를 옮기면 새 조각이 오기 전 한 프레임 동안 움직인 쪽 가장자리가 비어
// 원래 크기의 화면이 비쳤고, 옮기는 내내 깜박였다(사용자 보고, 2026-12-25). 전체를 들고 있으면 빌 자리가 없다.
final class LiveView: NSView {
    var scale: CGFloat = 1
    // pointer: 화면이 따라가는 점(쓰는 동안에는 붙들어 둔다). spot: 마우스가 실제로 있는 점 — 집중 모드의 원은 늘 여기다.
    var pointer = CGPoint.zero, spot = CGPoint.zero
    // The overlay is placed on screen before capture starts so ScreenCaptureKit can list and exclude it.
    // Nothing is drawn until the stream is live, otherwise the arrow would flash in the corner.
    var ready = false { didSet { refresh() } }
    var focus = false
    // 집중 모드의 흐린 배경(VeilWindow 가 그린다). whole 이면 핀 · 판서 · 확대까지 보이는 그대로 찍은 것이고, 아니면 원래 크기의 화면이다.
    var blurImage: CGImage?, blurWhole = false
    // 발표 중 화면 왼쪽 아래 안내에 쓴다. 사용자가 바꾼 조합을 그대로 보여 준다.
    var focusLabel="⌃⌥F"
    // 마우스가 떠난 모니터. 확대한 화면은 계속 보여 주고 안내 글은 그리지 않는다.
    var parked = false
    // 판서만 켠 채 확대한 화면. 발표를 켠 것이 아니므로 안내 글을 그리지 않는다.
    var plain = false
    // 지금 프레임. 화면에 걸린 그림을 캡처가 되가져가 덮어쓰지 않게, 바로 앞의 것까지 붙들고 있는다.
    private var shot: CMSampleBuffer?, last: CMSampleBuffer?
    var picture: CVImageBuffer? { shot?.imageBuffer }
    // 아래에서 위로: 확대한 그림 · 안내 글(집중 모드에서는 덮개 위에 뜬다)
    private let glass=CALayer(), hud=HudView(frame:.zero)
    override init(frame: NSRect) {
        super.init(frame:frame); wantsLayer=true
        let scene=NSView(frame:bounds); scene.autoresizingMask=[.width,.height]; scene.layer=CALayer(); scene.wantsLayer=true
        glass.still(); glass.isHidden=true; glass.contentsGravity = .resize; scene.layer?.addSublayer(glass)
        addSubview(scene); hud.isHidden=true; addSubview(hud)
    }
    required init?(coder: NSCoder) { nil }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    func show(_ frame: CMSampleBuffer){ last=shot; shot=frame; refresh() }
    // 원본에서 지금 보이는 네모. 커서 밑의 그림은 늘 커서 밑에 있다.
    var crop: NSRect { NSRect(x:pointer.x*(1-1/scale),y:pointer.y*(1-1/scale),width:bounds.width/scale,height:bounds.height/scale) }
    func refresh(){
        guard bounds.width>0, bounds.height>0 else { return }
        let sharp=ready && shot != nil && scale>1
        glass.veil(!sharp)
        if sharp, let picture=picture, let surface=CVPixelBufferGetIOSurface(picture)?.takeUnretainedValue() {
            glass.fill(surface); glass.lay(bounds,crop,of:bounds.size)
        } else { glass.fill(nil); last=nil }
        hud.say(ready && !parked && !plain && !focus ? words : nil)
    }
    var words: String {
        let state=String(format:"%.1f×",Double(scale))+(focus ? " · 집중 모드" : "")
        let keys=(scale > 1 || focus) ? "Esc 원래대로" : "Esc 발표 종료"
        // 원 크기는 집중 모드의 밝은 원만 휠로 바뀐다. 발표 모드에서 ⌃⌥⇧휠은 확대라 안내가 틀렸다(사용자 보고).
        let wheel=focus ? "⌃⌥휠 확대 · ⌃⌥⇧휠 원 크기" : "⌃⌥휠 확대"
        return " \(state)   \(wheel) · \(focusLabel) 집중 모드 · \(keys) "
    }
}
// 그림 레이어 다루기. 같은 값은 다시 넣지 않는다 — 넣을 때마다 화면을 새로 합성한다.
extension CALayer {
    func still() { actions=["contents","contentsRect","bounds","position","hidden","opacity","path"].reduce(into:[:]){ $0[$1]=NSNull() } }
    func veil(_ off: Bool) { if isHidden != off { isHidden=off } }
    func fill(_ picture: AnyObject?) { if (contents as AnyObject?) !== picture { contents=picture } }
    func place(_ box: NSRect) { if frame != box { frame=box } }
    // 크기가 size 인 그림에서 source 자리를 box 에 깐다. 레이어의 좌표도 화면처럼 왼쪽 아래에서 시작한다.
    func lay(_ box: NSRect,_ source: NSRect, of size: NSSize) {
        place(box)
        let part=CGRect(x:source.minX/size.width,y:source.minY/size.height,width:source.width/size.width,height:source.height/size.height)
        if contentsRect != part { contentsRect=part }
    }
}
// 발표 화면 왼쪽 아래의 안내 글. 글이 바뀔 때만 다시 그린다.
final class HudView: NSView {
    private var text=NSAttributedString()
    override var isOpaque: Bool { false }
    func say(_ words: String?){
        if isHidden != (words==nil) { isHidden=words==nil }
        guard let words=words, text.string != words else { return }
        text=NSAttributedString(string:words,attributes:[.font:NSFont.boldSystemFont(ofSize:15),.foregroundColor:NSColor.white,.backgroundColor:NSColor.black.withAlphaComponent(0.78)])
        let size=text.size(); frame=NSRect(x:24,y:24,width:ceil(size.width),height:ceil(size.height)); needsDisplay=true
    }
    override func draw(_ dirtyRect: NSRect) { text.draw(at:.zero) }
}
// MARK: 포인터 원
// 발표 모드의 포인터 원과 집중 모드의 원 테두리. 예전에는 발표 화면(LiveView) 안에 그려서, 그보다 위에 두는
// 핀 위로 가면 원이 핀 뒤로 숨었다(사용자 보고, 2026-12-24). 핀보다 높은 레벨의 작은 창으로 떼어 늘 맨 위에 보인다.
// 움직일 때 창만 옮긴다. 화면 전체를 다시 그리지 않으므로 훨씬 가볍다.
final class RingView: NSView {
    struct Look: Equatable { var focus=false; var radius: CGFloat=44; var color=NSColor.white }
    var look=Look() { didSet { if look != oldValue { needsDisplay=true } } }
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect: NSRect) {
        func circle(_ r: CGFloat) -> NSBezierPath {
            NSBezierPath(ovalIn:NSRect(x:bounds.midX-r,y:bounds.midY-r,width:r*2,height:r*2))
        }
        let r=look.radius, shade=NSColor(calibratedRed:0.06,green:0.20,blue:0.16,alpha:0.55)
        // The system cursor stays visible; drawing a second arrow is what looked doubled.
        // 집중 모드의 원은 속을 칠하지 않는다. 안쪽이 또렷해야 하기 때문이다.
        let ring=circle(r)
        if !look.focus { look.color.withAlphaComponent(0.20).setFill(); ring.fill() }
        look.color.withAlphaComponent(look.focus ? 0.85 : 0.95).setStroke(); ring.lineWidth = look.focus ? 3 : 6; ring.stroke()
        // 밝은 핀 위에서도 원이 묻히지 않도록 바깥에 얇은 진한 선을 두른다.
        let edge=circle(r+(look.focus ? 2 : 3)); shade.setStroke(); edge.lineWidth = look.focus ? 1 : 2; edge.stroke()
    }
}
final class RingWindow: NSPanel {
    let face=RingView(frame:.zero)
    init() {
        super.init(contentRect:NSRect(x:0,y:0,width:100,height:100),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isOpaque=false; backgroundColor = .clear; hasShadow=false; ignoresMouseEvents=true
        // sharingType 은 건드리지 않는다 — 원도 화면 녹화에 담겨야 한다. 확대 화면에 겹치는 일은 SCContentFilter 가 막는다.
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
        hidesOnDeactivate=false; isReleasedWhenClosed=false; animationBehavior = .none
        level=Pin.ringLevel
        contentView=face
    }
    override var canBecomeKey: Bool { false }
    // 화면 가장자리에서도 커서를 그대로 따라간다. AppKit 이 안쪽으로 밀어 넣지 못하게 한다.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    func follow(_ point: NSPoint, look: RingView.Look) {
        let side=ceil((look.radius+8)*2)
        let corner=NSPoint(x:point.x-side/2,y:point.y-side/2)
        if frame.width != side { setFrame(NSRect(origin:corner,size:NSSize(width:side,height:side)),display:false) }
        else if frame.origin != corner { setFrameOrigin(corner) }
        face.look=look
        if !isVisible { orderFrontRegardless() }
    }
}
// MARK: 집중 모드의 덮개
// 원 밖을 흐리고 어둡게 덮는다. 핀 · 판서보다 위의 창이라 그것들도 함께 가려진다(사용자 결정, 2026-12-26: 위에서부터 집중 > 화면 조각 > 판서).
// 원 안은 뚫려 있어 아래의 진짜 화면이 그대로 보인다. 마우스를 따라 구멍만 옮긴다 — 구멍 둘레의 네 띠와, 원이 뚫린 네모 하나.
final class VeilView: NSView {
    private let bands=(0..<5).map{ _ in CALayer() }, darks=(0..<5).map{ _ in CALayer() }, hole=CAShapeLayer(), hud=HudView(frame:.zero)
    private var cutFor=(radius:CGFloat(0),dots:CGFloat(0))
    override init(frame: NSRect) {
        super.init(frame:frame); wantsLayer=true
        let scene=NSView(frame:bounds); scene.autoresizingMask=[.width,.height]; scene.layer=CALayer(); scene.wantsLayer=true
        for (band,dark) in zip(bands,darks) {
            band.still(); dark.still(); band.contentsGravity = .resize; dark.backgroundColor=CGColor(gray:0,alpha:1); band.addSublayer(dark); scene.layer?.addSublayer(band)
        }
        hole.still(); hole.fillRule = .evenOdd; bands[4].mask=hole
        addSubview(scene); hud.isHidden=true; addSubview(hud)
    }
    required init?(coder: NSCoder) { nil }
    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    // source 는 그림에서 지금 보이는 자리(화면과 같은 단위). 그림이 아직 없으면 어둡게만 덮는다.
    func show(at point: NSPoint, radius: CGFloat, dim: CGFloat, picture: CGImage?, source: NSRect, words: String) {
        let size=bounds.size; guard size.width>0, size.height>0 else { return }
        // 화면 점에 맞춰 둔다. 어긋나면 띠와 띠 사이에 실금이 비친다.
        let dots=window?.backingScaleFactor ?? 2
        func snap(_ v: CGFloat) -> CGFloat { (v*dots).rounded()/dots }
        let r=snap(radius), box=NSRect(x:snap(point.x-radius),y:snap(point.y-radius),width:r*2,height:r*2)
        let left=min(size.width,max(0,box.minX)), right=min(size.width,max(0,box.maxX)), low=min(size.height,max(0,box.minY)), high=min(size.height,max(0,box.maxY))
        let areas=[NSRect(x:0,y:high,width:size.width,height:size.height-high),NSRect(x:0,y:0,width:size.width,height:low),
                   NSRect(x:0,y:low,width:left,height:high-low),NSRect(x:right,y:low,width:size.width-right,height:high-low),box]
        let grow=source.width/size.width, dark=Float(min(0.9,max(0,dim)))
        for (i,area) in areas.enumerated() {
            let band=bands[i]; band.veil(area.width<=0 || area.height<=0); if band.isHidden { continue }
            band.fill(picture)
            band.lay(area,NSRect(x:source.minX+area.minX*grow,y:source.minY+area.minY*grow,width:area.width*grow,height:area.height*grow),of:size)
            darks[i].place(NSRect(origin:.zero,size:area.size)); if darks[i].opacity != dark { darks[i].opacity=dark }
        }
        if cutFor != (r,dots) {
            cutFor=(r,dots); let whole=NSRect(x:0,y:0,width:r*2,height:r*2), path=CGMutablePath(); path.addRect(whole); path.addEllipse(in:whole)
            hole.contentsScale=dots; hole.place(whole); hole.path=path
        }
        hud.say(words)
    }
}
final class VeilWindow: NSPanel {
    let face=VeilView(frame:.zero)
    init() {
        super.init(contentRect:NSRect(x:0,y:0,width:100,height:100),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isOpaque=false; backgroundColor = .clear; hasShadow=false; ignoresMouseEvents=true
        // sharingType 은 건드리지 않는다 — 집중 모드도 화면 녹화에 담겨야 한다(사용자 보고).
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
        hidesOnDeactivate=false; isReleasedWhenClosed=false; animationBehavior = .none
        level=Pin.veilLevel
        contentView=face
    }
    override var canBecomeKey: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    // clear: 화면 읽기를 준비하는 동안 보이지 않게만 띄워 둔다(원 창과 같은 까닭).
    func cover(_ area: NSRect, clear: Bool=false) {
        if frame != area { setFrame(area,display:false) }
        let wanted: CGFloat=clear ? 0 : 1; if alphaValue != wanted { alphaValue=wanted }
        if !isVisible { orderFrontRegardless() }
    }
    func lift(){ if isVisible { orderOut(nil) } }
}
// 집중 모드의 덮개 아래에 보이는 그대로의 화면(핀 · 판서 · 확대한 그림까지). 확대용 화면은 되먹임을 막으려고 우리 창을 모두 빼고
// 읽는다. 그것을 흐리면 원 밖의 핀과 판서가 통째로 사라지므로, 덮개 아래에 그런 것이 있을 때만 이것을 따로 켠다. 흐릴 그림이라 반으로 줄여 읽는다.
final class UnderFeed: NSObject, SCStreamOutput, SCStreamDelegate {
    static let shrink: CGFloat=2
    let display: CGDirectDisplayID, hidden: Set<CGWindowID>
    private(set) var picture: CVImageBuffer?
    private(set) var lost=false
    private var stream: SCStream?, onFrame: (()->Void)?
    private init(_ display: CGDirectDisplayID,_ hidden: Set<CGWindowID>) { self.display=display; self.hidden=hidden }
    // hidden: 덮개와 그 위의 것들. must 가 목록에 오르기 전에 켜면 덮개를 다시 찍어 끝없이 어두워진다 — 오를 때까지 묻고, 끝내 없으면 켜지 않는다.
    @MainActor static func open(on screen: NSScreen, display: CGDirectDisplayID, hidden: Set<CGWindowID>, must: Set<CGWindowID>, queue: DispatchQueue,
                                onFrame: @escaping ()->Void) async -> UnderFeed? {
        for _ in 0..<20 {
            guard let content=try? await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:false),
                  let target=content.displays.first(where:{$0.displayID==display}) else { return nil }
            let skip=content.windows.filter{ hidden.contains($0.windowID) }
            guard must.isSubset(of:Set(skip.map{ $0.windowID })) else { try? await Task.sleep(nanoseconds:50_000_000); continue }
            let made=UnderFeed(display,hidden), config=SCStreamConfiguration(); made.onFrame=onFrame
            config.width=max(2,Int(screen.frame.width*screen.backingScaleFactor/shrink)); config.height=max(2,Int(screen.frame.height*screen.backingScaleFactor/shrink))
            config.minimumFrameInterval=CMTime(value:1,timescale:30); config.queueDepth=4; config.pixelFormat=kCVPixelFormatType_32BGRA; config.showsCursor=false; config.capturesAudio=false
            let live=SCStream(filter:SCContentFilter(display:target,excludingWindows:skip),configuration:config,delegate:made); made.stream=live
            do { try live.addStreamOutput(made,type:.screen,sampleHandlerQueue:queue); try await live.startCapture() } catch { return nil }
            return made
        }
        return nil
    }
    func stop(){ onFrame=nil; picture=nil; if let live=stream { stream=nil; Task{ try? await live.stopCapture() } } }
    func stream(_ stream:SCStream,didOutputSampleBuffer sampleBuffer:CMSampleBuffer,of type:SCStreamOutputType){
        guard type == .screen, let image=sampleBuffer.imageBuffer else { return }
        DispatchQueue.main.async{ [weak self] in guard let self=self, self.stream != nil else { return }; self.picture=image; self.onFrame?() }
    }
    func stream(_ stream:SCStream,didStopWithError error:Error){ DispatchQueue.main.async{ [weak self] in self?.lost=true } }
}
// MARK: 녹화 표시기
// 녹화 중임을 알리는 작은 창. sharingType = .none 이라 **화면 녹화·화면 공유에 담기지 않는다**
// (암호 관리자들이 창을 가릴 때 쓰는 것과 같은 방법). 끌어서 옮길 수 있고, 둔 자리를 기억한다.
final class BadgeSkin: NSView {
    override func draw(_ dirty: NSRect) {
        let box=NSBezierPath(roundedRect:bounds,xRadius:bounds.height/2,yRadius:bounds.height/2)
        NSColor(calibratedRed:0.06,green:0.16,blue:0.13,alpha:0.94).setFill();box.fill()
        NSColor(calibratedWhite:1,alpha:0.16).setStroke();box.lineWidth=1;box.stroke()
    }
}
final class BadgePanel: NSPanel {
    private let dot=NSView(frame:NSRect(x:0,y:0,width:11,height:11))
    private let clock=NSTextField(labelWithString:"00:00")
    private let note=NSTextField(labelWithString:"녹화 중")
    private let pause=NSButton(), stop=NSButton(), cancel=NSButton()
    var onButton:((String)->Void)?
    private var blink: Timer?
    static let spotKey="badgeSpot"
    init() {
        super.init(contentRect:NSRect(x:0,y:0,width:268,height:46),
                   styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isFloatingPanel=true
        level = .statusBar
        sharingType = .none                       // 화면 녹화에 잡히지 않게 한다
        backgroundColor = .clear
        isOpaque=false
        hasShadow=true
        isMovableByWindowBackground=true        // 배경을 끌어 옮긴다
        hidesOnDeactivate=false
        isReleasedWhenClosed=false
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
        let skin=BadgeSkin(frame:NSRect(x:0,y:0,width:268,height:46))
        skin.wantsLayer=true
        contentView=skin
        dot.wantsLayer=true
        dot.layer?.backgroundColor=NSColor(calibratedRed:1,green:0.35,blue:0.29,alpha:1).cgColor
        dot.layer?.cornerRadius=5.5
        dot.frame=NSRect(x:14,y:17.5,width:11,height:11)
        skin.addSubview(dot)
        clock.font=NSFont.monospacedDigitSystemFont(ofSize:15,weight:.bold)
        clock.textColor = .white
        clock.frame=NSRect(x:32,y:14,width:62,height:19)
        skin.addSubview(clock)
        note.font=NSFont.systemFont(ofSize:10)
        note.textColor=NSColor(calibratedWhite:1,alpha:0.62)
        note.frame=NSRect(x:32,y:2,width:100,height:13)
        skin.addSubview(note)
        for (index,(button,title,which)) in [(pause,"❙❙","pause"),(stop,"■","stop"),(cancel,"✕","cancel")].enumerated() {
            button.title=title
            button.isBordered=false
            button.font=NSFont.systemFont(ofSize:13,weight:.bold)
            button.contentTintColor = which=="stop" ? NSColor(calibratedRed:1,green:0.45,blue:0.38,alpha:1) : .white
            button.setButtonType(.momentaryChange)
            button.frame=NSRect(x:134+CGFloat(index)*44,y:9,width:40,height:28)
            button.target=self
            button.action=#selector(tap(_:))
            button.identifier=NSUserInterfaceItemIdentifier(which)
            button.toolTip=["pause":"일시 정지 · 다시 녹화","stop":"멈추고 저장","cancel":"녹화 버리기"][which]
            skin.addSubview(button)
        }
        blink=Timer.scheduledTimer(withTimeInterval:0.7,repeats:true){ [weak self] _ in
            guard let self=self else { return }
            self.dot.alphaValue = self.dot.alphaValue > 0.5 ? 0.25 : 1
        }
        if let blink=blink { RunLoop.main.add(blink,forMode:.common) }
    }
    @objc private func tap(_ sender: NSButton) { onButton?(sender.identifier?.rawValue ?? "") }
    func update(time: String, paused: Bool, camera: Bool) {
        clock.stringValue=time
        note.stringValue = (paused ? "잠시 멈춤" : "녹화 중") + (camera ? " · 카메라" : "")
        pause.title = paused ? "▶" : "❙❙"
        dot.layer?.backgroundColor = (paused ? NSColor(calibratedRed:0.96,green:0.65,blue:0.14,alpha:1)
                                             : NSColor(calibratedRed:1,green:0.35,blue:0.29,alpha:1)).cgColor
        if paused { dot.alphaValue=1 }
    }
    // 지난번에 둔 자리에 띄운다. 처음이면 오른쪽 아래.
    func place(on wanted: NSScreen?=nil) {
        guard let screen=wanted ?? screenInUse() else { return }
        let saved=UserDefaults.standard.string(forKey:BadgePanel.spotKey) ?? ""
        let parts=saved.split(separator:",").compactMap{Double($0)}
        var origin=NSPoint(x:screen.visibleFrame.maxX-frame.width-28,y:screen.visibleFrame.minY+28)
        // 지난번 자리는 '지금 쓰는 그 화면 안' 일 때만 쓴다(다른 모니터를 녹화하면 그쪽에 띄운다).
        if parts.count==2 {
            let wanted=NSPoint(x:parts[0],y:parts[1])
            if screen.visibleFrame.contains(NSPoint(x:wanted.x+20,y:wanted.y+20)) { origin=wanted }
        }
        setFrameOrigin(origin)
    }
    func remember() { UserDefaults.standard.set("\(frame.origin.x),\(frame.origin.y)",forKey:BadgePanel.spotKey) }
    override func mouseUp(with event: NSEvent) { super.mouseUp(with:event); remember() }
    func dismiss() { blink?.invalidate(); blink=nil; vanish() }
    override var canBecomeKey: Bool { false }
}

// 지금 쓰고 있는 모니터. 표시기와 카메라 창을 여기에 띄운다(예전에는 늘 '주 모니터' 였다).
func screenInUse() -> NSScreen? {
    NSScreen.screens.first(where:{ $0.frame.contains(NSEvent.mouseLocation) }) ?? NSScreen.main
}
// 확장이 알려 준 '지금 녹화 중인 화면' 을 NSScreen 으로 바꾼다.
// 받는 글: "<크롬이 부르는 이름>|<가로>x<세로>(픽셀)" 예) "screen:3:0|2560x1440"
// ① 이름 안의 숫자가 디스플레이 번호와 맞으면 그 화면.
// ② 아니면 픽셀 크기가 같은 화면. 같은 크기가 여럿이면(똑같은 모니터 두 대 같은 경우)
//    그중 마우스가 있는 쪽을 고른다 — 방금 고르기 창에서 누른 그 화면일 가능성이 높다.
// ③ 아무것도 못 고르면 nil. 그때는 마우스가 있는 화면에 띄운다.
func screenForCapture(_ text: String) -> NSScreen? {
    guard !text.isEmpty else { return nil }
    let parts=text.split(separator:"|",maxSplits:1,omittingEmptySubsequences:false)
    let name=String(parts.first ?? "")
    for piece in name.split(separator:":") {
        guard let number=UInt32(piece), number > 0 else { continue }
        if let found=NSScreen.screens.first(where:{
            ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == number
        }) { return found }
    }
    guard parts.count>1 else { return nil }
    let size=parts[1].split(separator:"x").compactMap{ Double($0) }
    guard size.count==2, size[0]>0 else { return nil }
    let fitting=NSScreen.screens.filter{
        let wide=$0.frame.width*$0.backingScaleFactor, tall=$0.frame.height*$0.backingScaleFactor
        return abs(wide-size[0])<4 && abs(tall-size[1])<4
    }
    if fitting.count == 1 { return fitting[0] }
    let here=NSEvent.mouseLocation
    return fitting.first(where:{ $0.frame.contains(here) }) ?? fitting.first
}

// MARK: 녹화 중 동그란 카메라 창
// 표시기와 반대로 이 창은 화면 녹화에 **담겨야** 한다(sharingType 을 건드리지 않는다).
// 테두리만 있는 동그란 창이라 제목 표시줄이 없다 — 브라우저 창으로는 만들 수 없어 앱이 그린다.
final class CameraPanel: NSPanel {
    static let spotKey="cameraSpot"
    private let session=AVCaptureSession()
    private var preview: AVCaptureVideoPreviewLayer?
    private let side: CGFloat
    init(side: CGFloat) {
        self.side=side
        super.init(contentRect:NSRect(x:0,y:0,width:side,height:side),
                   styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isFloatingPanel=true
        level = .statusBar
        backgroundColor = .clear
        isOpaque=false
        hasShadow=true
        isMovableByWindowBackground=true
        hidesOnDeactivate=false
        isReleasedWhenClosed=false
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
        let box=NSView(frame:NSRect(x:0,y:0,width:side,height:side))
        box.wantsLayer=true
        box.layer?.backgroundColor=NSColor.black.cgColor
        box.layer?.cornerRadius=side/2
        box.layer?.masksToBounds=true
        box.layer?.borderWidth=4
        box.layer?.borderColor=NSColor(calibratedRed:0.87,green:0.95,blue:0.61,alpha:1).cgColor
        contentView=box
    }
    override var canBecomeKey: Bool { false }
    // 이름이 맞는 카메라를 고른다(사이드바에서 고른 그 카메라). 없으면 기본 카메라.
    private static func device(_ name: String) -> AVCaptureDevice? {
        var types:[AVCaptureDevice.DeviceType]=[.builtInWideAngleCamera]
        // 바깥 카메라(USB 웹캠)는 macOS 14 부터 이 이름으로 찾는다. 그 아래에서는 기본 카메라로 간다.
        if #available(macOS 14.0,*) { types.append(.external) }
        let all=AVCaptureDevice.DiscoverySession(deviceTypes:types,mediaType:.video,position:.unspecified).devices
        let wanted=name.trimmingCharacters(in:.whitespaces)
        if !wanted.isEmpty, let found=all.first(where:{ $0.localizedName==wanted || wanted.contains($0.localizedName) }) { return found }
        return all.first ?? AVCaptureDevice.default(for:.video)
    }
    // 권한이 아직 없으면 물어만 보고 이번 녹화에는 띄우지 않는다. 그래야 확장이 '앱이 못 띄웠다'
    // 로 보고 영상 안에 동그라미를 합쳐 넣는다 — 둘 다 뜨는 일이 없다.
    func begin(name: String) -> Bool {
        switch AVCaptureDevice.authorizationStatus(for:.video) {
        case .authorized: break
        case .notDetermined:
            AVCaptureDevice.requestAccess(for:.video){ _ in }
            return false
        default: return false
        }
        guard let device=CameraPanel.device(name), let input=try? AVCaptureDeviceInput(device:device) else { return false }
        session.beginConfiguration()
        session.sessionPreset = .high
        guard session.canAddInput(input) else { session.commitConfiguration(); return false }
        session.addInput(input)
        session.commitConfiguration()
        let layer=AVCaptureVideoPreviewLayer(session:session)
        layer.videoGravity = .resizeAspectFill
        layer.frame=NSRect(x:0,y:0,width:side,height:side)
        // 내 모습은 거울이 익숙하다. 좌우를 뒤집어 보여 준다.
        if let link=layer.connection, link.isVideoMirroringSupported {
            link.automaticallyAdjustsVideoMirroring=false
            link.isVideoMirrored=true
        }
        contentView?.layer?.insertSublayer(layer,at:0)
        preview=layer
        DispatchQueue.global(qos:.userInitiated).async { [weak self] in self?.session.startRunning() }
        return true
    }
    func place(on wanted: NSScreen?=nil) {
        guard let screen=wanted ?? screenInUse() else { return }
        let saved=UserDefaults.standard.string(forKey:CameraPanel.spotKey) ?? ""
        let parts=saved.split(separator:",").compactMap{Double($0)}
        var origin=NSPoint(x:screen.visibleFrame.maxX-side-28,y:screen.visibleFrame.minY+28)
        // 지난번 자리는 '지금 쓰는 그 화면 안' 일 때만 쓴다. 다른 모니터를 녹화하면 그 화면에 띄운다.
        if parts.count==2 {
            let wanted=NSPoint(x:parts[0],y:parts[1])
            if screen.visibleFrame.contains(NSPoint(x:wanted.x+20,y:wanted.y+20)) { origin=wanted }
        }
        setFrameOrigin(origin)
    }
    override func mouseUp(with event: NSEvent) {
        super.mouseUp(with:event)
        UserDefaults.standard.set("\(frame.origin.x),\(frame.origin.y)",forKey:CameraPanel.spotKey)
    }
    func dismiss() {
        if session.isRunning { session.stopRunning() }
        for input in session.inputs { session.removeInput(input) }
        preview?.removeFromSuperlayer(); preview=nil
        vanish()
    }
}

// 마우스가 떠난 모니터의 화면을 받는 곳. 배율과 보던 자리는 뷰에 고정되어 있어 새 그림만 넘긴다.
final class ParkedFeed: NSObject, SCStreamOutput {
    weak var view: LiveView?
    init(view: LiveView) { self.view=view }
    func stream(_ stream:SCStream,didOutputSampleBuffer sampleBuffer:CMSampleBuffer,of type:SCStreamOutputType){
        guard type == .screen,sampleBuffer.imageBuffer != nil else{return}
        DispatchQueue.main.async{[weak self] in self?.view?.show(sampleBuffer)}
    }
}
struct ParkedStage { let window: NSPanel; let view: LiveView; let stream: SCStream?; let feed: ParkedFeed?; let screen: NSScreen; let scale: CGFloat; let held: NSPoint? }
final class Presenter: NSObject, NSApplicationDelegate, SCStreamOutput, SCStreamDelegate {
    var status: NSStatusItem!
    var window: NSPanel?
    var view: LiveView?
    var ring: RingWindow?
    // 발표 화면을 맨 앞으로 올린 때. 마우스가 움직일 때마다 올리면 창 서버를 쉬지 않고 부르게 된다.
    var raisedAt: CFAbsoluteTime=0
    var stream: SCStream?
    var tap: CFMachPort?
    var tapSource: CFRunLoopSource?
    var timer: Timer?
    var scale: CGFloat=1
    var focus=false
    var blurLevel: CGFloat=10
    var focusRadius: CGFloat=170
    var focusDim: CGFloat=0.45
    var ringSize: CGFloat=44
    var ringHex="#dff39c"
    var active=false
    var starting=false
    // 판서만 켠 채 확대하려고 조용히 켠 확대 화면. 포인터 원 · 안내 글 · 입력 감시가 없고 ‘발표 중’ 으로 치지 않는다.
    // 판서를 끝내면 함께 꺼진다. 펜만 내려놓으면 확대는 남고, 상자의 단추나 ⌃⌥ + 휠로 되돌린다.
    var quiet=false
    var zoomedAt: CFAbsoluteTime=0
    var asked=false               // 화면 기록 권한을 물은 뒤에는 휠을 굴릴 때마다 설정을 또 열지 않는다
    var softening=false
    var veil: VeilWindow?                                   // 집중 모드의 덮개. 지금 모니터에만 하나
    var under: UnderFeed?, underBusy=false, underAt: CFAbsoluteTime=0
    var cursorHidden=false
    var displayID: CGDirectDisplayID=0
    var screen: NSScreen?
    // 모니터를 옮기는 중인지. 옮기는 데 잠깐 걸리므로 그 사이 또 옮기라고 하면 안 된다.
    var moving=false
    // 모니터별 확대(윈도우와 같다). 확대한 채 마우스가 떠난 모니터는 여기서 배율과 보던 자리를 그대로 들고 있다.
    var parked:[CGDirectDisplayID:ParkedStage]=[:]
    var movedAt: CFAbsoluteTime=0
    var generation=0
    let context=CIContext()
    let frameQueue=DispatchQueue(label:"sheriff.frames",qos:.userInteractive)
    // 크게 흐린 배경은 매 프레임 다시 만들 이유가 없다. 10fps 로도 눈에 띄지 않는다.
    var lastBlur: CFAbsoluteTime = 0
    // 너무 잦아 흐리지 않고 넘긴 화면이 있다. 화면이 거기서 멈추면 새 프레임이 오지 않으므로 다음 틱에 마저 흐린다.
    var blurOld = false
    var hotKeys: [EventHotKeyRef] = []
    // 사이드바에서 정한 단축키. 처음에는 기본 조합.
    var combos: [String:Combo] = Keys.read("")
    var hotKeyHandler=false
    var swapRef: EventHotKeyRef?, swapKey: Combo?      // 판서를 켜 둔 동안의 짧은 글쇠. 꺼져 있으면 둘 다 비어 있다
    var freshRef: EventHotKeyRef?, freshKey: Combo?    // 같은 때의 ‘모두 지우고 새로 쓰기’
    var notice: NSPanel?
    var badge: BadgePanel?
    var camera: CameraPanel?
    // 확장이 알려 준 '지금 녹화 중인 화면'. 표시기와 카메라 창을 그 모니터에 띄운다.
    var recordDisplay=""
    // 확장에서 1초마다 소식이 온다. 한동안 조용하면 녹화 창이 사라진 것이다 — 스스로 거둔다.
    var badgeWatch: Timer?
    // 클릭 통과 핀 위에서 휠로 투명도를 바꾸기 위한 이벤트 가로채기(통과 핀이 있을 때만 건다).
    var wheelTap: CFMachPort?
    var outRef: EventHotKeyRef?, outWait: Timer?, outAt=0.0      // 펜을 내려놓은 채 확대해 둔 동안의 Esc
    var wheelSource: CFRunLoopSource?
    var pins:[PinWindow]=[]
    // 화면 판서. 끝낼 때 쓴 것을 되돌리기 꼴로 들고 있다가 다시 켜면 넘겨준다.
    var board: BoardWindow?
    // 다있쌤판서통합앱(화면 끝의 필통). 판서가 없어도 떠 있다. browser 는 이 막대를 보고 있는 크롬 쪽 도우미
    var box: BoardBox?, browser: pid_t=0
    // 판서를 끝냈거나 다른 모니터로 옮기면서 그 화면에 두고 온 것
    var boardLeft:[BoardStay]=[]
    // 확대한 채 판서하는 동안 화면을 붙들어 두는 자리
    var held: NSPoint?
    // 펜을 내려놓으며 마우스를 붙든 자리로 옮긴 직후(settleMouse). 옮기기 전의 자리와 옮긴 때
    var leftAt: NSPoint?, easedAt: CFAbsoluteTime=0
    var snip: SnipOverlay?
    // 화면을 찍는 동안(덮개가 뜨기 전). 이때 단축키를 한 번 더 누르면 덮개가 두 벌 떠서 하나가 화면에 남는다.
    var snipping=false
    // 모니터가 여러 대면 화면마다 한 장씩 덮는다. 어느 화면에서든 끌어 고를 수 있어야 한다.
    var snipMore:[SnipOverlay]=[]
    var snipPick: SnipPick?
    // 고른 조각을 핀으로 띄울지(기본), ‘캡처이미지’ 폴더에 저장하고 복사할지.
    var snipSave=false
    // v0.46.3 확장이 ‘고른 그림을 편집기로’ 열려고 건넨 표. 끝나면(저장 · 그만둠) 상태 파일에 표와 파일 이름을 남긴다 —
    // 확장은 그 표가 나타날 때까지 상태를 물어 보고, 이름으로 그림을 받아 간다(shot-read).
    var snipTicket=""
    var lastSnip:(ticket:String,file:String)=("","")
    // 조각을 내는 동안 확대·집중 모드를 잠시 끄고, 끝나면 이 값으로 되돌린다.
    var snipRestore:(CGFloat,Bool)?
    func applicationDidFinishLaunching(_ notification: Notification) {
        keepHostRegistered()
        status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        if let symbol=NSImage(systemSymbolName:"plus.magnifyingglass",accessibilityDescription:"다있쌤 발표 도우미") {
            symbol.isTemplate=true;status.button?.image=symbol;status.button?.title=""
        } else { status.button?.title="다있쌤 ↗" }
        status.button?.toolTip="다있쌤 · 발표 도우미"
        let menu=NSMenu()
        for (title,selector) in [("발표 시작",#selector(startAction)),("발표 종료 · 커서 복원",#selector(stopAction)),("집중 모드 켜기 · 끄기",#selector(toggleFocus)),("사용 방법",#selector(help)),("오류 신고…",#selector(reportBug)),("앱 종료",#selector(quit))] {
            let item=NSMenuItem(title:title,action:selector,keyEquivalent:"");item.target=self;menu.addItem(item)
        }
        let blurMenu=NSMenu()
        for (title,level) in [("약하게",5),("보통",10),("강하게",20)] {
            let item=NSMenuItem(title:title,action:#selector(setBlur(_:)),keyEquivalent:"");item.target=self;item.tag=level;blurMenu.addItem(item)
        }
        let blurItem=NSMenuItem(title:"흐림 강도",action:nil,keyEquivalent:"");blurItem.submenu=blurMenu;menu.insertItem(blurItem,at:3)
        let helperMenu=NSMenu()
        for (title,selector) in [("등록",#selector(registerHost)),("등록 해제",#selector(unregisterHost))] {
            let item=NSMenuItem(title:title,action:selector,keyEquivalent:"");item.target=self;helperMenu.addItem(item)
        }
        let helperItem=NSMenuItem(title:"클립보드 도우미",action:nil,keyEquivalent:"");helperItem.submenu=helperMenu;menu.insertItem(helperItem,at:4)
        let pinMenu=NSMenu()
        for (title,selector) in [("화면 조각 잘라 붙이기",#selector(snipAction)),("화면 조각 저장하기 · 복사",#selector(snipSaveAction)),("클립보드 붙이기",#selector(pinClipboard)),("녹화 카메라 창 미리 보기",#selector(previewCamera)),("클릭 통과 켜기 · 끄기",#selector(throughPins)),("클릭 통과 모두 해제",#selector(unlockPins)),("핀 모두 닫기",#selector(clearPinsAction))] {
            let item=NSMenuItem(title:title,action:selector,keyEquivalent:"");item.target=self;pinMenu.addItem(item)
        }
        let pinItem=NSMenuItem(title:"화면 조각 핀",action:nil,keyEquivalent:"");pinItem.submenu=pinMenu;menu.insertItem(pinItem,at:3)
        let boardItem=NSMenuItem(title:"화면에 판서하기 켜기 · 끄기",action:#selector(boardAction),keyEquivalent:"");boardItem.target=self;menu.insertItem(boardItem,at:3)
        let boxItem=NSMenuItem(title:"다있쌤판서통합앱 띄우기 · 닫기",action:#selector(boxAction),keyEquivalent:"");boxItem.target=self;menu.insertItem(boxItem,at:3)
        status.menu=menu
        DistributedNotificationCenter.default().addObserver(self,selector:#selector(remoteCommand(_:)),
            name:Notification.Name("app.browsersheriff.presenter.command"),object:nil)
        DistributedNotificationCenter.default().addObserver(self,selector:#selector(recorderCommand(_:)),
            name:Notification.Name("app.browsersheriff.presenter.recorder"),object:nil)
        DistributedNotificationCenter.default().addObserver(self,selector:#selector(browserHere(_:)),
            name:Notification.Name("app.browsersheriff.suite.here"),object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(displayChanged),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(stopAction),name:NSWorkspace.willSleepNotification,object:nil)
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(stopAction),name:NSWorkspace.sessionDidResignActiveNotification,object:nil)
        combos=Keys.read(UserDefaults.standard.string(forKey:"hotkeys") ?? "")
        installHotKeys()
        publishState()
        // 실행할 때마다 안내를 모달로 띄우면, 그 창이 떠 있는 동안 사이드바에서 보낸 명령이
        // 하나도 전달되지 않는다(모달이 주 실행 루프를 잡는다). 사이드바가 앱을 대신 켜는
        // 경로에서 특히 나쁘다. 처음 한 번만 띄우고 다음부터는 메뉴 막대에 잠깐 표시만 한다.
        let seen="seenHelp"
        if UserDefaults.standard.bool(forKey:seen) {
            status.button?.title=" 준비됨"
            DispatchQueue.main.asyncAfter(deadline:.now()+3){[weak self] in
                guard let self=self, !self.active else {return}
                self.status.button?.title=self.status.button?.image==nil ? "다있쌤 ↗" : ""
            }
        } else {
            UserDefaults.standard.set(true,forKey:seen)
            help()
        }
    }
    func application(_ application:NSApplication,open urls:[URL]) { if urls.contains(where:{$0.scheme=="browsersheriff" && $0.host=="presenter"}) { startAction() } }
    // 안내 화면과 사이드바가 같은 글을 보여야 한다. 지금 등록된 조합에서 만들어 쓴다.
    func keyLines() -> String {
        let titles=[("snip","영역을 끌어 잘라 화면에 붙이기"),("clip","클립보드의 그림·글을 붙이기"),
                    ("clear","핀 모두 닫기"),("unlock","클릭 통과 모두 해제"),("board","화면에 판서하기 켜기 · 끄기")]
        return titles.map{ (combos[$0.0]?.label ?? "?")+": "+$0.1 }.joined(separator:"\n")
    }
    // 오류 신고(v0.44.0): 기본 브라우저로 신고 페이지를 연다. 앱은 아무것도 보내지 않는다 — 주소에는 프로그램 ID ·
    // 버전 · 어디서 눌렀는지만 싣고, 내용은 사람이 그 페이지에서 직접 적어 보낸다. 비밀 키는 필요 없다.
    @objc func reportBug(){
        var parts=URLComponents(string:"https://script.google.com/macros/s/AKfycbxsRD7vRlEP9oKlvlDDPww8cYaDadTTIp1KrqYWSVU5qE5_gUh3bNUskBhHDlXH6FskvA/exec")!
        let build=Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? ""
        parts.queryItems=[URLQueryItem(name:"app",value:"daissam-toolkit"),URLQueryItem(name:"v",value:build),URLQueryItem(name:"where",value:"맥 발표 도우미 · 메뉴 막대")]
        if let url=parts.url { NSWorkspace.shared.open(url) }
    }
    @objc func help(){
        let a=NSAlert();let build=Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "?"
        a.messageText="다있쌤 · 발표 도우미 v"+build+"   만든이 다있쌤 로디"
        a.informativeText="메뉴 막대 오른쪽의 돋보기 아이콘을 누르고 ‘발표 시작’을 고르세요.\n\(combos["present"]?.label ?? "⌃⌥P"): 발표 시작 · 종료(앱이 켜져 있으면 늘 듣습니다)\n\nControl + Option + 마우스 휠: 1~4배 실시간 확대\nControl + Option + Shift + 휠: 집중 모드 원 크기\nEsc: 확대와 집중 모드를 한 번에 해제\n집중 모드(\(combos["focus"]?.label ?? "⌃⌥F")): 메뉴에서도 켜고 끕니다. 포인터 둘레만 선명하고 바깥은 흐려집니다.\n발표 종료: 큰 포인터와 화면 기록 종료\n\n[화면 조각 핀]\n메뉴 ‘화면 조각 핀’ 또는 단축키로 씁니다.\n\(keyLines())\n핀 위에서 휠 크기, Command + 휠 투명도, 오른쪽 클릭 메뉴, Esc 닫기.\n✎ 그리기(d): 펜 p · 선 l · 화살표 a · 원 o · 사각형 r · 모자이크 m · 글자 t · 클릭 표시 c · 지우개 e · 고르기 v · 되돌리기 z\n핀은 확대·집중 모드에 잡히지 않고 늘 또렷하게 위에 남습니다. 포인터 원은 핀 위에도 보입니다.\n\n[화면에 판서하기]\n화면에 바로 씁니다. 도구 상자는 오른쪽 끝의 노란 연필에 마우스를 올리면 나오고, 압정을 누르면 고정됩니다.\n펜 p · 형광펜 h · 밑줄 u · 별표 s · 사라지는 펜 f · 바탕 b · 색 1~6 · 번호 클릭 n · 다시 하기 y, 나머지는 핀과 같습니다.\n화면을 넘기거나 프로그램을 바꿀 때는 상자 맨 위의 ‘마우스’(스페이스바) 또는 ‘지우고 마우스’를 누르고, 다시 쓸 때는 화면 끝의 연필을 누릅니다. 켜 둔 동안에는 \(Keys.parse(Keys.swap[0])!.label) 를 누를 때마다 쓰기와 마우스를 오가고, \(Keys.parse(Keys.fresh[0])!.label) 는 모두 지우고 새로 씁니다. 켜기는 \(combos["board"]?.label ?? "⌃⌥W") 이고, 쓰는 중의 Esc 는 판서를 끝냅니다.\n확대하며 쓰기: 상자의 − 1.0× + 또는 Control + Option + 휠. 발표를 켜지 않아도 됩니다. 쓰기 시작하면 화면이 그 자리에 멈추고, 마우스로 바꿔도 보던 곳이 그대로 있습니다.\n\n아이콘이 보이지 않으면 메뉴 막대가 가득 찬 것입니다. Command 키를 누른 채 메뉴 막대 아이콘을 끌어 자리를 옮기거나 다른 앱 아이콘을 줄여 주세요.\n\n모니터가 여러 대면 마우스가 있는 화면에서 시작하고, 마우스를 다른 화면으로 옮기면 그쪽으로 따라갑니다(화면마다 따로 잡아야 해서 잠깐 끊깁니다). 화면 기록과 손쉬운 사용 권한이 필요합니다. 권한은 시스템 설정에서 직접 허용해 주세요. 화면은 저장하거나 전송하지 않습니다."
        a.addButton(withTitle:"확인");a.runModal()
    }
    @objc func startAction(){
        if active && quiet { promote() } else if !active && !starting { Task { await start() } }
    }
    func trusted() -> Bool {
        guard !AXIsProcessTrusted() else { return true }
        let opts=[kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String:true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(opts)
        tell("손쉬운 사용 권한을 허용해 주세요")
        openSettings("Privacy_Accessibility")
        return false
    }
    // 판서로 확대해 둔 채 발표를 켰다. 확대 화면은 이미 돌고 있으니 입력 감시와 안내 글만 더한다.
    func promote(){
        guard trusted() else { return }
        guard installTap() else { tell("발표를 시작하지 못했습니다 · 손쉬운 사용 권한을 확인해 주세요"); return }
        quiet=false; view?.plain=false; view?.refresh(); publishState(); updatePointer()
    }
    @MainActor func start() async {
        starting=true;generation+=1;let token=generation
        defer{starting=false}
        // 여기서 모달 경고를 띄우면 그 창이 사이드바 명령을 전부 삼킨다. 알리기만 하고
        // 허용해야 할 자리를 바로 열어 준다.
        guard CGPreflightScreenCaptureAccess() else {
            CGRequestScreenCaptureAccess()
            tell("화면 기록 권한을 허용해 주세요")
            openSettings("Privacy_ScreenCapture")
            return
        }
        guard trusted() else { return }
        do {
            guard let selected=NSScreen.screens.first(where:{$0.frame.contains(NSEvent.mouseLocation)}) ?? NSScreen.main else {
                throw NSError(domain:"화면을 찾을 수 없습니다.",code:1)
            }
            try await attach(to:selected,token:token)
            guard token==generation else{return}
            guard installTap() else {throw NSError(domain:"입력 감시를 시작하지 못했습니다. 손쉬운 사용 권한을 확인하세요.",code:3)}
            active=true;view?.ready=true;window?.orderFrontRegardless();publishState()
            startPointerTimer()
            status.button?.title=" 1.0×";updatePointer()
        }catch{stopAction();tell("발표를 시작하지 못했습니다 · 권한과 디스플레이를 확인해 주세요")}
    }
    // 한 모니터에 오버레이를 띄우고 그 화면을 잡는다. 모니터마다 따로 잡아야 하므로
    // 다른 모니터로 옮길 때도 이 과정을 그대로 다시 한다.
    @MainActor func attach(to selected: NSScreen, token: Int) async throws {
            guard let number=selected.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else {throw NSError(domain:"화면을 찾을 수 없습니다.",code:1)}
            screen=selected;displayID=number.uint32Value
            let panel=NSPanel(contentRect:selected.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            panel.level = .screenSaver;panel.isOpaque=false;panel.backgroundColor = .clear;panel.hasShadow=false;panel.ignoresMouseEvents=true
            // sharingType 은 건드리지 않는다(기본값 = 화면 녹화에 담긴다). 예전에는 .none 이라
            // 확대·집중 모드가 **녹화 영상에 하나도 남지 않았다**(사용자 보고). 자기 화면을
            // 되먹임하지 않는 일은 아래 SCContentFilter 가 이 앱을 빼는 것으로 이미 한다.
            panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary];panel.hidesOnDeactivate=false
            let canvas=LiveView(frame:NSRect(origin:.zero,size:selected.frame.size))
            canvas.plain=quiet
            panel.contentView=canvas
            // 모니터를 옮길 때는 지금 배율·집중 상태를 그대로 이어 간다.
            canvas.scale=scale; canvas.focus=focus
            let old=window
            window=panel;view=canvas
            old?.vanish()
            // An accessory app with no on-screen window may be missing from the shareable list, which would
            // leave the exclusion empty and let the overlay capture itself. Show the panel first, then query.
            panel.orderFrontRegardless()
            // 원 창도 목록을 묻기 전에 띄워 둔다(보이지 않게). 앱 단위로 못 뺄 때는 창 목록으로 빼기 때문이다.
            if ring==nil { ring=RingWindow() }
            if ring?.isVisible != true { ring?.alphaValue=0; ring?.orderFrontRegardless() }
            if veil==nil { veil=VeilWindow() }
            veil?.cover(selected.frame,clear:true)
            var content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
            // 방금 띄운 창은 목록에 한 박자 늦게 오른다. 우리 앱이 없는 목록으로 시작하면 확대 화면이 자기를 다시 찍어 끝없이 되먹인다.
            // 오를 때까지 다시 묻고(최대 1초), 끝내 없으면 시작하지 않는다.
            for _ in 0..<20 where !content.applications.contains(where:{$0.processID==ProcessInfo.processInfo.processIdentifier}) {
                try await Task.sleep(nanoseconds:50_000_000)
                guard token==generation else{return}
                content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
            }
            guard token==generation else{return}
            guard let display=content.displays.first(where:{$0.displayID==displayID}) else {throw NSError(domain:"디스플레이에 접근할 수 없습니다.",code:2)}
            let own=content.applications.filter{$0.processID==ProcessInfo.processInfo.processIdentifier}
            // 이 앱의 창(오버레이·핀·카메라)은 '확대용 캡처' 에서만 뺀다. 그래야 확대 화면이
            // 스스로를 되먹이지 않고(v0.5.2 증상), 그러면서도 사용자의 화면 녹화에는 담긴다.
            // 앱 단위로 빼는 것이 첫 자물쇠, 창 목록으로 빼는 것이 두 번째다(목록이 비는 경우).
            let mine=content.windows.filter{$0.owningApplication?.processID==ProcessInfo.processInfo.processIdentifier}
            guard !own.isEmpty || !mine.isEmpty else {throw NSError(domain:"확대 화면을 준비하지 못했습니다.",code:4)}
            let filter=own.isEmpty ? SCContentFilter(display:display,excludingWindows:mine)
                                   : SCContentFilter(display:display,excludingApplications:own,exceptingWindows:[])
            let config=SCStreamConfiguration()
            config.width=Int(selected.frame.width*selected.backingScaleFactor)
            config.height=Int(selected.frame.height*selected.backingScaleFactor)
            config.minimumFrameInterval=CMTime(value:1,timescale:30);config.queueDepth=5;config.pixelFormat=kCVPixelFormatType_32BGRA;config.showsCursor=false;config.capturesAudio=false
            let capture=SCStream(filter:filter,configuration:config,delegate:self)
            try capture.addStreamOutput(self,type:.screen,sampleHandlerQueue:frameQueue)
            // 앞 모니터에서 돌던 캡처는 새 것이 뜬 뒤에 끊는다. 먼저 끊으면 화면이 한 번 깜빡인다.
            let previous=stream
            stream=capture
            try await capture.startCapture()
            if let previous=previous { try? await previous.stopCapture() }
            guard token==generation else{try? await capture.stopCapture();return}
            canvas.ready=true;panel.orderFrontRegardless()
    }
    func startPointerTimer(){
        // 발표는 마우스가 움직일 때마다 입력 감시가 부른다. 판서만 켰을 때는 이 시계뿐이라 더 자주 돌아야 부드럽게 따라온다.
        let newTimer=Timer(timeInterval:quiet ? 1.0/60 : 1.0/30,target:self,selector:#selector(updatePointer),userInfo:nil,repeats:true)
        RunLoop.main.add(newTimer,forMode:.common);timer=newTimer
    }
    func installTap()->Bool{
        let events:[CGEventType]=[.scrollWheel,.keyDown,.mouseMoved,.leftMouseDragged,.rightMouseDragged]
        let mask=events.reduce(CGEventMask(0)){$0 | (CGEventMask(1)<<$1.rawValue)}
        let callback:CGEventTapCallBack={_,type,event,info in
            guard let info=info else{return Unmanaged.passUnretained(event)}
            let app=Unmanaged<Presenter>.fromOpaque(info).takeUnretainedValue()
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {if let tap=app.tap{CGEvent.tapEnable(tap:tap,enable:true)};return Unmanaged.passUnretained(event)}
            // 조각 내기 화면이 떠 있는 동안에는 아무 것도 가로채지 않는다. 멈춘 그림이라 배율을
            // 바꿀 이유가 없고, Esc 는 그 화면이 직접 받아 취소해야 한다.
            if app.snip != nil || app.snipping { return Unmanaged.passUnretained(event) }
            // 핀 단축키는 RegisterEventHotKey 가 늘 받는다. 여기서 또 잡으면 두 번 실행된다.
            if type == .scrollWheel && event.flags.contains([.maskControl,.maskAlternate]) {
                let raw=event.getIntegerValueField(.scrollWheelEventDeltaAxis1)
                if raw != 0 {
                    if event.flags.contains(.maskShift) && app.focus {
                        app.focusRadius=max(70,min(460,app.focusRadius+(raw>0 ? 12 : -12)))
                    } else if let board=app.board, board.writing, board.stage==app.screen?.frame {
                        app.boardZoom(app.scale+(raw>0 ? 0.1 : -0.1))
                    } else {
                        app.scale=max(1,min(4,app.scale+(raw>0 ? 0.1 : -0.1)))
                    }
                    app.updatePointer()
                }
                return nil
            }
            if type == .keyDown, let combo=app.combos["focus"], combo.matches(event) {
                DispatchQueue.main.async { app.toggleFocus() }
                return nil
            }
            if type == .keyDown && event.getIntegerValueField(.keyboardEventKeycode)==53 {
                // 핀을 고른 상태의 Esc 는 그 핀 하나만 닫는다. 여기서 삼켜 버리면 핀마다 닫을 길이 없다.
                if NSApp.keyWindow is PinWindow { return Unmanaged.passUnretained(event) }
                // 한 번에 한 걸음: 판서 → 확대 · 집중 → 발표. 꾹 누른 Esc 의 되풀이 신호로 끝까지 꺼지지 않게 한다.
                if event.getIntegerValueField(.keyboardEventAutorepeat) != 0 { return nil }
                if app.board?.writing == true { DispatchQueue.main.async { app.closeBoard() }; return nil }
                if app.scale>1 || app.focus || !app.parked.isEmpty {
                    app.clearZooms()
                } else {
                    // The menu bar sits under the overlay, so Esc is the only way out while presenting.
                    DispatchQueue.main.async { app.stopAction() }
                }
                return nil
            }
            app.updatePointer();return Unmanaged.passUnretained(event)
        }
        tap=CGEvent.tapCreate(tap:.cgSessionEventTap,place:.headInsertEventTap,options:.defaultTap,eventsOfInterest:mask,callback:callback,userInfo:Unmanaged.passUnretained(self).toOpaque())
        guard let tap=tap else{return false}
        tapSource=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,tap,0)
        CFRunLoopAddSource(CFRunLoopGetMain(),tapSource,.commonModes);CGEvent.tapEnable(tap:tap,enable:true);return true
    }
    @objc func updatePointer(){
        // 조각을 내는 동안에는 오버레이를 숨겨 둔다. 여기서 막지 않으면 다음 틱에 도로 올라온다.
        guard active,snip==nil,!snipping,let screen=screen,let view=view else{return}
        var point=NSEvent.mouseLocation
        // 방금 마우스를 붙든 자리로 옮겼으면(settleMouse) 그것이 읽힐 때까지 붙들어 둔다. 먼저 놓으면 한 장면 동안 화면이 튄다.
        if let old=leftAt, point==old, CFAbsoluteTimeGetCurrent()-easedAt<0.2, let to=held { point=to }
        else {
            leftAt=nil
            // 확대한 채 쓰기 시작하면(grip) 화면을 붙들어 둔다. 펜을 따라 화면이 흐르면 글씨를 쓸 수 없다.
            // 펜을 내려놓은 뒤에도 마우스가 다른 모니터에 있는 동안은 보던 곳을 그대로 둔다.
            if scale<=1 || board?.stage != screen.frame || (board?.writing != true && Presenter.on(screen.frame,point)) { held=nil }
        }
        if quiet {
            syncOut()
            // 원래 크기로 돌아온 채 잠시 지나면 화면 읽기를 끈다.
            if scale<=1, CFAbsoluteTimeGetCurrent()-zoomedAt>2 { stopAction(); return }
        } else {
            // 원은 화면을 다시 그리지 않고 창만 옮긴다. 다른 모니터로 옮겨 가는 동안에도 커서를 놓치지 않는다.
            if ring==nil { ring=RingWindow() }
            if ring?.alphaValue != 1 { ring?.alphaValue=1 }
            ring?.follow(point,look:RingView.Look(focus:focus,radius:focus ? focusRadius : ringSize,color:Presenter.color(ringHex)))
        }
        // 모니터가 여러 대면 커서를 따라 그 화면으로 옮겨 간다. 화면마다 따로 잡아야 해서
        // 잠깐 끊기므로, 경계에서 왔다 갔다 할 때 계속 다시 잡지 않도록 사이를 둔다.
        if !screen.frame.contains(point){
            if !quiet, followMouse(point){return}      // 판서만 켰을 때는 판서하는 모니터를 떠나지 않는다
            // 커서를 화면 맨 위로 끝까지 밀면 NSEvent 가 frame.maxY 와 똑같은 값을 준다.
            // NSRect.contains 는 maxY 를 바깥으로 보므로, 예전에는 이것을 ‘다른 모니터로
            // 나갔다’로 읽어 오버레이를 내려 버렸다(맨 위 한 줄에서만 확대가 사라지고,
            // 커서를 내리면 되살아나던 까닭). 옮겨 갈 화면이 없으면 내리지 말고 테두리
            // 안으로 당겨 그대로 그린다. 모니터 사이의 빈틈도 같은 방법으로 지나간다.
            point=NSPoint(x:min(max(point.x,screen.frame.minX),screen.frame.maxX-1),
                          y:min(max(point.y,screen.frame.minY),screen.frame.maxY-1))
        }
        let now=CFAbsoluteTimeGetCurrent()
        if now-raisedAt>0.25 || window?.isVisible != true { window?.orderFrontRegardless(); raisedAt=now }
        let at=held ?? point, here=CGPoint(x:at.x-screen.frame.minX,y:at.y-screen.frame.minY), label=combos["focus"]?.label ?? "⌃⌥F"
        view.pointer=here;view.spot=CGPoint(x:point.x-screen.frame.minX,y:point.y-screen.frame.minY);view.scale=scale;view.focus=focus;view.focusLabel=label
        view.refresh()                          // 바뀐 것만 고친다
        syncBoard(); syncVeil()
        if focus, blurOld || view.blurImage==nil || view.blurWhole != layered { soften() }
        // 메뉴 막대 글씨는 바뀔 때만 건드린다. 같은 글이라도 넣을 때마다 메뉴 막대를 다시 그린다.
        let title=focus ? String(format:" %.1f× ◉",Double(scale)) : String(format:" %.1f×",Double(scale))
        if status.button?.title != title { status.button?.title=title }
    }
    // 집중 모드의 덮개를 지금 자리에 맞춘다. 집중 모드가 아니거나 화면을 찍는 동안에는 걷는다.
    func syncVeil(){
        guard active, focus, snip==nil, !snipping, let view=view, view.ready, let screen=screen else {
            if moving { veil?.alphaValue=0 } else { veil?.lift() }          // 옮겨 가는 동안에는 화면 읽기가 이 창을 알아보게 남겨 둔다
            syncUnder(); return
        }
        if veil==nil { veil=VeilWindow() }
        veil?.cover(screen.frame)
        veil?.face.show(at:view.spot,radius:focusRadius,dim:focusDim,picture:view.blurImage,source:view.blurWhole ? view.bounds : view.crop,words:view.words)
        syncUnder()
    }
    // 덮개 아래에 핀이나 판서가 있는가. 그러면 그것까지 담긴 화면을 흐려야 하고, 없으면 확대용 화면으로 넉넉하다.
    var layered: Bool { guard let area=screen?.frame else { return false }; return board?.stage==area || pins.contains{ $0.isVisible && $0.frame.intersects(area) } }
    func syncUnder(){
        guard let screen=screen, let veil=veil, veil.isVisible, veil.alphaValue>0, layered else {
            if let old=under { under=nil; old.stop() }
            return
        }
        let now=CFAbsoluteTimeGetCurrent()
        guard !underBusy, now-underAt>0.1 else { return }
        underAt=now
        func number(_ window: NSWindow) -> CGWindowID { CGWindowID(max(0,window.windowNumber)) }
        // 덮개 위의 우리 창(원 · 도구 상자 · 쪽지)은 빼고 읽는다. 새로 생긴 것이 있으면 다시 연다.
        let hidden=Set(NSApp.windows.filter{ $0.level.rawValue>=Pin.veilLevel.rawValue && $0.windowNumber>0 }.map(number)), display=displayID
        if let old=under, !old.lost, old.display==display, hidden.isSubset(of:old.hidden) { return }
        underBusy=true
        Task { @MainActor in
            defer { underBusy=false }
            let made=await UnderFeed.open(on:screen,display:display,hidden:hidden,must:Set([veil,ring].compactMap{ $0 }.map(number)),queue:frameQueue){ self.soften() }
            guard veil.isVisible, displayID==display else { made?.stop(); return }
            under?.stop(); under=made
            if made==nil {      // 못 열면 어둡게만 덮는다(핀이 빠진 그림으로 덮으면 핀이 사라진 것처럼 보인다). 잠시 뒤에 다시 해 본다
                underAt=CFAbsoluteTimeGetCurrent()+1; if view?.blurWhole==false { view?.blurImage=nil }; syncVeil()
            }
        }
    }
    // 커서가 있는 모니터로 발표를 옮긴다. 옮길 것이 있으면 true.
    func followMouse(_ point: NSPoint) -> Bool {
        guard !moving, !starting, active else { return false }
        guard CFAbsoluteTimeGetCurrent()-movedAt > 0.6 else { return true }   // 경계에서 떨리는 것 막기
        guard let next=NSScreen.screens.first(where:{$0.frame.contains(point)}),
              let number=next.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
              number.uint32Value != displayID else { return false }
        movedAt=CFAbsoluteTimeGetCurrent()
        generation+=1; let token=generation
        parkCurrent()
        if let back=parked.removeValue(forKey:number.uint32Value) {
            resume(back,display:number.uint32Value); updatePointer(); return true
        }
        scale=1          // 처음 가는 모니터는 원래 크기에서 시작한다
        moving=true
        Task { @MainActor in
            defer { moving=false; movedAt=CFAbsoluteTimeGetCurrent() }
            do { try await attach(to:next,token:token) }
            catch { tell("그 화면으로 옮기지 못했습니다"); return }
            guard token==generation else { return }
            updatePointer()
        }
        return true
    }
    // 확대한 모니터에서 마우스가 떠날 때: 창과 캡처를 그대로 두고 배율과 보던 자리를 고정한다. 1배면 둘 것이 없다(attach 가 치운다).
    func parkCurrent(){
        guard scale>1.001,let window=window,let view=view,let screen=screen else{return}
        view.parked=true;view.focus=false;view.blurImage=nil;view.scale=scale;view.refresh()
        var feed: ParkedFeed?=nil
        if let live=stream {
            let made=ParkedFeed(view:view)
            try? live.removeStreamOutput(self,type:.screen)
            try? live.addStreamOutput(made,type:.screen,sampleHandlerQueue:frameQueue)
            feed=made
        }
        parked[displayID]=ParkedStage(window:window,view:view,stream:stream,feed:feed,screen:screen,scale:scale,held:held)
        self.window=nil;self.view=nil;self.stream=nil
    }
    // 확대해 둔 모니터로 마우스가 돌아왔을 때. 이미 돌고 있으므로 곧바로 이어진다.
    func resume(_ stage: ParkedStage, display: CGDirectDisplayID){
        window?.vanish()
        if let old=stream { Task{try? await old.stopCapture()} }
        window=stage.window;view=stage.view;stream=stage.stream;screen=stage.screen;displayID=display;scale=stage.scale;held=stage.held
        stage.view.parked=false;stage.view.focus=focus;stage.view.refresh()
        if let live=stage.stream,let feed=stage.feed {
            try? live.removeStreamOutput(feed,type:.screen)
            try? live.addStreamOutput(self,type:.screen,sampleHandlerQueue:frameQueue)
        }
        stage.window.orderFrontRegardless()
    }
    func clearParked(){
        for stage in parked.values { stage.window.vanish(); if let old=stage.stream { Task{try? await old.stopCapture()} } }
        parked=[:]
    }
    // Esc 한 번: 모든 모니터의 확대와 집중 모드를 푼다.
    func clearZooms(){ scale=1;focus=false;view?.focus=false;view?.blurImage=nil;clearParked();updatePointer() }
    // 프레임은 잘라 내지도 베끼지도 않고 통째로 넘긴다. 1배이고 집중 모드가 꺼져 있으면 뷰가 들고만 있는다.
    func stream(_ stream:SCStream,didOutputSampleBuffer sampleBuffer:CMSampleBuffer,of type:SCStreamOutputType){
        guard type == .screen,sampleBuffer.imageBuffer != nil else{return}
        DispatchQueue.main.async{[weak self] in
            guard let self=self,self.active || self.starting,stream === self.stream,let view=self.view else{return}
            view.show(sampleBuffer)
            self.syncBoard()
            if self.focus { self.soften() }
        }
    }
    // 집중 모드의 흐린 배경. Blur by downscaling: a full resolution Gaussian at 30fps is far more work than this needs.
    // 멈춘 화면에서 켰거나 흐림 정도를 바꿨으면(그림이 없으면) 바로 만들고, 그 뒤로는 0.1초에 한 번이면 충분하다.
    func soften(){
        let now=CFAbsoluteTimeGetCurrent(), whole=layered, shrink=whole ? UnderFeed.shrink : 1
        // 핀 · 판서가 담긴 화면이 아직 오지 않았으면 지금 있는 그림을 그대로 둔다(없으면 어둡게만). 확대한 채 옮기면 흐린 그림도 함께 흘러야 한다.
        guard focus else { return }
        guard !softening, view?.blurImage==nil || view?.blurWhole != whole || now-lastBlur>(whole && scale>1 ? 0.03 : 0.1),
              let buffer=whole ? under?.picture : view?.picture else { blurOld=true; return }
        blurOld=false; softening=true; lastBlur=now; let level=blurLevel, here=view
        frameQueue.async { [weak self] in
            guard let self=self else { return }
            // 아주 작은 그림을 그대로 키우면 네모난 티가 난다. 줄였다가 화면의 1/3 까지 부드럽게 되키워 둔다.
            let image=CIImage(cvPixelBuffer:buffer), small=image.applyingFilter("CILanczosScaleTransform",parameters:[kCIInputScaleKey:shrink/level])
            let up=max(1,level/3), wide=small.clampedToExtent().applyingFilter("CIBicubicScaleTransform",parameters:[kCIInputScaleKey:up])
            let made=self.context.createCGImage(wide,from:CGRect(x:0,y:0,width:image.extent.width*shrink/level*up,height:image.extent.height*shrink/level*up).integral)
            DispatchQueue.main.async {
                self.softening=false
                guard self.focus, let made=made, let view=self.view, view===here else { return }      // 그사이 다른 모니터로 갔으면 버린다
                view.blurImage=made; view.blurWhole=whole; self.syncVeil()
            }
        }
    }
    func stream(_ stream:SCStream,didStopWithError error:Error){DispatchQueue.main.async{[weak self] in
        guard let self=self else{return}
        // 떠나 있던 모니터만 끊겼으면(모니터를 뺐을 때 등) 그 확대만 거둔다.
        if let lost=self.parked.first(where:{$0.value.stream === stream}) { lost.value.window.vanish(); self.parked[lost.key]=nil; return }
        let only=self.quiet
        self.stopAction();self.tell(only ? "화면 연결이 끊겨 원래 크기로 돌렸습니다" : "화면 연결이 끊겨 발표를 끝냈습니다")
    }}
    @objc func stopAction(){
        generation+=1;active=false;quiet=false;scale=1;focus=false;held=nil;timer?.invalidate();timer=nil
        if cursorHidden{CGDisplayShowCursor(displayID);cursorHidden=false}
        CGDisplayShowCursor(displayID)
        if let tap=tap{CGEvent.tapEnable(tap:tap,enable:false);CFMachPortInvalidate(tap)};tap=nil
        if let source=tapSource{CFRunLoopRemoveSource(CFRunLoopGetMain(),source,.commonModes)};tapSource=nil
        window?.vanish();window=nil;view=nil;ring?.vanish();ring=nil;veil?.vanish();veil=nil;under?.stop();under=nil;clearParked()
        syncBoard();publishState()
        if let stream=stream{Task{try? await stream.stopCapture()}};stream=nil;status?.button?.title=status?.button?.image==nil ? "다있쌤 ↗" : ""
    }
    static var stateFile: URL? {
        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first?
            .appendingPathComponent("BrowserSheriff/state.json")
    }
    func publishState(){
        syncWheelTap(); syncOut(); box?.face.needsDisplay=true
        guard let file=Presenter.stateFile else {return}
        try? FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
        let payload:[String:Any]=["presenting":active && !quiet,"focus":focus,"pins":pins.count,"hotkeys":hotKeys.count,"through":pins.filter{$0.through}.count,"keys":Keys.text(combos),"boardKey":combos["board"]?.text ?? "","boardSwap":swapKey?.text ?? "","boardFresh":freshKey?.text ?? "","board":board?.writing == true,"suite":box != nil,"badge":badge != nil,"camera":camera != nil,
                                  "snipTicket":lastSnip.ticket,"snipFile":lastSnip.file]
        try? JSONSerialization.data(withJSONObject:payload).write(to:file)
    }
    @objc func toggleFocus(){
        guard active, !quiet else {
            // 집중 모드는 화면을 읽어야 그릴 수 있다. 발표를 먼저 켜고 이어서 집중 모드로 들어간다.
            // 예전에는 여기서 모달 경고를 띄웠고, 그 창이 사이드바 명령을 전부 삼켰다.
            guard !starting else { return }
            tell("집중 모드를 준비합니다…")
            Task { @MainActor in
                if self.quiet { self.promote() } else { await start() }
                guard self.active, !self.quiet else { return }
                self.focus=true; self.view?.focus=true
                self.updatePointer(); self.publishState()
            }
            return
        }
        focus = !focus
        if !focus { view?.blurImage=nil }
        view?.focus=focus;updatePointer();publishState()
    }
    @objc func setBlur(_ sender: NSMenuItem){blurLevel=max(2,CGFloat(sender.tag));view?.blurImage=nil;updatePointer()}
    var hostManifest: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/Google/Chrome/NativeMessagingHosts/app.browsersheriff.presenter.json")
    }
    // 앱이 켜질 때마다 클립보드 도우미 등록을 맞춰 둔다. 등록이 없거나, 앱을 옮겼거나, 받는 확장 ID 가 바뀌었으면
    // (스토어 판 ID 를 잘못 알고 있던 것을 v0.40.2 에서 바로잡았다) 조용히 다시 쓴다. 같으면 손대지 않는다.
    // 예전에는 메뉴의 '등록' 을 사람이 눌러야만 했고, 업데이트 뒤에도 옛 목록이 남아 스토어 판이 막혔다.
    func keepHostRegistered(){
        guard let path=Bundle.main.executablePath else {return}
        let origins=NativeHost.extensionIDs.map{"chrome-extension://\($0)/"}
        if let data=try? Data(contentsOf:hostManifest),
           let now=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           now["path"] as? String==path, (now["allowed_origins"] as? [String]) ?? []==origins { return }
        let manifest: [String:Any]=["name":"app.browsersheriff.presenter","description":"다있쌤 클립보드 도우미",
                                    "path":path,"type":"stdio","allowed_origins":origins]
        try? FileManager.default.createDirectory(at:hostManifest.deletingLastPathComponent(),withIntermediateDirectories:true)
        try? JSONSerialization.data(withJSONObject:manifest,options:[.prettyPrinted]).write(to:hostManifest)
    }
    @objc func registerHost(){
        guard let path=Bundle.main.executablePath else {showError("앱 경로를 찾을 수 없습니다.");return}
        let manifest: [String:Any]=["name":"app.browsersheriff.presenter","description":"다있쌤 클립보드 도우미",
                                    "path":path,"type":"stdio",
                                    "allowed_origins":NativeHost.extensionIDs.map{"chrome-extension://\($0)/"}]
        do {
            try FileManager.default.createDirectory(at:hostManifest.deletingLastPathComponent(),withIntermediateDirectories:true)
            try JSONSerialization.data(withJSONObject:manifest,options:[.prettyPrinted]).write(to:hostManifest)
            showError("클립보드 도우미를 등록했습니다.\n확장 사이드 패널에서 메모 위 토글을 켜면 연결됩니다.\n앱을 다른 폴더로 옮기면 다시 등록해 주세요.\nChrome을 다시 시작해야 할 수 있습니다.")
        } catch { showError("등록하지 못했습니다.\n"+error.localizedDescription) }
    }
    @objc func unregisterHost(){
        do {
            if FileManager.default.fileExists(atPath:hostManifest.path) { try FileManager.default.removeItem(at:hostManifest) }
            showError("클립보드 도우미 등록을 해제했습니다. 바탕화면에 저장된 캡처 파일은 그대로 남습니다.")
        } catch { showError("해제하지 못했습니다.\n"+error.localizedDescription) }
    }
    // 사이드바에서 보낸 명령. 네이티브 도우미가 이 알림으로 넘겨준다.
    @objc func remoteCommand(_ note: Notification){
        let info=note.userInfo as? [String:String] ?? [:]
        // 분산 알림이 주 스레드로 온다는 보장이 없다. 다른 스레드에서 AppKit 을 만지면 창을
        // 내리는 것 같은 조작이 조용히 무시된다(핀을 닫아도 화면에 남던 원인).
        if Thread.isMainThread { apply(info) }
        else { DispatchQueue.main.async{[weak self] in self?.apply(info)} }
    }
    // 확장이 녹화를 시작·갱신·끝낼 때 온다. 표시기는 화면 녹화에 담기지 않는다.
    @objc func recorderCommand(_ note: Notification){
        let info=note.userInfo as? [String:String] ?? [:]
        if Thread.isMainThread { applyBadge(info) }
        else { DispatchQueue.main.async{[weak self] in self?.applyBadge(info)} }
    }
    func applyBadge(_ info:[String:String]){
        if info["action"]=="hide" {
            badgeWatch?.invalidate(); badgeWatch=nil
            badge?.dismiss(); badge=nil; closeCamera(); recordDisplay=""; publishState(); return
        }
        if let where_=info["display"], !where_.isEmpty { recordDisplay=where_ }
        if badge==nil {
            let panel=BadgePanel()
            panel.onButton={[weak self] which in self?.badgeTap(which)}
            panel.place(on:screenForCapture(recordDisplay))
            panel.orderFrontRegardless()
            badge=panel
        }
        // 녹화 창이 말없이 사라지면(창을 닫았거나 확장을 새로 읽었거나) 표시기와 카메라 창이
        // 화면에 그대로 남았다. 12초 동안 소식이 없으면 스스로 거둔다.
        badgeWatch?.invalidate()
        let watch=Timer(timeInterval:12,repeats:false){ [weak self] _ in
            guard let self=self else { return }
            self.badge?.dismiss(); self.badge=nil; self.closeCamera(); self.recordDisplay=""; self.publishState()
        }
        RunLoop.main.add(watch,forMode:.common)
        badgeWatch=watch
        badge?.update(time:info["time"] ?? "00:00",paused:info["paused"]=="1",camera:info["camera"]=="1")
        // 전체 화면 녹화에서 카메라를 켜면 동그란 카메라 창을 띄운다. 이 창은 녹화에 담긴다.
        // 값이 없는 알림(1초마다 오는 시간 갱신)에는 손대지 않는다. 예전에는 여기서 닫아 버려
        // 카메라 동그라미가 뜨자마자 사라졌다.
        if let wanted=info["cameraView"] {
            if wanted=="1" { openCamera(info["cameraName"] ?? "") } else { closeCamera() }
        }
        publishState()
    }
    func openCamera(_ name: String){
        guard camera==nil else { return }
        // 확장이 '화면 전체를 담는다' 고 알려 줬는데(recordDisplay 가 있음) 그 모니터를
        // 가려내지 못했으면 띄우지 않는다 — 엉뚱한 모니터에 뜨면 녹화 영상에 카메라가
        // 남지 않는다. 안 띄우면 확장이 영상 안에 합쳐 넣는다.
        // 탭·창을 담을 때는 recordDisplay 가 비어 있다. 그때는 어디 떠 있어도 되므로 띄운다
        // (찍는 동안 내 모습을 보는 것이 목적이고, 영상에는 확장이 따로 합쳐 넣는다).
        let onScreen=screenForCapture(recordDisplay)
        if !recordDisplay.isEmpty && NSScreen.screens.count > 1 && onScreen == nil {
            tell("녹화 중인 모니터를 가리지 못해 카메라를 영상 안에 담습니다")
            return
        }
        let panel=CameraPanel(side:220)
        guard panel.begin(name:name) else {
            // 권한을 아직 안 줬거나 카메라가 없다. 확장이 영상 안에 합쳐 넣는다.
            if AVCaptureDevice.authorizationStatus(for:.video) == .notDetermined {
                tell("카메라 사용을 허용하면 다음 녹화부터 동그란 카메라 창이 보입니다")
            }
            return
        }
        panel.place(on:onScreen)
        panel.orderFrontRegardless()
        camera=panel
    }
    func closeCamera(){ camera?.dismiss(); camera=nil }
    // 녹화 전에 한 번 열어 보는 자리. 처음 열 때 카메라 권한을 묻고, 허용하면 그 뒤 녹화에서 바로 보인다.
    @objc func previewCamera(){
        if camera != nil { closeCamera(); return }
        openCamera("")
        if camera != nil { tell("녹화를 시작하면 이 창이 저절로 뜹니다 · 끌어서 옮기세요") }
        DispatchQueue.main.asyncAfter(deadline:.now()+6){ [weak self] in self?.closeCamera() }
    }
    // 클릭 통과를 켠 핀은 마우스를 받지 않는다. 그래도 그 핀 위에서 휠을 굴리면 투명도가
    // 바뀌어야 한다(사용자 요청). 통과 핀이 하나라도 있는 동안만 휠 이벤트를 가로챈다.
    // 손쉬운 사용 권한이 없으면 가로채기가 만들어지지 않는다 — 그때는 조용히 넘어간다.
    // 판서를 내려놓고 마우스를 쓰는 동안에는 판서 창이 휠을 받지 못한다. ⌃⌥ + 휠(확대)도 여기서 듣는다.
    // 발표를 켰으면 발표의 입력 감시가 듣는다. 권한은 여기서 새로 묻지 않는다(없으면 상자의 단추로 바꾼다).
    var restingBoard: BoardWindow? { if let now=board, !now.writing, !active || quiet { return now }; return nil }
    // 확대로 썼으면 true. 그때는 아래 앱으로 넘기지 않는다(넘기면 배율과 함께 페이지까지 굴러간다).
    func restingWheel(_ raw: Int64,_ flags: CGEventFlags, at point: NSPoint) -> Bool {
        guard flags.contains([.maskControl,.maskAlternate]), !snipping, let stage=restingBoard?.stage,
              stage.contains(NSPoint(x:point.x,y:point.y==stage.maxY ? point.y-1 : point.y)) else { return false }      // 맨 위 한 줄은 maxY 로 온다
        if raw != 0 { DispatchQueue.main.async { self.boardZoom(self.scale+(raw>0 ? 0.1 : -0.1)) } }
        return true
    }
    func syncWheelTap(){
        guard Thread.isMainThread else { DispatchQueue.main.async{[weak self] in self?.syncWheelTap()}; return }
        if pins.contains(where:{ $0.through }) || (restingBoard != nil && AXIsProcessTrusted()) { installWheelTap() } else { removeWheelTap() }
    }
    func installWheelTap(){
        guard wheelTap==nil else { return }
        let mask=CGEventMask(1)<<CGEventType.scrollWheel.rawValue
        let callback:CGEventTapCallBack={_,type,event,info in
            guard let info=info else { return Unmanaged.passUnretained(event) }
            let app=Unmanaged<Presenter>.fromOpaque(info).takeUnretainedValue()
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                if let tap=app.wheelTap { CGEvent.tapEnable(tap:tap,enable:true) }
                return Unmanaged.passUnretained(event)
            }
            guard type == .scrollWheel, app.snip==nil else { return Unmanaged.passUnretained(event) }
            let raw=event.getIntegerValueField(.scrollWheelEventDeltaAxis1), point=NSEvent.mouseLocation
            if app.restingWheel(raw,event.flags,at:point) { return nil }
            guard raw != 0 else { return Unmanaged.passUnretained(event) }
            // 마우스 아래에 있는 통과 핀 중 가장 앞의 것.
            let hit=app.pins.filter{ $0.through && $0.isVisible && $0.frame.contains(point) }
                            .min(by:{ $0.orderedIndex < $1.orderedIndex })
            guard let pin=hit else { return Unmanaged.passUnretained(event) }
            DispatchQueue.main.async { pin.setShade(pin.shade+(raw>0 ? 0.06 : -0.06)) }
            // 아래 앱으로는 넘기지 않는다. 넘기면 투명도와 함께 페이지까지 굴러간다.
            return nil
        }
        wheelTap=CGEvent.tapCreate(tap:.cgSessionEventTap,place:.headInsertEventTap,options:.defaultTap,
                                   eventsOfInterest:mask,callback:callback,userInfo:Unmanaged.passUnretained(self).toOpaque())
        guard let tap=wheelTap else { return }
        wheelSource=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,tap,0)
        CFRunLoopAddSource(CFRunLoopGetMain(),wheelSource,.commonModes)
        CGEvent.tapEnable(tap:tap,enable:true)
    }
    func removeWheelTap(){
        if let source=wheelSource { CFRunLoopRemoveSource(CFRunLoopGetMain(),source,.commonModes) }
        if let tap=wheelTap { CGEvent.tapEnable(tap:tap,enable:false) }
        wheelSource=nil; wheelTap=nil
    }
    func badgeTap(_ which: String){
        DistributedNotificationCenter.default().postNotificationName(
            Notification.Name("app.browsersheriff.recorder.button"),object:nil,
            userInfo:["button":which],deliverImmediately:true)
        if which=="stop" || which=="cancel" { badge?.dismiss(); badge=nil }
    }
    func apply(_ info:[String:String]){
        if let hex=info["ring"] { ringHex=hex }
        if let raw=info["ringSize"], let value=Double(raw) { ringSize=CGFloat(max(12,min(160,value))) }
        if let raw=info["dim"], let value=Double(raw) { focusDim=CGFloat(max(0,min(0.9,value))) }
        if let raw=info["blur"], let value=Double(raw) { blurLevel=CGFloat(max(2,min(30,value))); view?.blurImage=nil }
        if let raw=info["keys"] { setHotkeys(raw) }
        switch info["action"] {
        case "start": startAction()
        case "stop": stopAction()
        // 발표 중이 아니어도 켤 수 있어야 한다. toggleFocus 가 발표를 함께 켠다.
        // 여기에 active 조건이 남아 있어 사이드바 명령이 통째로 무시되고 있었다.
        case "focus-on": if !focus { toggleFocus() }
        case "focus-off": if active && focus { toggleFocus() }
        case "focus": toggleFocus()
        case "snip": snipAction()
        // 도크의 ‘선택 영역 캡처’. 브라우저 탭이 아니라 화면 전체에서 고른다(다른 앱·다른 모니터도).
        case "snip-save":
            // 표는 글자 · 숫자 · 빼기만, 64자까지(확장이 만든 UUID). 다른 것은 표 없이 예전처럼 저장 + 복사만 한다.
            let raw=info["ticket"] ?? ""
            let ticket=raw.count<=64 && raw.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0=="-") }) ? raw : ""
            Task { await beginSnip(save:true,ticket:ticket) }
        case "pin-clip": pinClipboard()
        case "board": boardAction()
        case "suite": if box == nil { showBox(on:screenHere,6) } else { box?.greet(4) }
        case "suite-off": closeBox()
        case "pins-clear": clearPins()
        case "pins-unlock": unlockPins()
        case "pins-through": throughPins()
        default: break
        }
        if active { updatePointer() }
    }
    static func number(of screen: NSScreen) -> CGDirectDisplayID { (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0 }
    static func color(_ hex: String) -> NSColor {
        var text=hex.trimmingCharacters(in:.whitespaces)
        if text.hasPrefix("#") { text.removeFirst() }
        guard text.count == 6, let value=UInt32(text,radix:16) else { return NSColor(calibratedRed:0.87,green:0.95,blue:0.61,alpha:1) }
        return NSColor(calibratedRed:CGFloat((value>>16)&0xff)/255,green:CGFloat((value>>8)&0xff)/255,blue:CGFloat(value&0xff)/255,alpha:1)
    }
    @objc func displayChanged(){
        for pin in pins { pin.layout() }
        // 판서하던 화면이 사라졌거나 크기가 바뀌면 자리가 어긋난다. 끝내되 쓴 것은 되살릴 수 있게 남긴다.
        if let now=board, !NSScreen.screens.contains(where:{ $0.frame==now.stage }) { closeBoard(); tell("디스플레이가 바뀌어 판서를 끝냈습니다 · 다시 켜서 ↶ 를 누르면 살아납니다") }
        box?.place()            // 모니터 수가 바뀌면 ‘다른 모니터’ 단추도 생기거나 사라진다. 붙어 있던 모니터가 빠졌으면 남은 화면으로 온다
        // 모니터가 빠지면 그 화면에 있던 창이 갈 곳을 잃는다. 남은 화면으로 다시 데려온다.
        for panel in [badge as NSWindow?, camera as NSWindow?].compactMap({$0}) {
            if !NSScreen.screens.contains(where:{ $0.frame.intersects(panel.frame) }) {
                if let badge=panel as? BadgePanel { badge.place(on:screenInUse()) }
                if let camera=panel as? CameraPanel { camera.place(on:screenInUse()) }
                panel.orderFrontRegardless()
            }
        }
        if active||starting { let only=quiet; stopAction(); if !only { tell("디스플레이가 바뀌어 발표를 끝냈습니다") } }
    }
    func openSettings(_ pane: String) {
        if let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?"+pane) {
            NSWorkspace.shared.open(url)
        }
    }
    func showError(_ text:String){let a=NSAlert();a.messageText="발표 도우미";a.informativeText=text;a.runModal()}
    // 모달 경고창은 주 실행 루프를 잡는다. 그 동안 사이드바 명령도 메뉴도 전혀 듣지 않는다.
    // 사이드바에서 온 일로 알릴 때는 막지 않는 쪽지를 쓴다.
    func tell(_ text: String) {
        notice?.vanish(); notice=nil
        guard let screen=NSScreen.screens.first(where:{$0.frame.contains(NSEvent.mouseLocation)}) ?? NSScreen.main else { return }
        let style:[NSAttributedString.Key:Any]=[.font:NSFont.boldSystemFont(ofSize:14),.foregroundColor:NSColor.white]
        let size=(text as NSString).size(withAttributes:style)
        let wide=min(screen.frame.width-80,size.width+36), tall=size.height+26
        let where_=NSRect(x:screen.frame.midX-wide/2,y:screen.frame.maxY-tall-70,width:wide,height:tall)
        let panel=NSPanel(contentRect:where_,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        panel.isOpaque=false; panel.backgroundColor = .clear; panel.hasShadow=true
        panel.ignoresMouseEvents=true; panel.sharingType = .none
        panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
        panel.hidesOnDeactivate=false; panel.isReleasedWhenClosed=false
        panel.level=Pin.snipLevel
        let view=NoticeView(frame:NSRect(origin:.zero,size:where_.size)); view.text=text
        panel.contentView=view
        notice=panel
        panel.orderFrontRegardless()
        DispatchQueue.main.asyncAfter(deadline:.now()+2.6){[weak self] in
            if self?.notice === panel { panel.vanish(); self?.notice=nil }
        }
    }
    // MARK: 화면 조각 핀 동작
    // 발표 중에만 듣던 단축키를 늘 듣게 한다. RegisterEventHotKey 는 입력 감시(이벤트 탭)와
    // 달리 손쉬운 사용 권한을 요구하지 않아, 앱을 켜 두기만 하면 바로 쓸 수 있다.
    func installHotKeys() {
        // 사용자가 조합을 바꾸면 다시 부른다. 먼저 걷어 내지 않으면 옛 조합이 함께 남는다.
        for ref in hotKeys { UnregisterEventHotKey(ref) }
        hotKeys=[]
        // 받는 자리는 한 번만 단다. 다시 달면 한 번 누른 것이 두 번 실행된다.
        if !hotKeyHandler {
            var spec=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), { _,event,info in
                guard let info=info, let event=event else { return noErr }
                var which=EventHotKeyID()
                GetEventParameter(event,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),
                                  nil,MemoryLayout<EventHotKeyID>.size,nil,&which)
                let app=Unmanaged<Presenter>.fromOpaque(info).takeUnretainedValue()
                DispatchQueue.main.async { app.hotKey(which.id) }
                return noErr
            },1,&spec,Unmanaged.passUnretained(self).toOpaque(),nil)
            hotKeyHandler=true
        }
        // 1~6 은 hotKey(_:) 의 갈래 번호다. 발표 시작은 발표 전에 눌러야 뜻이 있으므로
        // 반드시 여기(늘 듣는 자리)에 있어야 한다. 집중 모드만 발표 중에 듣는 것이어서
        // 이벤트 탭이 받는다(탭은 발표 중에만 걸려 있다).
        for (index,name) in ["snip","clip","clear","unlock","present","board"].enumerated() {
            guard let combo=combos[name] else { continue }
            var ref: EventHotKeyRef?
            let id=EventHotKeyID(signature:OSType(0x42534846),id:UInt32(index+1))   // 'BSHF'
            if RegisterEventHotKey(combo.code,combo.mods,id,GetApplicationEventTarget(),0,&ref)==noErr, let ref=ref {
                hotKeys.append(ref)
            }
        }
    }
    // 짧은 글쇠는 판서를 켤 때 얻고 끝낼 때 곧바로 돌려준다. 늘 쥐고 있으면 다른 프로그램의 같은 글쇠를 빼앗는다.
    // 쓰기와 마우스를 오갈 때는 건드리지 않는다. 누르고 있는 사이에 놓으면 되풀이 신호가 뒤의 앱에 글자로 들어간다.
    func syncSwap() {
        let wanted=board != nil
        func take(_ ref: inout EventHotKeyRef?,_ key: inout Combo?,_ list: [String],_ id: UInt32) {
            guard wanted != (ref != nil) else { return }
            if let old=ref { UnregisterEventHotKey(old); ref=nil; key=nil; return }
            for combo in list.compactMap(Keys.parse) {
                var made: EventHotKeyRef?
                if RegisterEventHotKey(combo.code,combo.mods,EventHotKeyID(signature:OSType(0x42534846),id:id),GetApplicationEventTarget(),0,&made)==noErr, let made=made {
                    ref=made; key=combo; return
                }
            }
        }
        take(&swapRef,&swapKey,Keys.swap,7); take(&freshRef,&freshKey,Keys.fresh,9)
    }
    // 펜을 내려놓은 채 확대해 둔 동안의 Esc(사용자 요청, 2026-12-26). 판서 창에는 글쇠가 오지 않으므로 이때만 Esc 를 빌려 원래 크기로 돌린다.
    // 발표 중의 Esc 와 같은 차례다(확대부터). 원래 크기면 빌리지 않는다 — 글 입력 · 슬라이드 쇼의 Esc 는 쓰던 프로그램의 것이다.
    func syncOut() {
        guard Thread.isMainThread else { DispatchQueue.main.async{[weak self] in self?.syncOut()}; return }
        let pinned=NSApp.keyWindow is PinWindow && !(NSApp.keyWindow is BoardWindow)       // 고른 핀의 Esc 는 그 핀을 닫는다
        if active, quiet, scale>1, let board=board, !board.writing, snip==nil, !snipping, !pinned {
            outWait?.invalidate(); outWait=nil
            if outRef==nil { RegisterEventHotKey(53,0,EventHotKeyID(signature:OSType(0x42534846),id:8),GetApplicationEventTarget(),0,&outRef) }
            return
        }
        guard let ref=outRef else { return }
        // 누르고 있는 사이에 돌려주면 되풀이 신호가 뒤의 앱으로 들어간다.
        if snip==nil, !snipping, BoardWindow.escHeld() || CFAbsoluteTimeGetCurrent()-outAt<BoardWindow.quietEnough {
            if outWait==nil { let timer=Timer(timeInterval:0.05,repeats:true) { [weak self] _ in self?.syncOut() }; RunLoop.main.add(timer,forMode:.common); outWait=timer }
            return
        }
        outWait?.invalidate(); outWait=nil; UnregisterEventHotKey(ref); outRef=nil
    }
    // 사이드바가 보낸 단축키를 받아 둔다. 같은 값이면 등록을 흔들지 않는다.
    func setHotkeys(_ text: String) {
        let next=Keys.read(text)
        guard next != combos else { return }
        combos=next
        UserDefaults.standard.set(text,forKey:"hotkeys")
        installHotKeys()
        publishState()
        view?.focusLabel=combos["focus"]?.label ?? "⌃⌥F"
        view?.needsDisplay=true
    }
    func hotKey(_ id: UInt32) {
        switch id {
        case 1: snipAction()
        case 2: pinClipboard()
        case 3: clearPins()
        case 4: unlockPins()
        // 한 키로 켜고 끈다. 발표 중에는 화면이 메뉴 막대를 덮으므로 이 길이 가장 빠르다.
        case 5: if active && !quiet { stopAction() } else { startAction() }
        case 6,7: boardSwitch()
        case 8: outAt=CFAbsoluteTimeGetCurrent(); if board?.writing == false { boardZoom(1) }
        case 9: boardFresh()
        default: break
        }
    }
    // MARK: 화면에 판서하기
    // 쉬고 있을 때 도크의 ✎ 나 단축키를 누르면 끝내지 않고 이어 쓴다. 상태의 board 도 ‘지금 쓰는 중’ 이라는 뜻이다.
    // 마우스가 다른 모니터로 갔으면 판서를 그 화면으로 데려온다.
    @objc func boardAction(){
        guard let now=board else { openBoard(); return }
        if now.writing { closeBoard() }
        else if let here=screenHere, here.frame != now.stage { moveBoard(to:here,writing:true) }
        else { now.write() }
    }
    // 단축키(⌃⌥W, 켜 둔 동안에는 ⌥A 도). 켜고 나면 쓰기와 마우스를 오간다. 끝내는 것은 Esc 와 상자의 ✕, 그리고 도크 · 메뉴의 ✎.
    func boardSwitch(){
        guard let now=board, now.writing else {
            let old=board; boardAction()
            // 글쇠로 돌아오면 보던 화면을 그대로 붙든다(사용자 요청, 2026-12-26). 연필을 눌러 돌아오면 마우스가 화면 끝에 있으므로 쓰기 시작할 때까지 따라간다.
            if let old=old, board===old { grip(at:NSEvent.mouseLocation) }
            return
        }
        if snip==nil, !snipping, !now.busy { now.rest() }
    }
    // 단축키(켜 둔 동안 ⌥D): 모두 지우고 새로 쓴다. 마우스를 쓰는 중이었으면 ⌥A 와 같은 길로 쓰기로 돌아온 뒤 지운다. ↶ 로 살아난다.
    func boardFresh(){
        guard let now=board, snip==nil, !snipping, !now.busy, !now.hushed else { return }
        if !now.writing { boardSwitch() }
        if let now=board, now.writing { now.tap(.clear) }
    }
    var boardKey: String { swapKey?.label ?? combos["board"]?.label ?? "⌃⌥W" }      // 켜 둔 동안에는 짧은 것을 알려 준다
    var freshLabel: String { freshKey?.label ?? "" }
    var screenHere: NSScreen? { NSScreen.screens.first(where:{$0.frame.contains(NSEvent.mouseLocation)}) ?? NSScreen.main }
    func openBoard(){
        guard board==nil else { return }
        guard snip==nil, !snipping else { tell("화면 조각을 고른 뒤에 켜 주세요"); return }
        guard let screen=screenHere else { return }
        let made=BoardWindow(screen:screen,host:self); board=made
        // 이 모니터에 썼던 것이 ↶ 한 번에 나오게 맨 뒤에 둔다. 다른 모니터에 썼던 것도 더 되돌리면 나온다.
        for stay in boardLeft.filter({ $0.at != made.number })+boardLeft.filter({ $0.at==made.number }) { made.recall(stay) }
        boardLeft=[]
        syncSwap(); made.begin(); publishState(); updatePointer()
        made.canvas?.flash("화면에 바로 쓰세요 · \(boardKey): 마우스 ↔ 쓰기 · "+(freshKey == nil ? "" : freshLabel+": 지우고 새로 쓰기 · ")+(made.past.isEmpty ? "Esc: 끝내기" : "↶: 지난 판서"))
    }
    func closeBoard(){
        guard let old=board else { return }
        if !quiet { settleMouse() }              // 발표를 켠 채 확대해 둔 화면은 판서가 끝나도 남는다. 보던 곳에서 튀지 않게
        board=nil; syncSwap(); boardLeft.append(old.finish()); old.vanish(); if leftAt==nil { held=nil }; asked=false; box?.refresh()
        if quiet { stopAction() } else { publishState(); updatePointer() }
    }
    // MARK: 다있쌤판서통합앱
    // 크롬의 ⧉ 나 판서를 켤 때 나타난다. seconds 는 펼친 채 보여 줄 시간(0 이면 쓰기 시작할 때까지).
    func showBox(on screen: NSScreen?,_ seconds: Double) {
        guard let screen=screen ?? NSScreen.main else { return }
        let fresh=box == nil, now=box ?? BoardBox(host:self,on:screen)
        box=now; now.home=Presenter.number(of:screen); now.greet(seconds)
        // 크롬 쪽 도우미가 이미 듣고 있으면 여기 있다고 답한다. 그래야 선택 영역 캡처와 ‘닫혔다’ 를 보낼 곳을 안다.
        if fresh { DistributedNotificationCenter.default().postNotificationName(Notification.Name("app.browsersheriff.suite.who"),object:nil,userInfo:nil,deliverImmediately:true) }
        publishState()
    }
    @discardableResult func closeBox() -> Bool {
        guard let old=box else { return false }
        if board != nil { closeBoard() }          // 도구 없이 판서만 남지 않게. 쓴 것은 다시 켜서 ↶ 로 살린다
        old.dismiss(); box=nil; publishState(); return browserSay("closed")
    }
    @objc func boxAction() { if box == nil { showBox(on:screenHere,6) } else { _=closeBox() } }
    @objc func browserHere(_ note: Notification) { browser=pid_t(note.userInfo?["pid"] as? String ?? "") ?? 0 }
    // 크롬에서 할 일을 건넨다. 듣는 도우미가 없으면 거짓.
    @discardableResult func browserSay(_ what: String) -> Bool {
        guard browser>1, kill(browser,0)==0 else { browser=0; return false }
        DistributedNotificationCenter.default().postNotificationName(Notification.Name("app.browsersheriff.suite.button"),object:nil,userInfo:["button":what,"to":String(browser)],deliverImmediately:true)
        return true
    }
    func suiteOn(_ name: String) -> Bool {
        switch name {
        case "start": return active && !quiet
        case "focus": return active && focus
        case "board": return box?.board?.writing == true
        case "through": return pins.contains{ $0.through }
        default: return false
        }
    }
    // 단추 설명에 지금 쓰는 단축키를 붙인다. 사용자가 바꾼 것까지 그대로다.
    func suiteSay(_ name: String, fixed: Bool) -> String {
        let text=BoxKit.say(name,on:suiteOn(name),writing:box?.board != nil,fixed:fixed), key=["start":"present","focus":"focus","board":"board","snip":"snip","clip":"clip","pins":"clear"][name].flatMap{ combos[$0]?.label }
        return key==nil ? text : text+" ("+key!+")"
    }
    func suiteTap(_ name: String) {
        switch name {
        case "start": startAction()
        case "stop": stopAction()
        case "focus": toggleFocus()
        case "board": boardAction()
        case "snip": snipAction()
        case "clip": pinClipboard()
        case "through": throughPins()
        case "pins": clearPins()
        // 크롬이 이어져 있으면 캡처 탭의 ‘캡처 후’ 설정대로 하고, 아니면 앱이 골라 저장하고 복사한다.
        case "area": if !browserSay(name) { snipSaveAction() }
        case "home":
            tell(closeBox() ? "크롬으로 돌아갔습니다 · 크롬의 다있쌤 단추(✳)나 페이지 끝의 책갈피로 사이드바를 엽니다" : "통합앱을 닫았습니다 · 메뉴 막대의 다있쌤에서 다시 띄웁니다")
        case "next":
            guard let from=box?.stage, let next=nextScreen(after:from.frame) else { return }
            if board != nil { moveBoard(to:next) } else { showBox(on:next,4) }
        case "fix": if let box=box { box.setFixed(!box.fixed) }
        default: if let edge=BoxEdge(rawValue:name) { box?.setEdge(edge) }
        }
        box?.face.needsDisplay=true
    }
    // 막대의 ‘다른 모니터’. 모니터가 셋 이상이면 차례로 돈다.
    func nextScreen(after stage: NSRect) -> NSScreen? {
        let all=NSScreen.screens
        guard all.count>1 else { return nil }
        return all[((all.firstIndex{ $0.frame==stage } ?? -1)+1)%all.count]
    }
    // 판서를 도구 상자째 다른 모니터로 옮긴다. 쓴 것은 그 화면에 두고 가고, 돌아오면 그대로 다시 보인다.
    // 도구 · 색 · 굵기와 쓰던 중인지는 그대로다. 판서로 켠 확대는 그 화면에 매인 것이라 원래 크기로 돌린다.
    func moveBoard(to next: NSScreen, writing wanted: Bool?=nil){
        guard let old=board, !old.busy, !old.hushed, snip==nil, !snipping, next.frame != old.stage else { return }
        let going=wanted ?? old.writing, made=BoardWindow(screen:next,host:self)
        made.tool=old.tool; made.picking=old.picking; made.inkIndex=old.inkIndex; made.spareInk=old.spareInk; made.heftIndex=old.heftIndex
        if let at=boardLeft.firstIndex(where:{ $0.at==made.number }) { made.restore(boardLeft.remove(at:at)) }
        board=made; held=nil
        boardLeft.append(old.finish())
        made.begin(writing:going); old.vanish()          // 새 창이 글쇠를 받은 뒤에 내린다. 그 사이 다른 프로그램이 앞으로 나오지 않는다
        if quiet { stopAction() } else { publishState(); updatePointer() }
        if going { made.canvas?.flash("판서를 이 모니터로 옮겼습니다") }
    }
    // 판서 중의 확대. 발표를 켜지 않았으면 확대 화면만 조용히 켠다. aim 이면(상자의 단추) 쓰기 시작할 때까지 화면이 마우스를 따라간다.
    func boardZoom(_ wanted: CGFloat, aim: Bool=false){
        guard let board=board, !board.busy, snip==nil, !snipping else { return }
        guard !board.slated else { board.canvas?.flash(BoxKit.slate); return }
        let next=max(1,min(Loupe.most,(wanted*10).rounded()/10))
        if active, screen?.frame != board.stage { updatePointer(); return }      // 발표 화면이 이 모니터로 옮겨 오는 중이다
        zoomedAt=CFAbsoluteTimeGetCurrent()
        guard next != scale else { return }
        board.closeEditor(keep:true)
        if aim || next<=1 { held=nil }
        else if let at=held {
            // 이미 쓰고 있던 화면이면 커서 밑의 그림이 그대로 커서 밑에 있게 키운다.
            let mouse=NSEvent.mouseLocation, stage=board.stage
            held=NSPoint(x:stage.minX+Loupe.hold(at.x-stage.minX,mouse.x-stage.minX,from:scale,to:next,room:stage.width),
                         y:stage.minY+Loupe.hold(at.y-stage.minY,mouse.y-stage.minY,from:scale,to:next,room:stage.height))
        }
        scale=next
        if active { updatePointer() } else { lens() }
        let label=String(format:"%.1f×",Double(next))
        board.canvas?.flash(next<=1 ? "원래 크기" : aim ? label+" · 쓸 곳으로 마우스를 옮긴 뒤 쓰세요" : label)
        board.kit?.face.needsDisplay=true
    }
    // 쓰기 시작했다. 여기서부터 화면을 붙들어 둔다.
    func grip(at point: NSPoint){
        guard let board=board, board.writing, !board.slated, scale>1, held==nil, active, screen?.frame==board.stage else { return }
        held=NSPoint(x:max(board.stage.minX,min(board.stage.maxX,point.x)),y:max(board.stage.minY,min(board.stage.maxY,point.y)))
        updatePointer()
    }
    // 펜을 내려놓아도 보던 화면이 그대로 있게 한다(사용자 요청, 2026-12-26). 마우스를 쓰는 동안에는 화면이 마우스를 따라가야 보이는 곳이 곧 눌리는
    // 곳이므로, 붙들었던 화면을 그대로 두는 길은 하나뿐이다 — 마우스를 붙든 자리로 옮긴다. 다른 모니터에 가 있는 마우스는 데려오지 않는다.
    func settleMouse(){
        let mouse=NSEvent.mouseLocation
        guard let at=held, active, scale>1, let stage=board?.stage, screen?.frame==stage, Presenter.on(stage,mouse) else { return }
        let to=NSPoint(x:max(stage.minX,min(stage.maxX-1,at.x)),y:max(stage.minY+1,min(stage.maxY,at.y)))
        guard to != mouse else { return }
        held=to; leftAt=mouse; easedAt=CFAbsoluteTimeGetCurrent()
        Presenter.carry(CGPoint(x:to.x,y:(NSScreen.screens.first?.frame.maxY ?? stage.maxY)-to.y))         // 받는 쪽은 위에서 아래로 잰다
    }
    // 뒤의 것을 이어 부르지 않으면 옮긴 뒤 잠깐(0.25초) 마우스가 굳는다. 시험은 이것을 바꿔 끼워 사용자의 마우스를 건드리지 않는다.
    static var carry: (CGPoint)->Void = { CGWarpMouseCursorPosition($0); CGAssociateMouseAndMouseCursorPosition(1) }
    // 맨 끝줄의 마우스는 frame.maxY 와 같은 값으로 읽혀 contains 로는 바깥이 된다.
    static func on(_ stage: NSRect,_ point: NSPoint) -> Bool { stage.insetBy(dx:-1,dy:-1).contains(point) }
    // 판서가 확대 화면과 같은 곳을 보게 한다. 확대한 그림이 아직 없으면 원래 크기 그대로 둔다.
    func syncBoard(){
        guard let board=board else { return }
        var view=self.view, level=scale
        if snipping || snip != nil || !active { view=nil }
        else if screen?.frame != board.stage {
            let away=parked.values.first{ $0.screen.frame==board.stage }; view=away?.view; level=away?.scale ?? 1
        }
        guard let shown=view, shown.picture != nil, level>1 else { board.look(1,.zero); return }
        board.look(level,NSPoint(x:Loupe.corner(shown.pointer.x,level),y:Loupe.corner(shown.pointer.y,level)))
    }
    func lens(){
        guard !active, !starting, let board=board else { return }
        guard CGPreflightScreenCaptureAccess() else {
            scale=1
            if !asked { asked=true; CGRequestScreenCaptureAccess(); openSettings("Privacy_ScreenCapture") }
            tell("화면 기록 권한을 허용하면 확대할 수 있습니다"); return
        }
        starting=true; quiet=true; generation+=1; let token=generation
        Task { @MainActor in
            do {
                // 이 일이 차례를 얻기 전에 껐으면 창을 만들지 않는다. 만들면 치울 사람이 없어 투명한 창이 남는다.
                if token==generation { try await attach(to:board.display,token:token) }
                if token==generation { active=true; startPointerTimer(); updatePointer() }
            } catch { if token==generation { stopAction(); tell("화면을 확대하지 못했습니다") } }
            starting=false
            // 켜는 사이에 껐다가 다시 확대했으면 한 번 더 켠다.
            if token != generation, !active, scale>1, self.board != nil { lens() }
        }
    }
    // 화면을 찍을 때 빼야 하는 우리 도구들. 핀과 판서는 자료이므로 남긴다.
    var ownTools:[NSWindow] { [box,box?.tip,ring,veil,notice].compactMap{ $0 as NSWindow? } }
    // 확대한 그림을 띄운 창들. 모자이크는 판서와 같은 원래 좌표의 화면을 떠야 한다.
    var lensWindows:[NSWindow] { [window as NSWindow?].compactMap{ $0 }+parked.values.map{ $0.window } }
    @available(macOS 14.0,*)
    @MainActor func photo(of screen: NSScreen, hiding: [NSWindow]) async -> CGImage? {
        guard let number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
              let content=try? await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true),
              let target=content.displays.first(where:{$0.displayID==number.uint32Value}) else { return nil }
        let ids=Set(hiding.map{ CGWindowID(max(0,$0.windowNumber)) })
        let config=SCStreamConfiguration()
        config.width=Int(screen.frame.width*screen.backingScaleFactor); config.height=Int(screen.frame.height*screen.backingScaleFactor); config.showsCursor=false
        return try? await SCScreenshotManager.captureImage(contentFilter:SCContentFilter(display:target,excludingWindows:content.windows.filter{ ids.contains($0.windowID) }),configuration:config)
    }
    @objc func snipAction(){ Task { await beginSnip() } }
    @objc func snipSaveAction(){ Task { await beginSnip(save:true) } }
    @objc func clearPinsAction(){ clearPins() }
    func forget(_ pin: PinWindow){ pins.removeAll{ $0 === pin }; publishState() }
    func clearPins(){
        // 목록을 먼저 비운다. close 가 forget 을 다시 부르므로 순회 중에 배열이 바뀌면 안 된다.
        let all=pins; pins=[]
        for pin in all { pin.orderOut(nil); pin.close() }
        publishState()
    }
    // 클릭 통과를 켠 핀은 눌러도 반응하지 않으므로 이 길이 유일한 되돌리기다.
    @objc func unlockPins(){
        let count=pins.filter{$0.through}.count
        for pin in pins where pin.through { pin.setThrough(false) }
        publishState()
        tell(count>0 ? "핀 \(count)개를 다시 누를 수 있게 했습니다" : "클릭 통과를 켠 핀이 없습니다")
    }
    // 핀 위에서만 켤 수 있으면 켜고 끄는 길이 어긋난다. 바깥에서도 똑같이 켜고 끈다.
    @objc func throughPins(){
        guard !pins.isEmpty else { tell("붙여 둔 핀이 없습니다"); return }
        let wanted = !pins.contains{ $0.through }
        for pin in pins { pin.setThrough(wanted) }
        publishState()
        tell(wanted ? "핀 \(pins.count)개가 클릭을 통과시킵니다" : "핀 \(pins.count)개를 다시 누를 수 있게 했습니다")
    }
    func addPin(_ image: NSImage, at centre: NSPoint){
        guard image.size.width>0, image.size.height>0 else { tell("붙일 그림이 비어 있습니다"); return }
        guard pins.count < Pin.maxCount else { tell("핀은 \(Pin.maxCount)개까지 띄울 수 있습니다"); return }
        let pin=PinWindow(image:image,host:self,centre:centre)
        pins.append(pin)
        pin.orderFrontRegardless()
        publishState()
    }
    @objc func pinClipboard(){
        let board=NSPasteboard.general
        if let image=NSImage(pasteboard:board), image.size.width>0 { addPin(image,at:NSEvent.mouseLocation); return }
        if let text=board.string(forType:.string), !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {
            addPin(Presenter.card(text),at:NSEvent.mouseLocation); return
        }
        tell("클립보드에 붙일 그림이나 글이 없습니다")
    }
    // 글도 붙일 수 있어야 한다. 그림 창 하나로 다루려고 글을 카드로 그려 둔다.
    static func card(_ text: String) -> NSImage {
        let body=String(text.prefix(1200))
        let style=NSMutableParagraphStyle(); style.lineSpacing=3
        let marks:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:18),.foregroundColor:NSColor.black,.paragraphStyle:style]
        let rich=NSAttributedString(string:body,attributes:marks)
        let bound=rich.boundingRect(with:NSSize(width:520,height:1400),options:[.usesLineFragmentOrigin,.usesFontLeading])
        let size=NSSize(width:min(560,max(180,ceil(bound.width)+32)),height:min(1440,max(64,ceil(bound.height)+28)))
        let made=NSImage(size:size)
        made.lockFocus()
        NSColor(calibratedRed:1,green:0.99,blue:0.92,alpha:1).setFill(); NSRect(origin:.zero,size:size).fill()
        rich.draw(in:NSRect(x:16,y:14,width:size.width-32,height:size.height-28))
        made.unlockFocus()
        return made
    }
    // 바탕화면 감시기가 다시 가져가지 않도록 캡처와 다른 이름을 쓴다.
    static func savePin(_ image: NSImage, prefix: String = Pin.prefix) -> String? {
        guard let folder=Shots.folder,
              let tiff=image.tiffRepresentation, let rep=NSBitmapImageRep(data:tiff),
              let png=rep.representation(using:.png,properties:[:]) else { return nil }
        let stamp=DateFormatter(); stamp.dateFormat="yyyyMMdd-HHmmss"
        var name=prefix+stamp.string(from:Date())+".png"
        var target=folder.appendingPathComponent(name)
        var counter=1
        while FileManager.default.fileExists(atPath:target.path) {
            counter += 1
            name=prefix+stamp.string(from:Date())+"-\(counter).png"
            target=folder.appendingPathComponent(name)
        }
        do { try png.write(to:target) } catch { return nil }
        return name
    }
    @available(macOS 14.0,*)
    @MainActor func stillImage(of screen: NSScreen, display: CGDirectDisplayID, in content: SCShareableContent) async -> CGImage? {
        guard let target=content.displays.first(where:{$0.displayID==display}) else { return nil }
        let own=content.applications.filter{$0.processID==ProcessInfo.processInfo.processIdentifier}
        // 화면에 써 둔 판서는 자료다. 조각을 낼 때 함께 담는다.
        let written=board.map{ CGWindowID(max(0,$0.windowNumber)) }
        let filter=own.isEmpty ? SCContentFilter(display:target,excludingWindows:[])
                               : SCContentFilter(display:target,excludingApplications:own,exceptingWindows:content.windows.filter{ $0.windowID==written })
        let config=SCStreamConfiguration()
        config.width=Int(screen.frame.width*screen.backingScaleFactor)
        config.height=Int(screen.frame.height*screen.backingScaleFactor)
        config.showsCursor=false
        return try? await SCScreenshotManager.captureImage(contentFilter:filter,configuration:config)
    }
    // save 면 고른 조각을 핀으로 띄우지 않고 ‘캡처이미지’ 폴더에 저장하고 클립보드에 복사한다.
    // 모니터가 여러 대면 화면마다 덮개를 하나씩 올린다 — 다른 모니터 위의 앱도 고를 수 있어야 한다.
    // 표를 받은 고르기가 끝났다. 확장이 기다리고 있으면 상태 파일로 알려 준다(file 이 비면 그만둔 것).
    func reportSnip(_ ticket: String, _ file: String){
        guard !ticket.isEmpty else { return }
        lastSnip=(ticket,file)
        publishState()
    }
    @MainActor func beginSnip(save: Bool=false, ticket: String="") async {
        // 이미 고르는 중이면 새 표는 곧바로 ‘그만둠’ 으로 알린다(확장이 기다리다 멈추지 않게).
        guard snip==nil, !snipping else { reportSnip(ticket,""); return }
        guard CGPreflightScreenCaptureAccess() else {
            CGRequestScreenCaptureAccess()
            tell("화면 기록 권한을 허용해 주세요")
            openSettings("Privacy_ScreenCapture")
            reportSnip(ticket,"")
            return
        }
        guard #available(macOS 14.0,*) else {
            tell("화면 조각 잘라내기는 macOS 14 이상에서 됩니다")
            reportSnip(ticket,"")
            return
        }
        snipping=true; syncOut()
        snipSave=save
        snipTicket=save ? ticket : ""
        // 확대 중이면 눈에 보이는 위치와 실제 화면 좌표가 어긋난다. 조각 내는 동안만 원래 크기로 돌린다.
        snipRestore=(scale,focus)
        if active {
            scale=1
            if focus { focus=false; view?.focus=false; view?.blurImage=nil }
            view?.ready=false; window?.orderOut(nil); ring?.orderOut(nil); syncVeil(); publishState()
            for stage in parked.values { stage.view.ready=false; stage.window.orderOut(nil) }
        }
        // 판서의 펜 끝 점이 지워진 화면이 그려질 틈을 준다. 판서가 없으면 기다리지 않는다.
        // 확대해 둔 판서도 원래 크기로 돌려놓고 찍는다.
        if let board=board {
            let grown=board.sight.scale>1; syncBoard()
            if board.writing { board.hushed=true }
            if board.writing || grown { try? await Task.sleep(nanoseconds:60_000_000) }
        }
        var made:[(SnipOverlay,NSScreen)]=[]
        let content=try? await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
        let pick=SnipPick()
        pick.done={[weak self,unowned pick] box in self?.finishSnip(box:box,shots:pick.shots)}
        pick.cancelled={[weak self] in self?.endSnip()}
        for screen in NSScreen.screens {
            guard let content=content, let number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
                  let shot=await stillImage(of:screen,display:number.uint32Value,in:content) else { continue }
            // nonactivating: 앱이 앞으로 나오는 것을 macOS 가 거절해도 글쇠(Esc)를 받는다.
            let panel=SnipOverlay(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            panel.level=Pin.snipLevel; panel.isOpaque=true; panel.backgroundColor = .black; panel.hasShadow=false
            // 발표 오버레이와 같은 약속. 조각 화면 자체가 다음 캡처에 끼어들지 않게 한다.
            panel.sharingType = .none
            panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]; panel.hidesOnDeactivate=false
            let canvas=SnipView(frame:NSRect(origin:.zero,size:screen.frame.size))
            canvas.shot=NSImage(cgImage:shot,size:screen.frame.size)
            canvas.stage=screen.frame; canvas.pick=pick; pick.views.append(canvas); pick.shots.append((screen.frame,shot))
            panel.contentView=canvas
            panel.setFrame(screen.frame,display:false)
            made.append((panel,screen))
        }
        snipping=false; board?.hushed=false
        guard !made.isEmpty else {
            // 표를 들고 기다리는 확장에도 끝났다고 알린다. 알리지 않으면 사이드바가 몇 분 동안 기다린다.
            endSnip(); tell("화면을 읽지 못했습니다 · 화면 기록 권한을 확인해 주세요"); return
        }
        // 한 대라도 못 읽으면 그 모니터에서는 고를 수 없다. 조용히 넘어가지 않는다.
        if made.count < NSScreen.screens.count {
            tell("모니터 \(NSScreen.screens.count)대 중 \(made.count)대만 읽었습니다")
        }
        // 마우스가 있는 화면의 덮개가 키 창이 된다. Esc 도 그 창이 받는다.
        let here=NSEvent.mouseLocation
        let first=made.firstIndex(where:{ $0.1.frame.contains(here) }) ?? 0
        snip=made[first].0; snipPick=pick
        snipMore=made.enumerated().filter{ $0.offset != first }.map{ $0.element.0 }
        NSApp.activate(ignoringOtherApps:true)
        for panel in snipMore { panel.orderFrontRegardless() }
        made[first].0.makeKeyAndOrderFront(nil)
        made[first].0.makeFirstResponder(made[first].0.contentView)
    }
    // box 는 화면 좌표(모니터가 여러 대면 이어진 한 평면)다.
    func finishSnip(box: NSRect, shots: [(stage: NSRect, shot: CGImage)]){
        let saving=snipSave
        // endSnip 이 ‘그만둠’ 으로 알리지 않게 표를 먼저 가져온다. 결과는 아래에서 한 번만 알린다.
        let ticket=snipTicket; snipTicket=""
        endSnip()
        guard let (image,centre)=Presenter.cut(box,from:shots) else {
            tell("조금 더 넓게 끌어 주세요"); reportSnip(ticket,""); return
        }
        guard saving else {
            addPin(image,at:centre)
            return
        }
        let board=NSPasteboard.general
        board.clearContents()
        let copied=board.writeObjects([image])
        let saved=Presenter.savePin(image)
        reportSnip(ticket,saved ?? "")
        if saved != nil && copied { tell("‘캡처이미지’ 폴더에 저장하고 클립보드에 복사했습니다") }
        else if saved != nil { tell("‘캡처이미지’ 폴더에 저장했습니다") }
        else if copied { tell("클립보드에 복사했습니다 · 폴더에 저장하지 못했습니다") }
        else { tell("저장도 복사도 하지 못했습니다") }
    }
    // 멈춘 화면에서 고른 네모를 잘라 낸다. 모니터 둘에 걸쳤으면 이어 붙인다(또렷한 쪽의 픽셀 수로). 모니터가 없는 자리는 비워 둔다.
    static func cut(_ box: NSRect, from shots: [(stage: NSRect, shot: CGImage)]) -> (NSImage,NSPoint)? {
        var parts:[(area: NSRect, shot: CGImage, factor: CGFloat)]=[]
        for (stage,shot) in shots {
            let area=box.intersection(stage), factor=CGFloat(shot.width)/max(1,stage.width)
            guard area.width>=1, area.height>=1 else { continue }
            // CGImage 는 원점이 왼쪽 위, 화면 좌표는 왼쪽 아래다.
            let pixels=CGRect(x:(area.minX-stage.minX)*factor,y:(stage.maxY-area.maxY)*factor,width:area.width*factor,height:area.height*factor).integral
            if let piece=shot.cropping(to:pixels) { parts.append((area,piece,factor)) }
        }
        guard let first=parts.first else { return nil }
        let whole=parts.dropFirst().reduce(first.area){ $0.union($1.area) }, centre=NSPoint(x:whole.midX,y:whole.midY)
        if parts.count==1 { return (NSImage(cgImage:first.shot,size:whole.size),centre) }
        let factor=parts.map{ $0.factor }.max() ?? 1
        guard let space=CGColorSpace(name:CGColorSpace.displayP3),
              let ctx=CGContext(data:nil,width:Int((whole.width*factor).rounded()),height:Int((whole.height*factor).rounded()),bitsPerComponent:8,bytesPerRow:0,
                                space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.interpolationQuality = .high
        for part in parts {
            ctx.draw(part.shot,in:CGRect(x:(part.area.minX-whole.minX)*factor,y:(part.area.minY-whole.minY)*factor,width:part.area.width*factor,height:part.area.height*factor))
        }
        guard let joined=ctx.makeImage() else { return nil }
        return (NSImage(cgImage:joined,size:whole.size),centre)
    }
    func endSnip(){
        // Esc 등으로 그만두었다 — 기다리는 확장에 알린다.
        if !snipTicket.isEmpty { let ticket=snipTicket; snipTicket=""; reportSnip(ticket,"") }
        snip?.vanish(); snip=nil; snipPick=nil
        for panel in snipMore { panel.vanish() }
        snipMore=[]
        snipSave=false
        restoreAfterSnip()
    }
    func restoreAfterSnip(){
        if let (oldScale,oldFocus)=snipRestore, active {
            scale=oldScale
            if oldFocus { focus=true; view?.focus=true }
            view?.ready=true; window?.orderFrontRegardless(); updatePointer(); publishState()
            for stage in parked.values { stage.view.ready=true; stage.window.orderFrontRegardless() }
        }
        snipRestore=nil
        board?.regain()
    }
    @objc func quit(){stopAction();NSApp.terminate(nil)}
    func applicationWillTerminate(_ notification:Notification){stopAction()}
}

// MARK: 화면 조각 핀 (Snipaste 의 붙이기)
// 잘라낸 그림을 늘 위에 뜨는 작은 창으로 띄운다. 발표 기능과 부딪히지 않게 두 가지를 지킨다.
//  1) 핀은 확대 화면과 판서보다 위 레벨에 둔다. 핀보다 위는 집중 모드의 덮개(VeilWindow)와 포인터 원(RingWindow)이다.
//  2) 핀은 사용자의 화면 녹화에 담긴다(v0.36.3). 확대 화면 안에 겹쳐 그려지거나 스스로를
//     찍는 되먹임(v0.5.2 의 재캡처 증상)은 확대용 SCContentFilter 가 이 앱의 창을 빼서 막는다.
//     예전에는 창마다 sharingType = .none 을 걸어 막았는데, 그러면 녹화 영상에도 안 남았다.
enum Pin {
    static let edge: CGFloat = 3
    static let minSide: CGFloat = 40
    static let prefix = "다있쌤-핀-"
    static let maxCount = 12
    static let grip: CGFloat = 15
    // 겹침은 사용자가 정했다(2026-12-26): 위에서부터 집중 모드 > 화면 조각(핀) > 판서. 아래에서 위로 적는다.
    static var boardLevel: NSWindow.Level { NSWindow.Level(rawValue: NSWindow.Level.screenSaver.rawValue+2) }
    static var level: NSWindow.Level { NSWindow.Level(rawValue: NSWindow.Level.screenSaver.rawValue+3) }
    // 집중 모드의 덮개. 원 밖의 핀과 판서도 함께 흐리고 어둡게 한다.
    static var veilLevel: NSWindow.Level { NSWindow.Level(rawValue: NSWindow.Level.screenSaver.rawValue+4) }
    // 포인터 원은 핀과 판서보다 위다. 핀 위로 가도 어디를 가리키는지 보여야 한다(사용자 보고).
    static var ringLevel: NSWindow.Level { NSWindow.Level(rawValue: NSWindow.Level.screenSaver.rawValue+5) }
    // 조각 내기 덮개 · 쪽지 · 색 고르개 · 판서 도구 상자. 가려지면 누를 수 없으므로 집중 모드보다도 위다.
    static var snipLevel: NSWindow.Level { NSWindow.Level(rawValue: NSWindow.Level.screenSaver.rawValue+6) }
    static let lime = NSColor(calibratedRed:0.87,green:0.95,blue:0.61,alpha:1)
    static let deep = NSColor(calibratedRed:0.06,green:0.20,blue:0.16,alpha:1)
    // 손가락 아이콘 대신 글자를 쓴다. 그림 파일을 따로 넣지 않기 위해서다.
    static let tools: [String] = ["✕","✎","⛶","⧉","⬇","↻"]
    static let cropTools: [String] = ["✓","✕"]
    // 회전·뒤집기를 화면 배율 그대로 유지하며 적용한다. lockFocus 로 그리면 1배로 떨어져 흐려진다.
    static func turned(_ image: NSImage, turns: Int, flipped: Bool) -> NSImage {
        guard turns != 0 || flipped else { return image }
        guard let cg=image.cgImage(forProposedRect:nil,context:nil,hints:nil) else { return image }
        let wide=cg.width, tall=cg.height
        let swapped = turns % 2 != 0
        let outWide = swapped ? tall : wide, outTall = swapped ? wide : tall
        guard let space=cg.colorSpace ?? CGColorSpace(name:CGColorSpace.sRGB),
              let ctx=CGContext(data:nil,width:outWide,height:outTall,bitsPerComponent:8,bytesPerRow:0,
                                space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
        ctx.interpolationQuality = .high
        ctx.translateBy(x:CGFloat(outWide)/2,y:CGFloat(outTall)/2)
        ctx.rotate(by: -CGFloat(turns)*(.pi/2))
        if flipped { ctx.scaleBy(x:-1,y:1) }
        ctx.draw(cg,in:CGRect(x:-CGFloat(wide)/2,y:-CGFloat(tall)/2,width:CGFloat(wide),height:CGFloat(tall)))
        guard let made=ctx.makeImage() else { return image }
        let size = swapped ? NSSize(width:image.size.height,height:image.size.width) : image.size
        return NSImage(cgImage:made,size:size)
    }
    // 잘라낼 때도 원래 픽셀을 그대로 가져온다.
    static func cut(_ image: NSImage, to area: NSRect) -> NSImage? {
        guard let cg=image.cgImage(forProposedRect:nil,context:nil,hints:nil), image.size.width>0, image.size.height>0 else { return nil }
        let factor=CGFloat(cg.width)/image.size.width
        // CGImage 는 원점이 왼쪽 위, 그림 좌표는 왼쪽 아래다.
        let pixels=CGRect(x:area.minX*factor,y:(image.size.height-area.maxY)*factor,
                          width:area.width*factor,height:area.height*factor).integral
        guard pixels.width>=1, pixels.height>=1, let piece=cg.cropping(to:pixels) else { return nil }
        return NSImage(cgImage:piece,size:NSSize(width:area.width,height:area.height))
    }
}
final class NoticeView: NSView {
    var text=""
    var back=Pin.deep.withAlphaComponent(0.93), rim=Pin.lime.withAlphaComponent(0.85)
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect: NSRect) {
        let box=NSBezierPath(roundedRect:bounds,xRadius:11,yRadius:11)
        back.setFill(); box.fill()
        rim.setStroke(); box.lineWidth=1.5; box.stroke()
        let style=NSMutableParagraphStyle(); style.alignment = .center
        (text as NSString).draw(in:NSRect(x:10,y:bounds.midY-10,width:bounds.width-20,height:22),
            withAttributes:[.font:NSFont.boldSystemFont(ofSize:14),.foregroundColor:NSColor.white,.paragraphStyle:style])
    }
}
class PinView: NSView {
    weak var owner: PinWindow?
    var hovering = false
    var note = ""
    var noteUntil: CFAbsoluteTime = 0
    // 도구 줄에서 마우스가 올라간 단추와, 지우개가 있는 자리
    var hover: Int?
    var rubAt: NSPoint?
    // 그리는 동안 그림과 이미 그린 표시를 한 번 그려 두는 종이. 새 획을 긋는 동안 이것을 붙이기만 한다.
    var sheet: (rep: NSBitmapImageRep, size: NSSize, scale: CGFloat, turn: Int)?
    override var isOpaque: Bool { false }
    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.mouseMoved,.activeAlways,.inVisibleRect],owner:self,userInfo:nil))
    }
    override func mouseEntered(with event: NSEvent) { hovering=true; needsDisplay=true }
    override func mouseExited(with event: NSEvent) { hovering=false; hover=nil; rubAt=nil; needsDisplay=true }
    override func mouseMoved(with event: NSEvent) {
        guard let pin=owner, pin.drawing else { return }
        point(at:convert(event.locationInWindow,from:nil),pin)
    }
    // 단추 위면 그 단추의 이름을, 지우개면 닿는 크기를 보여 준다. 달라질 때만 다시 그린다.
    func point(at place: NSPoint,_ pin: PinWindow) {
        let over=pin.inkHits().firstIndex{ $0.0.contains(place) }
        let mark=(pin.tool == .eraser && !pin.picking && box.contains(place)) ? place : nil
        if over != hover || mark != rubAt { hover=over; rubAt=mark; needsDisplay=true }
    }
    // 그림이 놓이는 네모. 그리는 동안에는 그림 아래에 도구 줄이 붙으므로 창보다 작다.
    var box: NSRect {
        let area=bounds.insetBy(dx:Pin.edge,dy:Pin.edge)
        guard let pin=owner, pin.desk>0 else { return area }
        let wide=min(area.width,pin.picture.width)
        return NSRect(x:round(area.midX-wide/2),y:area.minY+pin.desk,width:wide,height:area.height-pin.desk)
    }
    // 바뀐 곳만 다시 그리라는 부탁. 핀은 작아서 통째로 그리고, 화면만 한 판서는 그 둘레만 그린다.
    func wet(_ area: NSRect) { needsDisplay=true }
    // 종이가 since 번까지 그려져 있으면 새 표시 하나만 얹는다.
    func lay(_ mark: Mark, since turn: Int) {
        guard let pin=owner, let now=sheet, now.turn==turn, now.size==box.size, let context=NSGraphicsContext(bitmapImageRep:now.rep) else { return }
        NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current=context
        pin.paint(mark,in:NSRect(origin:.zero,size:now.size))
        context.flushGraphics(); NSGraphicsContext.restoreGraphicsState()
        sheet?.turn=pin.inkTurn
    }
    func paper(_ pin: PinWindow) -> NSBitmapImageRep? {
        let box=self.box, scale=window?.backingScaleFactor ?? 2
        if let now=sheet, now.size==box.size, now.scale==scale, now.turn==pin.inkTurn { return now.rep }
        let whole=NSRect(origin:.zero,size:box.size)
        guard let rep=bitmapImageRepForCachingDisplay(in:whole), let context=NSGraphicsContext(bitmapImageRep:rep) else { return nil }
        NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current=context
        NSColor.white.setFill(); whole.fill()
        pin.shown.draw(in:whole,from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,hints:[.interpolation:NSImageInterpolation.high])
        pin.paintSettled(in:whole)
        context.flushGraphics(); NSGraphicsContext.restoreGraphicsState()
        sheet=(rep:rep,size:box.size,scale:scale,turn:pin.inkTurn)
        return rep
    }
    var glyphs: [String] { owner?.cropping == true ? Pin.cropTools : Pin.tools }
    // 작은 핀에서는 단추가 다 들어가지 않는다. 들어가는 만큼만 그린다.
    func toolRects() -> [NSRect] {
        let side: CGFloat = 26, gap: CGFloat = 2
        let room = box.width - 6
        let fits = max(1, min(glyphs.count, Int((room+gap)/(side+gap))))
        let total = CGFloat(fits)*side + CGFloat(fits-1)*gap
        var x = max(Pin.edge, bounds.maxX-Pin.edge-total)
        let y = bounds.maxY-Pin.edge-side
        var boxes: [NSRect] = []
        for _ in 0..<fits { boxes.append(NSRect(x:x,y:y,width:side,height:side)); x += side+gap }
        return boxes
    }
    func flash(_ text: String) {
        note=text; noteUntil=CFAbsoluteTimeGetCurrent()+1.6; needsDisplay=true
        // 시간이 지나면 스스로 지운다. 예전에는 마우스가 다시 지나갈 때까지 남아 있었다.
        DispatchQueue.main.asyncAfter(deadline:.now()+1.7) { [weak self] in
            if let me=self, !me.note.isEmpty, CFAbsoluteTimeGetCurrent()>=me.noteUntil { me.note=""; me.needsDisplay=true }
        }
    }
    override func draw(_ dirtyRect: NSRect) {
        guard let pin=owner else { return }
        let outline = NSBezierPath(roundedRect:box,xRadius:5,yRadius:5)
        if pin.folded {
            Pin.deep.withAlphaComponent(0.92).setFill(); outline.fill()
            " ▣ 접은 핀 · 두 번 눌러 펼치기 ".draw(at:NSPoint(x:box.minX+8,y:box.midY-8),
                withAttributes:[.font:NSFont.boldSystemFont(ofSize:12),.foregroundColor:NSColor.white])
        } else {
            NSGraphicsContext.saveGraphicsState()
            outline.addClip()
            if pin.drawing, let rep=paper(pin) {
                rep.draw(in:box)
                if let index=pin.aside, index<pin.marks.count { pin.paint(pin.marks[index],in:box) }
                if let mark=pin.live { pin.paint(mark,in:box) }
            } else {
                NSColor.white.setFill(); box.fill()
                pin.shown.draw(in:box,from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,
                               hints:[.interpolation:NSImageInterpolation.high])
                pin.paintMarks(in:box)
            }
            if pin.cropping { drawCrop(pin) }
            NSGraphicsContext.restoreGraphicsState()
        }
        // 클릭 통과 중인 핀은 눌러도 반응하지 않는다. 테두리 색으로 그 사실을 계속 보여 준다.
        let border = pin.cropping ? Pin.lime
                   : pin.through ? NSColor(calibratedRed:0.99,green:0.71,blue:0.25,alpha:0.95)
                                 : Pin.lime.withAlphaComponent(0.95)
        border.setStroke(); outline.lineWidth=Pin.edge; outline.stroke()
        // 손잡이와 도구 줄은 그림 바깥에도 걸치므로 그림 모양으로 자르지 않고 그린다.
        if pin.drawing { drawInk(pin); return }
        if (hovering || pin.cropping) && !pin.folded && !pin.through && !pin.drawing {
            let boxes=toolRects()
            for (index,rect) in boxes.enumerated() {
                let chip=NSBezierPath(roundedRect:rect,xRadius:5,yRadius:5)
                (index==0 && pin.cropping ? Pin.lime : Pin.deep.withAlphaComponent(0.86)).setFill(); chip.fill()
                let style=NSMutableParagraphStyle(); style.alignment = .center
                (glyphs[index] as NSString).draw(in:NSRect(x:rect.minX,y:rect.midY-9,width:rect.width,height:18),
                    withAttributes:[.font:NSFont.boldSystemFont(ofSize:13),
                                    .foregroundColor:(index==0 && pin.cropping ? Pin.deep : NSColor.white),
                                    .paragraphStyle:style])
            }
            let tip = pin.cropping ? " 모퉁이를 끌어 자를 부분을 정하세요 · Return 자르기 · Esc 취소 "
                                   : " 끌어서 이동 · 휠 크기 · ⌘휠 투명 · 오른쪽 클릭 메뉴 "
            tip.draw(at:NSPoint(x:box.minX+4,y:box.minY+4),
                     withAttributes:[.font:NSFont.systemFont(ofSize:11),.foregroundColor:NSColor.white,
                                     .backgroundColor:NSColor.black.withAlphaComponent(0.72)])
        }
        if !note.isEmpty && CFAbsoluteTimeGetCurrent() < noteUntil {
            (" "+note+" ").draw(at:NSPoint(x:box.minX+6,y:box.maxY-24),
                withAttributes:[.font:NSFont.boldSystemFont(ofSize:12),.foregroundColor:NSColor.white,
                                .backgroundColor:Pin.deep.withAlphaComponent(0.92)])
        }
    }
    func drawCrop(_ pin: PinWindow) {
        let area=pin.cropBox
        NSColor.black.withAlphaComponent(0.55).setFill()
        let outside=NSBezierPath(rect:box)
        outside.append(NSBezierPath(rect:area))
        outside.windingRule = .evenOdd
        outside.fill()
        outside.windingRule = .nonZero
        Pin.lime.setStroke()
        let frame=NSBezierPath(rect:area); frame.lineWidth=2; frame.stroke()
        // 삼등분 선. 무엇을 남길지 눈으로 잡기 쉬워진다.
        Pin.lime.withAlphaComponent(0.35).setStroke()
        let guides=NSBezierPath(); guides.lineWidth=1
        for step in 1...2 {
            let fx=area.minX+area.width*CGFloat(step)/3, fy=area.minY+area.height*CGFloat(step)/3
            guides.move(to:NSPoint(x:fx,y:area.minY)); guides.line(to:NSPoint(x:fx,y:area.maxY))
            guides.move(to:NSPoint(x:area.minX,y:fy)); guides.line(to:NSPoint(x:area.maxX,y:fy))
        }
        guides.stroke()
        for corner in pin.cropCorners() {
            Pin.lime.setFill(); NSBezierPath(roundedRect:corner,xRadius:3,yRadius:3).fill()
            Pin.deep.setStroke()
            let mark=NSBezierPath(roundedRect:corner,xRadius:3,yRadius:3); mark.lineWidth=1.5; mark.stroke()
        }
        let ratio=pin.shown.size.width/max(1,box.width)
        let label=" \(Int(area.width*ratio)) × \(Int(area.height*ratio)) "
        label.draw(at:NSPoint(x:area.minX+2,y:area.maxY+4>box.maxY-18 ? area.minY-18 : area.maxY+4),
                   withAttributes:[.font:NSFont.boldSystemFont(ofSize:11),.foregroundColor:Pin.deep,.backgroundColor:Pin.lime])
    }
    // 고른 표시의 테두리와 손잡이, 글상자의 손잡이. 판서도 같은 것을 쓴다.
    func drawHandles(_ pin: PinWindow) {
        // 고쳐 쓰는 중인 글상자에는 테두리와 크기 손잡이를 보여 준다.
        if let frame=pin.chosenFrame(), pin.editor == nil {
            Pin.lime.setStroke()
            let edge=NSBezierPath(rect:frame); edge.lineWidth=1.5
            edge.setLineDash([4,3],count:2,phase:0); edge.stroke()
            for grip in pin.cornerGrips() {
                Pin.lime.setFill(); NSBezierPath(roundedRect:grip,xRadius:2,yRadius:2).fill()
                Pin.deep.setStroke()
                let ring=NSBezierPath(roundedRect:grip,xRadius:2,yRadius:2); ring.lineWidth=1; ring.stroke()
            }
            if let drop=pin.chosenDropGrip() {
                NSColor(calibratedRed:0.80,green:0.28,blue:0.22,alpha:1).setFill()
                NSBezierPath(roundedRect:drop,xRadius:3,yRadius:3).fill()
                let mark:[NSAttributedString.Key:Any]=[.font:NSFont.boldSystemFont(ofSize:9),.foregroundColor:NSColor.white]
                ("✕" as NSString).draw(at:NSPoint(x:drop.minX+3,y:drop.minY+1),withAttributes:mark)
            }
        }
        if pin.editor != nil {
            // 테두리는 그리지 않는다. 커서와 두 손잡이만으로 자리를 알 수 있다.
            if let grip=pin.sizeGrip() {
                Pin.lime.setFill(); NSBezierPath(roundedRect:grip,xRadius:3,yRadius:3).fill()
                let mark:[NSAttributedString.Key:Any]=[.font:NSFont.boldSystemFont(ofSize:9),.foregroundColor:Pin.deep]
                ("⇲" as NSString).draw(at:NSPoint(x:grip.minX+2,y:grip.minY+1),withAttributes:mark)
            }
            if let drop=pin.dropGrip() {
                NSColor(calibratedRed:0.80,green:0.28,blue:0.22,alpha:1).setFill()
                NSBezierPath(roundedRect:drop,xRadius:3,yRadius:3).fill()
                let mark:[NSAttributedString.Key:Any]=[.font:NSFont.boldSystemFont(ofSize:9),.foregroundColor:NSColor.white]
                ("✕" as NSString).draw(at:NSPoint(x:drop.minX+3,y:drop.minY+1),withAttributes:mark)
            }
        }
    }
    func drawInk(_ pin: PinWindow) {
        drawHandles(pin)
        if let at=rubAt {
            let ring=NSBezierPath(ovalIn:NSRect(x:at.x-Ink.rub,y:at.y-Ink.rub,width:Ink.rub*2,height:Ink.rub*2))
            NSColor.white.withAlphaComponent(0.55).setFill(); ring.fill()
            Pin.deep.setStroke(); ring.lineWidth=1.5; ring.stroke()
        }
        let strip=NSRect(x:Pin.edge,y:Pin.edge,width:bounds.width-Pin.edge*2,height:Ink.strip.height-3)
        NSColor(calibratedRed:0.05,green:0.14,blue:0.11,alpha:0.95).setFill()
        NSBezierPath(roundedRect:strip,xRadius:6,yRadius:6).fill()
        let style=NSMutableParagraphStyle(); style.alignment = .center
        let hits=pin.inkHits()
        for (index,(rect,act)) in hits.enumerated() {
            var on=false, face=NSColor.white, back=NSColor.white.withAlphaComponent(index==hover ? 0.32 : 0.16)
            var glyph="", isColor=false, icon: Mark.Kind?
            switch act {
            case .pick:
                on = pin.picking
                glyph="↖"
            case .tool(let kind):
                on = !pin.picking && pin.tool==kind
                glyph = Ink.tools.first(where:{$0.0==kind})?.1 ?? ""
                if glyph.isEmpty { icon=kind }
            case .color(let index):
                back=Ink.inks[index]; on = pin.inkIndex==index; isColor=true
            case .heft(let index):
                on = pin.heftIndex==index; glyph = ["·","•","●"][index]
            case .undo: glyph="↶"; if pin.past.isEmpty { face=NSColor.white.withAlphaComponent(0.35) }
            case .done: glyph="✓ 마침"; back=Pin.lime; face=Pin.deep
            case .cancel: glyph="⌫"
            }
            let chip=NSBezierPath(roundedRect:rect,xRadius:5,yRadius:5)
            // 색 칩은 색 자체가 보여야 한다. 고른 표시는 테두리로만 한다.
            (isColor || !on ? back : Pin.lime).setFill(); chip.fill()
            if on {
                if isColor {
                    NSColor.white.setStroke()
                    let inner=NSBezierPath(roundedRect:rect.insetBy(dx:2.5,dy:2.5),xRadius:4,yRadius:4)
                    inner.lineWidth=2; inner.stroke()
                }
                Pin.deep.setStroke(); chip.lineWidth=1.5; chip.stroke()
            }
            if let icon=icon { Ink.paintIcon(icon,in:rect,face:on ? Pin.deep : face) }
            if !glyph.isEmpty {
                (glyph as NSString).draw(in:NSRect(x:rect.minX,y:rect.midY-8,width:rect.width,height:16),
                    withAttributes:[.font:NSFont.boldSystemFont(ofSize:glyph.count>2 ? 11 : 13),
                                    .foregroundColor:(on ? Pin.deep : face),.paragraphStyle:style])
            }
        }
        // 맨 아랫줄 안내: 올려 둔 단추 > 방금 한 일 > 지금 도구. 그림 위에 글을 띄우지 않는다.
        let fresh = !note.isEmpty && CFAbsoluteTimeGetCurrent()<noteUntil
        let text: String
        if let index=hover, index<hits.count { text=Ink.hint(hits[index].1) }
        else if fresh { text=note }
        else { text=Ink.hint(pin.picking ? .pick : .tool(pin.tool)) }
        let line=NSMutableParagraphStyle(); line.lineBreakMode = .byTruncatingTail
        (text as NSString).draw(in:NSRect(x:strip.minX+6,y:strip.minY+2,width:strip.width-12,height:16),
            withAttributes:[.font:NSFont.systemFont(ofSize:11),.foregroundColor:NSColor.white.withAlphaComponent(0.92),.paragraphStyle:line])
    }
    override func mouseDown(with event: NSEvent) {
        guard let pin=owner else { return }
        // performDrag 는 창을 키 창으로 만들지 않는다. 그래서 핀을 눌러도 키보드가 이 핀으로 오지 않아
        // t·c·s·1·2·3·0·Space·Esc 가 전부 먹통이었다. 누르는 순간 키 창으로 삼는다.
        if !pin.isKeyWindow { pin.makeKeyAndOrderFront(nil) }
        let point=convert(event.locationInWindow,from:nil)
        if pin.drawing {
            // 그리는 중에도 옮길 수 있어야 한다. ⌘ 을 누른 채 끌면 그린 그대로 따라온다.
            if event.modifierFlags.contains(.command) { pin.performDrag(with:event); return }
            pin.toned=nil; pin.squared=event.modifierFlags.contains(.shift)
            for (rect,act) in pin.inkHits() where rect.contains(point) { pin.inkTap(act); return }
            if pin.picking {
                // 고른 것의 모퉁이를 잡으면 크기, 안쪽을 잡으면 이동, 빈 곳이면 고르기 해제.
                if let index=pin.chosen, index<pin.marks.count {
                    for (corner,grip) in pin.cornerGrips().enumerated() where grip.contains(point) {
                        pin.remember(); pin.aside=index
                        pin.stretching=(index:index,corner:corner,box:pin.markBox(pin.marks[index]),origin:pin.marks[index]); return
                    }
                }
                if let drop=pin.chosenDropGrip(), drop.contains(point) { pin.dropChosen(); return }
                guard box.contains(point), let index=pin.markHit(point) else {
                    pin.chosen=nil; needsDisplay=true
                    if !box.contains(point) { pin.performDrag(with:event) }
                    return
                }
                pin.chosen=index; pin.remember(); pin.aside=index
                pin.shifting=(index:index,grab:point,origin:pin.marks[index],moved:false)
                needsDisplay=true
                return
            }
            if let drop=pin.dropGrip(), drop.contains(point) { pin.dropEditing(); return }
            // 크기 손잡이를 끌면 글자가 커지고 작아진다.
            if let grip=pin.sizeGrip(), grip.contains(point), let index=pin.editing, index < pin.marks.count {
                pin.sizing=(index:index,grab:point,size:pin.marks[index].size); return
            }
            // 도구 줄의 빈 곳과 그림 바깥은 그리는 곳이 아니다. 끌면 핀이 옮겨진다.
            if !box.contains(point) { pin.performDrag(with:event); return }
            // 이미 쓴 글을 누르면 고쳐 쓰고, 끌면 옮긴다.
            if pin.tool == .text, var index=pin.textHit(point) {
                // 빈 글상자를 닫으면 그 표시가 지워져 뒤의 번호가 한 칸씩 당겨진다. 다시 찾는다.
                if pin.editing != index {
                    pin.closeEditor(keep:true)
                    guard let again=pin.textHit(point) else { pin.inkBegin(at:point); return }
                    index=again
                    pin.remember()
                }
                pin.moving=(index:index,grab:point,from:pin.marks[index].from); return
            }
            pin.closeEditor(keep:true)
            pin.inkBegin(at:point); return
        }
        if (hovering || pin.cropping) && !pin.folded && !pin.through {
            for (index,rect) in toolRects().enumerated() where rect.contains(point) {
                if pin.cropping { index==0 ? pin.applyCrop() : pin.cancelCrop() }
                else {
                    switch index {
                    case 0: pin.close()
                    case 1: pin.beginDraw()
                    case 2: pin.beginCrop()
                    case 3: pin.copyOut()
                    case 4: pin.saveOut()
                    default: pin.rotate(1)
                    }
                }
                return
            }
        }
        if pin.cropping { pin.cropGrab(at:point); return }
        if event.clickCount >= 2 { pin.toggleFold(); return }
        pin.performDrag(with:event)
    }
    override func mouseDragged(with event: NSEvent) {
        guard let pin=owner else { return }
        let point=convert(event.locationInWindow,from:nil)
        if pin.drawing {
            pin.squared=event.modifierFlags.contains(.shift)
            if pin.tool == .eraser || pin.onScreen { self.point(at:point,pin) }
            if let job=pin.stretching {
                let here=pin.toImage(point), box=job.box
                // 잡은 모퉁이의 맞은편은 고정. 0 왼아래 1 오른아래 2 왼위 3 오른위
                let anchor=NSPoint(x:(job.corner==0 || job.corner==2) ? box.maxX : box.minX,
                                   y:(job.corner==0 || job.corner==1) ? box.maxY : box.minY)
                let fresh=NSRect(x:min(anchor.x,here.x),y:min(anchor.y,here.y),width:abs(here.x-anchor.x),height:abs(here.y-anchor.y))
                pin.stretchMark(job.index,origin:job.origin,from:box,to:fresh,anchor:anchor)
                needsDisplay=true; return
            }
            if let job=pin.shifting {
                // 늘 처음 자리에서 셈한다. 조금 떨린 것은 옮긴 것으로 치지 않는다.
                guard job.moved || abs(point.x-job.grab.x)>2 || abs(point.y-job.grab.y)>2, job.index<pin.marks.count else { return }
                let a=pin.toImage(job.grab), b=pin.toImage(point)
                pin.shifting?.moved=true
                pin.marks[job.index]=job.origin
                pin.shiftMark(job.index,by:NSPoint(x:b.x-a.x,y:b.y-a.y))
                needsDisplay=true; return
            }
            if let job=pin.sizing {
                // 오른쪽·아래로 끌수록 커진다.
                let step=(point.x-job.grab.x)-(point.y-job.grab.y)
                pin.setTextSize(job.index,to:job.size+step*0.6*pin.fine); return
            }
            if let job=pin.moving {
                let a=pin.toImage(job.grab), b=pin.toImage(point)
                pin.moveText(job.index,to:NSPoint(x:job.from.x+b.x-a.x,y:job.from.y+b.y-a.y)); return
            }
            pin.inkMove(to:point); return
        }
        guard pin.cropping else { return }
        pin.cropMove(to:point)
    }
    override func mouseUp(with event: NSEvent) {
        guard let pin=owner else { return }
        let point=convert(event.locationInWindow,from:nil)
        if pin.drawing {
            if let job=pin.stretching {
                pin.stretching=nil; pin.aside=nil; pin.remakeTile(job.index); pin.settle(); return
            }
            if let job=pin.shifting {
                pin.shifting=nil; pin.aside=nil
                if job.moved { pin.remakeTile(job.index) }
                pin.settle()
                // 글상자는 제자리에서 떼면 고쳐 쓰기로 들어간다. 옮긴 뒤에 열리면 안 된다.
                if !job.moved, job.index < pin.marks.count, pin.marks[job.index].kind == .text { pin.openEditor(job.index) }
                return
            }
            if pin.sizing != nil { pin.sizing=nil; return }
            if let job=pin.moving {
                pin.moving=nil
                // 제자리에서 뗐으면 옮긴 것이 아니라 고쳐 쓰겠다는 뜻이다.
                let still=abs(point.x-job.grab.x)<3 && abs(point.y-job.grab.y)<3
                if pin.editing != job.index {
                    if still, job.index<pin.marks.count { pin.marks[job.index].from=job.from }
                    pin.settle()
                    if still { pin.openEditor(job.index) }
                }
                return
            }
            pin.inkFinish(); return
        }
        pin.cropRelease()
    }
    override func rightMouseDown(with event: NSEvent) {
        guard let pin=owner, !pin.cropping, !pin.drawing else { return }
        NSMenu.popUpContextMenu(pin.buildMenu(),with:event,for:self)
    }
    override func scrollWheel(with event: NSEvent) {
        guard let pin=owner, !pin.cropping, !pin.drawing else { return }
        let step=event.scrollingDeltaY
        guard step != 0 else { return }
        if event.modifierFlags.contains(.command) { pin.setShade(pin.shade+(step>0 ? 0.06 : -0.06)) }
        else { pin.setZoom(pin.zoom*(step>0 ? 1.06 : 1/1.06)) }
    }
    override func keyDown(with event: NSEvent) {
        guard let pin=owner else { return }
        if pin.drawing {
            // 글상자가 열려 있으면 키는 글상자 것이다. 여기까지 오지도 않는다.
            if pin.editing != nil { super.keyDown(with:event); return }
            // 고른 것이 있으면 Delete 로 지운다.
            if pin.picking, pin.chosen != nil, event.keyCode==51 || event.keyCode==117 {
                pin.dropChosen(); return
            }
            if let board=pin as? BoardWindow, board.key(event) { return }
            switch event.keyCode {
            // 나가는 길은 모두 '그린 것을 남기고' 나간다. 그래야 그대로 옮길 수 있다.
            case 36,76,53: pin.endDraw(keep:true)     // Return · Enter · Esc
            case 6 where event.modifierFlags.contains(.shift): pin.redo()   // Shift+z 다시 하기
            // 도구는 단추와 같은 길로 고른다. 예전에는 ↖ 고르기 중에 키를 눌러도 고르기가 풀리지 않았다.
            case 6: pin.undo()                        // z 되돌리기
            case 9: pin.inkTap(.pick)                 // v
            case 35: pin.inkTap(.tool(.pen))          // p
            case 37: pin.inkTap(.tool(.line))         // l
            case 0: pin.inkTap(.tool(.arrow))         // a
            case 31: pin.inkTap(.tool(.ellipse))      // o
            case 15: pin.inkTap(.tool(.rect))         // r
            case 46: pin.inkTap(.tool(.mosaic))       // m
            case 17: pin.inkTap(.tool(.text))         // t
            case 8: pin.inkTap(.tool(.stamp))         // c
            case 14: pin.inkTap(.tool(.eraser))       // e
            default: super.keyDown(with:event)
            }
            pin.canvas?.needsDisplay=true
            return
        }
        if pin.cropping {
            switch event.keyCode {
            case 36,76: pin.applyCrop()       // Return · Enter
            case 53: pin.cancelCrop()         // Esc
            default: super.keyDown(with:event)
            }
            return
        }
        switch event.keyCode {
        case 53: pin.close()                      // Esc
        case 49: pin.toggleFold()                 // Space
        case 18: pin.rotate(-1)                   // 1
        case 19: pin.rotate(1)                    // 2
        case 20: pin.flipped = !pin.flipped; pin.rebuild()   // 3
        case 29: pin.reset()                      // 0
        case 8: pin.copyOut()                     // c
        case 1: pin.saveOut()                     // s
        case 17: pin.setThrough(true)             // t
        case 7: pin.beginCrop()                   // x
        case 2: pin.beginDraw()                   // d
        default: super.keyDown(with:event)
        }
    }
}
// 예전에는 keyDown 의 event.characters 를 그대로 붙여 글자를 만들었다. 한글·일본어·중국어는
// 그 방식으로는 조합이 되지 않는다. macOS 는 자모를 하나씩 따로 주기 때문에 '가' 가 'ㄱㅏ' 로
// 남았고, Windows 는 조합 중인 글자에 WM_CHAR 를 주지 않아 아예 한 글자도 들어가지 않았다.
// 이제 진짜 글상자를 얹는다. 조합도 줄바꿈도 되돌리기도 운영체제가 해 준다.
final class InkText: NSTextView {
    weak var pin: PinWindow?
    override func keyDown(with event: NSEvent) {
        // Esc 로 끝낸다. Return 은 줄바꿈이어야 하므로 여기서 가로채지 않는다.
        if event.keyCode == 53 { pin?.closeEditor(keep:true); return }
        super.keyDown(with:event)
    }
    override func didChangeText() {
        super.didChangeText()
        pin?.editorGrew()
    }
}

class PinWindow: NSPanel {
    // 화면 판서(BoardWindow)인가. 도구 줄 · 끌어 옮기기 · 그림에 굽기처럼 핀에만 있는 일을 가려낸다.
    var onScreen: Bool { false }
    func makeCanvas() -> PinView { PinView(frame:NSRect(x:0,y:0,width:80,height:60)) }
    var hefts: [(CGFloat,CGFloat)] { Ink.hefts }
    var source: NSImage
    // 회전·뒤집기를 미리 적용해 둔 그림. 화면에 그리는 것도 자르는 것도 모두 이것을 기준으로 한다.
    var shown: NSImage { didSet { inkTurn+=1 } }
    weak var host: Presenter?
    var zoom: CGFloat = 1
    var turns = 0
    var flipped = false
    var shade: CGFloat = 1
    var through = false
    var folded = false
    var cropping = false
    var cropBox = NSRect.zero
    var grabbed = -1            // -1 없음, 0~3 모퉁이, 4 안쪽 이동, 5 새로 그리기
    // 조각 위에 그리기
    var drawing = false
    // 끌고 있는 표시(aside)는 종이에 없으므로, 그것이 바뀌는 동안에는 종이를 다시 만들지 않는다.
    var marks: [Mark] = [] { didSet { if aside == nil { inkTurn+=1 } } }
    var live: Mark? = nil
    var aside: Int? = nil { didSet { if aside != oldValue { inkTurn+=1 } } }
    // 종이(PinView.sheet)를 다시 만들어야 하는지 가리는 번호. 그림이나 표시가 바뀌면 올라간다.
    var inkTurn = 0
    // 되돌리기. 바꾸기 전 모습을 통째로 담는다(값 형식이라 바뀌지 않은 것은 나눠 쓴다).
    var past: [[Mark]] = []
    var future: [[Mark]] = []     // 되돌린 것을 다시 하기
    var spare: [[Mark]] = []      // 바뀐 것이 없는 걸음이면 future 를 도로 채워 넣으려고 들고 있는다
    var spareInk = 1              // 형광펜과 나머지 도구는 색을 따로 기억한다(형광펜은 노랑에서 시작)
    var squared = false           // Shift 를 누른 채 끄는 중. 반듯한 선 · 정사각형 · 동그란 원
    var straight = false          // 펜 획을 Shift 를 누른 채 시작했는가
    var fading = false            // 긋는 중인 획이 ‘사라지는 펜’ 인가
    // 마지막으로 그려 넣은 그림과 그 전 그림 · 표시. 다시 그리기로 들어가면 이어서 고칠 수 있다.
    var baked: (base:NSImage, flat:NSImage, marks:[Mark])? = nil
    // 도구 줄을 붙이느라 비키거나 줄이기 전의 크기와 자리
    var home: (zoom:CGFloat, centre:NSPoint, begun:NSPoint)? = nil
    var desk: CGFloat = 0         // 지금 창 아래에 붙어 있는 도구 줄의 높이
    var rubbing: NSPoint? = nil   // 지우개가 지나온 마지막 자리(그림 좌표)
    var toned: Int? = nil         // 색 고르개로 칠하고 있는 표시
    var palette = false           // 이 핀이 색 고르개를 열었는지
    var editor: InkText? = nil
    var editing: Int? = nil { didSet { if editing != oldValue { inkTurn+=1 } } }   // 지금 고쳐 쓰는 글상자
    var textTop = NSPoint.zero    // 글상자의 왼쪽 위 (화면 좌표). 줄이 늘면 아래로 자란다.
    var moving: (index:Int, grab:NSPoint, from:NSPoint)? = nil
    // 고르기. 이미 그린 것을 눌러 고르고, 끌어 옮기고, 모퉁이로 크기를 바꾸고, 지운다.
    var picking = false
    var chosen: Int? = nil
    var shifting: (index:Int, grab:NSPoint, origin:Mark, moved:Bool)? = nil
    var stretching: (index:Int, corner:Int, box:NSRect, origin:Mark)? = nil
    var sizing: (index:Int, grab:NSPoint, size:CGFloat)? = nil
    var tool: Mark.Kind = .pen
    var inkIndex = 0
    var heftIndex = 1
    var grabFrom = NSPoint.zero
    var grabBox = NSRect.zero
    init(image: NSImage, host: Presenter, centre: NSPoint) {
        self.source=image; self.shown=image; self.host=host
        super.init(contentRect:NSRect(x:0,y:0,width:80,height:60),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isOpaque=false; backgroundColor = .clear; hasShadow=true
        // sharingType 은 건드리지 않는다 — 핀은 **화면 녹화에 담겨야 한다**(사용자 보고).
        // 확대 화면에 겹쳐 그려지는 일은 SCContentFilter 가 이 앱을 빼는 것으로 막는다.
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
        hidesOnDeactivate=false; isMovableByWindowBackground=false; isFloatingPanel=true
        // isFloatingPanel 을 켜면 창 레벨이 floating 으로 되돌아간다. 그러면 발표 오버레이
        // (screenSaver) 보다 아래로 내려가 확대 중에 핀이 가려진다. 레벨은 반드시 그 뒤에 정한다.
        level=Pin.level
        // 닫을 때 AppKit 이 바로 해제하면 메뉴가 잡고 있는 사이에 사라질 수 있다. ARC 에 맡긴다.
        isReleasedWhenClosed=false
        let canvas=makeCanvas(); canvas.owner=self; contentView=canvas
        // 화면보다 큰 조각은 처음부터 줄여서 띄운다.
        if let screen=NSScreen.screens.first(where:{$0.frame.contains(centre)}) ?? NSScreen.main {
            let room=screen.visibleFrame.insetBy(dx:24,dy:24)
            zoom=min(1,min(room.width/max(1,image.size.width),room.height/max(1,image.size.height)))
        }
        layout(centre:centre)
    }
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    var canvas: PinView? { contentView as? PinView }
    var natural: NSSize { shown.size }
    func rebuild(centre: NSPoint? = nil) {
        shown=Pin.turned(source,turns:turns,flipped:flipped)
        layout(centre:centre); canvas?.needsDisplay=true
    }
    // 그림이 화면에서 차지하는 크기와 가운데. 도구 줄은 셈에 넣지 않는다.
    var picture: NSSize { NSSize(width:round(max(Pin.minSide,natural.width*zoom)),height:round(max(Pin.minSide,natural.height*zoom))) }
    var pictureCentre: NSPoint { NSPoint(x:frame.midX,y:frame.midY+desk/2) }
    func layout(centre: NSPoint? = nil) {
        let middle=centre ?? pictureCentre
        desk = drawing && !folded ? Ink.strip.height : 0
        let pic=picture
        let size=folded ? NSSize(width:220,height:32)
                        : NSSize(width:max(pic.width,desk>0 ? Ink.strip.width : 0)+Pin.edge*2,height:pic.height+desk+Pin.edge*2)
        var next=NSRect(x:round(middle.x-size.width/2),y:round(middle.y-(size.height+desk)/2),width:size.width,height:size.height)
        if desk>0 {
            // 그리는 동안에는 도구 줄까지 다 보여야 한다. 그림이 있는 모니터 안으로 들인다.
            if let room=(NSScreen.screens.first(where:{$0.frame.contains(middle)}) ?? NSScreen.main)?.visibleFrame {
                next.origin.x=max(room.minX,min(next.origin.x,room.maxX-next.width))
                next.origin.y=max(room.minY,min(next.origin.y,room.maxY-next.height))
            }
        } else if let screen=NSScreen.screens.first(where:{$0.frame.intersects(next)}) ?? NSScreen.main {
            // 핀이 화면 밖으로 완전히 나가면 다시 잡을 수 없다. 늘 일부는 보이게 끌어 둔다.
            let room=screen.visibleFrame
            next.origin.x=min(max(next.origin.x,room.minX-next.width+60),room.maxX-60)
            next.origin.y=min(max(next.origin.y,room.minY-next.height+60),room.maxY-40)
        }
        setFrame(next,display:true)
        canvas?.frame=NSRect(origin:.zero,size:next.size)
        canvas?.needsDisplay=true
    }
    func refresh() { layout(); canvas?.needsDisplay=true }
    func setZoom(_ wanted: CGFloat) {
        let room=(NSScreen.screens.first(where:{$0.frame.intersects(frame)}) ?? NSScreen.main)?.visibleFrame.size ?? NSSize(width:1200,height:800)
        let biggest=min(6,max(1,min(room.width/max(1,natural.width),room.height/max(1,natural.height))))
        let smallest=Pin.minSide/max(natural.width,natural.height)
        zoom=max(smallest,min(biggest,wanted)); refresh()
    }
    func setShade(_ wanted: CGFloat) { shade=max(0.25,min(1,wanted)); alphaValue=shade; canvas?.flash(String(format:"불투명 %.0f%%",Double(shade*100))) }
    func rotate(_ step: Int) { turns=((turns+step) % 4 + 4) % 4; rebuild() }
    func reset() { zoom=1; turns=0; flipped=false; setShade(1); setThrough(false); folded=false; cropping=false; rebuild() }
    func toggleFold() { if cropping || drawing { return }; folded = !folded; refresh() }
    func setThrough(_ wanted: Bool) {
        // 그리는 중에 밖에서(단축키 · 사이드바) 켜도 그린 것은 남긴다. 예전에는 말없이 버렸고 글상자도 화면에 남았다.
        // 그림에 넣지 못해 아직 그리는 중이면 켜지 않는다. 켜면 그린 것을 살릴 단추를 누를 수 없다.
        if wanted { endDraw(keep:true); if drawing { return } }
        through=wanted; ignoresMouseEvents=wanted
        // 통과를 켜면 이 핀은 더 이상 클릭을 받지 않는다. 되돌리는 길을 반드시 알려 준다.
        if wanted { cropping=false; canvas?.flash("클릭 통과 켜짐 · 휠로 투명도 · 사이드바나 메뉴에서 해제") }
        canvas?.needsDisplay=true
        // 핀에서 직접 켜고 끈 것도 사이드바 셈과 휠 가로채기에 반영되어야 한다.
        host?.publishState()
    }
    // MARK: 모퉁이로 잘라내기
    func beginCrop() {
        guard !through, !folded, !drawing else { return }
        cropping=true
        cropBox=(canvas?.box ?? .zero).insetBy(dx:0,dy:0)
        grabbed = -1
        makeKeyAndOrderFront(nil)
        canvas?.needsDisplay=true
    }
    func cancelCrop() { cropping=false; grabbed = -1; canvas?.needsDisplay=true }
    func cropCorners() -> [NSRect] {
        let g=Pin.grip, a=cropBox
        return [NSRect(x:a.minX-g/2,y:a.minY-g/2,width:g,height:g),   // 0 왼쪽 아래
                NSRect(x:a.maxX-g/2,y:a.minY-g/2,width:g,height:g),   // 1 오른쪽 아래
                NSRect(x:a.maxX-g/2,y:a.maxY-g/2,width:g,height:g),   // 2 오른쪽 위
                NSRect(x:a.minX-g/2,y:a.maxY-g/2,width:g,height:g)]   // 3 왼쪽 위
    }
    func cropGrab(at point: NSPoint) {
        grabFrom=point; grabBox=cropBox
        for (index,corner) in cropCorners().enumerated() where corner.contains(point) { grabbed=index; return }
        if cropBox.contains(point) { grabbed=4; return }
        // 바깥을 끌면 그 자리에서 새로 잡는다.
        grabbed=5; cropBox=NSRect(origin:point,size:.zero)
    }
    func cropMove(to point: NSPoint) {
        guard grabbed >= 0, let limit=canvas?.box else { return }
        let x=min(max(point.x,limit.minX),limit.maxX), y=min(max(point.y,limit.minY),limit.maxY)
        var next=cropBox
        switch grabbed {
        case 0: next=NSRect(x:x,y:y,width:grabBox.maxX-x,height:grabBox.maxY-y)
        case 1: next=NSRect(x:grabBox.minX,y:y,width:x-grabBox.minX,height:grabBox.maxY-y)
        case 2: next=NSRect(x:grabBox.minX,y:grabBox.minY,width:x-grabBox.minX,height:y-grabBox.minY)
        case 3: next=NSRect(x:x,y:grabBox.minY,width:grabBox.maxX-x,height:y-grabBox.minY)
        case 4:
            let dx=x-grabFrom.x, dy=y-grabFrom.y
            next=grabBox.offsetBy(dx:dx,dy:dy)
            next.origin.x=min(max(next.minX,limit.minX),limit.maxX-next.width)
            next.origin.y=min(max(next.minY,limit.minY),limit.maxY-next.height)
        default:
            next=NSRect(x:min(grabFrom.x,x),y:min(grabFrom.y,y),width:abs(x-grabFrom.x),height:abs(y-grabFrom.y))
        }
        // 뒤집힌 사각형은 정상 방향으로 되돌린다.
        if next.width < 0 { next=NSRect(x:next.maxX,y:next.minY,width:-next.width,height:next.height) }
        if next.height < 0 { next=NSRect(x:next.minX,y:next.maxY,width:next.width,height:-next.height) }
        cropBox=next.intersection(limit)
        canvas?.needsDisplay=true
    }
    func cropRelease() { grabbed = -1 }
    func applyCrop() {
        guard cropping, let limit=canvas?.box else { return }
        let area=cropBox.intersection(limit)
        guard area.width >= 10, area.height >= 10 else { canvas?.flash("자를 부분이 너무 작습니다"); return }
        // 화면 상자 좌표를 그림 좌표로 옮긴다.
        let across=shown.size.width/max(1,limit.width), down=shown.size.height/max(1,limit.height)
        let inImage=NSRect(x:(area.minX-limit.minX)*across,y:(area.minY-limit.minY)*down,
                           width:area.width*across,height:area.height*down)
        guard let piece=Pin.cut(shown,to:inImage) else { canvas?.flash("자르지 못했습니다"); return }
        // 자른 결과가 새 원본이 된다. 회전은 이미 반영되어 있으므로 되돌린다.
        source=piece; turns=0; flipped=false; cropping=false; grabbed = -1; baked=nil
        rebuild()
        canvas?.flash("잘랐습니다 · \(Int(inImage.width))×\(Int(inImage.height))")
    }
    func copyOut() {
        let board=NSPasteboard.general
        board.clearContents(); board.writeObjects([shown])
        canvas?.flash("클립보드에 복사")
    }
    func saveOut() {
        if let name=Presenter.savePin(shown) { canvas?.flash(Shots.name+" · "+name) }
        else { canvas?.flash("저장하지 못했습니다") }
    }
    func buildMenu() -> NSMenu {
        let menu=NSMenu()
        func add(_ title: String,_ action: @escaping ()->Void,_ mark: Bool = false) {
            let item=NSMenuItem(title:title,action:#selector(MenuAction.fire(_:)),keyEquivalent:"")
            let box=MenuAction(action); item.target=box; item.representedObject=box; item.state = mark ? .on : .off
            menu.addItem(item)
        }
        add("그리기 · 표시하기 (d)") { [weak self] in self?.beginDraw() }
        add("모퉁이로 잘라내기 (x)") { [weak self] in self?.beginCrop() }
        menu.addItem(.separator())
        add("복사 (c)") { [weak self] in self?.copyOut() }
        add("캡처이미지 폴더에 저장 (s)") { [weak self] in self?.saveOut() }
        menu.addItem(.separator())
        add("왼쪽으로 회전 (1)") { [weak self] in self?.rotate(-1) }
        add("오른쪽으로 회전 (2)") { [weak self] in self?.rotate(1) }
        add("좌우 뒤집기 (3)") { [weak self] in guard let me=self else { return }; me.flipped = !me.flipped; me.rebuild() }
        add("크기·투명도 원래대로 (0)") { [weak self] in self?.reset() }
        menu.addItem(.separator())
        add("접기·펼치기 (Space)",{ [weak self] in self?.toggleFold() },folded)
        add("클릭 통과 (t)",{ [weak self] in self?.setThrough(true) },through)
        menu.addItem(.separator())
        add("이 핀 닫기 (Esc)") { [weak self] in self?.close() }
        add("모든 핀 닫기") { [weak self] in self?.host?.clearPins() }
        return menu
    }
    override func close() {
        dropPalette()
        host?.forget(self)
        orderOut(nil)
        super.close()
    }
}
// MARK: 조각 위에 그리기
// 표시는 그림 좌표(shown 기준)로 담는다. 그래야 핀을 키우거나 줄여도 같은 자리에 남고,
// 굽기(flatten)할 때 그대로 그려 넣을 수 있다.
struct Mark {
    // eraser 는 도구로만 쓴다. 표시로 남지 않고, 닿은 표시를 지운다.
    // marker 형광펜 · star 중요 표시. under(밑줄)는 선으로, fade(사라지는 펜)는 잠깐 보였다 없어지는 펜으로 남는다.
    // count(번호 클릭)는 도구로만 쓴다. n 이 붙은 stamp 로 남는다.
    enum Kind { case pen, ellipse, line, mosaic, text, arrow, rect, stamp, eraser, marker, star, under, fade, count }
    var kind: Kind
    var n = 0                         // 번호 클릭 표시의 번호. 0 이면 번호가 없다
    var points: [NSPoint] = []
    var from = NSPoint.zero
    var to = NSPoint.zero
    var color: NSColor = .red
    var width: CGFloat = 5
    var size: CGFloat = 24
    var text = ""
    // 글자마다의 색. 비어 있으면 전부 color 를 쓴다. 블록을 골라 색을 바꾸면 여기에 담긴다.
    var tints: [NSColor] = []
    var tile: NSImage? = nil          // 모자이크용으로 미리 잘게 부숴 둔 조각
    var veil: Veil? = nil             // 판서의 모자이크. 화면을 찍어 오는 동안은 불투명하게 가려 둔다
    var box: NSRect {
        NSRect(x:min(from.x,to.x),y:min(from.y,to.y),width:abs(to.x-from.x),height:abs(to.y-from.y))
    }
    // 되돌리기에서 ‘바뀐 것이 없는 걸음’을 가려낸다. 글상자는 자리를 화면 좌표로 갔다 오며 아주 조금 어긋난다.
    func same(as other: Mark) -> Bool {
        func near(_ a: NSPoint,_ b: NSPoint) -> Bool { abs(a.x-b.x)<0.5 && abs(a.y-b.y)<0.5 }
        return kind==other.kind && n==other.n && text==other.text && color==other.color && tints==other.tints
            && abs(width-other.width)<0.01 && abs(size-other.size)<0.01
            && near(from,other.from) && near(to,other.to)
            && points.count==other.points.count && zip(points,other.points).allSatisfy{ near($0,$1) }
    }
}
// 되돌리기에 담긴 사본들이 같은 조각을 나눠 쓰도록 참조로 둔다.
final class Veil { var image: NSImage? }
// 도형 계산만 모은 곳. 창도 화면도 모른다. 윈도우(InkShape)와 숫자와 셈이 같아야 두 앱의 그림이 같다.
enum InkShape {
    // 점과 선분 사이의 거리
    static func gap(_ p: NSPoint,_ a: NSPoint,_ b: NSPoint) -> CGFloat {
        let dx=b.x-a.x, dy=b.y-a.y, long=dx*dx+dy*dy
        let t=long==0 ? 0 : max(0,min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/long))
        return hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)
    }
    // 두 선분 사이의 거리. 엇갈리면 0.
    static func gap(_ a: NSPoint,_ b: NSPoint,_ c: NSPoint,_ d: NSPoint) -> CGFloat {
        func side(_ p: NSPoint,_ q: NSPoint,_ r: NSPoint) -> CGFloat { (q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x) }
        let one=side(a,b,c), two=side(a,b,d), three=side(c,d,a), four=side(c,d,b)
        if one*two<0 && three*four<0 { return 0 }
        return min(min(gap(a,c,d),gap(b,c,d)),min(gap(c,a,b),gap(d,a,b)))
    }
    // 화살표. 몸통은 촉 안쪽(neck)에서 끝나야 굵은 선의 둥근 끝이 촉 밖으로 삐져나오지 않는다.
    static func arrow(from a: NSPoint, to b: NSPoint, width: CGFloat, head wanted: CGFloat? = nil)
        -> (neck: NSPoint, left: NSPoint, right: NSPoint, shaft: CGFloat, half: CGFloat) {
        let long=hypot(b.x-a.x,b.y-a.y)
        guard long>0.01 else { return (b,b,b,0,0) }
        let ux=(b.x-a.x)/long, uy=(b.y-a.y)/long
        let head=min(long,wanted ?? 8+width*2.6), half=head*0.45
        let base=NSPoint(x:b.x-ux*head,y:b.y-uy*head)
        return (NSPoint(x:b.x-ux*head*0.7,y:b.y-uy*head*0.7),
                NSPoint(x:base.x-uy*half,y:base.y+ux*half),NSPoint(x:base.x+uy*half,y:base.y-ux*half),
                min(width,head*0.5),half)
    }
    // 클릭 표시(손가락). 100 단위 칸에 위에서 아래로 적은 좌표이고, 손끝 tip 이 누르는 자리다.
    static let tip=NSPoint(x:40,y:34)
    static let hand:[[CGFloat]]=[[32,70],[32,40],[32,29,48,29,48,40],[48,62],[48,56,61,56,61,63],[61,66],[61,60,73,60,73,67],
                                 [73,70],[73,64,85,65,85,73],[85,92],[85,108,76,116,62,116],[52,116],[42,116,37,110,32,102],
                                 [17,82],[12,75,20,68,27,74],[32,79]]
    static let folds:[[CGFloat]]=[[48,62,48,76],[61,66,61,76],[73,70,73,78]]
    static let rays:[[CGFloat]]=[[23,34,9,34],[28,22,18,12],[40,17,40,3],[52,22,62,12],[57,34,71,34]]
    // 글자 크기 한 칸이 손 그림 100 단위의 몇 배인지. 굵기 단추 셋이 36 · 58 · 96 폭이 된다.
    static func grain(_ size: CGFloat) -> CGFloat { size*0.024 }
    // 번호가 앉는 자리(가운데 가로 · 세로 · 반지름): 손등 오른쪽 아래. 누르는 자리(손끝)를 가리지 않는다. 이미지 편집기(hand.js)와 같다.
    static let badge:[CGFloat]=[76,99,25]
    static func stampBox(_ at: NSPoint, size: CGFloat, numbered: Bool = false) -> NSRect {
        let k=grain(size), wide: CGFloat=numbered ? 98 : 82, tall: CGFloat=numbered ? 127 : 118
        return NSRect(x:at.x-34*k,y:at.y-(tall-34)*k,width:wide*k,height:tall*k)
    }
    // 밝은 색 위의 숫자는 검게 쓴다.
    static func bright(_ ink: NSColor) -> Bool {
        guard let c=ink.usingColorSpace(.sRGB) else { return false }
        return (c.redComponent*299+c.greenComponent*587+c.blueComponent*114)*255/1000>150
    }
    static func paintStamp(at: NSPoint, k: CGFloat, ink: NSColor, n: Int = 0) {
        func P(_ x: CGFloat,_ y: CGFloat) -> NSPoint { NSPoint(x:at.x+(x-tip.x)*k,y:at.y-(y-tip.y)*k) }
        let dark=NSColor(calibratedWhite:0.09,alpha:1)
        let spokes=NSBezierPath(); spokes.lineCapStyle = .round
        for ray in rays { spokes.move(to:P(ray[0],ray[1])); spokes.line(to:P(ray[2],ray[3])) }
        // 밝은 색을 골라도 흰 화면에서 보이도록 진한 바탕선을 먼저 긋는다.
        dark.withAlphaComponent(0.45).setStroke(); spokes.lineWidth=9*k; spokes.stroke()
        ink.setStroke(); spokes.lineWidth=6*k; spokes.stroke()
        let body=NSBezierPath(); body.lineJoinStyle = .round
        body.move(to:P(hand[0][0],hand[0][1]))
        for step in hand.dropFirst() {
            if step.count==2 { body.line(to:P(step[0],step[1])) }
            else { body.curve(to:P(step[4],step[5]),controlPoint1:P(step[0],step[1]),controlPoint2:P(step[2],step[3])) }
        }
        body.close()
        NSColor.white.setFill(); body.fill()
        dark.setStroke(); body.lineWidth=5*k; body.stroke()
        let lines=NSBezierPath(); lines.lineCapStyle = .round; lines.lineWidth=3.5*k
        for fold in folds { lines.move(to:P(fold[0],fold[1])); lines.line(to:P(fold[2],fold[3])) }
        lines.stroke()
        guard n>0 else { return }
        let c=P(badge[0],badge[1]), r=badge[2]*k, disc=NSBezierPath(ovalIn:NSRect(x:c.x-r,y:c.y-r,width:r*2,height:r*2))
        ink.setFill(); disc.fill(); dark.setStroke(); disc.lineWidth=4*k; disc.stroke()
        let mark=NSAttributedString(string:String(n),attributes:[.font:NSFont.systemFont(ofSize:(n>99 ? 20 : n>9 ? 27 : 33)*k,weight:.heavy),.foregroundColor:bright(ink) ? dark : NSColor.white]), box=mark.size()
        mark.draw(at:NSPoint(x:c.x-box.width/2,y:c.y-box.height/2))
    }
    // 중요 표시(별). 가운데와 반지름. 위 꼭짓점에서 시작해 바깥 · 안쪽을 번갈아 돈다.
    static func starSize(_ size: CGFloat) -> CGFloat { size*0.7 }
    static func star(_ at: NSPoint,_ r: CGFloat) -> [NSPoint] {
        (0..<10).map { step in
            let turn=CGFloat(step)*CGFloat.pi/5, far=step%2==0 ? r : r*0.45
            return NSPoint(x:at.x+sin(turn)*far,y:at.y+cos(turn)*far)
        }
    }
    // 형광펜의 굵기
    static func markerWidth(_ width: CGFloat) -> CGFloat { width*2+10 }
    // Shift 를 누르고 끌 때. 선은 45도마다, 네모와 원은 가로세로가 같게.
    static func steady(_ a: NSPoint,_ b: NSPoint, square: Bool) -> NSPoint {
        let dx=b.x-a.x, dy=b.y-a.y
        if square {
            let side=max(abs(dx),abs(dy)); return NSPoint(x:a.x+(dx<0 ? -side : side),y:a.y+(dy<0 ? -side : side))
        }
        let turn=(atan2(dy,dx)/(CGFloat.pi/4)).rounded()*CGFloat.pi/4, long=dx*cos(turn)+dy*sin(turn)
        return NSPoint(x:a.x+cos(turn)*long,y:a.y+sin(turn)*long)
    }
    // 손으로 그은 점들을 매끄러운 곡선으로 잇는다. 점과 점의 가운데를 지나고, 점은 휘는 쪽을 정한다.
    static func curve(_ q: [NSPoint]) -> [(NSPoint,NSPoint,NSPoint)] {
        guard q.count>2 else { return [] }
        var out:[(NSPoint,NSPoint,NSPoint)]=[], from=NSPoint(x:(q[0].x+q[1].x)/2,y:(q[0].y+q[1].y)/2)
        out.reserveCapacity(q.count)
        for i in 1..<(q.count-1) {
            let bend=q[i], to=NSPoint(x:(q[i].x+q[i+1].x)/2,y:(q[i].y+q[i+1].y)/2)
            out.append((NSPoint(x:from.x+(bend.x-from.x)*2/3,y:from.y+(bend.y-from.y)*2/3),
                        NSPoint(x:to.x+(bend.x-to.x)*2/3,y:to.y+(bend.y-to.y)*2/3),to))
            from=to
        }
        return out
    }
    // 표시의 테두리에서 선까지 남겨 둘 여백(그림 좌표)
    static func pad(_ mark: Mark) -> CGFloat {
        switch mark.kind {
        case .text, .stamp, .star: return 0
        case .pen, .marker: return mark.width
        case .arrow: return max(2,mark.width/2,(8+mark.width*2.6)*0.45)
        default: return max(2,mark.width/2)
        }
    }
    // 눈에 보이는 선을 따라가는 점들. 지우개와 고르기가 이 선에 닿았는지를 본다.
    static func trail(_ mark: Mark, box: NSRect) -> [NSPoint] {
        func corners(_ r: NSRect) -> [NSPoint] {
            [NSPoint(x:r.minX,y:r.minY),NSPoint(x:r.maxX,y:r.minY),NSPoint(x:r.maxX,y:r.maxY),NSPoint(x:r.minX,y:r.maxY),NSPoint(x:r.minX,y:r.minY)]
        }
        switch mark.kind {
        case .pen, .marker: return mark.points
        case .line: return [mark.from,mark.to]
        case .arrow:
            let shape=arrow(from:mark.from,to:mark.to,width:mark.width)
            return [mark.from,mark.to,shape.left,shape.right,mark.to]
        case .ellipse:
            let r=mark.box
            return (0...48).map { step in
                let turn=CGFloat(step)*CGFloat.pi/24
                return NSPoint(x:r.midX+cos(turn)*r.width/2,y:r.midY+sin(turn)*r.height/2)
            }
        case .rect: return corners(mark.box)
        default: return corners(box)
        }
    }
    // a 에서 b 로 문질렀을 때 이 표시에 닿았는가. 빨리 문질러 점이 듬성듬성해도 사이를 놓치지 않는다.
    static func touches(_ mark: Mark, box: NSRect, from a: NSPoint, to b: NSPoint, reach: CGFloat) -> Bool {
        // 멀리 있는 것은 네모만 보고 거른다. 긴 펜 자국이 많아도 가볍다.
        if max(a.x,b.x)<box.minX-reach || min(a.x,b.x)>box.maxX+reach
            || max(a.y,b.y)<box.minY-reach || min(a.y,b.y)>box.maxY+reach { return false }
        let solid = mark.kind == .mosaic || mark.kind == .text || mark.kind == .stamp || mark.kind == .star
        if solid && (box.contains(a) || box.contains(b)) { return true }
        let path=trail(mark,box:box), far=reach+(solid ? 0 : mark.width/2)
        guard let first=path.first else { return false }
        if path.count==1 { return gap(first,a,b)<=far }
        for step in 1..<path.count where gap(path[step-1],path[step],a,b)<=far { return true }
        return false
    }
}
enum Ink {
    case tool(Mark.Kind), pick, color(Int), heft(Int), undo, done, cancel
    // 마지막 한 칸은 팔레트에서 직접 고른 색이다. 누르면 색 고르개가 열린다.
    static let customIndex = 6
    static var custom = NSColor(calibratedRed:0.60,green:0.30,blue:0.85,alpha:1)
    static var inks: [NSColor] { fixed + [custom] }
    static let fixed: [NSColor] = [
        NSColor(calibratedRed:0.85,green:0.19,blue:0.15,alpha:1),
        NSColor(calibratedRed:0.98,green:0.76,blue:0.16,alpha:1),
        NSColor(calibratedRed:0.22,green:0.66,blue:0.34,alpha:1),
        NSColor(calibratedRed:0.15,green:0.45,blue:0.86,alpha:1),
        NSColor(calibratedWhite:0.09,alpha:1),
        NSColor.white
    ]

    // 굵기와 글자 크기를 한 손잡이로 함께 움직인다.
    static let hefts: [(CGFloat,CGFloat)] = [(2,15),(5,24),(11,40)]
    // 도구, 단추 글자, 안내 글. 글자가 빈 것은 paintIcon 이 직접 그린다(글꼴에 따라 달라 보이지 않게).
    static let tools: [(Mark.Kind,String,String)] = [
        (.pen,"✎","펜 (p) · 끌어서 그립니다"),
        (.line,"▁","선 (l) · 끌어서 긋습니다"),
        (.arrow,"","화살표 (a) · 시작에서 가리킬 곳으로 끕니다"),
        (.ellipse,"○","원 (o) · 끌어서 두릅니다"),
        (.rect,"","사각형 (r) · 끌어서 두릅니다"),
        (.mosaic,"▦","모자이크 (m) · 가릴 곳을 끌어 덮습니다"),
        (.text,"T","글자 (t) · 쓸 자리를 누릅니다 · Esc 마침"),
        (.stamp,"","클릭 표시 (c) · 누를 자리를 찍습니다"),
        (.eraser,"","지우개 (e) · 문지른 표시를 통째로 지웁니다")]
    // 그림 아래에 붙는 도구 줄의 크기. 단추 두 줄과 안내 한 줄이 들어간다.
    static let strip = NSSize(width:392,height:72)
    // 지우개가 닿는 거리(화면 포인트)
    static let rub: CGFloat = 9
    static func hint(_ hit: Ink) -> String {
        switch hit {
        case .tool(let kind): return tools.first{ $0.0==kind }?.2 ?? Board.tools.first{ $0.0==kind }?.2 ?? ""
        case .pick: return "고르기 (v) · 끌어 옮기고 모퉁이로 크기 · Delete 지우기"
        case .color(let index): return index==customIndex ? "다른 색 고르기" : "색 · 고른 표시가 있으면 그 색도 바뀝니다"
        case .heft: return "굵기 · 글자와 클릭 표시의 크기"
        case .undo: return "되돌리기 (z)"
        case .done: return "마침 (Return · Esc) · 그린 것을 그림에 넣습니다"
        case .cancel: return "모두 지우기 · 되돌리기로 살릴 수 있습니다"
        }
    }
    static func paintIcon(_ kind: Mark.Kind, in rect: NSRect, face: NSColor) {
        switch kind {
        case .arrow:
            let a=NSPoint(x:rect.minX+6,y:rect.minY+6), b=NSPoint(x:rect.maxX-5,y:rect.maxY-5)
            let shape=InkShape.arrow(from:a,to:b,width:2,head:9)
            face.setStroke(); face.setFill()
            let shaft=NSBezierPath(); shaft.lineWidth=2; shaft.lineCapStyle = .round; shaft.move(to:a); shaft.line(to:shape.neck); shaft.stroke()
            let head=NSBezierPath(); head.move(to:b); head.line(to:shape.left); head.line(to:shape.right); head.close(); head.fill()
        case .rect:
            let path=NSBezierPath(rect:rect.insetBy(dx:5,dy:7)); path.lineWidth=2; face.setStroke(); path.stroke()
        case .stamp, .count:
            InkShape.paintStamp(at:NSPoint(x:rect.midX-1.2,y:rect.midY+4.2),k:0.165,ink:face)
        case .eraser:
            NSGraphicsContext.saveGraphicsState()
            let turn=NSAffineTransform(); turn.translateX(by:rect.midX,yBy:rect.midY); turn.rotate(byDegrees:45); turn.concat()
            let body=NSBezierPath(roundedRect:NSRect(x:-8,y:-4,width:16,height:8),xRadius:2,yRadius:2)
            face.setStroke(); body.lineWidth=1.6; body.stroke()
            face.setFill(); NSBezierPath(rect:NSRect(x:-8,y:-4,width:6,height:8)).fill()
            NSGraphicsContext.restoreGraphicsState()
        default: break
        }
    }
}
extension PinWindow {
    var inkBox: NSRect { canvas?.box ?? .zero }
    // 그림 좌표 ↔ 화면 상자 좌표
    func toImage(_ point: NSPoint) -> NSPoint {
        let box=inkBox
        guard box.width>0, box.height>0 else { return .zero }
        return NSPoint(x:(point.x-box.minX)*shown.size.width/box.width,
                       y:(point.y-box.minY)*shown.size.height/box.height)
    }
    // 그리다 만 것을 모두 비운다. 들어갈 때와 나올 때 함께 쓴다.
    func resetInk() {
        live=nil; editing=nil; moving=nil; sizing=nil; aside=nil
        picking=false; chosen=nil; shifting=nil; stretching=nil; rubbing=nil; toned=nil
        past=[]; future=[]; spare=[]; canvas?.hover=nil; canvas?.rubAt=nil; canvas?.sheet=nil
    }
    func beginDraw() {
        guard !through, !folded, !cropping, !drawing else { return }
        let centre=pictureCentre
        resetInk()
        // 앞서 그려 넣은 그림 그대로라면 표시를 도로 꺼내 온다. 그래야 지우개 · 고르기가 앞서 그린 것에도 듣는다.
        if let old=baked, old.flat === source, turns==0, !flipped { source=old.base; shown=old.base; marks=old.marks }
        else { marks=[] }
        baked=nil
        drawing=true
        // 도구 줄은 그림을 가리지 않게 그림 아래에 붙인다. 예전에는 그림 위에 겹쳐서 아래쪽 60 에는 그릴 수 없었고,
        // 낮은 핀은 통째로 가려졌다. 화면에 다 들어가지 않을 때만 그리는 동안 조금 줄이고, 마치면 되돌린다.
        let room=(NSScreen.screens.first{ $0.frame.contains(centre) } ?? NSScreen.main)?.visibleFrame.size ?? NSSize(width:1200,height:800)
        let fit=min((room.width-Pin.edge*2)/max(1,natural.width),(room.height-Pin.edge*2-Ink.strip.height)/max(1,natural.height))
        let before=zoom
        zoom=min(zoom,max(0.05,fit))
        layout(centre:centre)
        home=(zoom:before,centre:centre,begun:pictureCentre)
        makeKeyAndOrderFront(nil)
        canvas?.flash("↖ 로 다시 옮기고 지웁니다 · ⌘ 끌기로 핀 이동 · Esc 마침")
        canvas?.needsDisplay=true
    }
    func endDraw(keep: Bool) {
        guard drawing else { return }
        // 판서는 그림에 굽지 않는다. 펜을 내려놓을 뿐이고 쓴 것은 화면에 남는다.
        if let board=self as? BoardWindow { board.rest(); return }
        closeEditor(keep:keep)
        var note: String?
        if keep, !marks.isEmpty {
            live=nil
            // 굽지 못하면 나가지 않는다. 그대로 나가면 그린 것이 말없이 사라진다.
            guard let flat=flatten() else { canvas?.flash("그림에 넣지 못했습니다 · 다시 눌러 주세요"); return }
            // 그린 것까지 그림 자체에 굽는다. 이제 복사·저장·자르기 모두 그대로 따라온다.
            baked=(base:shown,flat:flat,marks:marks)
            source=flat; turns=0; flipped=false
            note="그린 내용을 그림에 넣었습니다"
        }
        dropPalette()
        let now=pictureCentre
        var centre=now
        if let home=home {
            zoom=home.zoom
            // 도구 줄 자리를 내느라 비켜 있었으면 제자리로. 그 사이 끌어 옮겼으면 옮긴 자리에 둔다.
            if hypot(now.x-home.begun.x,now.y-home.begun.y)<1 { centre=home.centre }
        }
        home=nil; marks=[]; drawing=false
        resetInk()
        rebuild(centre:centre)
        if let note=note { canvas?.flash(note) }
    }
    // 바꾸기 전에 지금 모습을 담아 두고(remember), 바꾼 뒤 달라진 것이 없으면 도로 뺀다(settle).
    // 예전 되돌리기는 마지막에 그린 것 하나를 빼기만 해서 옮긴 것 · 지운 것 · 모두 지운 것은 되돌리지 못했다.
    func remember() { past.append(marks); if past.count>100 { past.removeFirst() }; spare=future; future=[] }
    func settle() {
        guard let last=past.last, last.count==marks.count, zip(last,marks).allSatisfy({ $0.same(as:$1) }) else { return }
        past.removeLast(); if future.isEmpty { future=spare }
    }
    // 끌고 있던 것을 놓는다. 끄는 도중에 키로 지우거나 되돌리면 번호가 달라져 엉뚱한 표시를 덮어쓸 수 있다.
    func dropGrab() { live=nil; shifting=nil; stretching=nil; moving=nil; sizing=nil; rubbing=nil; aside=nil }
    func undo() {
        dropGrab(); closeEditor(keep:true)
        guard let last=past.popLast() else { canvas?.flash("되돌릴 것이 없습니다"); return }
        future.append(marks); spare=[]
        marks=last; live=nil; chosen=nil
        canvas?.needsDisplay=true
    }
    func redo() {
        dropGrab(); closeEditor(keep:true)
        guard let next=future.popLast() else { canvas?.flash("다시 할 것이 없습니다"); return }
        past.append(marks); spare=[]
        marks=next; live=nil; chosen=nil
        canvas?.needsDisplay=true
    }
    func flatten() -> NSImage? {
        guard let cg=shown.cgImage(forProposedRect:nil,context:nil,hints:nil) else { return nil }
        guard let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:cg.width,pixelsHigh:cg.height,
                bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,
                colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0) else { return nil }
        rep.size=shown.size                       // 픽셀은 그대로 두고 좌표만 포인트로 맞춘다
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
        let whole=NSRect(origin:.zero,size:shown.size)
        shown.draw(in:whole,from:.zero,operation:.copy,fraction:1)
        paintMarks(in:whole)
        NSGraphicsContext.restoreGraphicsState()
        let made=NSImage(size:shown.size); made.addRepresentation(rep); return made
    }
    // 화면에도 굽기에도 같은 코드를 쓴다. box 가 그림 전체를 어디에 그리는지를 정한다.
    // 글자 속성은 화면·굽기·자리 재기 모두 한 곳에서 만든다. 셋이 어긋나면 글상자가 밀린다.
    static func textAttrs(_ mark: Mark, scale: CGFloat, pen: NSColor) -> [NSAttributedString.Key:Any] {
        [.font:NSFont.boldSystemFont(ofSize:max(6,mark.size*scale)),.foregroundColor:pen,
         .strokeColor:NSColor(calibratedWhite:0,alpha:0.55),.strokeWidth:-2.0]
    }
    // 글자마다 색이 다를 수 있으므로 속성 글로 만들어 한 번에 그린다. 줄바꿈·줄간격은
    // AppKit 이 알아서 맞춘다. 화면·굽기·자리 재기·글상자가 모두 이 하나를 쓴다.
    static func attributed(_ mark: Mark, scale: CGFloat) -> NSAttributedString {
        let body = mark.text.isEmpty ? " " : mark.text
        let made = NSMutableAttributedString(string:body,attributes:textAttrs(mark,scale:scale,pen:mark.color))
        let units = (body as NSString).length
        for i in 0..<min(units,mark.tints.count) {
            made.addAttribute(.foregroundColor,value:mark.tints[i],range:NSRange(location:i,length:1))
        }
        return made
    }
    // 끌고 있는 표시(aside)와 그리는 중인 표시(live)는 맨 위에 따로 그린다. 나머지는 종이(sheet)에 한 번만 그려 둔다.
    func paintMarks(in box: NSRect) {
        paintSettled(in:box)
        if let index=aside, index<marks.count { paint(marks[index],in:box) }
        if let mark=live { paint(mark,in:box) }
    }
    func paintSettled(in box: NSRect) {
        // 고쳐 쓰는 중인 글상자는 진짜 글상자가 대신 보여 준다. 두 겹으로 보이면 안 된다.
        for index in marks.indices where index != aside && index != editing { paint(marks[index],in:box) }
    }
    func paint(_ mark: Mark, in box: NSRect) {
        guard shown.size.width>0, shown.size.height>0 else { return }
        let sx=box.width/shown.size.width, sy=box.height/shown.size.height
        func P(_ p: NSPoint) -> NSPoint { NSPoint(x:box.minX+p.x*sx,y:box.minY+p.y*sy) }
        func R(_ r: NSRect) -> NSRect { NSRect(x:box.minX+r.minX*sx,y:box.minY+r.minY*sy,width:r.width*sx,height:r.height*sy) }
        let pen=mark.color
        let thick=max(0.5,mark.width*sx)
        switch mark.kind {
        case .pen, .marker:
            guard mark.points.count>1 else { break }
            let path=NSBezierPath(); path.lineWidth=thick; path.lineCapStyle = .round; path.lineJoinStyle = .round
            path.move(to:P(mark.points[0]))
            if mark.points.count>2 { path.line(to:P(NSPoint(x:(mark.points[0].x+mark.points[1].x)/2,y:(mark.points[0].y+mark.points[1].y)/2))) }
            for (one,two,to) in InkShape.curve(mark.points) { path.curve(to:P(to),controlPoint1:P(one),controlPoint2:P(two)) }
            path.line(to:P(mark.points[mark.points.count-1]))
            // 형광펜은 글이 비쳐 보여야 한다. 한 획은 겹쳐도 진해지지 않게 한 번에 긋는다.
            (mark.kind == .marker ? pen.withAlphaComponent(0.42) : pen).setStroke(); path.stroke()
        case .ellipse:
            let path=NSBezierPath(ovalIn:R(mark.box)); path.lineWidth=thick
            pen.setStroke(); path.stroke()
        case .rect:
            let path=NSBezierPath(rect:R(mark.box)); path.lineWidth=thick; path.lineJoinStyle = .round
            pen.setStroke(); path.stroke()
        case .line:
            let path=NSBezierPath(); path.lineWidth=thick; path.lineCapStyle = .round
            path.move(to:P(mark.from)); path.line(to:P(mark.to))
            pen.setStroke(); path.stroke()
        case .arrow:
            let shape=InkShape.arrow(from:mark.from,to:mark.to,width:mark.width)
            guard shape.shaft>0 else { break }
            pen.setStroke(); pen.setFill()
            let shaft=NSBezierPath(); shaft.lineWidth=max(0.5,shape.shaft*sx); shaft.lineCapStyle = .round
            shaft.move(to:P(mark.from)); shaft.line(to:P(shape.neck)); shaft.stroke()
            let head=NSBezierPath(); head.move(to:P(mark.to)); head.line(to:P(shape.left)); head.line(to:P(shape.right)); head.close(); head.fill()
        case .stamp:
            InkShape.paintStamp(at:P(mark.from),k:InkShape.grain(mark.size)*sx,ink:pen,n:mark.n)
        case .star:
            let r=InkShape.starSize(mark.size), points=InkShape.star(mark.from,r)
            let path=NSBezierPath(); path.lineJoinStyle = .round; path.lineWidth=max(1.5,r*0.1*sx)
            path.move(to:P(points[0])); for point in points.dropFirst() { path.line(to:P(point)) }; path.close()
            pen.setFill(); path.fill()
            NSColor(calibratedWhite:0.09,alpha:0.85).setStroke(); path.stroke()
        case .mosaic:
            let area=R(mark.box)
            if let veil=mark.veil, veil.image==nil {
                // 아직 화면을 찍지 못했거나(권한 없음 · 칠판) 찍어 오는 중. 가리려고 그은 것이니 비쳐 보이면 안 된다.
                NSColor(calibratedWhite:0.62,alpha:1).setFill(); area.fill()
                NSColor(calibratedWhite:0.72,alpha:1).setFill()
                NSGraphicsContext.saveGraphicsState(); NSBezierPath(rect:area).addClip()
                var row=0, y=area.minY
                while y<area.maxY { var x=area.minX+(row%2==0 ? 0 : 14); while x<area.maxX { NSRect(x:x,y:y,width:14,height:14).fill(); x+=28 }; y+=14; row+=1 }
                NSGraphicsContext.restoreGraphicsState()
            } else if let tile=mark.veil?.image ?? mark.tile {
                NSGraphicsContext.current?.imageInterpolation = .none
                tile.draw(in:area,from:.zero,operation:.copy,fraction:1)
                NSGraphicsContext.current?.imageInterpolation = .high
            } else {
                NSColor(calibratedWhite:0.5,alpha:0.55).setFill(); area.fill()
                pen.withAlphaComponent(0.9).setStroke()
                let edge=NSBezierPath(rect:area); edge.lineWidth=1; edge.stroke()
            }
        case .text:
            guard !mark.text.isEmpty else { break }
            PinWindow.attributed(mark,scale:sx).draw(at:P(mark.from))
        case .eraser, .under, .fade, .count: break
        }
    }
    // 모자이크는 그 자리 픽셀을 잘게 부숴 미리 만들어 둔다. 그리기는 그 다음부터 가볍다.
    func mosaicTile(_ area: NSRect) -> NSImage? {
        guard area.width>=4, area.height>=4, let piece=Pin.cut(shown,to:area),
              let cg=piece.cgImage(forProposedRect:nil,context:nil,hints:nil) else { return nil }
        return PinWindow.crumble(cg,size:area.size)
    }
    static func crumble(_ cg: CGImage, size: NSSize) -> NSImage? {
        let wide=max(2,cg.width/14), tall=max(2,cg.height/14)
        guard let space=cg.colorSpace ?? CGColorSpace(name:CGColorSpace.sRGB),
              let small=CGContext(data:nil,width:wide,height:tall,bitsPerComponent:8,bytesPerRow:0,
                                  space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        small.interpolationQuality = .medium
        small.draw(cg,in:CGRect(x:0,y:0,width:wide,height:tall))
        guard let made=small.makeImage() else { return nil }
        return NSImage(cgImage:made,size:size)
    }
    // 그리기 도구 줄. 그림 아래에 붙은 띠(Ink.strip) 안에 두 줄로 놓는다.
    func inkHits() -> [(NSRect,Ink)] {
        if onScreen { return [] }                  // 판서의 단추는 도구 상자(BoardBox)에 있다
        var out:[(NSRect,Ink)]=[]
        let big: CGFloat=24, small: CGFloat=20, gap: CGFloat=3
        // 마침 단추는 글자를 넣어 넓게 둔다. 되돌리기 바로 옆이라 눈에 걸린다.
        let wide: CGFloat=52
        let low=Pin.edge+21, top=low+small+gap
        var x=Pin.edge+4
        out.append((NSRect(x:x,y:top,width:big,height:big),.pick)); x+=big+gap
        for tool in Ink.tools { out.append((NSRect(x:x,y:top,width:big,height:big),.tool(tool.0))); x+=big+gap }
        x+=6
        out.append((NSRect(x:x,y:top,width:big,height:big),.undo)); x+=big+gap
        out.append((NSRect(x:x,y:top,width:wide,height:big),.done)); x+=wide+gap
        out.append((NSRect(x:x,y:top,width:big,height:big),.cancel))
        x=Pin.edge+4
        for index in Ink.inks.indices { out.append((NSRect(x:x,y:low,width:small,height:small),.color(index))); x+=small+gap }
        x+=6
        for index in Ink.hefts.indices { out.append((NSRect(x:x,y:low,width:small,height:small),.heft(index))); x+=small+gap }
        return out
    }
    func inkTap(_ hit: Ink) {
        dropGrab()
        switch hit {
        // 도구를 바꾸면 앞선 안내를 걷어 새 도구의 쓰는 법이 바로 보이게 한다.
        case .tool(let kind):
            closeEditor(keep:true)
            if (kind == .marker) != (tool == .marker) { swap(&inkIndex,&spareInk) }
            tool=kind; picking=false; chosen=nil; canvas?.note=""
        case .pick: closeEditor(keep:true); picking=true; chosen=nil; canvas?.note=""; canvas?.rubAt=nil
        case .color(let index):
            inkIndex=index
            // 마지막 칸은 색 고르개다. 이미 고른 상태에서 다시 누르면 고르개가 열린다.
            if index == Ink.customIndex { openPalette(); return }
            recolour(Ink.inks[index])
        case .heft(let index): heftIndex=index; reheft(hefts[index])
        case .undo: undo()
        case .done: endDraw(keep:true); return
        case .cancel:                              // 모두 지우기. 그리기에서 나가지는 않는다.
            closeEditor(keep:true)
            canvas?.flash(marks.isEmpty ? "지울 표시가 없습니다" : "모두 지웠습니다 · ↶ 로 되돌릴 수 있습니다")
            remember(); marks=[]; live=nil; chosen=nil; settle()
        }
        canvas?.needsDisplay=true
    }
    // 글을 쓰는 중이면 글자색을, ↖ 로 고른 표시가 있으면 그 표시의 색을 바꾼다.
    // 색 고르개는 끄는 동안 쉬지 않고 부른다(steady). 그동안은 되돌리기 한 걸음으로 묶는다.
    func recolour(_ colour: NSColor, steady: Bool = false) {
        if editor != nil { paintSelection(colour); return }
        guard picking, let index=chosen, index<marks.count, marks[index].kind != .mosaic else { return }
        if !steady || toned != index { remember() }
        toned = steady ? index : nil
        marks[index].color=colour; marks[index].tints=[]
        if !steady { settle() }
        canvas?.needsDisplay=true
    }
    func reheft(_ wanted: (CGFloat,CGFloat)) {
        let heft=(wanted.0*fine,wanted.1*fine)
        if let index=editing { setTextSize(index,to:heft.1); return }
        guard picking, let index=chosen, index<marks.count else { return }
        remember(); marks[index].width=marks[index].kind == .marker ? InkShape.markerWidth(heft.0) : heft.0; marks[index].size=heft.1; settle()
        canvas?.needsDisplay=true
    }
    // ── 글상자 ────────────────────────────────────────────────────────────
    // 글 덩어리의 크기를 화면 좌표로 잰다. 그리는 것도 이 자리를 쓰므로 둘이 어긋나지 않는다.
    func textSize(_ mark: Mark, scale: CGFloat) -> NSSize {
        var size=PinWindow.attributed(mark,scale:scale).size()
        size.width=max(size.width,12); size.height=max(size.height,12)
        return size
    }
    // 그림 좌표에서 글이 차지하는 네모. 눌러서 고르는 데 쓴다.
    func textBox(_ mark: Mark) -> NSRect {
        let box=inkBox
        guard box.width>0, shown.size.width>0 else { return .zero }
        let sx=box.width/shown.size.width, sy=box.height/shown.size.height
        let size=textSize(mark,scale:sx)
        return NSRect(x:mark.from.x,y:mark.from.y,width:size.width/max(sx,0.0001),height:size.height/max(sy,0.0001))
    }
    // 표시 하나가 그림 안에서 차지하는 네모. 고르고 옮기고 크기를 바꾸는 바탕이다.
    func markBox(_ mark: Mark) -> NSRect {
        switch mark.kind {
        case .text: return textBox(mark)
        case .stamp: return InkShape.stampBox(mark.from,size:mark.size,numbered:mark.n>0)
        case .star:
            let r=InkShape.starSize(mark.size); return NSRect(x:mark.from.x-r,y:mark.from.y-r,width:r*2,height:r*2)
        case .pen, .marker:
            guard let first=mark.points.first else { return .zero }
            var lx=first.x, rx=first.x, by=first.y, ty=first.y
            for point in mark.points { lx=min(lx,point.x); rx=max(rx,point.x); by=min(by,point.y); ty=max(ty,point.y) }
            let pad=InkShape.pad(mark)
            return NSRect(x:lx-pad,y:by-pad,width:rx-lx+pad*2,height:ty-by+pad*2)
        default: let pad=InkShape.pad(mark); return mark.box.insetBy(dx:-pad,dy:-pad)
        }
    }
    // 화면의 1포인트가 그림에서 얼마인가
    var grain: CGFloat { shown.size.width/max(1,inkBox.width) }
    // 확대한 화면에 쓸 때도 펜은 눈에 보이는 굵기 그대로다. 핀은 예전처럼 그림의 굵기로 쓴다.
    var fine: CGFloat { onScreen ? grain : 1 }
    // 눈에 보이는 선에 닿은 것을 먼저 고른다. 없으면 네모가 가장 작은 것. 예전에는 네모만 봐서
    // 큰 원이나 비스듬한 선이 그 안의 작은 표시를 가로막았다.
    func markHit(_ point: NSPoint) -> Int? {
        let here=toImage(point), reach=6*grain
        var best: Int?, least=CGFloat.greatestFiniteMagnitude
        for index in marks.indices.reversed() {
            let box=markBox(marks[index])
            if InkShape.touches(marks[index],box:box,from:here,to:here,reach:reach) { return index }
            if box.insetBy(dx:-reach,dy:-reach).contains(here), box.width*box.height<least { best=index; least=box.width*box.height }
        }
        return best
    }
    // 지우개. a 에서 b 로 문지른 길에 닿은 표시를 모두 지운다.
    func rub(from a: NSPoint, to b: NSPoint) {
        let reach=Ink.rub*grain
        let left=marks.filter{ !InkShape.touches($0,box:markBox($0),from:a,to:b,reach:reach) }
        if left.count<marks.count { marks=left; recount() }
        canvas?.needsDisplay=true
    }
    // 번호 클릭을 지우면 남은 것의 번호를 앞에서부터 다시 매긴다. 이미지 편집기와 같은 규칙이다.
    func recount() {
        var n=0
        for index in marks.indices where marks[index].n>0 { n+=1; if marks[index].n != n { marks[index].n=n } }
    }
    // 고른 표시의 네 모퉁이 손잡이 (화면 좌표)
    func cornerGrips() -> [NSRect] {
        guard let index=chosen, index < marks.count else { return [] }
        let box=inkBox
        guard box.width>0, shown.size.width>0 else { return [] }
        let sx=box.width/shown.size.width, sy=box.height/shown.size.height
        let r=markBox(marks[index])
        let view=NSRect(x:box.minX+r.minX*sx,y:box.minY+r.minY*sy,width:r.width*sx,height:r.height*sy)
        let g: CGFloat=11
        return [NSRect(x:view.minX-g/2,y:view.minY-g/2,width:g,height:g),
                NSRect(x:view.maxX-g/2,y:view.minY-g/2,width:g,height:g),
                NSRect(x:view.minX-g/2,y:view.maxY-g/2,width:g,height:g),
                NSRect(x:view.maxX-g/2,y:view.maxY-g/2,width:g,height:g)]
    }
    func chosenFrame() -> NSRect? {
        guard let index=chosen, index < marks.count else { return nil }
        let box=inkBox
        guard box.width>0, shown.size.width>0 else { return nil }
        let sx=box.width/shown.size.width, sy=box.height/shown.size.height
        let r=markBox(marks[index])
        return NSRect(x:box.minX+r.minX*sx,y:box.minY+r.minY*sy,width:r.width*sx,height:r.height*sy)
    }
    // 고른 표시의 오른쪽 위 지우기 손잡이
    func chosenDropGrip() -> NSRect? {
        guard let frame=chosenFrame() else { return nil }
        return NSRect(x:frame.maxX-2,y:frame.maxY-2,width:14,height:14)
    }
    // 모자이크는 그 자리 픽셀로 미리 만들어 둔 조각이다. 옮기거나 늘렸으면 다시 만든다.
    func remakeTile(_ index: Int) {
        guard index < marks.count, marks[index].kind == .mosaic else { return }
        if let board=self as? BoardWindow { marks[index].veil=board.veil(marks[index].box) }
        else { marks[index].tile=mosaicTile(marks[index].box) }
        canvas?.needsDisplay=true
    }
    func dropChosen() {
        guard let index=chosen, index < marks.count else { return }
        dropGrab(); remember(); marks.remove(at:index); recount(); chosen=nil
        canvas?.flash("고른 것을 지웠습니다")
        canvas?.needsDisplay=true
    }
    // 표시를 통째로 옮긴다.
    func shiftMark(_ index: Int, by delta: NSPoint) {
        guard index < marks.count else { return }
        marks[index].from=NSPoint(x:marks[index].from.x+delta.x,y:marks[index].from.y+delta.y)
        marks[index].to=NSPoint(x:marks[index].to.x+delta.x,y:marks[index].to.y+delta.y)
        for i in marks[index].points.indices {
            marks[index].points[i]=NSPoint(x:marks[index].points[i].x+delta.x,y:marks[index].points[i].y+delta.y)
        }
    }
    // 네모를 새로 정해 그 안에 맞춰 늘린다. 늘 처음 모습(origin)에서 셈한다. 예전에는 끄는 걸음마다 바뀐 것을 또 늘려서
    // 가로로만 늘려도 선이 자꾸 굵어졌다. 이제 선 굵기는 그대로 두고 모양만 늘린다.
    func stretchMark(_ index: Int, origin: Mark, from old: NSRect, to fresh: NSRect, anchor: NSPoint) {
        guard index < marks.count, old.width>fine, old.height>fine, fresh.width>2*fine, fresh.height>2*fine else { return }
        var mark=origin
        if mark.kind == .text || mark.kind == .stamp || mark.kind == .star {
            // 비율이 정해진 것은 높이에 맞춰 통째로 키우고, 잡지 않은 모퉁이를 붙들어 둔다.
            let wanted=max(8*min(1,fine),min(200,mark.size*fresh.height/old.height)), f=wanted/max(1,mark.size)
            mark.size=wanted
            mark.from=NSPoint(x:anchor.x+(mark.from.x-anchor.x)*f,y:anchor.y+(mark.from.y-anchor.y)*f); mark.to=mark.from
        } else {
            let pad=InkShape.pad(mark)
            func core(_ r: NSRect) -> NSRect { NSRect(x:r.minX+pad,y:r.minY+pad,width:max(0,r.width-pad*2),height:max(0,r.height-pad*2)) }
            let a=core(old), b=core(fresh)
            // 반듯한 가로줄 · 세로줄은 두께가 없는 쪽으로는 늘릴 것이 없다.
            let fx=a.width>1 ? b.width/a.width : 1, fy=a.height>1 ? b.height/a.height : 1
            func map(_ p: NSPoint) -> NSPoint { NSPoint(x:b.minX+(p.x-a.minX)*fx,y:b.minY+(p.y-a.minY)*fy) }
            mark.from=map(mark.from); mark.to=map(mark.to)
            for i in mark.points.indices { mark.points[i]=map(mark.points[i]) }
        }
        marks[index]=mark
    }
    func textHit(_ point: NSPoint) -> Int? {
        let here=toImage(point)
        for index in marks.indices.reversed() where marks[index].kind == .text {
            if textBox(marks[index]).insetBy(dx:-6,dy:-6).contains(here) { return index }
        }
        return nil
    }
    // 크기 손잡이. 고쳐 쓰는 중인 글상자의 오른쪽 아래에 붙는다.
    func sizeGrip() -> NSRect? {
        guard let view=editor else { return nil }
        let frame=view.frame
        return NSRect(x:frame.maxX-2,y:frame.minY-12,width:14,height:14)
    }
    // 지우기 손잡이. 오른쪽 위. 고르고 있는 이 글상자만 지운다.
    func dropGrip() -> NSRect? {
        guard let view=editor else { return nil }
        let frame=view.frame
        return NSRect(x:frame.maxX-2,y:frame.maxY-2,width:14,height:14)
    }
    func dropEditing() {
        guard let view=editor, let index=editing else { return }
        editor=nil; editing=nil
        view.removeFromSuperview()
        if index < marks.count { marks.remove(at:index) }
        settle()
        makeFirstResponder(canvas)
        canvas?.flash("글상자를 지웠습니다")
        canvas?.needsDisplay=true
    }
    // fresh 는 방금 만든 글상자. 만들기 전 모습은 이미 담아 두었다.
    func openEditor(_ index: Int, fresh: Bool = false) {
        guard index < marks.count, marks[index].kind == .text, let canvas=canvas else { return }
        closeEditor(keep:true)
        if !fresh { remember() }
        editing=index
        let box=inkBox
        let sx=box.width/max(shown.size.width,1)
        let mark=marks[index]
        let size=textSize(mark,scale:sx)
        let origin=NSPoint(x:box.minX+mark.from.x*sx,
                           y:box.minY+mark.from.y*(box.height/max(shown.size.height,1)))
        textTop=NSPoint(x:origin.x,y:origin.y+size.height)
        let view=InkText(frame:NSRect(origin:origin,size:NSSize(width:max(size.width,40),height:size.height)))
        view.pin=self
        view.isRichText=true; view.isFieldEditor=false
        view.usesFontPanel=false; view.isAutomaticQuoteSubstitutionEnabled=false
        view.drawsBackground=false; view.backgroundColor = .clear
        view.textContainerInset = .zero
        view.textContainer?.lineFragmentPadding=0
        view.textContainer?.widthTracksTextView=false
        view.textContainer?.containerSize=NSSize(width:CGFloat.greatestFiniteMagnitude,height:CGFloat.greatestFiniteMagnitude)
        view.isHorizontallyResizable=true; view.isVerticallyResizable=true
        view.font=NSFont.boldSystemFont(ofSize:max(6,mark.size*sx))
        view.textColor=mark.color
        view.insertionPointColor=mark.color
        view.textStorage?.setAttributedString(PinWindow.attributed(mark,scale:sx))
        if mark.text.isEmpty { view.string="" }
        // 이어서 칠 글자도 지금 색을 따르게 한다.
        view.typingAttributes=[.font:view.font ?? NSFont.boldSystemFont(ofSize:14),.foregroundColor:mark.color]
        canvas.addSubview(view)
        editor=view
        makeKeyAndOrderFront(nil)
        makeFirstResponder(view)
        view.setSelectedRange(NSRange(location:(mark.text as NSString).length,length:0))
        editorGrew()
        canvas.needsDisplay=true
    }
    // 글상자가 들고 있는 글자색을 표시로 옮긴다. 색을 바꾼 블록이 그대로 그림에 남는다.
    func harvestTints() {
        guard let view=editor, let index=editing, index < marks.count,
              let store=view.textStorage else { return }
        var picked:[NSColor]=[]
        picked.reserveCapacity(store.length)
        for i in 0..<store.length {
            let colour=store.attribute(.foregroundColor,at:i,effectiveRange:nil) as? NSColor
            picked.append(colour ?? marks[index].color)
        }
        // 모두 글 색 그대로면 비워 둔다. 열어 보기만 한 글상자가 ‘바뀐 것’ 으로 잡히지 않는다.
        let plain=marks[index].color
        marks[index].tints=picked.allSatisfy{ $0==plain } ? [] : picked
    }
    // 줄이 늘면 아래로 자란다. 왼쪽 위 자리는 그대로 둔다.
    func editorGrew() {
        guard let view=editor, let index=editing, index < marks.count else { return }
        marks[index].text=view.string
        harvestTints()
        let box=inkBox
        let sx=box.width/max(shown.size.width,1), sy=box.height/max(shown.size.height,1)
        var probe=marks[index]; probe.text=view.string
        let size=textSize(probe,scale:sx)
        let frame=NSRect(x:textTop.x,y:textTop.y-size.height,width:max(size.width+8,40),height:size.height)
        if view.frame != frame { view.frame=frame }
        marks[index].from=NSPoint(x:(frame.minX-box.minX)/max(sx,0.0001),y:(frame.minY-box.minY)/max(sy,0.0001))
        canvas?.needsDisplay=true
    }
    // 글상자에서 고른 부분이 있으면 그 부분만, 없으면 글 전체의 색을 바꾼다.
    func paintSelection(_ colour: NSColor) {
        guard let view=editor, let index=editing, index < marks.count else { return }
        let whole=NSRange(location:0,length:(view.string as NSString).length)
        let picked=view.selectedRange()
        let target = picked.length>0 ? picked : whole
        view.textStorage?.addAttribute(.foregroundColor,value:colour,range:target)
        var typing=view.typingAttributes; typing[.foregroundColor]=colour; view.typingAttributes=typing
        if target == whole { marks[index].color=colour }
        harvestTints()
        canvas?.needsDisplay=true
    }
    // 색 고르개. 모달이 아니라 옆에 뜨는 창이라 앱이 멈추지 않는다.
    @objc func paletteChanged(_ sender: NSColorPanel) {
        Ink.custom=sender.color
        inkIndex=Ink.customIndex
        recolour(sender.color,steady:true)
        canvas?.needsDisplay=true
    }
    // 그리기를 마치거나 핀을 닫으면 색 고르개도 거둔다. 남겨 두면 사라진 핀에 색을 보내려 한다.
    func dropPalette() {
        guard palette else { return }
        palette=false
        let panel=NSColorPanel.shared
        panel.setTarget(nil); panel.setAction(nil); panel.orderOut(nil)
    }
    func openPalette() {
        palette=true
        let panel=NSColorPanel.shared
        panel.setTarget(self)
        panel.setAction(#selector(paletteChanged(_:)))
        panel.color=Ink.custom
        panel.isContinuous=true
        panel.level=Pin.snipLevel
        NSApp.activate(ignoringOtherApps:true)
        panel.makeKeyAndOrderFront(nil)
        canvas?.flash("색을 고르면 바로 칠합니다 · 고른 부분이 있으면 그 부분만")
    }
    func setTextSize(_ index: Int, to wanted: CGFloat) {
        guard index < marks.count else { return }
        marks[index].size=max(8*min(1,fine),min(200,wanted))
        if editing == index, let view=editor {
            let sx=inkBox.width/max(shown.size.width,1)
            view.font=NSFont.boldSystemFont(ofSize:max(6,marks[index].size*sx))
            editorGrew()
        }
        canvas?.needsDisplay=true
    }
    func moveText(_ index: Int, to place: NSPoint) {
        guard index < marks.count else { return }
        marks[index].from=place
        if editing == index {
            let box=inkBox
            let sx=box.width/max(shown.size.width,1), sy=box.height/max(shown.size.height,1)
            var probe=marks[index]; probe.text=editor?.string ?? probe.text
            let size=textSize(probe,scale:sx)
            textTop=NSPoint(x:box.minX+place.x*sx,y:box.minY+place.y*sy+size.height)
            editorGrew()
        }
        canvas?.needsDisplay=true
    }
    @discardableResult func closeEditor(keep: Bool) -> Bool {
        guard let view=editor, let index=editing else { return false }
        harvestTints()
        let body=view.string
        editor=nil; editing=nil
        view.removeFromSuperview()
        if index < marks.count {
            if keep && !body.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty { marks[index].text=body }
            else { marks.remove(at:index) }
        }
        settle()
        makeFirstResponder(canvas)
        canvas?.needsDisplay=true
        return true
    }
    func inkBegin(at point: NSPoint) {
        let here=toImage(point)
        let heft=hefts[min(heftIndex,hefts.count-1)], thick=heft.0*fine, size=heft.1*fine
        if tool == .eraser {
            if marks.isEmpty { canvas?.flash("지울 표시가 없습니다") }
            remember(); rubbing=here; rub(from:here,to:here); return
        }
        let kind: Mark.Kind = tool == .under ? .line : tool == .fade ? .pen : tool == .count ? .stamp : tool
        var mark=Mark(kind:kind,color:Ink.inks[min(inkIndex,Ink.inks.count-1)],width:kind == .marker ? InkShape.markerWidth(thick) : thick,size:size)
        mark.from=here; mark.to=here
        if tool == .count { mark.n=marks.filter{ $0.n>0 }.count+1 }
        fading = tool == .fade; straight=squared
        if kind == .pen || kind == .marker { mark.points=[here] }
        if tool == .text {
            mark.text=""
            remember()
            marks.append(mark)
            openEditor(marks.count-1,fresh:true)
            canvas?.flash("Return 줄바꿈 · Esc 마침 · 글을 끌면 옮기고 모서리를 끌면 크기")
            return
        }
        live=mark
        canvas?.needsDisplay=true
    }
    func inkMove(to point: NSPoint) {
        let here=toImage(point)
        if let last=rubbing { rubbing=here; rub(from:last,to:here); return }
        guard var mark=live else { return }
        var wet=markBox(mark)
        switch mark.kind {
        case .pen, .marker:
            if straight { mark.points=[mark.from,InkShape.steady(mark.from,here,square:false)]; wet=wet.union(markBox(mark)); break }
            // 제자리에서 떨리는 점은 담지 않는다. 자국은 같고 점이 줄어 가볍다.
            if let last=mark.points.last, hypot(here.x-last.x,here.y-last.y)<grain { return }
            mark.points.append(here)
            // 곡선은 끝의 몇 점만 모양이 바뀐다. 그 둘레만 다시 그린다.
            let tail=mark.points.suffix(4), pad=mark.width+2
            let xs=tail.map{ $0.x }, ys=tail.map{ $0.y }
            wet=NSRect(x:xs.min()!-pad,y:ys.min()!-pad,width:xs.max()!-xs.min()!+pad*2,height:ys.max()!-ys.min()!+pad*2)
        case .stamp, .star: mark.from=here; mark.to=here; wet=wet.union(markBox(mark))
        default:
            if tool == .under { mark.to=NSPoint(x:here.x,y:mark.from.y) }      // 밑줄은 손이 떨려도 늘 반듯하다
            else if squared { mark.to=InkShape.steady(mark.from,here,square:mark.kind != .line && mark.kind != .arrow) }
            else { mark.to=here }
            wet=wet.union(markBox(mark))
        }
        live=mark
        canvas?.wet(toView(wet))
    }
    // 그림 좌표의 네모 → 화면 상자 좌표
    func toView(_ r: NSRect) -> NSRect {
        let box=inkBox, sx=box.width/max(1,shown.size.width), sy=box.height/max(1,shown.size.height)
        return NSRect(x:box.minX+r.minX*sx,y:box.minY+r.minY*sy,width:r.width*sx,height:r.height*sy)
    }
    func inkFinish() {
        if rubbing != nil { rubbing=nil; settle(); return }
        guard var mark=live else { return }
        live=nil
        // 화면에 쓸 때는 콕 찍은 점(마침표 · i 의 점)도 글씨다.
        if onScreen, mark.kind == .pen || mark.kind == .marker, mark.points.count==1 { mark.points.append(NSPoint(x:mark.from.x+0.6*fine,y:mark.from.y)) }
        let enough: Bool
        switch mark.kind {
        case .pen, .marker: enough=mark.points.count>1
        case .stamp, .star: enough=true
        default: enough=mark.box.width>3*fine || mark.box.height>3*fine
        }
        if enough, fading, let board=self as? BoardWindow { board.haunt(mark); return }
        if enough {
            if mark.kind == .mosaic {
                if let board=self as? BoardWindow { mark.veil=board.veil(mark.box) } else { mark.tile=mosaicTile(mark.box) }
            }
            remember()
            // 하나 더한 것뿐이면 종이를 처음부터 다시 그리지 않고 그 위에 얹는다.
            let turn=inkTurn; marks.append(mark); canvas?.lay(mark,since:turn)
        }
        canvas?.needsDisplay=true
    }
}

// MARK: 화면에 판서하기 (사용자 요청, 2026-12-24)
// 화면만 한 투명한 핀이다. 그리기 · 고르기 · 글자 · 지우개 · 되돌리기는 핀의 것을 그대로 쓰고(PinWindow),
// 바탕(투명 · 칠판) · 사라지는 펜 · 마우스 쓰기 · 도구 상자만 여기에 있다.
enum Board {
    enum Ground: Int, CaseIterable {
        case clear, white, grid, green
        var name: String { ["화면 위에 쓰기","흰 칠판","모눈 칠판","초록 칠판"][rawValue] }
        var next: Ground { Ground(rawValue:(rawValue+1)%Ground.allCases.count)! }
    }
    // 화면 전체에 쓰므로 핀보다 굵고 크게 잡는다.
    static let hefts: [(CGFloat,CGFloat)] = [(3,24),(6,40),(12,64)]
    static let tools: [(Mark.Kind,String,String)] = [
        (.pen,"✎","펜 (P) · Shift 를 누르고 그으면 반듯한 선"),
        (.marker,"","형광펜 (H) · 글이 비쳐 보입니다"),
        (.under,"","밑줄 (U) · 늘 반듯하게 그어집니다"),
        (.line,"╱","선 (L) · Shift 를 누르면 45도마다"),
        (.arrow,"","화살표 (A) · 가리킬 곳으로 끕니다"),
        (.ellipse,"○","원 (O) · Shift 를 누르면 동그란 원"),
        (.rect,"","사각형 (R) · Shift 를 누르면 정사각형"),
        (.text,"T","글자 (T) · 쓸 자리를 누릅니다 · Esc 마침"),
        (.star,"★","중요 표시 (S) · 누른 자리에 별표"),
        (.stamp,"","클릭 표시 (C) · 누른 자리에 손가락"),
        (.count,"","번호 클릭 (N) · 누를 때마다 1, 2, 3 … 이 붙습니다"),
        (.mosaic,"▦","모자이크 (M) · 가릴 곳을 끌어 덮습니다"),
        (.fade,"","사라지는 펜 (F) · 잠깐 보였다 저절로 없어집니다"),
        (.eraser,"","지우개 (E) · 문지른 표시를 통째로 지웁니다")]
    static let prefix = "다있쌤-판서-"
    // 사라지는 펜: 손을 떼고 1.2초 그대로 있다가 0.6초에 걸쳐 옅어진다.
    static let hold = 1.2, fade = 0.6
    static func light(_ age: Double) -> CGFloat { age<=hold ? 1 : CGFloat(max(0,1-(age-hold)/fade)) }
}
// 확대의 자리 셈. 윈도우(Loupe)와 숫자가 같다. 붙든 자리(held)는 ‘그 점의 그림이 제자리에 있는’ 점이다.
enum Loupe {
    static let most: CGFloat = 4
    // 상자의 단추는 반 배씩 오르내린다.
    static func step(_ level: CGFloat, up: Bool) -> CGFloat {
        max(1,min(most,(up ? floor(level*2+0.01)+1 : ceil(level*2-0.01)-1)/2))
    }
    // 확대한 화면에 보이는 네모가 시작하는 곳
    static func corner(_ held: CGFloat,_ level: CGFloat) -> CGFloat { held*(1-1/level) }
    // mouse 밑의 그림이 그대로 mouse 밑에 있도록 배율을 바꿀 때 새로 붙들 자리
    static func hold(_ held: CGFloat,_ mouse: CGFloat, from: CGFloat, to: CGFloat, room: CGFloat) -> CGFloat {
        guard to>1 else { return mouse }
        return max(0,min(room*(1-1/to),corner(held,from)+mouse/from-mouse/to))/(1-1/to)
    }
}
// 도구 상자의 단추. 자리 계산은 창을 모르며 윈도우(BoardKit)와 숫자가 같다. y 는 위에서 아래로 잰다.
// act 는 다있쌤 쪽 단추의 이름이다(발표 · 집중 · 옮기기 …). 하는 일은 Presenter.suiteTap 에 모여 있다.
enum BoxHit: Equatable { case act(String), pick, tool(Mark.Kind), color(Int), heft(Int), undo, redo, clear, ground, mouse, wipe, smaller, actual, larger, save, fix, close }
// 통합앱이 붙는 모니터의 끝
enum BoxEdge: String, CaseIterable { case right, left, top, bottom; var flat: Bool { self == .top || self == .bottom } }
// 펼친 모습 한 벌. 초록 칸(다있쌤)과, 판서 중이면 남색 칸(판서).
struct BoxSheet {
    var cells:[(NSRect,BoxHit)]=[], lines:[NSRect]=[], size=NSSize.zero
    var green=NSRect.zero, head=NSRect.zero, title=NSRect.zero, navy=NSRect.zero, band=NSRect.zero
}
enum BoxKit {
    // 접었을 때: 필통 30 x 72, 판서 중이면 그 밑에서 연필(22 x 84)이 나와 모두 138.
    static let wide: CGFloat = 84, thin: CGFloat = 30, pouch: CGFloat = 72, whole: CGFloat = 138, edge: CGFloat = 8
    static let navy=0x27304A, night=0x1F2740, sun=0xFFCD3C, milk=0xF6F3EA
    static let green=0x173B36, cloth=0x235A4F, seam=0x35796B, lime=0xDFF39C, leaf=0xEAF7E2, moss=0x2B5A50, ink=0x16342B
    // 끝이 아래로 선 연필(22 x 84). 빛깔과 꼭짓점: 지우개 · 쇠붙이 · 쇠붙이 줄 둘 · 깎인 나무 · 몸통 세 면 · 심
    static let pencil: [(Int,[CGFloat])] = [
        (0xF28B9B,[2,12,2,7,3.5,4,7,2,15,2,18.5,4,20,7,20,12]),
        (0xC9CED8,[2,11.5,20,11.5,20,18,2,18]),
        (0x8F97A6,[2,13.4,20,13.4,20,14.4,2,14.4]),
        (0x8F97A6,[2,15.6,20,15.6,20,16.6,2,16.6]),
        (0xF3D3A4,[2,59,20,59,13.2,76.5,8.8,76.5]),
        (0xFFD75E,[2,18,7.5,18,7.5,59,4.75,62.5,2,59]),
        (0xFFC42E,[7.5,18,14.5,18,14.5,59,11,63.5,7.5,59]),
        (0xE9A51F,[14.5,18,20,18,20,59,17.25,62.5,14.5,59]),
        (0x27304A,[8.8,76.5,13.2,76.5,11,82.5])]
    static let rim: [CGFloat] = [2,12,2,7,3.5,4,7,2,15,2,18.5,4,20,7,20,59,13.2,76.5,11,82.5,8.8,76.5,2,59]
    // 필통(30 x 72). 오른쪽이 화면 끝에 닿는다.
    static let purse: [CGFloat] = [30,2,12,2,7.6,2.6,4.5,4.5,2.6,7.6,2,12,2,62,2.5,65.5,4,68,6.5,69.5,10,70,30,70]
    static let flap: [CGFloat] = [12,3,16,3,16,69,10,69,6.8,68.4,4.8,67,3.4,65,3,62,3,12,3.6,8.2,5.3,5.3,8.2,3.6]
    static func tint(_ rgb: Int,_ alpha: CGFloat = 1) -> NSColor {
        NSColor(srgbRed:CGFloat(rgb>>16&255)/255,green:CGFloat(rgb>>8&255)/255,blue:CGFloat(rgb&255)/255,alpha:alpha)
    }
    static func shape(_ points: [CGFloat]) -> NSBezierPath {
        let path=NSBezierPath()
        for i in stride(from:0,to:points.count,by:2) { let p=NSPoint(x:points[i],y:points[i+1]); if i==0 { path.move(to:p) } else { path.line(to:p) } }
        path.close(); path.lineJoinStyle = .round; return path
    }
    // 마우스를 쓰는 동안의 몸통 세 면. 색이 빠진 연필은 ‘내려놓은 펜’ 이고, 누르면 다시 쓴다.
    static let faded: [Int] = [0xF4F6FA,0xE1E6EE,0xC6CEDA]
    static func paintPencil(idle: Bool = false) {
        let whole=shape(rim); tint(idle ? faded[1] : 0xFFC42E).setFill(); whole.fill()      // 면 사이로 뒤가 비치지 않게 먼저 통째로 칠한다
        for (i,(rgb,points)) in pencil.enumerated() { tint(idle && i>4 && i<8 ? faded[i-5] : rgb).setFill(); shape(points).fill() }
        tint(navy,0.7).setStroke(); whole.lineWidth=1; whole.stroke()
    }
    static func paintStar(_ x: CGFloat,_ y: CGFloat,_ r: CGFloat) {
        let star=NSBezierPath(), k=r*0.7071; star.lineWidth=2; star.lineCapStyle = .round
        for (a,b) in [(r,0),(k,k),(0,r),(-k,k)] as [(CGFloat,CGFloat)] { star.move(to:NSPoint(x:x-a,y:y-b)); star.line(to:NSPoint(x:x+a,y:y+b)) }
        tint(lime).setStroke(); star.stroke()
    }
    static func paintPurse() {
        let body=shape(purse); tint(cloth).setFill(); body.fill(); tint(seam).setFill(); shape(flap).fill()
        tint(navy).setStroke(); body.lineWidth=1.6; body.stroke()
        let zip=NSBezierPath(); zip.move(to:NSPoint(x:8.5,y:9)); zip.line(to:NSPoint(x:8.5,y:56)); zip.lineWidth=2.4; zip.setLineDash([2,2],count:2,phase:0); tint(lime).setStroke(); zip.stroke()
        let pull=NSBezierPath(roundedRect:NSRect(x:6.3,y:55,width:4.4,height:9),xRadius:2,yRadius:2); tint(milk).setFill(); pull.fill(); tint(navy).setStroke(); pull.lineWidth=0.7; pull.stroke()
        paintStar(21.5,36,5.5)
    }
    // 접은 그림은 오른쪽 끝에 선 모양 하나뿐이다. 다른 끝에서는 뒤집거나 눕혀 그린다. 차례는 m11 m12 m21 m22 dx dy.
    static func turn(_ edge: BoxEdge) -> [CGFloat] {
        switch edge {
        case .right: return [1,0,0,1,0,0]
        case .left: return [-1,0,0,1,thin,0]
        case .top: return [0,-1,1,0,0,thin]
        case .bottom: return [0,1,1,0,0,0]
        }
    }
    static func label(_ hit: BoxHit, writing: Bool) -> String { hit == .mouse ? (writing ? "마우스" : "다시 쓰기") : (writing ? "지우고 마우스" : "새로 쓰기") }
    // 연필과 판서 칸 머리에 적는 글. 누르면 할 일이 아니라 지금 상태를 적는다(사용자 요청, 2026-12-26).
    static func mode(writing: Bool) -> String { writing ? "판서" : "마우스" }
    static let slate = "확대는 화면 위에 쓸 때만 됩니다"
    static let suite = ["start","stop","focus","board","snip","clip","through","pins","area"]      // 앱이 혼자 하는 것만 둔다. 크롬이 있어야 하는 것(스크롤 캡처 · 설정 · 잠그기)은 뺐다(사용자 요청, 2026-12-26)
    // 옮기기: 화살표 넷은 십자로, 한가운데는 다른 모니터. 남는 모서리에 고정.
    static let pad: [(String,Int,Int)] = [("top",1,0),("left",0,1),("next",1,1),("right",2,1),("bottom",1,2),("fix",2,0)]
    // 맨 위의 넓은 단추 둘. 화살표 그림 하나로는 ‘마우스 쓰기’ 를 찾지 못했다(사용자 보고, 2026-12-25). 글로 적어 둔다.
    static let wides: [BoxHit] = [.mouse,.wipe]
    static let zooms: [BoxHit] = [.smaller,.actual,.larger]
    static var tools: [BoxHit] { [.pick]+Board.tools.map{ .tool($0.0) }+[.clear] }
    static let acts: [BoxHit] = [.undo,.redo,.ground,.save,.fix,.close]
    // 펼친 모습. room 은 쓸 수 있는 화면, pen 은 판서 중인지, many 는 모니터가 두 대 이상인지.
    // 옆 끝에서는 세로로 선 칸(폭 84), 위아래 끝에서는 가로로 누운 칸(높이 84). 한 줄로 다 놓이지 않는 낮은 · 좁은 화면에서는 두 칸을 나란히 둔다.
    static func sheet(_ edge: BoxEdge,_ room: NSSize, pen: Bool, many: Bool) -> BoxSheet {
        var out=BoxSheet()
        let far=(edge.flat ? room.width : room.height)-BoxKit.edge*2, first: CGFloat=edge.flat ? 167 : 123, second: CGFloat=edge.flat ? 278 : 122
        let small: CGFloat=edge.flat ? 26 : 20, big: CGFloat=edge.flat ? 40 : 34, a: CGFloat=edge.flat ? 5 : 6, b: CGFloat=edge.flat ? 11 : 14
        let twin=pen && far<first+second+(a+b)*small
        func fit(_ fixed: CGFloat,_ count: CGFloat) -> CGFloat { max(edge.flat ? 20 : 15,min(big,floor((far-fixed)/count))) }
        let one = !pen ? max(small,fit(first,a)) : twin ? fit(second,b) : fit(first+second,a+b)
        let greenLong=first+a*one, navyLong=second+b*one
        func add(_ x: CGFloat,_ y: CGFloat,_ w: CGFloat,_ h: CGFloat,_ hit: BoxHit) { out.cells.append((NSRect(x:x,y:y,width:w,height:h),hit)) }
        func pairs(_ all: [BoxHit],_ x: CGFloat,_ y: CGFloat) {
            for (i,hit) in all.enumerated() {
                if i%2==0, i==all.count-1 { if edge.flat { add(x+CGFloat(i/2)*one+1,y+5,one-2,74,hit) } else { add(x+6,y+CGFloat(i/2)*one+1,72,one-2,hit) } }      // 짝이 없으면 두 칸을 다 쓴다
                else if edge.flat { add(x+CGFloat(i/2)*one+1,y+(i%2==0 ? 5 : 43),one-2,36,hit) } else { add(x+(i%2==0 ? 6 : 43),y+CGFloat(i/2)*one+1,35,one-2,hit) }
            }
        }
        func rule(_ x: CGFloat,_ y: CGFloat) { out.lines.append(edge.flat ? NSRect(x:x+4,y:y+12,width:1,height:60) : NSRect(x:x+12,y:y+4,width:60,height:1)) }
        func pads(_ x: CGFloat,_ y: CGFloat,_ w: CGFloat,_ h: CGFloat) { for (name,i,j) in pad where many || name != "next" { add(x+CGFloat(i)*(w+1.5),y+CGFloat(j)*(h+1.5),w,h,.act(name)) } }
        if edge.flat {
            out.green=NSRect(x:0,y:0,width:greenLong,height:wide); out.head=NSRect(x:0,y:0,width:76,height:wide); out.title=NSRect(x:0,y:2,width:76,height:44)
            add(5,49,66,29,.act("home"))
            pairs(suite.map{ .act($0) },80,0); rule(80+5*one-1,0); pads(87+5*one,5,23.5,23.5)
            guard pen else { out.size=NSSize(width:greenLong,height:wide); return out }
            let x0: CGFloat=twin ? 0 : greenLong, y0: CGFloat=twin ? wide : 0
            out.navy=NSRect(x:x0,y:y0,width:twin ? max(greenLong,navyLong) : navyLong,height:wide); out.band=NSRect(x:x0,y:y0,width:24,height:wide)
            var x=x0+28
            for (i,hit) in wides.enumerated() { add(x,y0+(i==0 ? 5 : 43),84,36,hit) }
            x+=88
            add(x,y0+43,26,36,.smaller); add(x,y0+5,54,36,.actual); add(x+28,y0+43,26,36,.larger)
            x+=56; rule(x,y0); x+=9
            pairs(tools,x,y0); x+=8*one; rule(x,y0); x+=9
            for i in 0..<7 { add(x+CGFloat(i%4)*18.5,y0+CGFloat(i/4)*20+7,16,16,.color(i)) }
            for i in 0..<3 { add(x+CGFloat(i)*24.5,y0+53,21,22,.heft(i)) }
            x+=74; rule(x,y0); x+=9
            pairs(acts,x,y0)
            out.size=NSSize(width:twin ? max(greenLong,navyLong) : greenLong+navyLong,height:twin ? wide*2 : wide)
            if twin { out.green.size.width=out.size.width }
            return out
        }
        out.green=NSRect(x:0,y:0,width:wide,height:greenLong); out.head=NSRect(x:0,y:0,width:wide,height:36); out.title=out.head
        pairs(suite.map{ .act($0) },0,40); rule(0,40+5*one-1); pads(6,47+5*one,23,21.5)
        add(6,118+5*one,72,one-2,.act("home"))
        guard pen else { out.size=NSSize(width:wide,height:greenLong); return out }
        let x0: CGFloat=twin ? wide : 0, y0: CGFloat=twin ? 0 : greenLong
        out.navy=NSRect(x:x0,y:y0,width:wide,height:twin ? max(greenLong,navyLong) : navyLong); out.band=NSRect(x:x0,y:y0,width:wide,height:24)
        var y=y0+28
        for hit in wides { add(x0+6,y+1,72,one-2,hit); y+=one }
        // 화면 확대: 작게 · 지금 배율(누르면 원래 크기) · 크게
        for (i,hit) in zooms.enumerated() { add(x0+([6,28,56] as [CGFloat])[i],y+1,([21,27,22] as [CGFloat])[i],one-2,hit) }
        y+=one; rule(x0,y); y+=9
        pairs(tools,x0,y); y+=8*one; rule(x0,y); y+=9
        for i in 0..<7 { add(x0+7+CGFloat(i%4)*18.5,y+CGFloat(i/4)*20+2,16,16,.color(i)) }
        y+=40
        for i in 0..<3 { add(x0+7+CGFloat(i)*24.5,y+1,21,20,.heft(i)) }
        y+=22; rule(x0,y); y+=9
        pairs(acts,x0,y)
        out.size=NSSize(width:twin ? wide*2 : wide,height:twin ? max(greenLong,navyLong) : greenLong+navyLong)
        if twin { out.green.size.height=out.size.height }
        return out
    }
    // 끝을 따라 놓이는 자리(위 또는 왼쪽에서). 접은 자리는 그대로 두고, 펼친 것이 화면을 넘치면 그동안만 민다. 접은 자리는 늘 펼친 것 안에 든다.
    static func spotAt(_ room: CGFloat,_ spot: CGFloat, long: CGFloat? = nil) -> CGFloat {
        let at=(edge+max(0,room-whole-edge*2)*max(0,min(1,spot))).rounded()
        guard let long=long else { return at }
        return max(edge,min(at,room-edge-long))
    }
    static func hint(_ hit: BoxHit, fixed: Bool, writing: Bool, ground: Board.Ground, key: String, fresh: String="") -> String {
        let slated=writing && ground != .clear, quick=fresh.isEmpty ? "" : " (\(fresh))"
        switch hit {
        case .act: return ""          // 다있쌤 쪽 설명은 say(_:) 에 있다
        case .pick: return "고르기 (V) · 끌어 옮기고 모퉁이로 크기 · Delete 지우기"
        case .tool(let kind): return Board.tools.first{ $0.0==kind }?.2 ?? ""
        case .color(let i): return i==Ink.customIndex ? "다른 색 고르기" : "색 (\(i+1)) · 형광펜은 색을 따로 기억합니다"
        case .heft: return "굵기 · 글자와 표시의 크기"
        case .undo: return "되돌리기 (Z)"
        case .redo: return "다시 하기 (Y)"
        case .clear: return writing ? "모두 지우고 새로 쓰기\(quick) · 되돌리기로 살릴 수 있습니다" : "모두 지우기 · 되돌리기로 살릴 수 있습니다"
        case .ground: return "바탕 바꾸기 (B) · 지금: "+ground.name
        case .mouse: return writing ? "마우스 쓰기 (스페이스바 · \(key)) · 판서와 확대를 둔 채 화면을 넘기거나 프로그램을 바꿉니다" : "이어서 쓰기 (\(key)) · 화면 끝의 연필을 눌러도 됩니다"
        case .wipe: return writing ? "모두 지우고 마우스 쓰기"+(fresh.isEmpty ? " · 다시 쓸 때는 화면 끝의 연필을 누릅니다" : " · 지우고 바로 새로 쓰려면 "+fresh) : "모두 지우고 새로 쓰기\(quick) · 되돌리기로 살릴 수 있습니다"
        case .smaller: return slated ? slate : "작게 · ⌃⌥ + 휠로도 됩니다"
        case .actual: return slated ? slate : "원래 크기로"
        case .larger: return slated ? slate : "크게 · ⌃⌥ + 휠로도 됩니다 · 쓰기 시작할 때까지 화면이 마우스를 따라갑니다"
        case .save: return "화면째 저장하고 복사 · 바탕화면 ‘캡처이미지’"
        case .fix: return pinned(fixed)
        case .close: return writing ? "판서 끝내기 (Esc) · 쓴 것은 다시 켜서 되돌리기로 살립니다" : "판서 끝내기 · 마우스를 쓰는 동안 Esc 는 쓰던 프로그램이 받습니다"
        }
    }
    static func pinned(_ fixed: Bool) -> String { fixed ? "고정됨 · 누르면 마우스가 떠날 때 숨습니다" : "숨김 켜짐 · 누르면 늘 펼쳐 둡니다" }
    // 다있쌤 단추의 설명. on 은 지금 켜져 있는지, writing 은 판서가 떠 있는지(마우스를 쓰는 동안에도).
    static func say(_ name: String, on: Bool, writing: Bool, fixed: Bool) -> String {
        switch name {
        case "start": return on ? "발표 중 · 확대와 포인터 원" : "발표 시작 · 확대와 포인터 원"
        case "stop": return "발표 종료"
        case "focus": return on ? "집중 모드 끄기" : "집중 모드 켜기 · 둘레를 어둡게"
        case "board": return on ? "판서 끝내기 · 쓴 것은 다시 켜서 되돌리기로 살립니다" : writing ? "다시 쓰기" : "화면에 판서하기"
        case "snip": return "화면 조각 잘라 붙이기"
        case "clip": return "클립보드 붙이기"
        case "through": return on ? "핀 클릭 통과 끄기" : "핀 클릭 통과 켜기"
        case "pins": return "핀 모두 닫기"
        case "area": return "선택 영역 캡처"
        case "home": return writing ? "판서를 끝내고 크롬 사이드바로 돌아가기" : "통합앱을 닫고 크롬 사이드바로 돌아가기"
        case "fix": return pinned(fixed)
        case "next": return writing ? "다른 모니터로 · 쓴 것은 그 화면에 두고 가고, 돌아오면 다시 보입니다" : "다른 모니터로"
        case "top": return "화면 위쪽 끝으로"
        case "bottom": return "화면 아래쪽 끝으로"
        case "left": return "화면 왼쪽 끝으로"
        case "right": return "화면 오른쪽 끝으로"
        default: return ""
        }
    }
    static func ring(_ x: CGFloat,_ y: CGFloat,_ r: CGFloat) -> [CGFloat] { (0...24).flatMap{ i -> [CGFloat] in let a=Double(i)*Double.pi/12; return [x+r*CGFloat(cos(a)),y+r*CGFloat(sin(a))] } }
    // 24칸짜리 그림. 채우는 것과 긋는 것. 글꼴에 없는 모양만 여기에 있다.
    static func art(_ hit: BoxHit) -> [(fill: Bool, points: [CGFloat])] {
        switch hit {
        case .act("start"): return [(false,[7,4,20,12,7,20,7,4])]
        case .act("stop"): return [(false,[6,6,18,6,18,18,6,18,6,6])]
        case .act("focus"): return [(false,ring(12,12,6)),(true,ring(12,12,1.6)),(false,[12,2.5,12,6]),(false,[12,18,12,21.5]),(false,[2.5,12,6,12]),(false,[18,12,21.5,12])]
        case .act("board"): return [(false,[4,20,5,15.6,15.8,4.8,19.2,8.2,8.4,19,4,20]),(false,[13.4,7.2,16.8,10.6])]
        case .act("snip"): return [(false,[8.5,3,15.5,3,14.5,10,17.5,13.5,6.5,13.5,9.5,10,8.5,3]),(false,[12,14,12,21]),(false,[20,15.5,20,21.5]),(false,[17,18.5,23,18.5])]      // ‘핀 모두 닫기’ 와 같은 핀에 더하기
        case .act("clip"): return [(false,[9,5,6,5,6,21,18,21,18,5,15,5]),(false,[9,3,15,3,15,7,9,7,9,3])]
        case .act("through"): return [(false,[8,3,8,17,11.4,13.9,13.8,19.4,16.2,18.4,13.8,12.9,18.4,12.6,8,3]),(false,[3,3.5,20.5,21])]
        case .act("pins"): return [(false,[8.5,3,15.5,3,14.5,10,17.5,13.5,6.5,13.5,9.5,10,8.5,3]),(false,[12,14,12,21]),(false,[3,3.5,20.5,21])]
        case .act("area"): return [(false,[4,8,4,4,8,4]),(false,[16,4,20,4,20,8]),(false,[20,16,20,20,16,20]),(false,[8,20,4,20,4,16]),(false,[11,4,13,4]),(false,[11,20,13,20]),(false,[4,11,4,13]),(false,[20,11,20,13])]
        case .act("top"): return [(false,[12,20,12,4]),(false,[6,10,12,4,18,10])]
        case .act("bottom"): return [(false,[12,4,12,20]),(false,[6,14,12,20,18,14])]
        case .act("left"): return [(false,[20,12,4,12]),(false,[10,6,4,12,10,18])]
        case .act("right"): return [(false,[4,12,20,12]),(false,[14,6,20,12,14,18])]
        case .act("next"): return [(false,[2,4,13,4,13,12,2,12,2,4]),(false,[17,8,22,8,22,16,11,16]),(false,[14,13,11,16,14,19])]
        case .tool(.marker): return [(true,[6,14,14,4,20,9,12,18]),(true,[6,14,12,18,8,19,5,17]),(false,[4,21.5,20,21.5])]
        case .tool(.under): return [(false,[7,3,7,10,9,14,12,15,15,14,17,10,17,3]),(false,[5,20,19,20])]
        case .tool(.fade): return [(false,[3,18,6,11,9,14]),(false,[12.5,11,15,8]),(false,[19,5.5,19.2,5.3])]
        case .ground: return [(false,[3,4,21,4,21,16,3,16,3,4]),(false,[8,21,12,16,16,21])]
        case .mouse: return [(true,[6,2,6,19,10,15.5,12.6,21.5,15.4,20.3,12.8,14.4,18,14.2])]
        case .save: return [(false,[12,3,12,14]),(false,[8,10,12,14,16,10]),(false,[4,15,4,20,20,20,20,15])]
        case .fix, .act("fix"): return [(true,[8.5,3,15.5,3,14.5,10,17.5,13.5,6.5,13.5,9.5,10]),(false,[12,14,12,21])]
        default: return []
        }
    }
}
// 판서 한 벌. 모니터마다 따로 간직한다.
struct BoardStay {
    typealias Leaf=(marks:[Mark],past:[[Mark]],future:[[Mark]])
    var at: CGDirectDisplayID=0, size=NSSize.zero, ground=Board.Ground.clear
    var front: Leaf=([],[],[]), back: Leaf=([],[],[])          // 보이던 쪽, 보이지 않던 쪽(화면 위 · 칠판)
    // 되돌리기로 접은 것. 쓴 것이 마지막 걸음이 되어 ↶ 한 번에 나온다.
    static func folded(_ leaf: Leaf) -> [[Mark]] { leaf.marks.isEmpty ? leaf.past : Array((leaf.past+[leaf.marks]).suffix(100)) }
    var clear: [[Mark]] { BoardStay.folded(ground == .clear ? front : back) }
    var board: [[Mark]] { BoardStay.folded(ground == .clear ? back : front) }
}
final class BoardWindow: PinWindow {
    let stage: NSRect
    let display: NSScreen
    let number: CGDirectDisplayID
    var ground = Board.Ground.clear
    var writing = true
    // 화면을 찍는 동안. 펜 끝 점 · 고른 테두리 · 알림처럼 자료가 아닌 것은 그림에 담기지 않게 그리지 않는다.
    var hushed = false { didSet { if hushed != oldValue { canvas?.needsDisplay=true } } }
    var ghosts: [(mark: Mark, born: CFAbsoluteTime, area: NSRect)] = []
    var ghostTimer: Timer?
    // 화면 위에 쓴 것과 칠판에 쓴 것은 따로 둔다. 지금 보이지 않는 쪽이 여기에 있다.
    var leaf: (marks:[Mark], past:[[Mark]], future:[[Mark]]) = ([],[],[])
    // 막대는 앱의 것이다. 지금 쓰는 판서만 그것을 건드린다.
    var kit: BoardBox? { host?.board === self ? host?.box : nil }
    // 확대한 화면에서 지금 보이는 곳. 표시는 늘 원래 크기의 화면 좌표로 담고, 그릴 때와 누를 때만 이것으로 옮긴다.
    var sight: (scale: CGFloat, corner: NSPoint)=(1,.zero)
    // 칠판이 화면을 가리고 있다. 마우스를 쓰는 동안에는 칠판이 비켜 있으므로 뒤의 화면을 확대할 수 있다.
    var slated: Bool { writing && ground != .clear }
    // 획을 긋거나 무엇을 끌고 있는 중. 그 사이에는 배율을 바꾸지 않는다.
    var busy: Bool { leaving || live != nil || rubbing != nil || shifting != nil || stretching != nil || sizing != nil || moving != nil }
    func look(_ scale: CGFloat,_ corner: NSPoint) {
        guard sight.scale != scale || sight.corner != corner else { return }
        if editor != nil { closeEditor(keep:true) }
        sight=(scale,corner); kit?.face.needsDisplay=true
        if marks.isEmpty && ghosts.isEmpty && live==nil { return }      // 쓴 것이 없으면 다시 그릴 것도 없다
        inkTurn+=1
        for index in ghosts.indices { ghosts[index].area=toView(markBox(ghosts[index].mark)) }
        canvas?.needsDisplay=true
    }
    override var onScreen: Bool { true }
    override var hefts: [(CGFloat,CGFloat)] { Board.hefts }
    override func makeCanvas() -> PinView { BoardView(frame:NSRect(x:0,y:0,width:80,height:60)) }
    // 마우스를 쓰는 동안에는 글쇠도 쓰던 앱의 것이다.
    override var canBecomeKey: Bool { writing }
    init(screen: NSScreen, host: Presenter) {
        stage=screen.frame; display=screen; number=Presenter.number(of:screen)
        super.init(image:NSImage(size:screen.frame.size),host:host,centre:NSPoint(x:screen.frame.midX,y:screen.frame.midY))
        hasShadow=false; level=Pin.boardLevel; zoom=1
        // 켜고 끌 때의 줄어드는 효과를 끈다. 화면만 한 창이 줄어들다 남는 일이 있었고, 마우스 쓰기로 오갈 때 깜빡인다.
        animationBehavior = .none
        // 투명한 곳을 눌러도 뒤의 앱이 아니라 판서가 받아야 한다. 한 번 정해 두면 투명해도 받는다.
        ignoresMouseEvents=false; acceptsMouseMovedEvents=true
        drawing=true
        layout()
    }
    // going 이 아니면 마우스를 쓰는 채로 켠다. 글쇠를 건드리지 않아 쓰던 프로그램이 그대로 앞에 있다.
    func begin(writing going: Bool=true) {
        if going { makeKeyAndOrderFront(nil); makeFirstResponder(canvas) }
        else { writing=false; ignoresMouseEvents=true; if ground == .clear && !marks.isEmpty { orderFrontRegardless() } }
        host?.showBox(on:display,0)
    }
    override func layout(centre: NSPoint? = nil) {
        setFrame(stage,display:false); canvas?.frame=NSRect(origin:.zero,size:stage.size); canvas?.needsDisplay=true
    }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    override func performDrag(with event: NSEvent) {}
    // 펜을 내려놓고 마우스를 쓴다. 쓴 것은 화면에 남는다. 칠판은 뒤가 보이지 않으므로 통째로 비켜 준다.
    func rest() {
        guard writing else { return }
        host?.settleMouse()
        dropGrab(); closeEditor(keep:true); dropPalette()
        writing=false; chosen=nil; armed=nil; ignoresMouseEvents=true
        // 한 번 내렸다 올려야 글쇠가 쓰던 앱의 창으로 돌아간다. 남겨 둘 것이 없으면 내린 채로 둔다(화면을 덮는 창이 아예 없다).
        orderOut(nil)
        if ground == .clear && !(marks.isEmpty && ghosts.isEmpty) { orderFrontRegardless() }
        canvas?.needsDisplay=true; kit?.orderFrontRegardless(); kit?.tuck()
        // 확대는 그대로 둔다. 여기서부터 화면이 마우스를 따라가므로 보이는 곳이 곧 눌리는 곳이다. 원래 크기면 화면 읽기만 끈다.
        if let host=host { if host.quiet && host.scale<=1 { host.stopAction() } else { host.updatePointer(); host.publishState() } }
    }
    func write() {
        guard !writing else { return }
        writing=true; armed=nil; ignoresMouseEvents=false
        makeKeyAndOrderFront(nil); makeFirstResponder(canvas); kit?.orderFrontRegardless()
        canvas?.needsDisplay=true; host?.updatePointer(); host?.publishState()
    }
    // 조각 내기처럼 다른 창이 글쇠를 가져갔다 끝났을 때 되찾는다.
    func regain() { if writing { makeKeyAndOrderFront(nil); makeFirstResponder(editor ?? canvas) }; kit?.orderFrontRegardless() }
    func setGround(_ next: Board.Ground) {
        dropGrab(); closeEditor(keep:true); chosen=nil; ghosts=[]
        if (ground == .clear) != (next == .clear) {
            let now=(marks:marks,past:past,future:future)
            marks=leaf.marks; past=leaf.past; future=leaf.future; spare=[]; leaf=now
        }
        ground=next; inkTurn+=1; write()
        canvas?.flash(next.name)
    }
    func tap(_ hit: BoxHit) {
        // 칠판을 치워 둔 채 되돌리거나 지우면 무엇이 바뀌는지 보이지 않는다. 먼저 도로 꺼낸다.
        func show() {
            guard !writing else { return }
            if ground != .clear { write() } else { orderFrontRegardless(); kit?.orderFrontRegardless() }
        }
        switch hit {
        case .tool(let kind): write(); inkTap(.tool(kind))
        case .pick: write(); inkTap(.pick)
        case .color(let index): write(); inkTap(.color(index))
        case .heft(let index): write(); inkTap(.heft(index))
        case .undo: show(); undo()
        case .redo: show(); redo()
        case .clear: show(); ghosts=[]; inkTap(.cancel)
        case .ground: setGround(ground.next)
        case .mouse: if writing { rest() } else { write() }
        case .wipe:
            let going=writing; ghosts=[]; inkTap(.cancel)
            if going { canvas?.note=""; rest() } else { write() }
        case .smaller: host?.boardZoom(Loupe.step(host?.scale ?? 1,up:false),aim:true)
        case .actual: host?.boardZoom(1)
        case .larger: host?.boardZoom(Loupe.step(host?.scale ?? 1,up:true),aim:true)
        case .save: saveOut()
        case .fix: kit?.setFixed(!(kit?.fixed ?? false))
        case .close: host?.closeBoard(); return
        case .act(let name): host?.suiteTap(name); return
        }
        canvas?.needsDisplay=true
    }
    // Esc 를 누르는 순간 화면에서 걷고, 뗄 때 진짜로 끝내며 글쇠를 돌려준다. 뗄 때까지 보이면 늦게 꺼지는 것 같고(사용자 보고, 2026-12-26),
    // 누르는 순간 글쇠까지 돌려주면 꾹 누른 Esc 가 쓰던 프로그램에 들어가 전체 화면이나 슬라이드 쇼가 끝난다.
    private(set) var leaving=false
    private var leaveTimer: Timer?, heldAt=0.0
    static var escHeld: ()->Bool={ CGEventSource.keyState(.combinedSessionState,key:53) }
    static var quietEnough: Double { min(2,NSEvent.keyRepeatDelay+0.1) }
    func leave() {
        leaving=true; heldAt=CFAbsoluteTimeGetCurrent(); armed=nil; ignoresMouseEvents=true
        // 화면째 저장하는 중이면 쓴 것이 그림에 담기게 그대로 둔다.
        if !hushed {
            for window in [self,host?.quiet==true ? host?.window : nil] as [NSWindow?] { window?.alphaValue=0 }
            kit?.refresh()                                     // 연필과 판서 칸이 들어간다. 필통은 남는다
            if host?.quiet == true { host?.clearZooms() }      // 확대 화면을 켜는 중이었으면 뒤늦게 뜨지 않게
        }
        // 뗐다는 신호를 못 받아도(그사이 다른 프로그램이 앞으로 나왔을 때) 보이지 않는 채로 남지 않는다.
        // 글쇠 상태를 읽지 못하는 Mac 에서는 늘 뗀 것으로 보이므로, 되풀이 신호가 끊긴 것까지 본다.
        let timer=Timer(timeInterval:0.05,repeats:true) { [weak self] timer in
            guard let self=self, self.leaving else { timer.invalidate(); return }
            if !BoardWindow.escHeld(), CFAbsoluteTimeGetCurrent()-self.heldAt>BoardWindow.quietEnough { self.host?.closeBoard() }
        }
        RunLoop.main.add(timer,forMode:.common); leaveTimer=timer
    }
    // 마우스로 가는 글쇠(스페이스바 · Return)는 누를 때가 아니라 뗄 때 듣는다. 누르는 순간 글쇠가 쓰던 프로그램으로
    // 돌아가면, 꾹 누른 글쇠가 거기에 이어서 들어간다(동영상이 멈추고 페이지가 넘어간다).
    var armed: UInt16?
    func released(_ event: NSEvent) -> Bool {
        if leaving { if event.keyCode==53 { host?.closeBoard() }; return true }
        guard let code=armed, code==event.keyCode else { return false }
        armed=nil
        if writing, !busy, editor==nil { rest() }
        return true
    }
    // 판서에만 있는 글쇠. 나머지(P L A O R M T C E V Z · Delete)는 핀과 같은 길로 간다.
    func key(_ event: NSEvent) -> Bool {
        if leaving { if event.keyCode==53 { heldAt=CFAbsoluteTimeGetCurrent() }; return true }
        if event.modifierFlags.contains(.command) { return false }
        switch event.keyCode {
        case 49 where !event.modifierFlags.intersection([.control,.option,.shift]).isEmpty: return false
        // 글상자를 닫은 Esc 를 계속 누르고 있어도 판서까지 끝나지 않게, 되풀이해 오는 것은 듣지 않는다.
        case 53: if !event.isARepeat { armed=nil; if writing, !busy { leave() } }
        case 49,36,76:                    // 스페이스바 · Return · Enter
            if !event.isARepeat { armed=busy ? nil : event.keyCode }
        case 4: tap(.tool(.marker))       // h
        case 32: tap(.tool(.under))       // u
        case 1: tap(.tool(.star))         // s
        case 3: tap(.tool(.fade))         // f
        case 45: tap(.tool(.count))       // n
        case 11: tap(.ground)             // b
        case 16: tap(.redo)               // y
        case 18,19,20,21,23,22:           // 1~6
            tap(.color([18:0,19:1,20:2,21:3,23:4,22:5][Int(event.keyCode)] ?? 0))
        default: return false
        }
        return true
    }
    // 사라지는 펜으로 그은 획. 되돌리기에도 저장에도 남지 않는다.
    func haunt(_ mark: Mark) {
        ghosts.append((mark:mark,born:CFAbsoluteTimeGetCurrent(),area:toView(markBox(mark))))
        canvas?.needsDisplay=true
        guard ghostTimer==nil else { return }
        let timer=Timer(timeInterval:1.0/30,repeats:true) { [weak self] timer in
            guard let self=self else { timer.invalidate(); return }
            let now=CFAbsoluteTimeGetCurrent()
            for ghost in self.ghosts where now-ghost.born>Board.hold { self.canvas?.wet(ghost.area) }
            self.ghosts.removeAll{ now-$0.born>=Board.hold+Board.fade }
            if self.ghosts.isEmpty { timer.invalidate(); self.ghostTimer=nil }
        }
        RunLoop.main.add(timer,forMode:.common); ghostTimer=timer
    }
    // 모자이크. 그 자리 화면을 찍어 잘게 부순다. 찍는 동안과 찍지 못할 때(권한 없음 · 칠판)는 불투명한 무늬로 가려 둔다.
    func veil(_ area: NSRect) -> Veil {
        let veil=Veil()
        guard ground == .clear, area.width>=4, area.height>=4, CGPreflightScreenCaptureAccess(), #available(macOS 14.0,*), let host=host else { return veil }
        let hiding=host.ownTools+host.lensWindows+[self]
        Task { @MainActor [weak self] in
            guard let self=self, let shot=await host.photo(of:self.display,hiding:hiding) else { return }
            let k=CGFloat(shot.width)/max(1,self.stage.width)
            let pixels=CGRect(x:area.minX*k,y:(self.stage.height-area.maxY)*k,width:area.width*k,height:area.height*k).integral
            guard let piece=shot.cropping(to:pixels), let tile=PinWindow.crumble(piece,size:area.size) else { return }
            veil.image=tile; self.inkTurn+=1; self.canvas?.needsDisplay=true
        }
        return veil
    }
    // 판서까지 담긴 화면을 그대로 저장하고 복사한다. 도구 상자와 포인터 원은 빼고 찍는다.
    override func saveOut() {
        dropGrab(); closeEditor(keep:true); chosen=nil; canvas?.note=""; canvas?.needsDisplay=true
        guard CGPreflightScreenCaptureAccess() else {
            CGRequestScreenCaptureAccess(); host?.tell("화면 기록 권한을 허용해 주세요"); host?.openSettings("Privacy_ScreenCapture"); return
        }
        guard #available(macOS 14.0,*), let host=host else { self.host?.tell("판서 저장은 macOS 14 이상에서 됩니다"); return }
        guard !hushed else { return }          // 이미 찍고 있다
        let screen=display
        hushed=true
        Task { @MainActor in
            defer { hushed=false }
            // 고른 테두리가 지워진 화면이 실제로 그려진 뒤에 찍는다.
            try? await Task.sleep(nanoseconds:120_000_000)
            guard let shot=await host.photo(of:screen,hiding:host.ownTools) else { host.tell("화면을 읽지 못했습니다"); return }
            let image=NSImage(cgImage:shot,size:screen.frame.size), board=NSPasteboard.general
            board.clearContents(); let copied=board.writeObjects([image])
            let saved=Presenter.savePin(image,prefix:Board.prefix)
            host.tell(saved != nil ? "판서한 화면을 ‘캡처이미지’ 폴더에 저장했습니다"+(copied ? " · 복사도 했습니다" : "") : copied ? "폴더에 저장하지 못해 복사만 했습니다" : "저장하지 못했습니다")
        }
    }
    // 두고 온 것을 되돌리기로만 넣는다(다시 켤 때). 되돌리기는 100걸음까지다.
    func recall(_ stay: BoardStay) {
        past=Array((past+stay.clear).suffix(100)); leaf.past=Array((leaf.past+stay.board).suffix(100))
    }
    // 두고 온 그대로 다시 펼친다(옮겨 온 모니터로 돌아왔을 때). 그 사이 해상도가 바뀌었으면 자리가 어긋나므로 되돌리기로만 넣는다.
    func restore(_ stay: BoardStay) {
        guard stay.size==stage.size else { recall(stay); return }
        ground=stay.ground; (marks,past,future)=stay.front; leaf=stay.back
    }
    // 끝내거나 옮길 때. 쓴 것은 버리지 않고 통째로 돌려준다.
    func finish() -> BoardStay {
        dropGrab(); closeEditor(keep:true); dropPalette()
        ghostTimer?.invalidate(); ghostTimer=nil; ghosts=[]
        leaveTimer?.invalidate(); leaveTimer=nil
        return BoardStay(at:number,size:stage.size,ground:ground,front:(marks,past,future),back:leaf)
    }
}
final class BoardView: PinView {
    var page: (ctx: CGContext, scale: CGFloat, turn: Int, image: CGImage?)?
    var passing = -1            // 모아 두지 않고 바로 그린 때(inkTurn)
    var tipAt: NSPoint?
    var board: BoardWindow? { owner as? BoardWindow }
    // 확대하면 화면보다 큰 네모가 된다. 그리기 · 고르기 · 지우개 · 글상자가 모두 이 네모를 거치므로 함께 맞는다.
    override var box: NSRect {
        guard let board=board, board.ground == .clear, board.sight.scale>1 else { return bounds }
        let k=board.sight.scale, at=board.sight.corner
        return NSRect(x:-at.x*k,y:-at.y*k,width:bounds.width*k,height:bounds.height*k)
    }
    // 통째로 다시 그리는 때는 도구 · 색 · 되돌리기가 바뀐 때이기도 하다. 획을 긋는 동안(wet)에는 상자를 건드리지 않는다.
    // 켠 값은 되읽지 않는다. 최근 macOS 는 켜자마자 읽어도 거짓을 돌려주어, 글쇠로 바꾼 것이 상자에 나타나지 않았다(27.2 실측).
    override var needsDisplay: Bool {
        get { super.needsDisplay }
        set { super.needsDisplay=newValue; if newValue { board?.kit?.face.needsDisplay=true } }
    }
    override func wet(_ area: NSRect) { setNeedsDisplay(area.insetBy(dx:-3,dy:-3).intersection(bounds)) }
    override func resetCursorRects() { addCursorRect(bounds,cursor:.crosshair) }
    override func keyUp(with event: NSEvent) { if board?.released(event) != true { super.keyUp(with:event) } }
    override func mouseExited(with event: NSEvent) { tipAt=nil; super.mouseExited(with:event) }
    override func mouseDown(with event: NSEvent) {
        board?.kit?.tuck()
        if let board=board { board.host?.grip(at:NSPoint(x:board.stage.minX+event.locationInWindow.x,y:board.stage.minY+event.locationInWindow.y)) }
        super.mouseDown(with:event)
    }
    // 발표와 같은 단축키(⌃⌥ + 휠). 발표를 켰으면 입력 감시가 먼저 집어 가므로 두 번 바뀌지 않는다. 그냥 휠은 쓰다가 스치기 쉬워 듣지 않는다.
    override func scrollWheel(with event: NSEvent) {
        guard event.modifierFlags.contains([.control,.option]), let host=board?.host else { return }
        let raw=event.cgEvent?.getIntegerValueField(.scrollWheelEventDeltaAxis1) ?? 0
        if raw != 0 { host.boardZoom(host.scale+(raw>0 ? 0.1 : -0.1)) }
    }
    // 지우개가 닿는 크기나 펜의 굵기 · 색을 마우스 자리에 보여 준다.
    override func point(at place: NSPoint,_ pin: PinWindow) {
        let old=tipAt; tipAt = pin.picking || pin.editor != nil ? nil : place
        guard old != tipAt else { return }
        for spot in [old,tipAt].compactMap({$0}) { wet(NSRect(x:spot.x-24,y:spot.y-24,width:48,height:48)) }
    }
    func fresh(_ board: BoardWindow) -> CGContext? {
        let scale=window?.backingScaleFactor ?? 2, wide=Int(bounds.width*scale), tall=Int(bounds.height*scale)
        if let page=page, page.ctx.width==wide, page.ctx.height==tall { return page.ctx }
        guard wide>0, tall>0, let space=window?.colorSpace?.cgColorSpace ?? CGColorSpace(name:CGColorSpace.sRGB),
              let ctx=CGContext(data:nil,width:wide,height:tall,bitsPerComponent:8,bytesPerRow:0,space:space,
                                bitmapInfo:CGImageAlphaInfo.premultipliedFirst.rawValue|CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        ctx.scaleBy(x:scale,y:scale)
        page=(ctx:ctx,scale:scale,turn:-1,image:nil)
        return ctx
    }
    func onPage(_ ctx: CGContext,_ draw: ()->Void) {
        NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current=NSGraphicsContext(cgContext:ctx,flipped:false)
        draw(); NSGraphicsContext.restoreGraphicsState()
    }
    override func lay(_ mark: Mark, since turn: Int) {
        guard let board=board, let page=page, page.turn==turn else { return }
        onPage(page.ctx) { board.paint(mark,in:box) }
        self.page?.turn=board.inkTurn; self.page?.image=nil
    }
    // 이미 쓴 것을 한 장에 모아 둔 그림. 표시가 바뀔 때만 다시 그린다.
    func leafImage(_ board: BoardWindow) -> CGImage? {
        if board.marks.isEmpty { page=nil; return nil }
        guard let ctx=fresh(board) else { return nil }
        if page?.turn != board.inkTurn {
            ctx.clear(bounds); onPage(ctx) { board.paintSettled(in:box) }
            page?.turn=board.inkTurn; page?.image=nil
        }
        if page?.image==nil { page?.image=ctx.makeImage() }
        return page?.image
    }
    func paintGround(_ board: BoardWindow,_ dirty: NSRect) {
        switch board.ground {
        case .clear: NSColor(calibratedWhite:0,alpha:board.writing ? 0.005 : 0).setFill(); dirty.fill(using:.copy)
        case .white: NSColor.white.setFill(); dirty.fill(using:.copy)
        case .green: NSColor(calibratedRed:0.13,green:0.33,blue:0.26,alpha:1).setFill(); dirty.fill(using:.copy)
        case .grid:
            NSColor.white.setFill(); dirty.fill(using:.copy)
            NSColor(calibratedRed:0.78,green:0.86,blue:0.90,alpha:1).setFill()
            var x=(dirty.minX/40).rounded(.down)*40; while x<=dirty.maxX { NSRect(x:x,y:dirty.minY,width:1,height:dirty.height).fill(); x+=40 }
            var y=(dirty.minY/40).rounded(.down)*40; while y<=dirty.maxY { NSRect(x:dirty.minX,y:y,width:dirty.width,height:1).fill(); y+=40 }
        }
    }
    override func draw(_ dirtyRect: NSRect) {
        guard let board=board, let ctx=NSGraphicsContext.current?.cgContext else { return }
        let dirty=dirtyRect.intersection(bounds)
        ctx.saveGState(); ctx.clip(to:dirty); defer { ctx.restoreGState() }
        paintGround(board,dirty)
        // 확대한 화면이 마우스를 따라 흐르는 동안에는 필기 그림이 매번 달라진다. 한 번 쓰고 버릴 그림을 모아 두지 않고 바로 그린다.
        // 같은 자리를 두 번째 그릴 때부터(멈춰서 쓰기 시작하면) 모아 둔 그림을 쓴다.
        if board.sight.scale>1, page?.turn != board.inkTurn, passing != board.inkTurn { passing=board.inkTurn; board.paintSettled(in:box) }
        else if let image=leafImage(board) { ctx.saveGState(); ctx.interpolationQuality = .none; ctx.draw(image,in:bounds); ctx.restoreGState() }
        if let index=board.aside, index<board.marks.count { board.paint(board.marks[index],in:box) }
        let now=CFAbsoluteTimeGetCurrent()
        for ghost in board.ghosts where ghost.area.intersects(dirty) {
            var mark=ghost.mark; mark.color=mark.color.withAlphaComponent(Board.light(now-ghost.born)); board.paint(mark,in:box)
        }
        if let mark=board.live { board.paint(mark,in:box) }
        guard board.writing, !board.hushed else { return }
        drawHandles(board)
        if let at=tipAt { drawTip(board,at) }
        if !note.isEmpty && CFAbsoluteTimeGetCurrent()<noteUntil {
            let text=NSAttributedString(string:note,attributes:[.font:NSFont.boldSystemFont(ofSize:15),.foregroundColor:NSColor.white])
            let size=text.size(), pill=NSRect(x:(bounds.midX-size.width/2-16).rounded(),y:bounds.maxY-92,width:size.width+32,height:36)
            Pin.deep.withAlphaComponent(0.93).setFill(); NSBezierPath(roundedRect:pill,xRadius:18,yRadius:18).fill()
            text.draw(at:NSPoint(x:pill.minX+16,y:pill.midY-size.height/2))
        }
    }
    func drawTip(_ board: BoardWindow,_ at: NSPoint) {
        if board.tool == .eraser {
            let ring=NSBezierPath(ovalIn:NSRect(x:at.x-Ink.rub,y:at.y-Ink.rub,width:Ink.rub*2,height:Ink.rub*2))
            NSColor.white.withAlphaComponent(0.55).setFill(); ring.fill(); Pin.deep.setStroke(); ring.lineWidth=1.5; ring.stroke()
            return
        }
        guard board.tool != .text else { return }
        let heft=board.hefts[min(board.heftIndex,2)].0, r=max(3,(board.tool == .marker ? InkShape.markerWidth(heft) : heft)/2)
        let dot=NSBezierPath(ovalIn:NSRect(x:at.x-r,y:at.y-r,width:r*2,height:r*2))
        Ink.inks[board.inkIndex].withAlphaComponent(board.tool == .marker ? 0.5 : 0.9).setFill(); dot.fill()
        NSColor(calibratedWhite:board.ground == .green ? 1 : 0.1,alpha:0.6).setStroke(); dot.lineWidth=1; dot.stroke()
    }
}
// 다있쌤판서통합앱(사용자 요청, 2026-12-26). 화면 끝에 붙는 막대 하나에 다있쌤 단추와 판서 도구가 같이 있다.
// 평소에는 초록 필통이고, 판서를 켜면 그 밑으로 연필이 나온다. 마우스를 올리면 다있쌤 칸, 그 아래 판서 칸이 이어서 펼쳐졌다가 떠나면 숨는다.
// 고정(압정)을 켜면 늘 펼쳐 둔다. 머리를 끌면 그 끝을 따라 옮기고, 화살표는 화면의 네 끝으로, 한가운데는 다른 모니터로 보낸다.
// 판서 창이 아니라 앱(Presenter)이 들고 있다. 판서를 끝내도 필통은 남고, ‘사이드바로’ 를 눌러야 닫힌다.
final class BoardBox: NSPanel {
    weak var host: Presenter?
    let face=BoxView(frame:NSRect(x:0,y:0,width:BoxKit.wide,height:BoxKit.wide))
    var open=false
    var fixed=UserDefaults.standard.bool(forKey:"boardFixed")
    var spot=UserDefaults.standard.object(forKey:"boardSpot") as? Double ?? 0.06
    var edge=BoxEdge(rawValue:UserDefaults.standard.string(forKey:"boardEdge") ?? "") ?? .right
    var plan=BoxSheet(), many=false
    // 판서가 없을 때 붙어 있을 모니터. 판서 중에는 판서하는 모니터를 따라간다.
    var home: CGDirectDisplayID
    // 켜거나 옮긴 뒤에는 펼친 채로 보여 준다. 한 번 들렀다 떠나거나 쓰기 시작하면 숨는다.
    var greeting=true, greetTurn=0
    // 마우스가 스쳐 펼쳐진 때. 펼치려고 누른 것이 그 자리에 온 단추를 누르지 않게 잠깐 듣지 않는다.
    var openedAt=0.0
    static let settle=0.3
    var tip: NSPanel?
    // Esc 로 걷는 중인 판서는 이미 끝난 것으로 그린다.
    var board: BoardWindow? { guard let now=host?.board, !now.leaving else { return nil }; return now }
    var stage: NSScreen? { host?.board?.display ?? NSScreen.screens.first{ Presenter.number(of:$0)==home } ?? NSScreen.screens.first }
    init(host: Presenter, on screen: NSScreen) {
        self.host=host; home=Presenter.number(of:screen)
        super.init(contentRect:face.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isOpaque=false; backgroundColor = .clear; hasShadow=true
        collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]; hidesOnDeactivate=false; isReleasedWhenClosed=false
        animationBehavior = .none; level=Pin.snipLevel
        face.kit=self; contentView=face
    }
    // 글쇠는 판서 창이나 쓰던 프로그램이 계속 받아야 한다. 막대를 눌러도 가져오지 않는다.
    override var canBecomeKey: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    func place() {
        guard !gone, let stage=stage else { return }
        if host?.board != nil { home=Presenter.number(of:stage) }
        many=NSScreen.screens.count>1
        let room=stage.visibleFrame, far=edge.flat ? room.width : room.height, pen=board != nil
        var size: NSSize
        if open { plan=BoxKit.sheet(edge,room.size,pen:pen,many:many); size=plan.size }
        else { let long=pen ? BoxKit.whole : BoxKit.pouch; size=edge.flat ? NSSize(width:long,height:BoxKit.thin) : NSSize(width:BoxKit.thin,height:long) }
        let at=BoxKit.spotAt(far,CGFloat(spot),long:open ? (edge.flat ? size.width : size.height) : nil)
        let x=edge.flat ? room.minX+at : edge == .right ? room.maxX-size.width : room.minX
        let y=edge.flat ? (edge == .top ? room.maxY-size.height : room.minY) : room.maxY-at-size.height
        setFrame(NSRect(x:x,y:y,width:size.width,height:size.height),display:true)
        face.frame=NSRect(origin:.zero,size:size); face.hover=nil; face.needsDisplay=true; face.displayIfNeeded(); invalidateShadow()   // 그림자는 필통과 연필 모양을 따른다
    }
    func setOpen(_ wanted: Bool) {
        guard open != wanted else { return }
        open=wanted; say(nil); place()
    }
    // 판서가 켜지거나 꺼졌다. 연필과 판서 칸이 나오거나 들어간다.
    func refresh() {
        say(nil)
        if board==nil, open, !fixed, !greeting, !frame.contains(NSEvent.mouseLocation) { open=false }
        place()
    }
    // 새로 나타났거나 자리를 옮겼다. 펼친 채로 보여 주고, 마우스가 오지 않으면 seconds 뒤에 접는다(0 이면 쓰기 시작할 때까지).
    func greet(_ seconds: Double) {
        greeting=true; greetTurn+=1; let turn=greetTurn
        say(nil); open=true; place(); orderFrontRegardless()
        guard seconds>0 else { return }
        DispatchQueue.main.asyncAfter(deadline:.now()+seconds) { [weak self] in
            guard let self=self, self.greeting, turn==self.greetTurn else { return }
            self.greeting=false
            if !self.fixed, self.face.drag==nil, !self.frame.contains(NSEvent.mouseLocation) { self.setOpen(false) }
        }
    }
    func setFixed(_ wanted: Bool) {
        fixed=wanted; UserDefaults.standard.set(wanted,forKey:"boardFixed"); if wanted { setOpen(true) }; face.needsDisplay=true
    }
    func setEdge(_ wanted: BoxEdge) {
        guard edge != wanted else { return }
        edge=wanted; UserDefaults.standard.set(wanted.rawValue,forKey:"boardEdge"); greet(4)
    }
    // 판서를 내려놓고 마우스를 쓰는 동안 연필에 스친 것만으로는 펼치지 않는다. 쓰던 프로그램의 스크롤 막대가 그 자리에 있다. 연필을 누르면 바로 다시 쓴다.
    // 필통에 올리면 언제나 펼친다. 확대해 두었으면 연필에 올려도 펼친다(원래 크기로 돌아갈 단추가 이 안에 있다).
    func entered(pencil: Bool = false) {
        if !open, pencil, let board=board, !board.writing, board.sight.scale<=1 {
            if tip?.isVisible != true { say("누르면 다시 씁니다 (\(board.host?.boardKey ?? "⌃⌥W"))"+(board.host?.freshKey == nil ? "" : " · 지우고 새로 쓰기 (\(board.host!.freshLabel))"),at:edge.flat ? NSRect(x:66,y:0,width:72,height:BoxKit.thin) : NSRect(x:0,y:66,width:BoxKit.thin,height:72)) }
            return
        }
        greeting=false
        if !open { setOpen(true); openedAt=CFAbsoluteTimeGetCurrent() }
    }
    // 마우스가 떠나면 잠깐 기다렸다 숨는다. 그 사이 돌아오거나 머리를 끌고 있으면 그대로 둔다.
    func left() {
        say(nil)
        DispatchQueue.main.asyncAfter(deadline:.now()+0.26) { [weak self] in
            guard let self=self, !self.fixed, !self.greeting, self.face.drag==nil, !self.frame.contains(NSEvent.mouseLocation) else { return }
            self.setOpen(false)
        }
    }
    // leftAt: 방금 마우스를 다른 자리로 옮겨 놓았다(settleMouse). 이 위에 있던 것은 옮기기 전이다.
    func tuck() { greeting=false; if !fixed && (host?.leftAt != nil || !frame.contains(NSEvent.mouseLocation)) { setOpen(false) } }
    func move(to at: CGFloat) {
        guard let room=stage?.visibleFrame.size else { return }
        spot=Double(max(0,min(1,(at-BoxKit.edge)/max(1,(edge.flat ? room.width : room.height)-BoxKit.whole-BoxKit.edge*2)))); place()
    }
    // 단추 이름. 막대에서 화면 안쪽으로 띄운다. at 은 막대 안에서의 자리(위에서 아래로).
    func say(_ text: String?, at: NSRect = .zero, green: Bool = false) {
        // 닫은 뒤에 늦게 온 마우스 신호가 이름표를 새로 띄우면 주인 없이 화면에 남는다.
        guard let text=text, !text.isEmpty, !gone else { tip?.orderOut(nil); return }
        let panel=tip ?? {
            let made=NSPanel(contentRect:NSRect(x:0,y:0,width:10,height:30),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            made.isOpaque=false; made.backgroundColor = .clear; made.hasShadow=true; made.ignoresMouseEvents=true; made.hidesOnDeactivate=false
            made.animationBehavior = .none; made.isReleasedWhenClosed=false; made.level=Pin.snipLevel; made.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
            made.contentView=NoticeView(frame:NSRect(x:0,y:0,width:10,height:30)); return made
        }()
        tip=panel
        let wide=ceil((text as NSString).size(withAttributes:[.font:NSFont.boldSystemFont(ofSize:14)]).width)+28, room=stage?.visibleFrame ?? frame
        var x=edge == .right ? frame.minX-wide-8 : frame.maxX+8, y=frame.maxY-at.midY-15
        if edge.flat { x=frame.minX+at.midX-wide/2; y=edge == .top ? frame.minY-38 : frame.maxY+8 }
        x=max(room.minX+4,min(x,room.maxX-wide-4))
        panel.setFrame(NSRect(x:x,y:y,width:wide,height:30),display:false)
        if let view=panel.contentView as? NoticeView {
            view.back=BoxKit.tint(green ? BoxKit.green : BoxKit.navy,0.96); view.rim=BoxKit.tint(green ? BoxKit.lime : BoxKit.sun,0.85); view.text=text; view.needsDisplay=true
        }
        panel.orderFrontRegardless()
    }
    private(set) var gone=false
    func dismiss() { gone=true; tip?.vanish(); tip=nil; vanish() }
}
final class BoxView: NSView {
    weak var kit: BoardBox?
    var hover: Int?
    var drag: (from: NSPoint, at: CGFloat, moved: Bool)?
    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.mouseMoved,.activeAlways,.inVisibleRect],owner:self,userInfo:nil))
    }
    override func resetCursorRects() { addCursorRect(bounds,cursor:.arrow) }
    func cells() -> [(NSRect,BoxHit)] { kit?.open == true ? kit!.plan.cells : [] }
    // 접은 그림에서 연필 쪽인지
    func onPencil(_ at: NSPoint) -> Bool { guard let kit=kit, kit.board != nil else { return false }; return (kit.edge.flat ? at.x : at.y)>=BoxKit.pouch-4 }
    override func mouseEntered(with event: NSEvent) { kit?.entered(pencil:onPencil(convert(event.locationInWindow,from:nil))) }
    override func mouseExited(with event: NSEvent) { hover=nil; needsDisplay=true; kit?.left() }
    override func mouseMoved(with event: NSEvent) {
        guard let kit=kit else { return }
        let at=convert(event.locationInWindow,from:nil)
        // 창 크기가 바뀐 뒤에는 들어옴 알림이 빠질 수 있다. 움직임이 보이면 들어온 것이다.
        if !kit.open { kit.entered(pencil:onPencil(at)); return }
        let list=cells(), next=list.firstIndex{ $0.0.contains(at) }
        guard next != hover else { return }
        hover=next; needsDisplay=true
        guard let index=next else { kit.say(nil); return }
        let (rect,hit)=list[index]
        if case .act(let name)=hit { kit.say(kit.host?.suiteSay(name,fixed:kit.fixed),at:rect,green:true) }
        else if let board=kit.board { kit.say(BoxKit.hint(hit,fixed:kit.fixed,writing:board.writing,ground:board.ground,key:board.host?.boardKey ?? "⌃⌥W",fresh:board.host?.freshLabel ?? ""),at:rect) }
    }
    override func mouseDown(with event: NSEvent) {
        guard let kit=kit else { return }
        let at=convert(event.locationInWindow,from:nil)
        if let (_,hit)=cells().first(where:{ $0.0.contains(at) }) {
            guard CFAbsoluteTimeGetCurrent()-kit.openedAt>=BoardBox.settle else { return }
            kit.say(nil); kit.greeting=false
            if case .act(let name)=hit { kit.host?.suiteTap(name) } else { kit.board?.tap(hit) }
            return
        }
        guard !kit.open || kit.plan.head.contains(at) || kit.plan.band.contains(at), let room=kit.stage?.visibleFrame.size else { return }
        drag=(from:NSEvent.mouseLocation,at:BoxKit.spotAt(kit.edge.flat ? room.width : room.height,CGFloat(kit.spot)),moved:false)
    }
    override func mouseDragged(with event: NSEvent) {
        guard let now=drag, let kit=kit else { return }
        let mouse=NSEvent.mouseLocation, gone=kit.edge.flat ? mouse.x-now.from.x : now.from.y-mouse.y
        guard now.moved || abs(gone)>4 else { return }
        drag?.moved=true; kit.move(to:now.at+gone)
    }
    override func mouseUp(with event: NSEvent) {
        guard let was=drag, let kit=kit else { return }
        drag=nil
        if was.moved { UserDefaults.standard.set(kit.spot,forKey:"boardSpot"); kit.left(); return }
        // 연필이나 판서 칸의 머리를 누르면 다시 쓴다. 필통을 누르면 펼친다(손가락으로 누르면 스치는 일이 없다).
        let at=convert(event.locationInWindow,from:nil), pencil=kit.open ? kit.plan.band.contains(at) : onPencil(at)
        if pencil { kit.say(nil); kit.board?.write() }
        kit.entered()
    }
    // 화면 끝에 닿는 쪽은 네모나고 반대쪽만 둥글다.
    static func shell(_ r: NSRect,_ c: CGFloat,_ edge: BoxEdge) -> NSBezierPath {
        let out=c+3; var box=r
        switch edge { case .right: box.size.width+=out; case .left: box.origin.x-=out; box.size.width+=out; case .top: box.origin.y-=out; box.size.height+=out; case .bottom: box.size.height+=out }
        return NSBezierPath(roundedRect:box,xRadius:c,yRadius:c)
    }
    func write(_ text: String, in rect: NSRect, size: CGFloat, ink: NSColor) {
        let mark=NSAttributedString(string:text,attributes:[.font:NSFont.boldSystemFont(ofSize:size),.foregroundColor:ink]), box=mark.size()
        mark.draw(at:NSPoint(x:rect.midX-box.width/2,y:rect.midY-box.height/2))
    }
    func word(_ text: String, down rect: NSRect, size: CGFloat, ink: NSColor) {
        let top=rect.midY-CGFloat(text.count)*(size+2)/2
        for (i,letter) in text.enumerated() { write(String(letter),in:NSRect(x:rect.minX,y:top+CGFloat(i)*(size+2),width:rect.width,height:size+2),size:size,ink:ink) }
    }
    override func draw(_ dirtyRect: NSRect) {
        NSColor.clear.setFill(); bounds.fill(using:.copy)
        guard let kit=kit else { return }
        if kit.open { paintOpen(kit) } else { paintShut(kit) }
    }
    func paintShut(_ kit: BoardBox) {
        // 그림 둘레의 빈 곳도 마우스를 받게 한다. 화면 끝까지 민 마우스가 연필 옆으로 새지 않는다.
        NSColor.black.withAlphaComponent(0.005).setFill(); bounds.fill()
        let m=BoxKit.turn(kit.edge), lay=NSAffineTransform()
        lay.transformStruct=NSAffineTransformStruct(m11:m[0],m12:m[1],m21:m[2],m22:m[3],tX:m[4],tY:m[5])
        NSGraphicsContext.saveGraphicsState(); lay.concat()
        if let board=kit.board {
            // 지우개 쪽은 필통 안에 들어 있다.
            NSGraphicsContext.saveGraphicsState()
            let down=NSAffineTransform(); down.translateX(by:8,yBy:54); down.concat(); BoxKit.paintPencil(idle:!board.writing)
            NSGraphicsContext.restoreGraphicsState()
        }
        BoxKit.paintPurse()
        NSGraphicsContext.restoreGraphicsState()
        guard let board=kit.board else { return }
        let text=BoxKit.mode(writing:board.writing), ink=BoxKit.tint(BoxKit.night)
        if kit.edge.flat { write(text,in:NSRect(x:71,y:kit.edge == .top ? 0 : 8,width:42,height:22),size:11,ink:ink) }
        else { word(text,down:NSRect(x:kit.edge == .left ? 0 : 8,y:71,width:22,height:42),size:11,ink:ink) }
    }
    func paintOpen(_ kit: BoardBox) {
        let sheet=kit.plan, flat=kit.edge.flat, shell=BoxView.shell(bounds.insetBy(dx:1,dy:1),16,kit.edge)
        NSGraphicsContext.saveGraphicsState(); shell.addClip()
        BoxKit.tint(BoxKit.green,0.98).setFill(); sheet.green.fill(); BoxKit.tint(BoxKit.cloth).setFill(); sheet.head.fill()
        // 필통의 지퍼
        let zip=NSBezierPath(), h=sheet.head
        if flat { zip.move(to:NSPoint(x:h.maxX,y:h.minY+3)); zip.line(to:NSPoint(x:h.maxX,y:h.maxY-3)) } else { zip.move(to:NSPoint(x:h.minX+3,y:h.maxY)); zip.line(to:NSPoint(x:h.maxX-3,y:h.maxY)) }
        zip.lineWidth=2; zip.setLineDash([4,3],count:2,phase:0); BoxKit.tint(BoxKit.lime).setStroke(); zip.stroke()
        let t=sheet.title; BoxKit.paintStar(t.midX-25,t.midY-3,4.6); write("다있쌤",in:NSRect(x:t.midX-16,y:t.midY-12,width:44,height:18),size:13,ink:BoxKit.tint(BoxKit.lime))
        // 끌어 옮길 수 있다는 표시
        BoxKit.tint(BoxKit.lime,0.55).setFill()
        for i in 0..<3 { NSBezierPath(ovalIn:NSRect(x:t.midX-8+CGFloat(i)*6.5,y:t.midY+9,width:3.4,height:3.4)).fill() }
        if let board=kit.board {
            BoxKit.tint(BoxKit.navy,0.98).setFill(); sheet.navy.fill()
            // 누운 연필: 몸통 세 면과 지우개
            let band=sheet.band, faces=board.writing ? [0xFFD75E,0xFFC42E,0xE9A51F] : BoxKit.faded, third=(flat ? band.width : band.height)/3
            for (i,rgb) in faces.enumerated() {
                BoxKit.tint(rgb).setFill(); let at=CGFloat(i)*third
                (flat ? NSRect(x:band.minX+at,y:band.minY,width:third+0.5,height:band.height) : NSRect(x:band.minX,y:band.minY+at,width:band.width,height:third+0.5)).fill()
            }
            for (at,size,rgb) in [(0,9,0xF28B9B),(9,4,0xC9CED8)] as [(CGFloat,CGFloat,Int)] {
                BoxKit.tint(rgb).setFill(); (flat ? NSRect(x:band.minX,y:band.minY+at,width:band.width,height:size) : NSRect(x:band.minX+at,y:band.minY,width:size,height:band.height)).fill()
            }
            let text=BoxKit.mode(writing:board.writing), ink=BoxKit.tint(BoxKit.night)
            if flat { word(text,down:band.offsetBy(dx:0,dy:6),size:12.5,ink:ink) } else { write(text,in:band.offsetBy(dx:6,dy:0),size:12.5,ink:ink) }
        }
        NSColor.white.withAlphaComponent(0.25).setFill(); for line in sheet.lines { line.fill() }
        NSGraphicsContext.restoreGraphicsState()
        BoxKit.tint(BoxKit.seam).setStroke(); shell.lineWidth=2; shell.stroke()
        for (index,(rect,hit)) in sheet.cells.enumerated() {
            if case .act(let name)=hit { paint(name,hit,rect,kit,over:index==hover) } else if let board=kit.board { paint(hit,rect,board,kit,over:index==hover) }
        }
    }
    func paint(_ name: String,_ hit: BoxHit,_ rect: NSRect,_ kit: BoardBox, over: Bool) {
        let on=name=="fix" ? kit.fixed : name==kit.edge.rawValue ? true : kit.host?.suiteOn(name) ?? false, quiet=["home","top","bottom","left","right","next"].contains(name)
        if on || over || quiet {
            (on ? BoxKit.tint(BoxKit.lime) : quiet && !over ? BoxKit.tint(BoxKit.moss) : NSColor.white.withAlphaComponent(0.22)).setFill(); NSBezierPath(roundedRect:rect,xRadius:7,yRadius:7).fill()
        }
        let ink=BoxKit.tint(on ? BoxKit.ink : BoxKit.leaf)
        if name=="home" { write("사이드바로",in:rect,size:11.5,ink:ink) } else { trace(BoxKit.art(hit),in:rect,ink) }
    }
    func paint(_ hit: BoxHit,_ rect: NSRect,_ board: BoardWindow,_ kit: BoardBox, over: Bool) {
        var on=false, face=BoxKit.tint(BoxKit.milk), glyph="", icon: Mark.Kind?
        switch hit {
        case .mouse, .wipe:
            // 지금 누를 만한 쪽을 가장 밝게 둔다: 쓰는 동안에는 ‘마우스’(크림색), 쉬는 동안에는 ‘다시 쓰기’(노랑).
            let first=hit == .mouse, word=BoxKit.label(hit,writing:board.writing)
            (first ? BoxKit.tint(board.writing ? BoxKit.milk : BoxKit.sun,over ? 1 : 0.9) : NSColor.white.withAlphaComponent(over ? 0.3 : 0.16)).setFill()
            NSBezierPath(roundedRect:rect,xRadius:8,yRadius:8).fill()
            let ink=BoxKit.tint(first ? BoxKit.night : BoxKit.milk), arrow=first && board.writing
            if arrow { trace(BoxKit.art(.mouse),in:NSRect(x:rect.minX+7,y:rect.minY,width:16,height:rect.height),ink) }
            write(word,in:arrow ? NSRect(x:rect.minX+20,y:rect.minY,width:rect.width-22,height:rect.height) : rect,size:first ? 13 : 11,ink:ink); return
        case .smaller, .actual, .larger:
            let level=board.host?.scale ?? 1, grown=level>1 && !board.slated, middle=hit == .actual
            (middle && grown ? BoxKit.tint(BoxKit.sun,over ? 1 : 0.9) : NSColor.white.withAlphaComponent(over ? 0.3 : 0.16)).setFill()
            NSBezierPath(roundedRect:rect,xRadius:8,yRadius:8).fill()
            let spent=board.slated || (hit == .smaller && level<=1) || (hit == .larger && level>=Loupe.most)
            write(middle ? String(format:"%.1f×",Double(board.slated ? 1 : level)) : hit == .smaller ? "−" : "+",in:rect,size:middle ? 10.5 : 17,
                  ink:middle && grown ? BoxKit.tint(BoxKit.night) : face.withAlphaComponent(spent ? 0.35 : 1)); return
        case .color(let index):
            Ink.inks[index].setFill(); let chip=NSBezierPath(roundedRect:rect,xRadius:5,yRadius:5); chip.fill()
            let chosen=board.inkIndex==index
            (chosen ? BoxKit.tint(BoxKit.sun) : NSColor.white.withAlphaComponent(over ? 0.9 : 0.3)).setStroke(); chip.lineWidth=chosen ? 3 : 1; chip.stroke()
            // 노란색을 골랐을 때도 테두리가 갈리게 안쪽에 남색 줄을 하나 더 긋는다.
            if chosen { BoxKit.tint(BoxKit.night).setStroke(); let gap=NSBezierPath(roundedRect:rect.insetBy(dx:2,dy:2),xRadius:3,yRadius:3); gap.lineWidth=1.2; gap.stroke() }
            if index==Ink.customIndex { write("+",in:rect,size:12,ink:.white) }
            return
        case .heft(let index): on=board.heftIndex==index; glyph=""
        case .pick: on=board.writing && board.picking; glyph="↖"
        case .tool(let kind):
            on=board.writing && !board.picking && board.tool==kind; glyph=Board.tools.first{ $0.0==kind }?.1 ?? ""
            if glyph.isEmpty { icon=kind }
        case .undo: glyph="↶"; if board.past.isEmpty { face=face.withAlphaComponent(0.35) }
        case .redo: glyph="↷"; if board.future.isEmpty { face=face.withAlphaComponent(0.35) }
        case .clear: glyph="⌫"
        case .ground: on=board.ground != .clear
        case .fix: on=kit.fixed
        case .save: break
        case .close: glyph="✕"
        case .act: return
        }
        if on || over { (on ? BoxKit.tint(BoxKit.sun) : NSColor.white.withAlphaComponent(0.2)).setFill(); NSBezierPath(roundedRect:rect,xRadius:8,yRadius:8).fill() }
        let ink=on ? BoxKit.tint(BoxKit.night) : face
        if case .heft(let index)=hit {
            let r=[2,4,6][index] as CGFloat; ink.setFill(); NSBezierPath(ovalIn:NSRect(x:rect.midX-r,y:rect.midY-r,width:r*2,height:r*2)).fill(); return
        }
        let parts=BoxKit.art(hit)
        if !parts.isEmpty { trace(parts,in:rect,ink) }
        else if let icon=icon {
            // 핀의 도구 줄과 같은 그림. 그쪽은 아래가 0 이라 뒤집어 그린다.
            NSGraphicsContext.saveGraphicsState()
            let flip=NSAffineTransform(); flip.translateX(by:rect.midX,yBy:rect.midY); flip.scaleX(by:1,yBy:-1); flip.concat()
            Ink.paintIcon(icon,in:NSRect(x:icon == .count ? -15 : -12,y:-12,width:24,height:24),face:ink)
            NSGraphicsContext.restoreGraphicsState()
            // 뒤집어 그리는 안에서는 글자가 거꾸로 선다. 번호는 밖에서 얹는다.
            if icon == .count {
                let disc=NSRect(x:rect.midX+2,y:rect.midY-1,width:12,height:12); BoxKit.tint(on ? BoxKit.night : BoxKit.sun).setFill(); NSBezierPath(ovalIn:disc).fill()
                write("1",in:disc,size:9,ink:BoxKit.tint(on ? BoxKit.sun : BoxKit.night))
            }
        } else { write(glyph,in:rect,size:15,ink:ink) }
    }
    // 24칸짜리 그림(BoxKit.art)을 네모 가운데에 그린다.
    func trace(_ parts: [(fill: Bool, points: [CGFloat])],in rect: NSRect,_ ink: NSColor) {
        let side=min(20,rect.height-4), k=side/24, x=rect.midX-side/2, y=rect.midY-side/2
        for part in parts {
            let path=NSBezierPath(); path.lineWidth=1.8; path.lineCapStyle = .round; path.lineJoinStyle = .round
            for i in stride(from:0,to:part.points.count,by:2) {
                let p=NSPoint(x:x+part.points[i]*k,y:y+part.points[i+1]*k); if i==0 { path.move(to:p) } else { path.line(to:p) }
            }
            if part.fill { path.close(); ink.setFill(); path.fill() } else { ink.setStroke(); path.stroke() }
        }
    }
}

final class MenuAction: NSObject {
    let run: ()->Void
    init(_ run: @escaping ()->Void) { self.run=run }
    @objc func fire(_ sender: Any?) { run() }
}
// 고르는 네모. 덮개는 모니터마다 하나씩이지만 네모는 화면 좌표로 하나만 둔다. 덮개마다 따로 두었을 때는 모니터 경계를 넘겨 끌면
// 옆 모니터 몫이 빠진 채 그림이 늘어났다(두 모니터에서 재현, 2026-12-26).
final class SnipPick {
    var from: NSPoint?, to: NSPoint?
    var views:[SnipView]=[], shots:[(stage: NSRect, shot: CGImage)]=[]
    var done: ((NSRect)->Void)?, cancelled: (()->Void)?
    var box: NSRect {
        guard let a=from,let b=to else { return .zero }
        return NSRect(x:min(a.x,b.x),y:min(a.y,b.y),width:abs(a.x-b.x),height:abs(a.y-b.y))
    }
}
final class SnipView: NSView {
    var shot: NSImage?
    var stage=NSRect.zero
    weak var pick: SnipPick?
    override var isOpaque: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    // 글쇠를 받는 덮개는 하나뿐이라, 이것이 없으면 다른 모니터에서 처음 끈 것이 버려진다(두 번 끌어야 잘렸다).
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.activeAlways,.inVisibleRect],owner:self,userInfo:nil))
    }
    // 마우스가 간 모니터의 덮개가 글쇠와 십자 커서를 이어받는다.
    override func mouseEntered(with event: NSEvent) { if window?.isKeyWindow == false { window?.makeKey(); window?.makeFirstResponder(self) } }
    // 이 모니터에서 본 네모
    var selection: NSRect { let box=pick?.box ?? .zero; return box.offsetBy(dx:-stage.minX,dy:-stage.minY) }
    func place(_ event: NSEvent) -> NSPoint { let p=convert(event.locationInWindow,from:nil); return NSPoint(x:p.x+stage.minX,y:p.y+stage.minY) }
    override func resetCursorRects() { addCursorRect(bounds,cursor:.crosshair) }
    override func draw(_ dirtyRect: NSRect) {
        shot?.draw(in:bounds,from:.zero,operation:.copy,fraction:1)
        let box=selection
        NSColor.black.withAlphaComponent(0.45).setFill()
        if box.width<1||box.height<1 { bounds.fill(using:.sourceOver) }
        else {
            let outside=NSBezierPath(rect:bounds); outside.append(NSBezierPath(rect:box)); outside.windingRule = .evenOdd
            outside.fill(); outside.windingRule = .nonZero
            NSColor(calibratedRed:0.87,green:0.95,blue:0.61,alpha:1).setStroke()
            let edge=NSBezierPath(rect:box); edge.lineWidth=2; edge.stroke()
            let label=" \(Int(box.width)) × \(Int(box.height)) "
            let high=box.maxY+8>bounds.maxY-24 ? box.minY-22 : box.maxY+6
            if box.intersects(bounds) { label.draw(at:NSPoint(x:max(4,box.minX),y:max(4,min(bounds.maxY-24,high))),withAttributes:[.font:NSFont.boldSystemFont(ofSize:13),
                .foregroundColor:NSColor.black,.backgroundColor:NSColor(calibratedRed:0.87,green:0.95,blue:0.61,alpha:1)]) }
        }
        let guide=" 끌어서 화면 조각을 고르세요 · 고르면 바로 핀으로 붙습니다 · Esc 또는 오른쪽 클릭 취소 "
        guide.draw(at:NSPoint(x:40,y:bounds.maxY-56),withAttributes:[.font:NSFont.boldSystemFont(ofSize:15),
            .foregroundColor:NSColor.white,.backgroundColor:NSColor.black.withAlphaComponent(0.78)])
    }
    override func mouseDown(with event: NSEvent) { pick?.from=place(event); pick?.to=pick?.from; for view in pick?.views ?? [] { view.needsDisplay=true } }
    override func mouseDragged(with event: NSEvent) {
        guard let pick=pick, pick.from != nil else { return }
        // 바뀐 둘레만 다시 그린다. 화면만 한 그림을 움직일 때마다 통째로 그리면 큰 모니터에서 굼뜨다.
        let old=pick.views.map{ $0.zone }; pick.to=place(event)
        for (view,was) in zip(pick.views,old) { view.setNeedsDisplay(was.union(view.zone)) }
    }
    // 고른 네모와 그 크기 글씨가 차지하는 자리
    var zone: NSRect {
        let box=selection, left=max(0,box.minX)
        return NSRect(x:min(box.minX,left)-4,y:min(box.minY-28,bounds.maxY-30),width:max(box.width,left-box.minX+150)+8,height:box.height+60).union(NSRect(x:left-4,y:0,width:158,height:32))
    }
    override func mouseUp(with event: NSEvent) {
        guard let pick=pick, pick.from != nil else { return }
        let box=pick.box
        if box.width>=6 && box.height>=6 { pick.done?(box) } else { pick.cancelled?() }
    }
    override func rightMouseDown(with event: NSEvent) { pick?.cancelled?() }
    override func keyDown(with event: NSEvent) { if event.keyCode==53 { pick?.cancelled?() } else { super.keyDown(with:event) } }
}
final class SnipOverlay: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

// MARK: Chrome native messaging host
// Chrome launches this same binary with the caller origin as an argument. In that mode there is no
// menu bar app: the process watches the clipboard for as long as the extension keeps the port open.
// 캡처와 핀은 바탕화면을 어지르지 않도록 바탕화면 아래 ‘캡처이미지’ 폴더에 모은다.
// 폴더는 처음 저장할 때 만든다. 만들지 못하면 예전처럼 바탕화면에 남긴다.
enum Shots {
    static let name = "캡처이미지"
    static var desktop: URL? { FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first }
    static var folder: URL? {
        guard let base = desktop else { return nil }
        let target = base.appendingPathComponent(name)
        var isDirectory: ObjCBool = false
        if FileManager.default.fileExists(atPath:target.path,isDirectory:&isDirectory) {
            return isDirectory.boolValue ? target : base
        }
        do { try FileManager.default.createDirectory(at:target,withIntermediateDirectories:true) }
        catch { return base }
        return target
    }
}

enum NativeHost {
    // 직접 올린(개발자 모드) 판과 크롬 웹 스토어 판은 확장 ID 가 다르다. 둘 다 받아들인다.
    static let extensionIDs = ["ehgodopakibamgeopmelemjmjdjhbdgm","penklhfehmfoebmeolplklmjjcjhhnpi","cgefngalkalghipmhijniclmlpimpmhf"]  // 개발자 모드 판 · 게시된 스토어 판 · 먼저 만들었던 스토어 항목
    static let prefix = "다있쌤-캡처-"
    static let oldPrefix = "보완관-캡처-"        // 이름을 바꾸기 전 파일
    static let out = FileHandle.standardOutput
    static let writeLock = NSLock()
    static var collecting = false
    static var lastChange = 0
    static var lastText = ""
    static var seen = Set<String>()
    static var watchFrom = Date()
    static var toldAboutFolder = false

    // 감시는 바탕화면을 본다. macOS 의 스크린샷이 거기에 떨어지기 때문이다.
    // 우리가 저장하는 캡처는 바탕화면 아래 ‘캡처이미지’ 폴더로 들어간다.
    static var desktop: URL? { Shots.desktop }
    static var shots: URL? { Shots.folder }

    // Chrome 이 포트를 닫은 뒤에는 이 통로에 쓸 수 없다. 그때 FileHandle.write(_:) 는 Objective-C 예외
    // (NSFileHandleOperationException, Broken pipe)를 던지고 Swift 는 그것을 잡지 못해 프로세스가 abort 된다.
    // 2026-09-24 실제 충돌 4건(0.36.3~0.37.0)이 모두 이 두 줄이었다 — 녹화가 끝나 확장이 포트를 닫는 순간 늦게 도착한
    // 소식에 답하다가. write(contentsOf:) 는 같은 상황을 Swift 오류로 알려 주므로 잡을 수 있다.
    static var hostClosed = false
    static func send(_ object: [String:Any]) {
        // NaN 같은 값이 들어 있으면 JSONSerialization 도 Objective-C 예외를 던진다(try? 로는 못 잡는다). 먼저 본다.
        guard JSONSerialization.isValidJSONObject(object), let data = try? JSONSerialization.data(withJSONObject:object) else { return }
        var length = UInt32(data.count).littleEndian
        writeLock.lock(); defer { writeLock.unlock() }
        if hostClosed { return }
        do {
            try out.write(contentsOf:Data(bytes:&length,count:4))
            try out.write(contentsOf:data)
        } catch {
            // 더 쓸 곳이 없다. 읽는 쪽이 EOF 를 보면 4초 뒤 스스로 끝난다.
            hostClosed = true
        }
    }
    static func thumbnail(_ image: NSImage) -> String? {
        let size = image.size
        guard size.width > 0, size.height > 0 else { return nil }
        let factor = min(1, 240/max(size.width,size.height))
        let width = Int(max(1,size.width*factor)), height = Int(max(1,size.height*factor))
        guard let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:width,pixelsHigh:height,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rep)
        image.draw(in:NSRect(x:0,y:0,width:CGFloat(width),height:CGFloat(height)))
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using:.png,properties:[:])?.base64EncodedString()
    }
    static func pngData(_ board: NSPasteboard) -> (Data, NSImage)? {
        guard let image = NSImage(pasteboard:board) else { return nil }
        if let raw = board.data(forType:.png) { return (raw,image) }
        guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data:tiff),
              let png = rep.representation(using:.png,properties:[:]) else { return nil }
        return (png,image)
    }
    static func saveImage(_ board: NSPasteboard) {
        guard let folder = shots, let (data,image) = pngData(board) else { return }
        let stamp = DateFormatter()
        stamp.dateFormat = "yyyyMMdd-HHmmss"
        var name = prefix + stamp.string(from:Date()) + ".png"
        var target = folder.appendingPathComponent(name)
        var counter = 1
        while FileManager.default.fileExists(atPath:target.path) {
            counter += 1
            name = prefix + stamp.string(from:Date()) + "-\(counter).png"
            target = folder.appendingPathComponent(name)
        }
        do { try data.write(to:target) } catch {
            send(["kind":"error","message":"바탕화면의 ‘캡처이미지’ 폴더에 저장하지 못했습니다."]); return
        }
        send(["kind":"image","file":target.path,"name":name,
              "width":Int(image.size.width),"height":Int(image.size.height),
              "thumb":thumbnail(image) ?? ""])
    }
    static func isShot(_ name: String) -> Bool {
        if name.hasPrefix(prefix) || name.hasPrefix(oldPrefix) { return false }
        guard name.lowercased().hasSuffix(".png") else { return false }
        let lower = name.lowercased()
        return name.hasPrefix("스크린샷") || lower.hasPrefix("screenshot") || lower.hasPrefix("screen shot")
    }
    static func pollDesktop() {
        guard collecting, let folder = desktop else { return }
        guard let names = try? FileManager.default.contentsOfDirectory(atPath:folder.path) else {
            if !toldAboutFolder {
                toldAboutFolder = true
                send(["kind":"error","message":"바탕화면 폴더를 읽지 못했습니다. 시스템 설정 → 개인정보 보호 및 보안 → 파일 및 폴더에서 바탕화면 접근을 허용해 주세요."])
            }
            return
        }
        for name in names where isShot(name) {
            let path = folder.appendingPathComponent(name).path
            guard !seen.contains(path) else { continue }
            seen.insert(path)
            guard let marks = try? FileManager.default.attributesOfItem(atPath:path),
                  let born = marks[.creationDate] as? Date, born >= watchFrom else { continue }
            guard let image = NSImage(contentsOfFile:path) else { continue }
            send(["kind":"image","file":path,"name":name,
                  "width":Int(image.size.width),"height":Int(image.size.height),
                  "thumb":thumbnail(image) ?? ""])
        }
    }
    static func poll() {
        let board = NSPasteboard.general
        guard board.changeCount != lastChange else { return }
        lastChange = board.changeCount
        guard collecting else { return }
        if board.data(forType:.png) != nil || board.data(forType:.tiff) != nil { saveImage(board); return }
        if let text = board.string(forType:.string), !text.isEmpty, text != lastText {
            lastText = text
            send(["kind":"text","text":String(text.prefix(2000))])
        }
    }
    // Only our own captures may be read back, so a stray request cannot open other files.
    // 예전 메모는 바탕화면 경로를 들고 있으므로 두 폴더를 모두 허용한다.
    static func allowed(_ path: String) -> Bool {
        let homes = [desktop?.standardizedFileURL.path, shots?.standardizedFileURL.path].compactMap{$0}
        guard !homes.isEmpty else { return false }
        let full = URL(fileURLWithPath:path).standardizedFileURL
        return homes.contains(full.deletingLastPathComponent().path)
            && full.pathExtension.lowercased() == "png" && FileManager.default.fileExists(atPath:full.path)
    }
    // v0.46.3 앱이 화면에서 고른 조각(다있쌤-핀-….png)을 확장에 나눠 보낸다. 편집기로 열기 위해서다.
    // 이 이름 모양 · ‘캡처이미지’ 폴더 안 · 64MB 까지만. 다른 파일은 절대 읽지 않는다.
    static let snipPattern = try! NSRegularExpression(pattern:"^다있쌤-핀-[0-9]{8}-[0-9]{6}(-[0-9]{1,4})?\\.png\\z")
    static func shotRead(_ message: [String:Any]) {
        func fail(_ text: String) { send(["kind":"shot-read","ok":false,"message":text]) }
        guard let raw = message["name"] as? String, raw.utf16.count < 80 else { fail("그림 이름이 올바르지 않습니다."); return }
        let name = raw.precomposedStringWithCanonicalMapping
        guard snipPattern.firstMatch(in:name,range:NSRange(name.startIndex...,in:name)) != nil,
              let folder = Shots.folder else { fail("그림 이름이 올바르지 않습니다."); return }
        let path = folder.appendingPathComponent(name)
        let total = (try? FileManager.default.attributesOfItem(atPath:path.path)[.size] as? Int) ?? -1
        guard total > 0, total <= 64 * 1_048_576 else { fail("고른 그림을 찾지 못했습니다."); return }
        let offset = max(0, min(total, message["offset"] as? Int ?? 0))
        guard let handle = try? FileHandle(forReadingFrom:path) else { fail("고른 그림을 열지 못했습니다."); return }
        defer { try? handle.close() }
        guard (try? handle.seek(toOffset:UInt64(offset))) != nil, let chunk = try? handle.read(upToCount:512 * 1024) else { fail("고른 그림을 읽지 못했습니다."); return }
        send(["kind":"shot-read","ok":true,"name":name,"offset":offset,"size":total,"chunk":(chunk ?? Data()).base64EncodedString()])
    }
    // 확장의 캡처 도구가 만든 그림을 바탕화면 ‘캡처이미지’ 폴더에 저장하고 클립보드에 올린다.
    // 확장은 바탕화면에 쓸 수 없고(내려받기 폴더뿐), 서비스 워커는 클립보드를 만질 수 없다.
    // 이름은 ‘다있쌤-스크린샷-’ 으로 한다. ‘다있쌤-캡처-’ 는 메모 자동 가져오기가 읽는 이름이다.
    static func shot(_ message: [String:Any]) {
        guard let encoded = message["image"] as? String, let data = Data(base64Encoded:encoded),
              let image = NSImage(data:data), image.size.width > 0 else {
            send(["kind":"shot","ok":false,"message":"그림을 읽지 못했습니다."]); return
        }
        var saved = ""
        if message["save"] as? Bool ?? true {
            let jpg = (message["ext"] as? String) == "jpg"
            let stamp = DateFormatter()
            stamp.locale = Locale(identifier:"en_US_POSIX"); stamp.dateFormat = "yyyy-MM-dd HH.mm.ss"
            let base = "다있쌤-스크린샷-"+stamp.string(from:Date())
            guard let folder = Shots.folder else {
                send(["kind":"shot","ok":false,"message":"바탕화면 폴더를 찾지 못했습니다."]); return
            }
            // 같은 초에 두 장을 찍어도 덮어쓰지 않는다.
            var target = folder.appendingPathComponent(base+(jpg ? ".jpg" : ".png"))
            var count = 2
            while FileManager.default.fileExists(atPath:target.path) {
                target = folder.appendingPathComponent(base+" (\(count))"+(jpg ? ".jpg" : ".png")); count += 1
            }
            do { try data.write(to:target); saved = target.path }
            catch {
                send(["kind":"shot","ok":false,"message":"‘캡처이미지’ 폴더에 저장하지 못했습니다. 시스템 설정 → 개인정보 보호 및 보안 → 파일 및 폴더에서 바탕화면 접근을 허용해 주세요."]); return
            }
        }
        var copied = false
        if message["copy"] as? Bool ?? true {
            let board = NSPasteboard.general
            board.clearContents()
            copied = board.writeObjects([image])
            lastChange = board.changeCount
        }
        send(["kind":"shot","ok":true,"path":saved,"copied":copied])
    }
    // 그림 속 글자를 읽는다. 기기 안의 Vision 으로만 읽고 어디에도 보내지 않는다.
    static func ocr(_ message: [String:Any]) {
        guard let encoded = message["image"] as? String, let data = Data(base64Encoded:encoded),
              let source = CGImageSourceCreateWithData(data as CFData,nil),
              let picture = CGImageSourceCreateImageAtIndex(source,0,nil) else {
            send(["kind":"ocr","ok":false,"message":"그림을 읽지 못했습니다."]); return
        }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.recognitionLanguages = ["ko-KR","en-US"]
        do { try VNImageRequestHandler(cgImage:picture,options:[:]).perform([request]) }
        catch { send(["kind":"ocr","ok":false,"message":"글자를 읽지 못했습니다."]); return }
        // 위에서 아래로, 같은 줄이면 왼쪽부터. Vision 의 좌표는 아래가 0 이다.
        let found = (request.results ?? []).sorted {
            abs($0.boundingBox.midY-$1.boundingBox.midY) > 0.01 ? $0.boundingBox.midY > $1.boundingBox.midY
                                                                 : $0.boundingBox.minX < $1.boundingBox.minX
        }
        let lines = found.compactMap { $0.topCandidates(1).first?.string }
        send(["kind":"ocr","ok":true,"text":lines.joined(separator:"\n")])
    }
    // 녹화 표시기 명령을 앱으로 넘긴다. 답은 포트로 오가므로 짧게만 알린다.
    static func recorderOut(_ message: [String:Any]) {
        var payload:[String:String]=[:]
        for (key,value) in message where key != "type" { payload[key]=String(describing:value) }
        DistributedNotificationCenter.default().postNotificationName(
            Notification.Name("app.browsersheriff.presenter.recorder"),object:nil,
            userInfo:payload,deliverImmediately:true)
        send(["kind":"recorder","ok":true])
    }
    // 표시기의 단추를 누르면 앱이 알려 준다. 그것을 확장으로 올린다(오래 열어 둔 포트로).
    static var watchingRecorder = false
    static func watchRecorder() {
        guard !watchingRecorder else { send(["kind":"recorder","watching":true]); return }
        watchingRecorder = true
        DistributedNotificationCenter.default().addObserver(
            forName:Notification.Name("app.browsersheriff.recorder.button"),object:nil,queue:.main) { note in
            let which=(note.userInfo?["button"] as? String) ?? ""
            if !which.isEmpty { send(["kind":"recorder","button":which]) }
        }
        send(["kind":"recorder","watching":true])
    }
    // 통합앱의 단추 가운데 크롬에서 할 일을 이 통로로 넘겨받는다. 확장은 막대가 떠 있는 동안에만 이 통로를 연다.
    static var watchingSuite = false, suiteTick = 0
    static func watchSuite() {
        let mine=String(ProcessInfo.processInfo.processIdentifier), center=DistributedNotificationCenter.default()
        func here() { center.postNotificationName(Notification.Name("app.browsersheriff.suite.here"),object:nil,userInfo:["pid":mine],deliverImmediately:true) }
        if !watchingSuite {
            watchingSuite = true
            center.addObserver(forName:Notification.Name("app.browsersheriff.suite.button"),object:nil,queue:.main) { note in
                let which=(note.userInfo?["button"] as? String) ?? ""
                if !which.isEmpty, note.userInfo?["to"] as? String==mine { send(["kind":"suite","button":which]) }
            }
            center.addObserver(forName:Notification.Name("app.browsersheriff.suite.who"),object:nil,queue:.main) { _ in here() }
        }
        here(); send(["kind":"suite","watching":true])
    }
    // 앱이 꺼지면 막대도 없다. 확장이 페이지의 책갈피를 되돌리게 알린다.
    static func pollSuite() {
        guard watchingSuite else { return }
        suiteTick += 1
        guard suiteTick%6 == 0, presenterState()["suite"] as? Bool != true else { return }
        send(["kind":"suite","button":"closed"])
    }
    // 시스템 설정의 ‘화면 및 시스템 오디오 녹음’ 을 연다. Chrome 에 권한을 주려면 여기서 켠다.
    static func openScreenSettings() {
        if let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") {
            NSWorkspace.shared.open(url)
        }
        send(["kind":"screen-settings","ok":true])
    }
    static func copyFile(_ path: String) {
        guard allowed(path), let image = NSImage(contentsOfFile:path) else {
            send(["kind":"error","message":"바탕화면과 ‘캡처이미지’ 폴더의 캡처 파일만 클립보드에 올릴 수 있습니다."]); return
        }
        let board = NSPasteboard.general
        board.clearContents()
        board.writeObjects([image])
        lastChange = board.changeCount
        send(["kind":"copied","file":path])
    }
    // MARK: 자동 백업 — 문서/다있쌤 백업 폴더 (v0.41.0)
    // 확장은 문서 폴더에 쓸 수 없어 이 도우미가 쓴다. 확장을 지웠다 다시 깔아도 파일은 남는다.
    // 이름은 확장이 정하고 여기서는 정해진 모양만 받는다(폴더 밖으로 나가는 이름 · 다른 파일은 절대 건드리지 않는다).
    // 시험에서는 DAISSAM_BACKUP_DIR 로 다른 폴더를 쓴다(사용자의 문서 폴더를 어지럽히지 않게).
    static let backupPattern = try! NSRegularExpression(pattern:"^daissam-backup_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}_(daily|change|manual|before-restore)_[0-9a-f]{6}\\.json\\z")  // \\z: 끝의 줄바꿈 앞에서 맞지 않게(윈도우 세션 지적, v0.41.1)
    static func backupName(_ value: Any?) -> String? {
        guard let name = value as? String, name.utf16.count < 120 else { return nil }
        return backupPattern.firstMatch(in:name, range:NSRange(location:0, length:name.utf16.count)) != nil ? name : nil
    }
    static var backupFolder: URL? {
        if let custom = ProcessInfo.processInfo.environment["DAISSAM_BACKUP_DIR"], !custom.isEmpty { return URL(fileURLWithPath:custom, isDirectory:true) }
        return FileManager.default.urls(for:.documentDirectory, in:.userDomainMask).first?.appendingPathComponent("다있쌤 백업", isDirectory:true)
    }
    static func backup(_ message: [String:Any]) {
        let op = String((message["type"] as? String ?? "").dropFirst("backup-".count))
        func fail(_ text: String) { send(["kind":"backup","op":op,"ok":false,"message":text]) }
        let denied = "문서 폴더의 ‘다있쌤 백업’ 에 쓰지 못했습니다. 시스템 설정 → 개인정보 보호 및 보안 → 파일 및 폴더에서 Google Chrome 의 ‘문서 폴더’ 를 허용해 주세요."
        guard let folder = backupFolder else { fail("문서 폴더를 찾지 못했습니다."); return }
        let files = FileManager.default
        switch op {
        case "save":
            guard let name = backupName(message["name"]), let text = message["text"] as? String,
                  let data = text.data(using:.utf8), data.count > 0, data.count <= 64 * 1_048_576,
                  let parsed = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
                  parsed["format"] as? String == "daissam-backup" else { fail("백업 내용이 올바르지 않습니다."); return }
            let target = folder.appendingPathComponent(name)
            do {
                try files.createDirectory(at:folder, withIntermediateDirectories:true)
                try data.write(to:target, options:[.atomic])   // 임시 파일에 다 쓴 뒤 바꿔 넣는다 — 중간에 끊겨도 반쪽 파일이 남지 않는다
            } catch { fail(denied); return }
            // 다시 읽어 크기를 맞춰 본다. 급할 때 열리지 않는 백업이면 없는 것만 못하다.
            let size = (try? files.attributesOfItem(atPath:target.path)[.size] as? Int) ?? -1
            if size != data.count { fail("백업을 저장했지만 크기가 맞지 않습니다(\(size)/\(data.count))."); return }
            send(["kind":"backup","op":op,"ok":true,"name":name,"path":target.path,"bytes":data.count])
        case "list":
            guard files.fileExists(atPath:folder.path) else { send(["kind":"backup","op":op,"ok":true,"folder":folder.path,"files":[]]); return }
            guard let names = try? files.contentsOfDirectory(atPath:folder.path) else { fail(denied); return }
            var list: [[String:Any]] = []
            for raw in names {
                let name = raw.precomposedStringWithCanonicalMapping
                guard backupName(name) != nil, list.count < 3000 else { continue }
                let attributes = (try? files.attributesOfItem(atPath:folder.appendingPathComponent(raw).path)) ?? [:]
                list.append(["name":name,"bytes":attributes[.size] as? Int ?? 0,
                             "mtime":Int(((attributes[.modificationDate] as? Date) ?? Date.distantPast).timeIntervalSince1970*1000)])
            }
            send(["kind":"backup","op":op,"ok":true,"folder":folder.path,"files":list])
        case "read":
            guard let name = backupName(message["name"]) else { fail("백업 이름이 올바르지 않습니다."); return }
            let offset = max(0, message["offset"] as? Int ?? 0)
            let length = min(512 * 1024, max(1, message["length"] as? Int ?? 512 * 1024))
            let path = folder.appendingPathComponent(name)
            guard let handle = try? FileHandle(forReadingFrom:path) else { fail("그 백업 파일을 열지 못했습니다."); return }
            defer { try? handle.close() }
            let total = (try? files.attributesOfItem(atPath:path.path)[.size] as? Int) ?? 0
            guard (try? handle.seek(toOffset:UInt64(min(offset,total)))) != nil, let chunk = try? handle.read(upToCount:length) else { fail("그 백업 파일을 읽지 못했습니다."); return }
            send(["kind":"backup","op":op,"ok":true,"name":name,"offset":offset,"size":total,"chunk":(chunk ?? Data()).base64EncodedString()])
        case "delete":
            var deleted = 0
            for value in (message["names"] as? [Any] ?? []).prefix(500) {
                guard let name = backupName(value) else { continue }
                if (try? files.removeItem(at:folder.appendingPathComponent(name))) != nil { deleted += 1 }
            }
            send(["kind":"backup","op":op,"ok":true,"deleted":deleted])
        case "open":
            try? files.createDirectory(at:folder, withIntermediateDirectories:true)
            let opened = NSWorkspace.shared.open(folder)
            send(["kind":"backup","op":op,"ok":opened,"folder":folder.path] as [String:Any])
        default: fail("모르는 백업 명령입니다.")
        }
    }
    static func handle(_ message: [String:Any]) {
        switch message["type"] as? String {
        case "start":
            // ready 는 여기서만 보낸다. 띄우자마자 보내면 sendNativeMessage 가 "첫 번째" 답만
            // 받고 포트를 닫는 탓에, 발표 상태 대신 ready 가 확장에 전달되어 사이드바가 늘
            // 빈손이었다. 오래 열어 두는 포트(클립보드 도우미)만 start 를 보낸다.
            send(["kind":"ready","platform":"mac","desktop":shots?.path ?? desktop?.path ?? ""])
            collecting = true
            lastChange = NSPasteboard.general.changeCount
            watchFrom = Date()
            toldAboutFolder = false
            seen = []
            if let folder = desktop, let names = try? FileManager.default.contentsOfDirectory(atPath:folder.path) {
                for name in names { seen.insert(folder.appendingPathComponent(name).path) }
            }
            send(["kind":"state","collecting":true])
        case "stop": collecting = false; send(["kind":"state","collecting":false])
        case "copy-file": copyFile(message["file"] as? String ?? "")
        case "shot-read": shotRead(message)
        case "shot": shot(message)
        case "ocr": ocr(message)
        case "recorder": recorderOut(message)
        case "recorder-watch": watchRecorder()
        case "suite-watch": watchSuite()
        case "screen-settings": openScreenSettings()
        case "presenter": forward(message)
        case "guest": launchGuest()
        case "backup-save","backup-list","backup-read","backup-delete","backup-open": backup(message)
        // 모르는 명령에도 반드시 답한다. 답하지 않으면 확장이 끝없이 기다린다.
        default: send(["kind":"unknown","ok":false,"message":"이 도우미가 모르는 명령입니다. 새 버전을 설치해 주세요."])
        }
    }
    // 사이드바의 명령을 메뉴 막대 앱으로 넘긴다. Chrome 이 띄운 이 프로세스와 앱은 별개다.
    static func presenterState() -> [String:Any] {
        let mine = ProcessInfo.processInfo.processIdentifier
        let alive = NSRunningApplication.runningApplications(withBundleIdentifier:"app.browsersheriff.presenter")
            .contains { $0.processIdentifier != mine }
        // running: 앱이 떠 있는지. 꺼져 있으면 단축키도 듣지 않으므로 사이드바가 그렇게 알린다.
        guard alive, let file = Presenter.stateFile, let data = try? Data(contentsOf:file),
              let object = try? JSONSerialization.jsonObject(with:data) as? [String:Any] else {
            var none:[String:Any]=["presenting":false,"focus":false,"pins":0,"through":0,"camera":false,"running":alive]
            // 앱이 꺼져 있으면 곧 뜰 앱은 이 판(표를 안다)이다. 떠 있는데 상태를 못 읽었으면 어느 판인지 모르니 빼 둔다
            // (확장이 오지 않을 그림을 기다리지 않게 — 예전 길로 간다).
            if !alive { none["snipTicket"]=""; none["snipFile"]=""; none["board"]=false; none["suite"]=false }
            return none
        }
        var answer:[String:Any]=["presenting":object["presenting"] as? Bool ?? false,"focus":object["focus"] as? Bool ?? false,
                "pins":object["pins"] as? Int ?? 0,"through":object["through"] as? Int ?? 0,
                "camera":object["camera"] as? Bool ?? false,"running":true]
        if let keys=object["keys"] as? String { answer["keys"]=keys }
        // 판서를 아는 앱만 싣는다. 확장은 이것이 없으면 새 앱을 받으라고 알린다.
        if let on=object["suite"] as? Bool { answer["suite"]=on }        // 통합앱을 아는 앱만 싣는다
        if let on=object["board"] as? Bool { answer["board"]=on; answer["boardKey"]=object["boardKey"] as? String ?? ""; answer["boardSwap"]=object["boardSwap"] as? String; answer["boardFresh"]=object["boardFresh"] as? String }
        // 표를 아는 앱만 이 둘을 쓴다. 옛 앱이 떠 있으면 없으므로 확장은 예전 길로 간다.
        if let ticket=object["snipTicket"] as? String { answer["snipTicket"]=ticket; answer["snipFile"]=object["snipFile"] as? String ?? "" }
        return answer
    }
    static func forward(_ message: [String:Any]) {
        var payload:[String:String] = [:]
        for (key,value) in message where key != "type" { payload[key] = String(describing: value) }
        let mine = ProcessInfo.processInfo.processIdentifier
        let alive = NSRunningApplication.runningApplications(withBundleIdentifier:"app.browsersheriff.presenter")
            .contains { $0.processIdentifier != mine }
        func reply(_ launched: Bool) {
            var answer:[String:Any]=["kind":"presenter","ok":true,"launched":launched]
            for (key,value) in presenterState() { answer[key]=value }
            send(answer)
        }
        // 상태만 묻는 호출은 아무 것도 바꾸지 않는다.
        if message["action"] as? String == "state" { reply(false); return }
        // 앱이 상태 파일을 다시 썼는지 보는 표. 윈도우 세션이 같은 방식으로 고친 것을 맥에도 맞춘다.
        func stamp() -> Date {
            (try? FileManager.default.attributesOfItem(atPath:Presenter.stateFile?.path ?? "")[.modificationDate] as? Date) ?? Date.distantPast
        }
        func deliver(_ launched: Bool) {
            let before=stamp()
            DistributedNotificationCenter.default().postNotificationName(
                Notification.Name("app.browsersheriff.presenter.command"),
                object:nil,userInfo:payload,deliverImmediately:true)
            // 조절값만 온 것(action 이 없다)은 앱 상태를 바꾸지 않는다 — 기다릴 이유가 없다.
            // 슬라이더를 끄는 동안 이 0.4초가 그대로 손에 느껴지는 지연이었다.
            if message["action"] == nil { reply(launched); return }
            // 명령은 앱이 상태 파일을 고쳐 쓰는 즉시 답한다. 못 쓰면 예전처럼 0.4초까지 기다린다.
            func look(_ left: Int) {
                if left <= 0 || stamp() != before { reply(launched); return }
                DispatchQueue.main.asyncAfter(deadline:.now()+0.02) { look(left-1) }
            }
            look(20)
        }
        // 앱이 이미 떠 있으면 바로 보낸다. 미루면 한 번짜리 호출에서 프로세스가 먼저 끝나 버린다.
        if alive { deliver(false); return }
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = false
        NSWorkspace.shared.openApplication(at:Bundle.main.bundleURL,configuration:configuration,completionHandler:nil)
        DispatchQueue.main.asyncAfter(deadline:.now()+2.0) { deliver(true) }
    }
    // 확장은 게스트 프로필 창을 열 수 없다. Chrome 을 --guest 로 한 번 더 띄우면 이미 떠 있는
    // Chrome 이 게스트 창을 연다.
    static func launchGuest() {
        let candidates = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                          NSHomeDirectory()+"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        guard let binary = candidates.first(where:{FileManager.default.isExecutableFile(atPath:$0)}) else {
            send(["kind":"guest","ok":false,"message":"Google Chrome 을 찾지 못했습니다."]); return
        }
        let task = Process()
        task.executableURL = URL(fileURLWithPath:binary)
        task.arguments = ["--guest"]
        do { try task.run(); send(["kind":"guest","ok":true]) }
        catch { send(["kind":"guest","ok":false,"message":"게스트 창을 열지 못했습니다."]) }
    }
    static func run() -> Never {
        guard CommandLine.arguments.contains(where:{arg in extensionIDs.contains{arg.hasPrefix("chrome-extension://\($0)")}}) else { exit(1) }
        // 닫힌 통로에 써도 신호로 죽지 않게 한다(Chrome 은 이미 무시하게 해 두고 띄우지만 믿지 않는다). 쓰기는 오류로 받는다.
        signal(SIGPIPE,SIG_IGN)
        lastChange = NSPasteboard.general.changeCount
        let timer = Timer(timeInterval:0.5,repeats:true) { _ in poll(); pollDesktop(); pollSuite() }
        RunLoop.main.add(timer,forMode:.common)
        let input = FileHandle.standardInput
        Thread.detachNewThread {
            while true {
                guard let header = try? input.read(upToCount:4), header.count == 4 else { break }
                let length = Int(header.withUnsafeBytes { $0.loadUnaligned(as:UInt32.self) }.littleEndian)
                // 캡처 그림(전체 페이지는 수십 MB)을 받으므로 넉넉히 둔다. Chrome 이 보내는 쪽 한도는 4GB.
                guard length > 0, length <= 96 * 1_048_576,
                      let body = try? input.read(upToCount:length), body.count == length,
                      let object = try? JSONSerialization.jsonObject(with:body) as? [String:Any] else { break }
                DispatchQueue.main.async { handle(object) }
            }
            // chrome.runtime.sendNativeMessage 는 보내자마자 stdin 을 닫는다. 바로 끝내면
            // 방금 큐에 넣은 처리와 앱 실행 대기가 날아간다.
            DispatchQueue.main.asyncAfter(deadline:.now()+4) { exit(0) }
        }
        RunLoop.main.run()
        exit(0)
    }
}
if CommandLine.arguments.contains(where:{$0.hasPrefix("chrome-extension://")}) { NativeHost.run() }

// Two copies of the bundle can sit on disk, and macOS records screen recording permission per copy.
// Letting both run leaves two menu bar icons, and the granted one is rarely the one being clicked.
let mine = ProcessInfo.processInfo.processIdentifier
let twins = NSRunningApplication.runningApplications(withBundleIdentifier:"app.browsersheriff.presenter")
    .filter { $0.processIdentifier != mine }
if !twins.isEmpty {
    let notice=NSAlert()
    notice.messageText="발표 도우미가 이미 실행 중입니다"
    notice.informativeText="메뉴 막대 오른쪽의 돋보기 아이콘을 사용하세요.\n\n같은 앱을 두 벌 실행하면 화면 기록 권한이 한쪽에만 붙어 권한 요청이 반복됩니다. 앱은 한 곳에만 두고 쓰세요."
    notice.addButton(withTitle:"확인")
    notice.runModal()
    exit(0)
}

let application=NSApplication.shared
let delegate=Presenter()
application.delegate=delegate
application.setActivationPolicy(.accessory)
application.run()
