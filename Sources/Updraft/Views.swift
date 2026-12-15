import SwiftUI

enum Ink {
    private static func dyn(_ l: UInt32, _ d: UInt32) -> Color {
        func c(_ h: UInt32) -> NSColor { NSColor(srgbRed: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }
        return Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? c(d) : c(l) })
    }
    static let paper = dyn(0xF8F3E9, 0x2A2723), inset = dyn(0xEEE6D7, 0x38332D), line = dyn(0xDDD2BE, 0x4A433A)
    static let text = dyn(0x2B2621, 0xF3ECDF), soft = dyn(0x71675B, 0xB5A999)
    static let clay = dyn(0xB9532F, 0xE08560), onClay = dyn(0xFFFAF2, 0x2A1A12), moss = dyn(0x55703F, 0x9DB883)
}

/// The Updraft mark: three strands of rising air. They sway while it works and follow the voice level.
struct Mark: View {
    var active = false
    var level: CGFloat = 0
    var color = Ink.clay
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: !active || still)) { t in
            let time = active && !still ? t.date.timeIntervalSinceReferenceDate : 0
            Canvas { g, size in
                for i in 0..<3 {
                    let f = Double(i), tall = [0.62, 0.92, 0.48][i] + Double(level) * 0.2
                    let x = size.width * (0.24 + 0.26 * f), top = size.height * max(0.04, 0.96 - tall)
                    let sway = size.width * (0.13 + Double(level) * 0.1) * (active ? sin(time * 3.4 + f * 1.3) : 1)
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: size.height * 0.94))
                    let h = size.height * 0.94 - top
                    p.addCurve(to: CGPoint(x: x + size.width * 0.06, y: top),
                               control1: CGPoint(x: x - sway, y: top + h * 0.66), control2: CGPoint(x: x + sway * 1.5, y: top + h * 0.34))
                    g.stroke(p, with: .color(color), style: StrokeStyle(lineWidth: size.width * 0.12, lineCap: .round))
                }
            }
        }.accessibilityHidden(true)
    }
}

struct Chip: ButtonStyle {
    var strong = false
    func makeBody(configuration c: Configuration) -> some View {
        c.label.font(.system(size: 13, weight: .medium)).padding(.horizontal, 14).frame(height: 30)
            .foregroundStyle(strong ? Ink.onClay : Ink.text)
            .background(strong ? Ink.clay : Ink.inset, in: RoundedRectangle(cornerRadius: 8))
            .opacity(c.isPressed ? 0.7 : 1)
    }
}

/// Updraft's character: a small clay arch, like a hearth, with warm air rising inside it.
struct Hearth: View {
    var active = false
    var level: CGFloat = 0
    var off = false
    private var arch: UnevenRoundedRectangle {
        UnevenRoundedRectangle(topLeadingRadius: 30, bottomLeadingRadius: 13, bottomTrailingRadius: 13, topTrailingRadius: 30, style: .continuous)
    }
    var body: some View {
        arch.fill(Ink.clay)
            .overlay(arch.inset(by: 4).strokeBorder(Ink.onClay.opacity(0.35), lineWidth: 1))
            .overlay(alignment: .bottom) { Mark(active: active, level: level, color: Ink.onClay).frame(width: 36, height: 40).padding(.bottom, 8) }
            .frame(width: 60, height: 66)
            .overlay { if off { Capsule().fill(Ink.onClay).frame(width: 46, height: 3.5).rotationEffect(.degrees(-45)) } }
            .saturation(off ? 0.15 : 1).opacity(off ? 0.7 : 1)
            .scaleEffect(1 + level * 0.09, anchor: .bottom)
            .animation(.easeOut(duration: 0.12), value: level)
    }
}

/// The floating companion. Normally just the character; text appears only when it was asked for,
/// needs an answer, or explains a problem.
struct BarView: View {
    @ObservedObject var m: AppModel
    var openSettings: () -> Void = {}
    var close: () -> Void = {}
    var onSize: (CGSize) -> Void = { _ in }

    private func rich(_ s: String) -> AttributedString {
        (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
    }
    var body: some View {
        VStack(spacing: 8) {
            Hearth(active: m.working || m.listening, level: CGFloat(m.level), off: !m.listening && !m.working)
                .overlay(DragHandle(click: { m.toggleVoice() }, stop: { m.stop() }, settings: openSettings, close: close))
                .help(m.listening ? "Listening. Click to turn the microphone off, right-click for more." : "Microphone off. Click to talk.")
                .accessibilityElement().accessibilityLabel(m.listening ? "Stop listening" : "Talk")
                .accessibilityAddTraits(.isButton).accessibilityAction { m.toggleVoice() }
            captions
        }
        .padding(16)
        .fixedSize()
        .onGeometryChange(for: CGSize.self) { $0.size } action: { onSize($0) }
    }

    @ViewBuilder private var captions: some View {
        if let r = m.review {
            VStack(alignment: .leading, spacing: 10) {
                Text(title(r.risk)).font(.system(size: 18, weight: .medium, design: .serif))
                Text(r.summary).font(.system(size: 14)).fixedSize(horizontal: false, vertical: true)
                HStack {
                    Text(r.app).font(.system(size: 12)).foregroundStyle(Ink.soft)
                    Spacer()
                    Button("Don’t do it") { m.answerReview(false) }.buttonStyle(Chip())
                    Button("Allow once") { m.answerReview(true) }.buttonStyle(Chip(strong: true))
                }
            }.foregroundStyle(Ink.text).padding(16).frame(width: 380).modifier(Paper(radius: 14))
        } else if let p = m.problem {
            HStack {
                Text(p).font(.system(size: 13)).foregroundStyle(Ink.text).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 12)
                if m.signedIn == false { Button("Sign in") { m.signIn() }.buttonStyle(Chip(strong: true)) }
                else { Button("Settings", action: openSettings).buttonStyle(Chip()) }
            }.padding(14).frame(width: 380).modifier(Paper(radius: 14))
        } else if !m.speakReplies, !m.reply.isEmpty {      // spoken replies are off, so this is the only way to get one
            caption(Text(rich(m.reply)).foregroundStyle(Ink.text))
        }
        if let c = m.card {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 14) {
                    Text(c.title).font(.system(size: 18, weight: .medium, design: .serif))
                    Spacer()
                    Button("Copy") { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(c.body, forType: .string) }
                    Button("Close") { m.card = nil }
                }.buttonStyle(.plain).foregroundStyle(Ink.text)
                ViewThatFits(in: .vertical) { cardBody(c.body); ScrollView { cardBody(c.body) } }.frame(maxHeight: 280)
            }.padding(16).frame(width: 440).modifier(Paper(radius: 14))
        }
    }
    /// Hugs short lines and wraps long ones.
    private func caption(_ t: Text) -> some View {
        ViewThatFits(in: .horizontal) {
            t.lineLimit(1).fixedSize()
            t.lineLimit(6).truncationMode(.head).multilineTextAlignment(.center).frame(width: 390).fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 18, design: .serif)).lineSpacing(2).textSelection(.enabled)
        .frame(maxWidth: 390).padding(.horizontal, 16).padding(.vertical, 10).modifier(Paper(radius: 14))
    }
    private func cardBody(_ s: String) -> some View {
        Text(rich(s)).font(.system(size: 14)).lineSpacing(3).foregroundStyle(Ink.text).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
    }
    private func title(_ r: String) -> String {
        ["send": "Ready to send", "delete": "This can’t be undone", "purchase": "This spends money", "account": "This changes an account or setting", "command": "Run this command?"][r] ?? "Check this first"
    }
}

/// Moves the window when dragged, and counts as a click when it isn't. SwiftUI buttons swallow drags.
struct DragHandle: NSViewRepresentable {
    var click: (() -> Void)?
    var stop: (() -> Void)?
    var settings: (() -> Void)?
    var close: (() -> Void)?

    final class Handle: NSView {
        var spec = DragHandle()
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
        override var mouseDownCanMoveWindow: Bool { false }
        override func mouseDown(with event: NSEvent) {
            guard let window else { return }
            guard let start = event.cgEvent?.location else { return }
            let origin = window.frame.origin
            var moved = false
            while let e = window.nextEvent(matching: [.leftMouseDragged, .leftMouseUp]) {
                if let p = e.cgEvent?.location, moved || hypot(p.x - start.x, p.y - start.y) >= 4 {
                    moved = true
                    window.setFrameOrigin(NSPoint(x: origin.x + p.x - start.x, y: origin.y - (p.y - start.y)))
                }
                if e.type == .leftMouseUp { break }
            }
            if moved { BarPlace.save(window.frame) } else { spec.click?() }
        }
        override func menu(for event: NSEvent) -> NSMenu? {
            guard spec.settings != nil else { return nil }
            let m = NSMenu()
            m.addItem(withTitle: "Stop what it’s doing", action: #selector(stopWork), keyEquivalent: "").target = self
            m.addItem(withTitle: "Microphone on or off", action: #selector(toggleMic), keyEquivalent: "").target = self
            m.addItem(.separator())
            m.addItem(withTitle: "Settings…", action: #selector(openSettings), keyEquivalent: "").target = self
            m.addItem(withTitle: "Move back to the top", action: #selector(reset), keyEquivalent: "").target = self
            m.addItem(withTitle: "Close Updraft", action: #selector(closeBar), keyEquivalent: "").target = self
            return m
        }
        @objc private func stopWork() { spec.stop?() }
        @objc private func toggleMic() { spec.click?() }
        @objc private func openSettings() { spec.settings?() }
        @objc private func closeBar() { spec.close?() }
        @objc private func reset() {
            guard let window else { return }
            BarPlace.clear(); window.setFrameOrigin(BarPlace.origin(for: window.frame.size))
        }
    }
    func makeNSView(context: Context) -> Handle { let v = Handle(); v.spec = self; return v }
    func updateNSView(_ v: Handle, context: Context) { v.spec = self }
}

/// Where the companion sits: the top centre of the screen in use, or wherever it was last dragged.
enum BarPlace {
    private static let key = "barTopCentre"
    static func save(_ f: NSRect) { UserDefaults.standard.set([f.midX, f.maxY], forKey: key) }
    static func clear() { UserDefaults.standard.removeObject(forKey: key) }
    static func origin(for s: NSSize) -> NSPoint {
        if let p = UserDefaults.standard.array(forKey: key) as? [Double], p.count == 2,
           NSScreen.screens.contains(where: { $0.frame.contains(NSPoint(x: p[0], y: p[1] - 40)) }) {
            return NSPoint(x: p[0] - s.width / 2, y: p[1] - s.height)
        }
        let v = (NSScreen.screens.first { $0.frame.contains(NSEvent.mouseLocation) } ?? NSScreen.main)?.visibleFrame ?? .zero
        return NSPoint(x: v.midX - s.width / 2, y: v.maxY - s.height + 6)
    }
}

struct Paper: ViewModifier {
    var radius: CGFloat
    func body(content: Content) -> some View {
        content.background {
            RoundedRectangle(cornerRadius: radius, style: .continuous).fill(Ink.paper).shadow(color: .black.opacity(0.16), radius: 7, y: 3)
        }
        .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(Ink.line))
    }
}

/// Drawn on a click-through window covering the display.
struct OverlayView: View {
    @ObservedObject var m: AppModel
    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(m.shapes) { Drawn(shape: $0).transition(.opacity) }
            if let p = m.pointer {
                Pointer(presses: m.presses, style: PointerStyle(rawValue: m.pointerStyle) ?? .arrow).scaleEffect(1.4, anchor: .topLeading).offset(x: p.x, y: p.y).transition(.opacity)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).ignoresSafeArea()
            .animation(.easeOut(duration: 0.3), value: m.pointer == nil)
            .animation(.easeOut(duration: 0.3), value: m.shapes.isEmpty)
    }
}

enum PointerStyle: String, CaseIterable, Identifiable {
    case arrow, classic
    var id: String { rawValue }
    var title: String { rawValue.capitalized }
}

/// Updraft's own pointer: an ordinary arrow cursor in clay. The tip is the exact spot it acts on.
struct Pointer: View {
    var presses = 0
    var style = PointerStyle.arrow
    @State private var ring = false
    private var outline: Path {
        var p = Path()
        p.addLines(style == .arrow
            ? [CGPoint(x: 1.5, y: 1.5), CGPoint(x: 19, y: 8.6), CGPoint(x: 11.3, y: 11.3), CGPoint(x: 8.6, y: 19)]
            : [CGPoint(x: 1.5, y: 1.5), CGPoint(x: 1.5, y: 18.6), CGPoint(x: 5.6, y: 14.9), CGPoint(x: 8.4, y: 21.2), CGPoint(x: 11.3, y: 19.9), CGPoint(x: 8.6, y: 13.8), CGPoint(x: 14, y: 13.8)])
        p.closeSubpath()
        return p
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            Circle().strokeBorder(Ink.clay, lineWidth: 1.5).frame(width: 34, height: 34).scaleEffect(ring ? 1 : 0.3).opacity(ring ? 0 : (presses > 0 ? 0.8 : 0)).offset(x: -17, y: -17)
            ZStack(alignment: .topLeading) {
                let clay = Color(red: 0.80, green: 0.38, blue: 0.23), corner: CGFloat = style == .arrow ? 2.6 : 1.2
                outline.stroke(.white, style: StrokeStyle(lineWidth: corner + 2.8, lineJoin: .round))
                outline.stroke(clay, style: StrokeStyle(lineWidth: corner, lineJoin: .round))      // rounds the corners
                outline.fill(clay)
            }.compositingGroup().shadow(color: .black.opacity(0.3), radius: 2, y: 1.2)
        }
        .frame(width: 30, height: 30, alignment: .topLeading)
        .onChange(of: presses) { ring = false; withAnimation(.easeOut(duration: 0.35)) { ring = true } }
    }
}

struct Drawn: View {
    var shape: Shape2
    var settled = false
    @State private var t: CGFloat = 0
    private var path: Path {
        var p = Path(); let a = shape.a, b = shape.b
        switch shape.kind {
        case "circle":      // a pen loop that overshoots its start a little
            let rx = max(14, b.x / 2), ry = max(14, b.y / 2)
            for i in 0...64 {
                let k = Double(i) / 64, ang = -2.2 + k * 2 * .pi * 1.07, g = 1 + 0.05 * k
                let q = CGPoint(x: a.x + rx * g * cos(ang), y: a.y + ry * g * sin(ang))
                i == 0 ? p.move(to: q) : p.addLine(to: q)
            }
        case "line": p.move(to: a); p.addLine(to: b)
        case "box": p.addRoundedRect(in: CGRect(x: a.x, y: a.y, width: b.x, height: b.y), cornerSize: CGSize(width: 7, height: 7))
        case "arrow":
            let d = hypot(b.x - a.x, b.y - a.y), bend = min(40, d * 0.16)
            let c = CGPoint(x: (a.x + b.x) / 2 - (b.y - a.y) / max(d, 1) * bend, y: (a.y + b.y) / 2 + (b.x - a.x) / max(d, 1) * bend)
            p.move(to: a); p.addQuadCurve(to: b, control: c)
            let ang = atan2(b.y - c.y, b.x - c.x)
            p.move(to: CGPoint(x: b.x - 17 * cos(ang - 0.5), y: b.y - 17 * sin(ang - 0.5))); p.addLine(to: b)
            p.addLine(to: CGPoint(x: b.x - 17 * cos(ang + 0.5), y: b.y - 17 * sin(ang + 0.5)))
        case "path" where shape.points.count > 1:      // smoothed, like a pen stroke
            let q = shape.points
            p.move(to: q[0])
            for i in 1..<q.count - 1 { p.addQuadCurve(to: CGPoint(x: (q[i].x + q[i + 1].x) / 2, y: (q[i].y + q[i + 1].y) / 2), control: q[i]) }
            p.addLine(to: q[q.count - 1])
        default: break
        }
        return p
    }
    private var ink: Color { ["ink": Ink.text, "green": Ink.moss][shape.color] ?? Ink.clay }
    private var area: CGRect { CGRect(x: shape.a.x, y: shape.a.y, width: shape.b.x, height: shape.b.y) }
    private var labelPoint: CGPoint {
        switch shape.kind {
        case "circle": CGPoint(x: shape.a.x - shape.b.x / 2, y: shape.a.y + max(14, shape.b.y / 2) + 10)
        case "box", "highlight": CGPoint(x: shape.a.x, y: shape.a.y + shape.b.y + 8)
        case "board": CGPoint(x: shape.a.x + 16, y: shape.a.y + 14)
        case "path": shape.points.last ?? shape.a
        default: shape.a
        }
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            let k = settled ? 1 : t
            if shape.kind == "board" {
                RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Ink.paper).strokeBorder(Ink.line).shadow(color: .black.opacity(0.2), radius: 16, y: 6)
                    .frame(width: area.width, height: area.height).offset(x: area.minX, y: area.minY).opacity(k)
            } else if shape.kind == "highlight" {
                RoundedRectangle(cornerRadius: 5).fill(ink.opacity(0.28)).frame(width: area.width * k, height: area.height).offset(x: area.minX, y: area.minY)
            } else {
                path.trim(from: 0, to: k).stroke(Ink.paper, style: StrokeStyle(lineWidth: 7, lineCap: .round, lineJoin: .round))
                path.trim(from: 0, to: k).stroke(ink, style: StrokeStyle(lineWidth: 3.5, lineCap: .round, lineJoin: .round))
            }
            if shape.inside, !shape.text.isEmpty {
                let box = shape.kind == "circle" ? area.offsetBy(dx: -area.width / 2, dy: -area.height / 2) : area
                Text(shape.text).font(.system(size: 16, weight: .medium, design: .serif)).foregroundStyle(Ink.text).multilineTextAlignment(.center).minimumScaleFactor(0.65)
                    .frame(width: max(20, box.width - 16), height: max(16, box.height - 10)).offset(x: box.minX + 8, y: box.minY + 5).opacity(k)
            } else if shape.kind == "board", !shape.text.isEmpty {
                Text(shape.text).font(.system(size: 22, weight: .medium, design: .serif)).foregroundStyle(Ink.text)
                    .frame(width: max(20, area.width - 40), alignment: .leading).offset(x: area.minX + 20, y: area.minY + 16).opacity(k)
            } else if !shape.text.isEmpty {
                Text(shape.text).font(.system(size: 16, weight: .medium, design: .serif)).foregroundStyle(shape.kind == "text" && shape.color != "clay" ? ink : Ink.text)
                    .padding(.horizontal, 10).padding(.vertical, 6).background(Ink.paper, in: RoundedRectangle(cornerRadius: 8))
                    .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Ink.line)).frame(maxWidth: 300, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                    .offset(x: max(8, labelPoint.x), y: max(8, labelPoint.y)).opacity(k)
            }
        }.onAppear { withAnimation(.easeInOut(duration: 0.5).delay(shape.delay)) { t = 1 } }
    }
}

struct SettingsView: View {
    @ObservedObject var m: AppModel
    @AppStorage("hotkey") private var hotkey = 0
    @State private var memories = Store.memories
    @State private var routines = Store.routines
    @AppStorage("hidePrivate") private var hidePrivate = true
    @State private var tick = 0
    var hotkeyChanged: () -> Void = {}

    private func row(_ title: String, _ why: String, ok: Bool, button: String, _ go: @escaping () -> Void) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) { Text(title); Text(why).font(.system(size: 12)).foregroundStyle(Ink.soft) }
            Spacer()
            if ok { Label("On", systemImage: "checkmark").foregroundStyle(Ink.moss) } else { Button(button, action: go) }
        }
    }
    private func pane(_ s: String) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?\(s)")!) }

    var body: some View {
        Form {
            Section {
                HStack(spacing: 14) {
                    Mark().frame(width: 40, height: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Updraft").font(.system(size: 26, weight: .medium, design: .serif))
                        Text("Say it. Claude does it on your Mac.").foregroundStyle(Ink.soft)
                    }
                }
            }
            Section("Access") {
                row("Claude", "Uses your Claude plan through Claude Code", ok: m.signedIn == true, button: "Sign in") { m.signIn() }
                row("Screen Recording", "To see what you see. Pictures go to Claude and aren’t saved by Updraft", ok: Screen.hasPermission, button: "Turn on") {
                    if !CGRequestScreenCaptureAccess() { pane("Privacy_ScreenCapture") }
                }
                row(Hands.permissionName, "To use the mouse and keyboard. If Updraft isn’t listed, press + and choose it", ok: Hands.hasPermission, button: "Turn on") {
                    Hands.askPermission()
                    pane("Privacy_Accessibility")
                    NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL])
                }
                Text("After turning on Screen Recording, quit and reopen Updraft.").font(.system(size: 12)).foregroundStyle(Ink.soft)
            }.id(tick)
            Section("How it works") {
                Picker("Model speed", selection: $m.speed) { ForEach(Speed.allCases) { Text($0.title).tag($0.rawValue) } }
                Slider(value: $m.mouseSpeed, in: 0...1) { Text("Pointer speed") } minimumValueLabel: { Text("Slow") } maximumValueLabel: { Text("Fast") }
                Toggle("Speak replies in voice mode", isOn: $m.speakReplies)
                Picker("Pointer", selection: $m.pointerStyle) { ForEach(PointerStyle.allCases) { Text($0.title).tag($0.rawValue) } }
                Picker("Microphone", selection: $m.microphone) {
                    Text("Same as System Settings").tag("")
                    ForEach(Microphone.all, id: \.uniqueID) { Text($0.localizedName).tag($0.uniqueID) }
                }.onChange(of: m.microphone) { m.voice.microphone = m.microphone }
                Picker("Voice", selection: $m.voiceID) {
                    Text("Best available").tag("")
                    ForEach(Kokoro.voices, id: \.0) { v in Text("\(v.1) (Kokoro)").tag("kokoro:" + v.0) }
                    ForEach(Voice.choices, id: \.identifier) { v in Text(v.name + (v.quality == .default ? "" : " (natural)")).tag(v.identifier) }
                }.onChange(of: m.voiceID) { m.voice.voiceID = m.voiceID; m.voice.say("This is how I sound.") }
                Slider(value: $m.patience, in: 0.6...2) { Text("Wait before replying") } minimumValueLabel: { Text("Short") } maximumValueLabel: { Text("Long") }
                    .onChange(of: m.patience) { m.voice.patience = m.patience }
                Picker("Open with", selection: $hotkey) { Text("Control Space").tag(0); Text("Option Space").tag(1); Text("Control Option Space").tag(2) }
                    .onChange(of: hotkey) { hotkeyChanged() }
            }
            Section("Standing instructions") {
                TextEditor(text: $m.custom).font(.system(size: 13)).frame(height: 70)
                Text("Changes to the model or instructions apply to your next request, and start a fresh conversation.").font(.system(size: 12)).foregroundStyle(Ink.soft)
            }
            Section("Privacy") {
                Toggle("Hide password managers from Claude", isOn: $hidePrivate).onChange(of: hidePrivate) { Task { await m.screen.refreshHidden() } }
                if !m.watching.isEmpty {
                    HStack { Text("Watching for: " + m.watching.joined(separator: "; ")); Spacer(); Button("Stop watching") { m.stopWatching() } }
                }
                DisclosureGroup("What it did (\(m.deeds.count))") {
                    if m.deeds.isEmpty { Text("Nothing yet.").foregroundStyle(Ink.soft) }
                    ForEach(m.deeds.reversed()) { d in HStack { Text(d.text); Spacer(); Text(d.at, style: .time).foregroundStyle(Ink.soft) }.font(.system(size: 12)) }
                }
                Text("Kept on this Mac until Updraft quits.").font(.system(size: 12)).foregroundStyle(Ink.soft)
            }
            Section("Routines") {
                if routines.isEmpty { Text("None saved. Do something, then say “save that as my study setup”.").foregroundStyle(Ink.soft) }
                ForEach(routines) { t in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) { Text(t.name); Text(t.steps).font(.system(size: 12)).foregroundStyle(Ink.soft).lineLimit(2) }
                        Spacer()
                        Button("Delete") { Store.routines = Store.routines.filter { $0.name != t.name }; routines = Store.routines }
                    }
                }
            }
            Section("Memory") {
                if memories.isEmpty { Text("Nothing saved. Ask Updraft to remember something.").foregroundStyle(Ink.soft) }
                ForEach(Array(memories.enumerated()), id: \.offset) { i, s in
                    HStack { Text(s); Spacer(); Button("Forget") { memories.remove(at: i); Store.memories = memories } }
                }
                if memories.count > 1 { Button("Forget everything") { memories = []; Store.memories = [] } }
            }
        }
        .formStyle(.grouped).scrollContentBackground(.hidden).background(Ink.paper).tint(Ink.clay).frame(width: 520, height: 640)
        .task {
            m.checkSignIn()
            while !Task.isCancelled { try? await Task.sleep(for: .seconds(2)); tick += 1; memories = Store.memories; routines = Store.routines }
        }
    }
}
