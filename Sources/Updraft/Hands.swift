import AppKit
import ApplicationServices

/// Mouse, keyboard and accessibility lookups. Every event it posts carries a tag, so the
/// app can tell its own input from the user's.
@MainActor
final class Hands {
    nonisolated static let tag: Int64 = 0x5550_4452
    private let source: CGEventSource? = {
        let s = CGEventSource(stateID: .hidSystemState)
        s?.userData = Hands.tag
        s?.localEventsSuppressionInterval = 0
        return s
    }()
    var glide = 0.22                                   // seconds per move
    var onPointer: (CGPoint) -> Void = { _ in }

    static var hasPermission: Bool { AXIsProcessTrusted() }
    /// macOS 27.3 moved ordinary apps out of the Accessibility page and into this one.
    static var permissionName: String {
        if #available(macOS 27.3, *) { "System & App Protection Override" } else if #available(macOS 27, *) { "Device Control and Data Access" } else { "Accessibility" }
    }
    static func askPermission() {
        _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
    }

    // MARK: Updraft's own pointer
    // It is drawn on the overlay and never moves the user's cursor. Clicks go straight to the control
    // under it. Where an app only understands a real mouse, the cursor is borrowed for a few
    // hundredths of a second and put back.

    private(set) var position: CGPoint?
    /// The app keystrokes go to, even when the user is working in another one.
    var target: pid_t?
    var setPassThrough: (Bool) -> Void = { _ in }
    var onPress: () -> Void = {}
    private(set) var borrowed = 0

    /// Top window under a point that isn't ours.
    static func owner(at p: CGPoint) -> (pid: pid_t, layer: Int)? {
        for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? [] {
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != getpid(), let layer = w[kCGWindowLayer as String] as? Int,
                  (w[kCGWindowAlpha as String] as? Double ?? 1) > 0.05, let d = w[kCGWindowBounds as String] as? NSDictionary,
                  let r = CGRect(dictionaryRepresentation: d as CFDictionary), r.contains(p) else { continue }
            if layer > 0, r.height > 900 { continue }       // full-screen helper layers, such as the menu bar's
            return (pid, layer)
        }
        return nil
    }

    private func glide(to p: CGPoint) async {
        let from = position ?? CGPoint(x: p.x - 160, y: p.y + 120)
        let d = hypot(p.x - from.x, p.y - from.y)
        let frames = max(1, Int(glide * min(1, 0.35 + d / 900) * 90)), bend = min(60, d * 0.12)
        for i in 1...frames where d > 1 {
            let t = Double(i) / Double(frames), k = t * t * (3 - 2 * t), arc = sin(k * .pi) * bend / d
            position = CGPoint(x: from.x + (p.x - from.x) * k + (p.y - from.y) * arc, y: from.y + (p.y - from.y) * k - (p.x - from.x) * arc)
            onPointer(position!)
            if i < frames { try? await Task.sleep(for: .milliseconds(11)) }
        }
        position = p; onPointer(p)
    }

    /// Where the user should look while keys go to an app: the text cursor, else the focused
    /// control, else the window itself.
    static func focusPoint(pid: pid_t, windowOnly: Bool = false) -> CGPoint? {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.15)
        if !windowOnly, let f = value(root, kAXFocusedUIElementAttribute), CFGetTypeID(f) == AXUIElementGetTypeID() {
            let el = f as! AXUIElement
            if let r = value(el, kAXSelectedTextRangeAttribute) {
                var out: AnyObject?, box = CGRect.zero
                if AXUIElementCopyParameterizedAttributeValue(el, kAXBoundsForRangeParameterizedAttribute as CFString, r, &out) == .success,
                   let v = out, CFGetTypeID(v) == AXValueGetTypeID(), AXValueGetValue(v as! AXValue, .cgRect, &box), box.height > 1, box.minX > 0 || box.minY > 0 {
                    return CGPoint(x: box.maxX + 4, y: box.maxY)
                }
            }
            if let b = frame(el), b.width > 4, b.height > 4 { return CGPoint(x: b.minX + min(40, b.width / 2), y: b.minY + min(24, b.height / 2)) }
        }
        guard let w = value(root, kAXFocusedWindowAttribute) ?? value(root, kAXMainWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID(),
              let b = frame(w as! AXUIElement), b.width > 40 else { return nil }
        return CGPoint(x: b.midX, y: b.minY + min(60, b.height / 3))
    }

    private var showing: Task<Void, Never>?
    /// Glides there without holding up the work.
    func show(at p: CGPoint) {
        let before = showing
        showing = Task { await before?.value; await self.glide(to: p) }
    }
    func move(to p: CGPoint) async { await showing?.value; showing = nil; await glide(to: p) }

    func click(_ p: CGPoint, right: Bool = false, count: Int = 1) async {
        await move(to: p)
        onPress()
        if !right, count == 1, let o = Self.owner(at: p), o.layer == 0, Self.press(at: p, pid: o.pid) { return }
        await borrow {
            self.mouse(.mouseMoved, p); await self.ms(8)
            for n in 1...count {
                self.mouse(right ? .rightMouseDown : .leftMouseDown, p, right ? .right : .left, clicks: Int64(n)); await self.ms(12)
                self.mouse(right ? .rightMouseUp : .leftMouseUp, p, right ? .right : .left, clicks: Int64(n)); await self.ms(n < count ? 30 : 8)
            }
        }
    }

    /// Presses a control, or places the text cursor, without any mouse at all.
    private static func press(at p: CGPoint, pid: pid_t) -> Bool {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.25)
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(root, Float(p.x), Float(p.y), &hit) == .success, var el = hit else { return false }
        let pressable: Set = ["AXButton", "AXCheckBox", "AXRadioButton", "AXLink", "AXMenuButton", "AXPopUpButton", "AXDisclosureTriangle", "AXMenuItem"]
        for _ in 0..<3 {
            AXUIElementSetMessagingTimeout(el, 0.25)
            let role = value(el, kAXRoleAttribute) as? String ?? ""
            if role == "AXTextArea" || role == "AXTextField" { return placeCaret(in: el, at: p) }
            if pressable.contains(role) {
                let r = AXUIElementPerformAction(el, kAXPressAction as CFString)
                return r == .success || r == .cannotComplete        // a menu that opened keeps the call waiting
            }
            guard let up = value(el, kAXParentAttribute), CFGetTypeID(up) == AXUIElementGetTypeID() else { return false }
            el = up as! AXUIElement
        }
        return false
    }
    private static func placeCaret(in el: AXUIElement, at p: CGPoint) -> Bool {
        guard AXUIElementSetAttributeValue(el, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success else { return false }
        var q = p, out: AnyObject?
        guard let point = AXValueCreate(.cgPoint, &q),
              AXUIElementCopyParameterizedAttributeValue(el, kAXRangeForPositionParameterizedAttribute as CFString, point, &out) == .success,
              let v = out, CFGetTypeID(v) == AXValueGetTypeID() else { return false }
        var r = CFRange()
        AXValueGetValue(v as! AXValue, .cfRange, &r); r.length = 0
        guard let caret = AXValueCreate(.cfRange, &r) else { return false }
        return AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, caret) == .success
    }

    private func ms(_ n: Int) async { try? await Task.sleep(for: .milliseconds(n)) }
    private func borrow(_ work: () async -> Void) async {
        for _ in 0..<100 where NSEvent.pressedMouseButtons != 0 { await ms(20) }      // never in the middle of the user's own drag
        let home = CGEvent(source: nil)?.location
        borrowed += 1
        setPassThrough(true); await ms(12)
        await work()
        if let home { CGWarpMouseCursorPosition(home); CGAssociateMouseAndMouseCursorPosition(1) }
        setPassThrough(false)
    }
    private func mouse(_ t: CGEventType, _ p: CGPoint, _ b: CGMouseButton = .left, clicks: Int64 = 1) {
        guard let e = CGEvent(mouseEventSource: source, mouseType: t, mouseCursorPosition: p, mouseButton: b) else { return }
        e.setIntegerValueField(.mouseEventClickState, value: clicks)
        e.setIntegerValueField(.eventSourceUserData, value: Self.tag)
        e.post(tap: .cghidEventTap)
    }

    func drag(_ a: CGPoint, _ b: CGPoint) async {
        await move(to: a)
        onPress()
        await borrow {
            self.mouse(.mouseMoved, a); self.mouse(.leftMouseDown, a); await self.ms(40)
            for i in 1...14 {
                let k = Double(i) / 14, q = CGPoint(x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k)
                self.mouse(.leftMouseDragged, q); self.position = q; self.onPointer(q); await self.ms(10)
            }
            await self.ms(30); self.mouse(.leftMouseUp, b); await self.ms(8)
        }
    }

    func scroll(dx: Double, dy: Double) async {
        guard let p = position else { return }
        await borrow {
            self.mouse(.mouseMoved, p); await self.ms(6)
            for _ in 0..<6 {
                if let e = CGEvent(scrollWheelEvent2Source: self.source, units: .pixel, wheelCount: 2, wheel1: Int32(-dy / 6), wheel2: Int32(-dx / 6), wheel3: 0) {
                    e.setIntegerValueField(.eventSourceUserData, value: Self.tag)
                    e.post(tap: .cghidEventTap)
                }
                await self.ms(6)
            }
        }
    }

    private func press(_ code: CGKeyCode, _ flags: CGEventFlags = [], unicode: String? = nil) {
        // Spotlight, app switching and Spaces belong to macOS rather than to an app.
        let system = flags.contains(.maskCommand) && [48, 49].contains(code) || flags.contains(.maskControl) && (123...126).contains(code)
        for down in [true, false] {
            guard let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { return }
            e.flags = flags
            if let unicode { let u = Array(unicode.utf16); e.keyboardSetUnicodeString(stringLength: u.count, unicodeString: u) }
            e.setIntegerValueField(.eventSourceUserData, value: Self.tag)
            if let target, !system { e.postToPid(target) } else { e.post(tap: .cghidEventTap) }
        }
    }

    /// Returns false if it was told to stop part-way.
    func type(_ text: String, shouldStop: () -> Bool) async -> Bool {
        var chunk = ""
        func flush() { if !chunk.isEmpty { press(0, unicode: chunk); chunk = "" } }
        for ch in text {
            if shouldStop() { return false }
            if ch == "\n" || ch == "\t" {
                flush(); try? await Task.sleep(for: .milliseconds(12))
                press(ch == "\n" ? 36 : 48)
                try? await Task.sleep(for: .milliseconds(12))
            } else {
                chunk.append(ch)
                if chunk.utf16.count >= 12 { flush(); try? await Task.sleep(for: .milliseconds(9)) }
            }
        }
        flush()
        return true
    }

    private static let codes: [String: CGKeyCode] = [
        "a":0,"s":1,"d":2,"f":3,"h":4,"g":5,"z":6,"x":7,"c":8,"v":9,"b":11,"q":12,"w":13,"e":14,"r":15,"y":16,"t":17,
        "1":18,"2":19,"3":20,"4":21,"6":22,"5":23,"=":24,"9":25,"7":26,"-":27,"8":28,"0":29,"]":30,"o":31,"u":32,"[":33,"i":34,"p":35,
        "l":37,"j":38,"'":39,"k":40,";":41,"\\":42,",":43,"/":44,"n":45,"m":46,".":47,"`":50,
        "return":36,"enter":36,"tab":48,"space":49,"delete":51,"backspace":51,"escape":53,"esc":53,"forwarddelete":117,
        "left":123,"right":124,"down":125,"up":126,"home":115,"end":119,"pageup":116,"pagedown":121,
        "f1":122,"f2":120,"f3":99,"f4":118,"f5":96,"f6":97,"f7":98,"f8":100,"f9":101,"f10":109,"f11":103,"f12":111]

    static func parse(_ combo: String) -> (CGKeyCode, CGEventFlags)? {
        var flags: CGEventFlags = [], key: CGKeyCode?
        for part in combo.lowercased().replacingOccurrences(of: " ", with: "").split(separator: "+").map(String.init) {
            switch part {
            case "cmd", "command", "meta": flags.insert(.maskCommand)
            case "shift": flags.insert(.maskShift)
            case "alt", "opt", "option": flags.insert(.maskAlternate)
            case "ctrl", "control": flags.insert(.maskControl)
            case "fn": flags.insert(.maskSecondaryFn)
            default:
                guard let c = codes[part], key == nil else { return nil }
                key = c
            }
        }
        return key.map { ($0, flags) }
    }
    func key(_ combo: String) -> Bool {
        guard let (c, f) = Self.parse(combo) else { return false }
        press(c, f); return true
    }

    // MARK: Accessibility

    private static func value(_ el: AXUIElement, _ a: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(el, a as CFString, &v) == .success ? v : nil
    }
    private static func name(_ el: AXUIElement) -> String {
        for a in [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXPlaceholderValueAttribute, kAXHelpAttribute] {
            if let s = value(el, a) as? String, !s.isEmpty { return String(s.prefix(90)).replacingOccurrences(of: "\n", with: " ") }
        }
        return ""
    }
    private static func frame(_ el: AXUIElement) -> CGRect? {
        guard let p = value(el, kAXPositionAttribute), let s = value(el, kAXSizeAttribute),
              CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
        var pt = CGPoint.zero, sz = CGSize.zero
        AXValueGetValue(p as! AXValue, .cgPoint, &pt); AXValueGetValue(s as! AXValue, .cgSize, &sz)
        return CGRect(origin: pt, size: sz)
    }

    /// Puts an app's main window in part of the display. Returns what went wrong, if anything.
    static func arrange(pid: pid_t, place: String, in area: CGRect) -> String? {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.6)
        guard let w = [kAXMainWindowAttribute, kAXFocusedWindowAttribute].lazy.compactMap({ value(root, $0) }).first ?? (value(root, kAXWindowsAttribute) as? [AXUIElement])?.first,
              CFGetTypeID(w) == AXUIElementGetTypeID() else { return "it has no window open" }
        let win = w as! AXUIElement, hw = area.width / 2, hh = area.height / 2
        let left = !place.contains("right"), top = !place.contains("bottom")
        let r: CGRect = switch place {
        case "full": area
        case "center": area.insetBy(dx: area.width * 0.15, dy: area.height * 0.1)
        case "left", "right": CGRect(x: left ? area.minX : area.minX + hw, y: area.minY, width: hw, height: area.height)
        case "top", "bottom": CGRect(x: area.minX, y: top ? area.minY : area.minY + hh, width: area.width, height: hh)
        case "top_left", "top_right", "bottom_left", "bottom_right": CGRect(x: left ? area.minX : area.minX + hw, y: top ? area.minY : area.minY + hh, width: hw, height: hh)
        default: .null
        }
        guard !r.isNull else { return "unknown place \(place)" }
        if value(win, kAXMinimizedAttribute) as? Bool == true { AXUIElementSetAttributeValue(win, kAXMinimizedAttribute as CFString, kCFBooleanFalse) }
        var o = r.origin, s = r.size
        // Position, size, position: some windows refuse a size until they have moved.
        for _ in 0..<2 {
            AXUIElementSetAttributeValue(win, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &o)!)
            AXUIElementSetAttributeValue(win, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &s)!)
        }
        AXUIElementPerformAction(win, kAXRaiseAction as CFString)
        guard let f = frame(win), abs(f.minX - r.minX) < 40, abs(f.minY - r.minY) < 40 else { return "that window can't be moved" }
        return nil
    }

    /// Text of the window, or of the selection. Password fields are skipped.
    static func read(pid: pid_t, selection: Bool) -> String {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.4)
        AXUIElementSetAttributeValue(root, "AXManualAccessibility" as CFString, kCFBooleanTrue)
        if selection {
            guard let f = value(root, kAXFocusedUIElementAttribute), CFGetTypeID(f) == AXUIElementGetTypeID() else { return "" }
            return (value(f as! AXUIElement, kAXSelectedTextAttribute) as? String).map { String($0.prefix(20_000)) } ?? ""
        }
        guard let w = value(root, kAXFocusedWindowAttribute) ?? value(root, kAXMainWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() else { return "" }
        let deadline = Date().addingTimeInterval(2.5)
        var out = "", last = ""
        func walk(_ el: AXUIElement, _ depth: Int) {
            guard out.count < 20_000, depth < 60, Date() < deadline else { return }
            if value(el, kAXSubroleAttribute) as? String == "AXSecureTextField" { return }
            let role = value(el, kAXRoleAttribute) as? String ?? ""
            if ["AXStaticText", "AXTextArea", "AXTextField", "AXHeading"].contains(role), let t = (value(el, kAXValueAttribute) as? String) ?? (value(el, kAXTitleAttribute) as? String),
               !t.isEmpty, t != last { out += t + "\n"; last = t }
            if role == "AXTextArea" || role == "AXStaticText" { return }
            for c in value(el, kAXChildrenAttribute) as? [AXUIElement] ?? [] { walk(c, depth + 1) }
        }
        walk(w as! AXUIElement, 0)
        return String(out.prefix(20_000))
    }

    /// Name of the control under a point, including its parent's name.
    static func label(at p: CGPoint, pid: pid_t) -> String {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.25)
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(root, Float(p.x), Float(p.y), &hit) == .success, let hit else { return "" }
        var names = [name(hit)]
        if let parent = value(hit, kAXParentAttribute), CFGetTypeID(parent) == AXUIElementGetTypeID() {
            let el = parent as! AXUIElement
            if ["AXButton", "AXLink", "AXMenuItem"].contains(value(el, kAXRoleAttribute) as? String ?? "") { names.append(name(el)) }
        }
        return names.joined(separator: " ")
    }

    static func find(_ query: String, in display: CGRect, pid: pid_t) -> [(role: String, name: String, frame: CGRect)] {
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root, 0.3)
        AXUIElementSetAttributeValue(root, "AXManualAccessibility" as CFString, kCFBooleanTrue)   // Electron apps
        let words = query.lowercased().split(separator: " ").map(String.init)
        let quiet: Set = ["AXGroup", "AXScrollArea", "AXSplitGroup", "AXUnknown", "AXLayoutArea", "AXWebArea", "AXWindow"]
        let deadline = Date().addingTimeInterval(0.7)
        var out: [(String, String, CGRect)] = []
        var level: [AXUIElement] = [kAXFocusedWindowAttribute, kAXMenuBarAttribute].compactMap {
            guard let v = value(root, $0), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
            return (v as! AXUIElement)
        }
        while !level.isEmpty, out.count < 80 {
            var next: [AXUIElement] = []
            for el in level {
                if Date() > deadline || out.count >= 80 { return out }
                let role = value(el, kAXRoleAttribute) as? String ?? ""
                let n = name(el)
                if !n.isEmpty, !quiet.contains(role), words.allSatisfy({ n.lowercased().contains($0) || role.lowercased().contains($0) }),
                   let f = frame(el), f.width > 1, f.height > 1, display.intersects(f) { out.append((role, n, f.intersection(display))) }
                next += value(el, kAXVisibleChildrenAttribute) as? [AXUIElement] ?? value(el, kAXChildrenAttribute) as? [AXUIElement] ?? []
            }
            level = next
        }
        return out
    }
}
