import AppKit
import SwiftUI
import Carbon.HIToolbox

final class BarPanel: NSPanel {
    override var canBecomeKey: Bool { false }      // never takes the keyboard from the app you are in
    override var canBecomeMain: Bool { false }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    let m = AppModel.shared
    private var bar: BarPanel!, overlay: NSWindow!, settings: NSWindow?, item: NSStatusItem!
    private var hotkeyRef: EventHotKeyRef?

    func applicationDidFinishLaunching(_ n: Notification) {
        makeMenu(); makeBar(); makeOverlay()
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        let icon = ImageRenderer(content: Mark(color: .black).frame(width: 17, height: 17)); icon.scale = 2
        let image = icon.nsImage; image?.isTemplate = true
        item.button?.image = image; item.button?.setAccessibilityLabel("Updraft")
        let menu = NSMenu()
        for (t, a, k) in [("Open Updraft", #selector(toggle), ""), ("Settings…", #selector(openSettings), ","), ("Quit Updraft", #selector(quit), "q")] {
            menu.addItem(withTitle: t, action: a, keyEquivalent: k).target = self
        }
        item.menu = menu
        installHotkeyHandler(); registerHotkey()
        if let i = CommandLine.arguments.firstIndex(of: "--live-test"), CommandLine.arguments.count > i + 1 {
            show(listen: false)
            Task { await Checks.live(log: CommandLine.arguments[i + 1]); NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-hearing"), CommandLine.arguments.count > i + 3 {
            Task { await Checks.liveHearing(log: CommandLine.arguments[i + 1], micName: CommandLine.arguments[i + 2], speakerName: CommandLine.arguments[i + 3]); NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-more"), CommandLine.arguments.count > i + 1 {
            m.voice.muted = true
            show(listen: false)
            Task { await Checks.liveMore(log: CommandLine.arguments[i + 1]); NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-pointer"), CommandLine.arguments.count > i + 1 {
            m.voice.muted = true
            show(listen: false)
            Task { await Checks.livePointer(log: CommandLine.arguments[i + 1]) { self.overlayInk(at: $0) }; NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-draw"), CommandLine.arguments.count > i + 1 {
            m.voice.muted = true
            show(listen: false)
            Task { await Checks.liveDraw(to: CommandLine.arguments[i + 1]); NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-mic"), CommandLine.arguments.count > i + 1 {
            Task { await Checks.liveMic(log: CommandLine.arguments[i + 1], recording: CommandLine.arguments.count > i + 2 ? CommandLine.arguments[i + 2] : nil); NSApp.terminate(nil) }
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--live-voice"), CommandLine.arguments.count > i + 1 {
            show(listen: false)
            Task { await Checks.liveVoice(log: CommandLine.arguments[i + 1]); NSApp.terminate(nil) }
            return
        }
        m.checkSignIn()
        Task { await m.voice.kokoro.load() }
        if !Screen.hasPermission || !Hands.hasPermission { openSettings() } else { show() }
    }
    func applicationWillTerminate(_ n: Notification) { m.brain.stop() }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { show(); return false }

    private func makeMenu() {      // gives text fields copy, paste and undo
        let main = NSMenu(), app = NSMenuItem(), edit = NSMenuItem(), e = NSMenu(title: "Edit"), a = NSMenu()
        a.addItem(withTitle: "Settings…", action: #selector(openSettings), keyEquivalent: ",").target = self
        a.addItem(withTitle: "Quit Updraft", action: #selector(quit), keyEquivalent: "q").target = self
        e.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        e.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        e.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        e.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        e.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        app.submenu = a; edit.submenu = e; main.addItem(app); main.addItem(edit); NSApp.mainMenu = main
    }

    private func makeBar() {
        bar = BarPanel(contentRect: NSRect(x: 0, y: 0, width: 520, height: 60), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        bar.level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 2)
        bar.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        bar.isOpaque = false; bar.backgroundColor = .clear; bar.hasShadow = false
        bar.isMovableByWindowBackground = false; bar.hidesOnDeactivate = false; bar.isReleasedWhenClosed = false
        let view = NSHostingView(rootView: BarView(m: m, openSettings: { [weak self] in self?.openSettings() }, close: { [weak self] in self?.hide() },
                                                   onSize: { [weak self] s in DispatchQueue.main.async { self?.fit(s) } }))
        view.sizingOptions = []
        bar.contentView = view
        m.setPassThrough = { [weak self] on in self?.bar.ignoresMouseEvents = on; self?.settings?.ignoresMouseEvents = on }
        m.displayChanged = { [weak self] in self?.place(overlayOn: $0) }
    }

    private func fit(_ s: CGSize) {
        guard s.height > 1, abs(bar.frame.height - s.height) > 0.5 || abs(bar.frame.width - s.width) > 0.5 else { return }
        var f = NSRect(x: bar.frame.midX - s.width / 2, y: bar.frame.maxY - s.height, width: s.width, height: s.height)
        if let v = bar.screen?.visibleFrame { f.origin.y = max(v.minY + 8, min(f.origin.y, v.maxY - f.height + 6)) }
        bar.setFrame(f, display: true)
    }

    private func makeOverlay() {
        overlay = NSWindow(contentRect: NSScreen.main?.frame ?? .zero, styleMask: .borderless, backing: .buffered, defer: false)
        overlay.level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1)
        overlay.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        overlay.isOpaque = false; overlay.backgroundColor = .clear; overlay.hasShadow = false
        overlay.ignoresMouseEvents = true; overlay.isReleasedWhenClosed = false
        let v = NSHostingView(rootView: OverlayView(m: m)); v.sizingOptions = []; v.safeAreaRegions = []
        overlay.contentView = v
    }
    /// Self-test: share of the overlay that has anything drawn on it near a point, and whether it is on screen.
    func overlayInk(at p: CGPoint) -> (ink: Int, visible: Bool, frame: NSRect) {
        guard let v = overlay.contentView, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return (0, false, .zero) }
        v.cacheDisplay(in: v.bounds, to: rep)
        let k = CGFloat(rep.pixelsWide) / v.bounds.width
        var n = 0
        for y in stride(from: 0, to: 30, by: 2) { for x in stride(from: 0, to: 30, by: 2) {
            if let c = rep.colorAt(x: Int((p.x + CGFloat(x)) * k), y: Int((p.y + CGFloat(y)) * k)), c.alphaComponent > 0.3 { n += 1 }
        } }
        return (n, overlay.isVisible && overlay.occlusionState.contains(.visible), overlay.frame)
    }
    private func place(overlayOn cg: CGRect) {      // flips from top-left to bottom-left origin
        let h = NSScreen.screens.first?.frame.height ?? cg.height
        overlay.setFrame(NSRect(x: cg.minX, y: h - cg.maxY, width: cg.width, height: cg.height), display: true)
    }

    func show(listen: Bool = true) {
        if !bar.isVisible {
            bar.setFrameOrigin(BarPlace.origin(for: bar.frame.size))
        }
        overlay.orderFrontRegardless(); bar.orderFrontRegardless()
        if listen, Screen.hasPermission, Hands.hasPermission { m.startListening() }
    }
    func hide() { m.endSession(); bar.orderOut(nil); overlay.orderOut(nil) }
    @objc func toggle() { bar.isVisible ? hide() : show() }
    @objc func quit() { NSApp.terminate(nil) }
    @objc func openSettings() {
        if settings == nil {
            let w = NSWindow(contentRect: .zero, styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
            w.title = "Updraft Settings"; w.isReleasedWhenClosed = false
            w.contentViewController = NSHostingController(rootView: SettingsView(m: m, hotkeyChanged: { [weak self] in self?.registerHotkey() }))
            w.center(); settings = w
        }
        NSApp.activate(); settings?.makeKeyAndOrderFront(nil)
    }

    private func installHotkeyHandler() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            DispatchQueue.main.async { (NSApp.delegate as? AppDelegate)?.toggle() }
            return noErr
        }, 1, &spec, nil, nil)
    }
    private func registerHotkey() {
        if let hotkeyRef { UnregisterEventHotKey(hotkeyRef) }
        hotkeyRef = nil
        let mods = [controlKey, optionKey, controlKey | optionKey][min(2, max(0, UserDefaults.standard.integer(forKey: "hotkey")))]
        RegisterEventHotKey(UInt32(kVK_Space), UInt32(mods), EventHotKeyID(signature: 0x55504452, id: 1), GetApplicationEventTarget(), 0, &hotkeyRef)
    }
}

let args = CommandLine.arguments
MainActor.assumeIsolated {
    let app = NSApplication.shared
    if args.count > 2, args[1] == "--render" { Checks.render(to: args[2]); exit(0) }
    if args.count > 4, args[1] == "--speak" { Task { await Checks.speak(voice: args[2], to: args[3], text: args[4]) }; app.run() }
    if args.count > 2, args[1] == "--artwork" { Artwork.make(in: args[2]); exit(0) }
    if args.contains("--check") { Checks.run(); app.run() }
    let d = AppDelegate()
    app.delegate = d
    app.setActivationPolicy(.accessory)
    withExtendedLifetime(d) { app.run() }
}
