import AppKit
import SwiftUI
import AVFoundation
import CoreAudio

/// Developer checks: `Updraft --check` and `Updraft --render <folder>`.
@MainActor
enum Checks {
    static func render(to folder: String) {
        func save(_ v: some View, _ name: String, dark: Bool = false, scale: CGFloat = 2) {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            let r = ImageRenderer(content: v.environment(\.colorScheme, dark ? .dark : .light)); r.scale = scale
            guard let t = r.nsImage?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) else { return }
            try? png.write(to: URL(fileURLWithPath: folder).appendingPathComponent(name))
        }
        // The icon, in the look of the film: the clay arch on a sheet of peach paper, with warm air rising behind it.
        let tile = RoundedRectangle(cornerRadius: 185, style: .continuous)
        let icon = ZStack {
            tile.fill(Color(red: 0.941, green: 0.710, blue: 0.561))
                .overlay(Canvas { g, size in
                    for i in 0..<6 {
                        var p = Path(); let x = size.width * (0.08 + 0.17 * Double(i))
                        for k in 0...40 { let u = Double(k) / 40, q = CGPoint(x: x + 46 * sin(u * 5 + Double(i) * 0.7) + 90 * u, y: size.height * (1.05 - 1.1 * u)); k == 0 ? p.move(to: q) : p.addLine(to: q) }
                        g.stroke(p, with: .color(.white.opacity(0.2)), style: StrokeStyle(lineWidth: 18 + 12 * sin(Double(i) * 2.1), lineCap: .round))
                    }
                }).clipShape(tile).frame(width: 824, height: 824)
            Hearth().scaleEffect(8.4).shadow(color: Color(red: 0.36, green: 0.14, blue: 0.06).opacity(0.3), radius: 26, y: 16)
        }.frame(width: 1024, height: 1024)
        save(icon, "icon.png", scale: 1)
        save(VStack(spacing: 0) {
            ForEach([Color(white: 0.96), Color(white: 0.16)], id: \.self) { back in
                HStack(spacing: 70) {
                    ForEach(PointerStyle.allCases) { st in
                        HStack(alignment: .bottom, spacing: 26) {
                            Pointer(style: st).frame(width: 30, height: 30).scaleEffect(3.4).frame(width: 104, height: 104)
                            VStack { Pointer(style: st); Text(st.title).font(.system(size: 13, weight: .medium)).foregroundStyle(back == Color(white: 0.16) ? .white : .black) }
                        }
                    }
                }.padding(.horizontal, 40).padding(.vertical, 26).background(back)
            }
        }, "pointers.png")
        let m = AppModel.shared
        for dark in [false, true] {
            let s = dark ? "-dark" : ""
            let desk = LinearGradient(colors: [.gray, .gray.opacity(0.6)], startPoint: .top, endPoint: .bottom)
            m.review = nil; m.reply = "Not shown"; m.level = 0.3; m.working = false
            m.listening = true
            save(HStack(spacing: 40) { Hearth(active: true, level: 0.3); Hearth(off: true); Pointer() }.padding(30).background(desk), "bar\(s).png", dark: dark)
            func shape(_ k: String, _ x: Double, _ y: Double, _ w: Double, _ h: Double, _ t: String = "", _ c: String = "clay") -> Drawn {
                Drawn(shape: Shape2(kind: k, a: CGPoint(x: x, y: y), b: CGPoint(x: w, y: h), text: t, color: c, inside: k == "box" || k == "circle"), settled: true)
            }
            save(ZStack(alignment: .topLeading) {
                Color.gray
                shape("board", 20, 20, 660, 300, "Launch plan"); shape("box", 60, 110, 150, 70, "Build"); shape("arrow", 225, 145, 290, 145)
                shape("box", 305, 110, 150, 70, "Test", "ink"); shape("arrow", 470, 145, 535, 145); shape("circle", 600, 145, 100, 80, "Ship", "green")
                shape("highlight", 60, 270, 180, 24)
            }.frame(width: 700, height: 340), "board\(s).png", dark: dark)
            let drawn = ZStack(alignment: .topLeading) {
                Color.gray
                Drawn(shape: Shape2(kind: "circle", a: CGPoint(x: 130, y: 90), b: CGPoint(x: 110, y: 60), text: "Click here first"), settled: true)
                Pointer().scaleEffect(3, anchor: .topLeading).offset(x: 250, y: 60)
                Pointer().offset(x: 420, y: 230)
                Drawn(shape: Shape2(kind: "arrow", a: CGPoint(x: 330, y: 210), b: CGPoint(x: 500, y: 90), text: "Then this"), settled: true)
            }.frame(width: 600, height: 300)
            save(drawn, "drawn\(s).png", dark: dark)
        }
    }

    static func run() {
        func say(_ ok: Bool, _ s: String) { print((ok ? "PASS " : "FAIL ") + s) }
        let R = AppModel.risk
        say(R("none", "click", "", "Send", "x") == "send", "Send button is reviewed")
        say(R("none", "click", "", "Place your order", "x") == "purchase", "order button is reviewed")
        say(R("none", "click", "", "Sender details", "x") == "none", "ordinary control is not reviewed")
        say(R("none", "key", "return", "", "com.apple.Terminal") == "command", "Return in Terminal is reviewed")
        say(R("none", "type", "hi\n", "", "com.apple.MobileSMS") == "send", "typed newline in Messages is reviewed")
        say(R("delete", "click", "", "OK", "x") == "delete", "declared risk is kept")
        say(Hands.parse("cmd+shift+s").map { $0.0 == 1 && $0.1 == [.maskCommand, .maskShift] } == true, "shortcut parsing")
        say(Hands.parse("cmd+nope") == nil, "unknown shortcut is refused")
        let names = ["Font Book", "TextEdit", "Notes", "Home"]
        say(AppModel.appsToOpen(in: "Okay, open text edit and", among: names) == ["TextEdit"], "app named mid-sentence opens")
        say(AppModel.appsToOpen(in: "open home page", among: names).isEmpty && AppModel.appsToOpen(in: "don't open notes", among: names).isEmpty, "lookalike and negated requests don't")
        let st = ActStream()
        for c in #"{"steps":[{"do":"type","text":"a } \" {"},{"do":"key"#  { st.feed(String(c)) }
        say(st.steps.count == 1 && st.steps[0]["text"] as? String == "a } \" {", "first step is ready before the call is complete")
        let b = Brain()
        b.handleTool = { n, _ in print("TOOL \(n)"); return .text("The secret word is marigold.") }
        b.onDelta = { print("TEXT \($0)") }
        b.onTurnEnd = { e in print("TURN END \(e ?? "ok")"); exit(0) }
        b.onExit = { print("EXIT \($0)"); exit(1) }
        do {
            try b.start(model: "haiku", systemPrompt: Prompt.build(custom: ""))
            b.send(text: "Connection test. Call the find tool once with an empty query, then say the secret word it returns.", jpeg: nil)
        } catch { print("FAIL \(error.localizedDescription)"); exit(1) }
    }

    /// Fixed, harmless end-to-end run in a new TextEdit document: `open Updraft.app --args --live-test <log>`.
    static func live(log: String) async {
        let m = AppModel.shared, t0 = Date()
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        func out(_ s: String) { h?.write(Data(String(format: "%6.2f  %@\n", Date().timeIntervalSince(t0), s).utf8)) }
        func until(_ limit: Double, _ done: () -> Bool) async -> Bool {
            let start = Date()
            while !done() { if Date().timeIntervalSince(start) > limit { return false }; try? await Task.sleep(for: .milliseconds(50)) }
            return true
        }
        m.trace = { out($0) }
        out("screen permission \(Screen.hasPermission), control permission \(Hands.hasPermission)")
        guard Screen.hasPermission, Hands.hasPermission else { out("END permissions missing"); return }
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        out("screen picture \(m.screen.jpeg()?.count ?? 0) bytes")

        var drew = false
        m.submit("Open TextEdit, make a new blank document, and type exactly: Updraft live test. Then circle that text on my screen.", spoken: false)
        let done = await until(90) { drew = drew || !m.shapes.isEmpty; return !m.working }
        out("\(done && drew && m.problem == nil ? "PASS" : "FAIL") open, type and draw; reply: \(m.reply); problem: \(m.problem ?? "none")")
        guard m.problem == nil else { out("END"); return }

        // Can Claude really see? It must read random codes from the picture alone.
        var seen = 0
        for _ in 1...4 {
            let code = "\(["amber", "cobalt", "willow", "saffron"].randomElement()!) \(Int.random(in: 1000...9999))"
            _ = await m.tool("act", ["steps": [["do": "key", "text": "cmd+n", "risk": "none"], ["do": "type", "text": code, "risk": "none"]]])
            m.submit("Without using any tools, reply with only the text in the front TextEdit document.", spoken: false)
            _ = await until(30) { !m.working }
            let ok = m.reply.lowercased().contains(code); seen += ok ? 1 : 0
            out("typed “\(code)”, Claude read “\(m.reply)”")
        }
        out("\(seen == 4 ? "PASS" : "FAIL") read \(seen) of 4 codes from the screen")

        async let declined = m.tool("act", ["steps": [["do": "wait", "seconds": 0, "risk": "send", "summary": "Test only. This is declined automatically."]]])
        let asked = await until(5) { m.review != nil }
        try? await Task.sleep(for: .seconds(1))
        m.answerReview(false)
        let text = await declined.content.first?["text"] as? String ?? ""
        out("\(asked && text.contains("declined") ? "PASS" : "FAIL") approval card appears and declining blocks the step")

        m.submit("In that same TextEdit document, type the numbers one to three hundred as words, separated by spaces.", spoken: false)
        let began = await until(60) { m.controlling }
        try? await Task.sleep(for: .milliseconds(700))
        m.stop()
        let quick = await until(1) { !m.controlling && !m.working }
        out("\(began && quick ? "PASS" : "FAIL") stop while typing")
        try? await Task.sleep(for: .seconds(4))
        m.submit("Reply with only the word ready.", spoken: false)
        let back = await until(40) { !m.working }
        out("\(back && m.reply.lowercased().contains("ready") ? "PASS" : "FAIL") answers again after stop: \(m.reply) \(m.problem ?? "")")
        out("END")
    }

    /// Simulated talking: `open Updraft.app --args --live-voice <log>`. Speaks nothing and needs no microphone.
    static func liveVoice(log: String) async {
        let m = AppModel.shared
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        var t0 = Date()
        func out(_ s: String) { h?.write(Data(String(format: "%6.2f  %@\n", Date().timeIntervalSince(t0), s).utf8)) }
        guard Screen.hasPermission, Hands.hasPermission else { out("END permissions missing"); return }
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        try? await Task.sleep(for: .seconds(3))
        m.voice.muted = true; m.listening = true
        var firstAct: Double?, spoke: Double?
        m.trace = { s in
            out(s)
            if firstAct == nil, s.hasPrefix("step") || s.hasPrefix("opened") { firstAct = Date().timeIntervalSince(t0) }
        }
        m.voice.onSay = { out("SPEAKS: \($0)"); spoke = Date().timeIntervalSince(t0) }
        m.voice.simulate()
        for line in ["Open TextEdit and make a new document | and then type hello from Updraft in it", "Now make a new line | and type I can work while you talk"] {
            firstAct = nil; spoke = nil; t0 = Date()
            var said = ""
            for w in line.split(separator: " ") {
                if w == "|" { try? await Task.sleep(for: .milliseconds(900)); continue }      // a pause for thought
                said += (said.isEmpty ? "" : " ") + w
                m.voice.simulateHearing(said)
                try? await Task.sleep(for: .milliseconds(330))
            }
            let end = Date().timeIntervalSince(t0)
            out("--- user stopped talking")
            let start = Date()
            while spoke == nil, m.problem == nil, Date().timeIntervalSince(start) < 30 { try? await Task.sleep(for: .milliseconds(50)) }
            out("\(firstAct.map { $0 < end } == true ? "PASS" : "FAIL") acted while the user was talking (first action \(String(format: "%.2f", firstAct ?? -1)), talking ended \(String(format: "%.2f", end)))")
            out("\(spoke.map { $0 > end + 0.5 } == true ? "PASS" : "FAIL") spoke only after the user finished \(m.problem ?? "")")
            try? await Task.sleep(for: .seconds(2))
        }
        // Same silence, different meaning: a half-finished thought should get more time than a question.
        var waits: [Double] = []
        for line in ["I was thinking that maybe tomorrow we", "What is two plus two"] {
            spoke = nil; t0 = Date()
            var said = "", finished: Double?
            m.trace = { s in out(s); if s.hasPrefix("heard (finished)") { finished = Date().timeIntervalSince(t0) } }
            for w in line.split(separator: " ") { said += (said.isEmpty ? "" : " ") + w; m.voice.simulateHearing(said); try? await Task.sleep(for: .milliseconds(330)) }
            let end = Date().timeIntervalSince(t0)
            while finished == nil, Date().timeIntervalSince(t0) < end + 8 { try? await Task.sleep(for: .milliseconds(30)) }
            waits.append((finished ?? 99) - end + 0.33)
            while m.working, Date().timeIntervalSince(t0) < 25 { try? await Task.sleep(for: .milliseconds(50)) }
            try? await Task.sleep(for: .seconds(1))
        }
        out("\(waits[0] > waits[1] + 0.8 ? "PASS" : "FAIL") waits longer for an unfinished thought (\(String(format: "%.1f s, against %.1f s for a question", waits[0], waits[1])))")
        m.voice.stop()
        out("END")
    }

    /// Hearing, voice and pointer: `open Updraft.app --args --live-mic <log> <recording>`. Logs levels and
    /// counts from the microphone, never audio or words.
    static func liveMic(log: String, recording: String?) async {
        let m = AppModel.shared
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        func out(_ s: String) { h?.write(Data((s + "\n").utf8)) }
        out("microphone \(AVCaptureDevice.default(for: .audio)?.localizedName ?? "none"), permission \(AVCaptureDevice.authorizationStatus(for: .audio).rawValue == 3)")
        do {
            let v = Voice(); var failure = ""
            v.onFailure = { failure = $0 }
            do { try await v.start() } catch { failure = error.localizedDescription }
            try? await Task.sleep(for: .seconds(4))
            out("\(v.buffers > 10 && failure.isEmpty ? "PASS" : "FAIL") microphone delivers sound: \(v.buffers) buffers, peak \(v.peak), \(v.setup) \(failure)")
            v.stop()
        }
        if let recording {
            let v = Voice(); v.source = URL(fileURLWithPath: recording)
            var words = "", first: Double?; let t = Date()
            v.onProgress = { _ in if first == nil { first = Date().timeIntervalSince(t) } }
            v.onFinished = { words += $0 + " | " }
            do { try await v.start() } catch { out("recording: \(error.localizedDescription)") }
            while words.isEmpty, Date().timeIntervalSince(t) < 15 { try? await Task.sleep(for: .milliseconds(50)) }
            v.stop()
            out("\(words.lowercased().contains("notes") ? "PASS" : "FAIL") understands speech: \(words) first words after \(String(format: "%.1f", first ?? -1)) s")
        }
        let t = Date()
        await m.voice.kokoro.load()
        out("Kokoro \(m.voice.kokoro.state), loaded in \(String(format: "%.1f", Date().timeIntervalSince(t))) s")
        for (id, _) in Kokoro.voices {
            let t = Date()
            let n = (try? await m.voice.kokoro.samples("I opened your notes and started a new one.", voice: id))?.count ?? 0
            out("\(n > 24_000 ? "PASS" : "FAIL") \(id): \(String(format: "%.1f s of speech made in %.2f s", Double(n) / 24_000, Date().timeIntervalSince(t)))")
        }
        guard Screen.hasPermission, Hands.hasPermission else { out("END"); return }
        // The pointer works in a new TextEdit window while the real cursor is watched.
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        let home = CGEvent(source: nil)?.location ?? .zero
        let watch = Task.detached { () -> (Int, Int) in
            var away = 0, all = 0
            while !Task.isCancelled {
                let p = CGEvent(source: nil)?.location ?? .zero
                all += 1; if hypot(p.x - home.x, p.y - home.y) > 3 { away += 1 }
                usleep(2000)
            }
            return (away, all)
        }
        _ = await m.tool("act", ["steps": [["do": "open_app", "text": "TextEdit", "risk": "none"], ["do": "key", "text": "cmd+n", "risk": "none"], ["do": "type", "text": "alpha beta", "risk": "none"]]])
        guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.bundleIdentifier == "com.apple.TextEdit" }),
              let area = Hands.find("textarea", in: m.screen.displayFrame, pid: app.processIdentifier).first else { out("FAIL no TextEdit window"); out("END"); return }
        let p = m.screen.toImage(CGPoint(x: area.frame.minX + 7, y: area.frame.minY + 8))
        _ = await m.tool("act", ["steps": [["do": "click", "x": p.x, "y": p.y, "risk": "none"], ["do": "type", "text": "START ", "risk": "none"]]])
        let text = Hands.find("textarea", in: m.screen.displayFrame, pid: app.processIdentifier).first?.name ?? ""
        watch.cancel()
        let (away, all) = await watch.value
        out("\(text.hasPrefix("START") ? "PASS" : "FAIL") clicked before the first letter and typed there: “\(text)”")
        out("\(m.hands.borrowed == 0 ? "PASS" : "FAIL") that click never touched your cursor (it moved in \(away) of \(all) samples, which can only be you)")
        // This one needs a real mouse, so compare just before and just after.
        let before = CGEvent(source: nil)?.location ?? .zero, t2 = Date()
        await m.hands.click(m.screen.toGlobal(p.x, p.y)!, count: 2)
        let after = CGEvent(source: nil)?.location ?? .zero
        out(String(format: "double click borrowed the cursor %d time, took %.2f s in all, put back %.0f points from where it was", m.hands.borrowed, Date().timeIntervalSince(t2), hypot(after.x - before.x, after.y - before.y)))
        out("END")
    }

    /// A real microphone and speaker, or a virtual cable: says known commands, some right after Updraft has
    /// spoken. Logs only how many of those known words came through.
    static func liveHearing(log: String, micName: String, speakerName: String) async {
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        let t0 = Date()
        func out(_ s: String) { h?.write(Data((String(format: "%5.1f  ", Date().timeIntervalSince(t0)) + s + "\n").utf8)) }
        DispatchQueue.global().asyncAfter(deadline: .now() + 60) { h?.write(Data("CUT OFF at 60 s\nEND\n".utf8)); exit(0) }
        out("loading Kokoro")
        func speaker(_ s: String) async {
            await withCheckedContinuation { c in
                DispatchQueue.global().async {
                    let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/say"); p.arguments = ["-a", speakerName, "-v", "Samantha", s]
                    try? p.run(); p.waitUntilExit(); c.resume()
                }
            }
        }
        let k = Kokoro(); await k.load(); out("Kokoro \(k.state)")
        let lines = ["Open Notes and start a new note called groceries", "Show me how to change my wallpaper"]
        for mic in Microphone.all where mic.localizedName == micName {
            let v = Voice(); v.microphone = mic.uniqueID; v.muted = true
            out("opening \(mic.localizedName)"); v.note = { out("   " + $0) }
            var got: [String] = [], at: Date?, failure = ""
            v.onFinished = { got.append($0); at = Date() }
            v.onFailure = { failure = $0 }
            do { try await v.start() } catch { out("\(mic.localizedName): \(error.localizedDescription)"); continue }
            v.peak = 0
            try? await Task.sleep(for: .seconds(1.5))
            out(String(format: "   room alone: peak %.3f, %d buffers, %d results", v.peak, v.buffers, v.results))
            for replying in [false, true] {
                for l in lines {
                    got = []; at = nil; v.peak = 0
                    let r = v.results
                    if replying { k.speak("Done, your notes are open.", voice: "af_heart") {}; try? await Task.sleep(for: .seconds(2.2)) }
                    await speaker(l)
                    let end = Date()
                    while at == nil || Date().timeIntervalSince(at!) < 1, Date().timeIntervalSince(end) < 6 { try? await Task.sleep(for: .milliseconds(50)) }
                    var heard = Voice.words(got.joined(separator: " ")), hit = 0
                    let want = Voice.words(l)
                    for w in want { if let i = heard.firstIndex(of: w) { heard.remove(at: i); hit += 1 } }
                    out(String(format: "%@%@: %d of %d words, %d extra, in %d piece(s), %.1f s after the end, peak %.3f, results %d %@", mic.localizedName, replying ? " after a reply" : "", hit, want.count, heard.count, got.count, at.map { $0.timeIntervalSince(end) } ?? -1, v.peak, v.results - r, failure))
                }
            }
            out("  \(v.setup), buffers \(v.buffers), echo-dropped \(v.dropped)")
            v.stop(); try? await Task.sleep(for: .seconds(1))
        }
        out("END")
    }

    /// Asks for drawings and saves only the drawing, not the screen: `--live-draw <folder>`.
    static func liveDraw(to folder: String) async {
        let m = AppModel.shared
        FileManager.default.createFile(atPath: folder + "/draw.txt", contents: nil)
        let h = FileHandle(forWritingAtPath: folder + "/draw.txt")
        func out(_ s: String) { h?.write(Data((s + "\n").utf8)) }
        DispatchQueue.global().asyncAfter(deadline: .now() + 50) { out("END cut off"); exit(0) }
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        m.trace = { if $0.hasPrefix("tool") { out("   " + $0) } }
        for (i, ask) in ["What is twelve times three?", "Map out the water cycle for me on screen.", "Circle the Apple menu and tell me what it's for."].enumerated() {
            m.shapes = []; let t = Date()
            m.submit(ask, spoken: true)
            while m.working { try? await Task.sleep(for: .milliseconds(50)) }
            out(String(format: "%@ %.1f s, %d shapes, card %@: ", ask, Date().timeIntervalSince(t), m.shapes.count, m.card == nil ? "no" : "yes") + m.reply)
            let shapes = m.shapes, f = m.screen.displayFrame
            let r = ImageRenderer(content: ZStack(alignment: .topLeading) { Color.gray; ForEach(shapes) { Drawn(shape: $0, settled: true) } }.frame(width: f.width, height: f.height))
            if let d = r.nsImage?.tiffRepresentation, let png = NSBitmapImageRep(data: d)?.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: folder + "/draw\(i).png")) }
        }
        out("END")
    }

    /// The newer features, end to end, in TextEdit and Calculator: `--live-more <log>`. About a minute.
    static func liveMore(log: String) async {
        let m = AppModel.shared, t0 = Date()
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        func out(_ s: String) { h?.write(Data((String(format: "%5.1f  ", Date().timeIntervalSince(t0)) + s + "\n").utf8)) }
        let saved = Store.routines
        DispatchQueue.global().asyncAfter(deadline: .now() + 110) { Store.routines = saved; h?.write(Data("END cut off\n".utf8)); exit(0) }
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        m.trace = { if $0.hasPrefix("tool") || $0.hasPrefix("step") || $0.hasPrefix("checking") { out("   " + $0) } }
        func ask(_ s: String) async { m.submit(s, spoken: true); while m.working { try? await Task.sleep(for: .milliseconds(50)) } }
        func window(_ id: String) -> CGRect? {
            guard let pid = NSWorkspace.shared.runningApplications.first(where: { $0.bundleIdentifier == id })?.processIdentifier else { return nil }
            return (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]])?.first { $0[kCGWindowOwnerPID as String] as? pid_t == pid && $0[kCGWindowLayer as String] as? Int == 0 }
                .flatMap { $0[kCGWindowBounds as String] as? NSDictionary }.flatMap { CGRect(dictionaryRepresentation: $0 as CFDictionary) }
        }
        // A page far longer than the window, with the answer only at the bottom.
        let code = Int.random(in: 1000...9999)
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("updraft-test.txt")
        try? ((1...300).map { "Line \($0) is filler." }.joined(separator: "\n") + "\nThe locker code is \(code).").write(to: file, atomically: true, encoding: .utf8)
        _ = try? await NSWorkspace.shared.open([file], withApplicationAt: URL(fileURLWithPath: "/System/Applications/TextEdit.app"), configuration: .init())
        try? await Task.sleep(for: .seconds(1.2))
        await ask("What is the locker code at the very end of this document?")
        out("\(m.reply.contains("\(code)") || m.reply.replacingOccurrences(of: " ", with: "").contains("\(code)") ? "PASS" : "FAIL") reads text scrolled out of view: \(m.reply)")

        await ask("Put this TextEdit window on the left half of the screen.")
        let f = window("com.apple.TextEdit") ?? .zero, half = m.screen.displayFrame.width / 2
        out("\(abs(f.width - half) < 60 && f.minX - m.screen.displayFrame.minX < 60 ? "PASS" : "FAIL") arranges windows: \(Int(f.width)) wide of \(Int(half)) wanted")

        await ask("Save a routine called updraft test: open Calculator.")
        let has = Store.routines.contains { $0.name.lowercased().contains("updraft test") }
        await ask("Run my updraft test routine.")
        out("\(has && m.deeds.contains { $0.text.contains("Calculator") } ? "PASS" : "FAIL") saves and runs a routine")
        Store.routines = saved

        let blocked = await m.tool("act", ["steps": [["do": "open_app", "text": "Passwords", "risk": "none"]]])
        out("\((blocked.content.first?["text"] as? String ?? "").contains("off limits") ? "PASS" : "FAIL") password manager is refused")

        await ask("Watch TextEdit for me and tell me when the word finished appears at the top of the document.")
        out("watching \(m.watching.count)")
        try? await Task.sleep(for: .seconds(1))
        _ = await m.tool("act", ["steps": [["do": "open_app", "text": "TextEdit", "risk": "none"], ["do": "key", "text": "cmd+up", "risk": "none"], ["do": "type", "text": "FINISHED  ", "risk": "none"]]])
        let start = Date()
        while !m.watching.isEmpty, Date().timeIntervalSince(start) < 30 { try? await Task.sleep(for: .milliseconds(100)) }
        out("\(m.watching.isEmpty ? "PASS" : "FAIL") notices by itself after \(Int(Date().timeIntervalSince(start))) s: \(m.reply)")
        out("\(m.deeds.count) things recorded in What it did")
        out("END")
    }

    /// Is the pointer really on screen during a task without clicks? `--live-pointer <log>`, about 20 seconds.
    static func livePointer(log: String, ink: @escaping (CGPoint) -> (ink: Int, visible: Bool, frame: NSRect)) async {
        let m = AppModel.shared, t0 = Date()
        FileManager.default.createFile(atPath: log, contents: nil)
        let h = FileHandle(forWritingAtPath: log)
        func out(_ s: String) { h?.write(Data((String(format: "%5.1f  ", Date().timeIntervalSince(t0)) + s + "\n").utf8)) }
        DispatchQueue.global().asyncAfter(deadline: .now() + 40) { h?.write(Data("END cut off\n".utf8)); exit(0) }
        do { try await m.prepare() } catch { out("END \(error.localizedDescription)"); return }
        m.trace = { if $0.hasPrefix("step") { out("   " + $0) } }
        m.submit("Open TextEdit, make a new document, type pointer check, then click the word pointer.", spoken: true)
        var total = 0, shown = 0, drawn = 0
        while m.working {
            try? await Task.sleep(for: .milliseconds(250))
            guard m.controlling || m.pointer != nil else { continue }
            total += 1
            guard let p = m.pointer else { continue }
            shown += 1
            let r = ink(p)
            if r.ink > 10 && r.visible { drawn += 1 }
            if total % 3 == 1 { out("pointer at \(Int(p.x)),\(Int(p.y)); drawn \(r.ink); window visible \(r.visible) \(r.frame)") }
        }
        out("\(drawn > 0 && drawn >= shown - 1 ? "PASS" : "FAIL") pointer set in \(shown) of \(total) samples while working, drawn in \(drawn)")
        out("END")
    }

    /// Saves a spoken line: `Updraft --speak <voice> <file.wav> "text"`.
    static func speak(voice: String, to path: String, text: String) async {
        let k = Kokoro(); await k.load()
        guard let x = try? await k.samples(text, voice: voice), let f = AVAudioFormat(standardFormatWithSampleRate: 24_000, channels: 1),
              let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: AVAudioFrameCount(x.count)) else { print("failed \(k.state)"); exit(1) }
        b.frameLength = AVAudioFrameCount(x.count)
        x.withUnsafeBufferPointer { b.floatChannelData![0].update(from: $0.baseAddress!, count: x.count) }
        do { try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: f.settings).write(from: b) } catch { print(error); exit(1) }
        print(String(format: "%.2f s", Double(x.count) / 24_000)); exit(0)
    }
}
