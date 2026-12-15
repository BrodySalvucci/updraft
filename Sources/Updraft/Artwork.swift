import AppKit
import SwiftUI
import ImageIO
import UniformTypeIdentifiers

/// Pictures for the README, drawn from the app's own shapes: `Updraft --artwork <folder>`.
@MainActor
enum Artwork {
    static func make(in folder: String) {
        let dir = URL(fileURLWithPath: folder)
        func image(_ v: some View, dark: Bool, scale: CGFloat) -> CGImage? {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            let r = ImageRenderer(content: v.environment(\.colorScheme, dark ? .dark : .light)); r.scale = scale
            return r.cgImage
        }
        for dark in [false, true] {
            let end = dark ? "-dark.png" : "-light.png"
            func png(_ v: some View, _ name: String) {
                guard let i = image(v, dark: dark, scale: 2), let d = NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:]) else { return }
                try? d.write(to: dir.appendingPathComponent(name + end))
            }
            png(Hero(), "hero"); png(SketchCard(), "sketch"); png(TwoHands(), "pointer"); png(AskFirst(), "approval")
        }
        if let i = image(Hero(social: true), dark: false, scale: 1), let d = NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:]) {
            try? d.write(to: dir.appendingPathComponent("social-preview.png"))
        }
        let frames = 84, fps = 14.0
        guard let out = CGImageDestinationCreateWithURL(dir.appendingPathComponent("demo.gif") as CFURL, UTType.gif.identifier as CFString, frames, nil) else { return }
        CGImageDestinationSetProperties(out, [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]] as CFDictionary)
        for f in 0..<frames {
            autoreleasepool {
                let t = Double(f) / fps
                guard let i = image(Demo(t: t), dark: false, scale: 1) else { return }
                let hold = f == frames - 1 ? 1.8 : 1 / fps
                CGImageDestinationAddImage(out, i, [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: hold]] as CFDictionary)
            }
        }
        CGImageDestinationFinalize(out)
    }

    /// Warm air: long strands that rise, lean and thin out.
    struct Air: View {
        var count = 26
        var body: some View {
            Canvas { g, s in
                for i in 0..<count {
                    let f = Double(i) / Double(count - 1), seed = sin(Double(i) * 12.9898) * 43758.5453, r = seed - seed.rounded(.down)
                    let x = s.width * (0.02 + 0.96 * f), tall = s.height * (0.35 + 0.65 * r), sway = 26 + 34 * r
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: s.height + 10))
                    p.addCurve(to: CGPoint(x: x + sway * 0.6, y: s.height - tall), control1: CGPoint(x: x - sway, y: s.height - tall * 0.36), control2: CGPoint(x: x + sway * 1.7, y: s.height - tall * 0.66))
                    g.stroke(p, with: .linearGradient(Gradient(colors: [Ink.clay.opacity(0.55), Ink.clay.opacity(0)]), startPoint: CGPoint(x: x, y: s.height), endPoint: CGPoint(x: x, y: s.height - tall)),
                             style: StrokeStyle(lineWidth: 2 + 5 * (1 - r), lineCap: .round))
                }
            }
        }
    }

    struct Hero: View {
        var social = false
        var body: some View {
            ZStack(alignment: .topLeading) {
                Ink.paper
                Air().frame(width: 700, height: social ? 600 : 520).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Updraft").font(.system(size: 112, weight: .medium, design: .serif)).foregroundStyle(Ink.text).tracking(-2)
                    Text("Say it. It’s already happening.").font(.system(size: 34, design: .serif)).foregroundStyle(Ink.text).padding(.top, 6)
                    Text("A voice-first assistant for your Mac that starts\nwork while you’re still talking. Powered by Claude.").font(.system(size: 20)).lineSpacing(5).foregroundStyle(Ink.soft).padding(.top, 22)
                }.padding(.leading, 84).frame(maxHeight: .infinity, alignment: .center)
                Hearth(active: true, level: 0.2).scaleEffect(3.5).frame(width: 220, height: 240).position(x: social ? 965 : 1080, y: social ? 320 : 290)
                Pointer().scaleEffect(2.5, anchor: .topLeading).position(x: social ? 1140 : 1268, y: social ? 480 : 440)
            }.frame(width: social ? 1280 : 1400, height: social ? 640 : 580).clipped()
        }
    }

    struct Window<C: View>: View {
        var title: String
        @ViewBuilder var content: C
        var body: some View {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 7) {
                    ForEach(0..<3, id: \.self) { _ in Circle().fill(Ink.line).frame(width: 11, height: 11) }
                    Text(title).font(.system(size: 13, weight: .medium)).foregroundStyle(Ink.soft).padding(.leading, 8)
                }.padding(14)
                Divider().overlay(Ink.line)
                content.padding(20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }.modifier(Paper(radius: 13))
        }
    }

    private static func shape(_ k: String, _ x: Double, _ y: Double, _ w: Double, _ h: Double, _ t: String = "", _ c: String = "clay") -> Drawn {
        Drawn(shape: Shape2(kind: k, a: CGPoint(x: x, y: y), b: CGPoint(x: w, y: h), text: t, color: c, inside: k == "box"), settled: true)
    }

    struct SketchCard: View {
        var body: some View {
            ZStack(alignment: .topLeading) {
                Ink.inset
                Artwork.shape("board", 50, 45, 800, 370, "How a seed becomes a tree")
                Artwork.shape("box", 95, 175, 180, 96, "Seed")
                Artwork.shape("arrow", 292, 222, 356, 222)
                Artwork.shape("box", 372, 175, 180, 96, "Seedling", "ink")
                Artwork.shape("arrow", 569, 222, 633, 222)
                Artwork.shape("box", 649, 175, 160, 96, "Tree", "green")
                Artwork.shape("highlight", 92, 330, 246, 32)
                Text("Water, light and patience").font(.system(size: 19, design: .serif)).foregroundStyle(Ink.text).offset(x: 100, y: 334)
            }.frame(width: 900, height: 460)
        }
    }

    struct TwoHands: View {
        var body: some View {
            ZStack(alignment: .topLeading) {
                Ink.inset
                Window(title: "You, writing") {
                    VStack(alignment: .leading, spacing: 13) { ForEach([290, 320, 250, 305, 180], id: \.self) { w in Capsule().fill(Ink.line).frame(width: CGFloat(w), height: 9) } }
                }.frame(width: 380, height: 300).offset(x: 50, y: 60)
                Window(title: "Updraft, tidying your list") {
                    VStack(alignment: .leading, spacing: 15) {
                        ForEach(["Book the dentist", "Return library books", "Water the fern"], id: \.self) { s in
                            HStack(spacing: 10) { Image(systemName: s == "Water the fern" ? "circle" : "checkmark.circle.fill").foregroundStyle(Ink.clay); Text(s).foregroundStyle(Ink.text) }.font(.system(size: 17))
                        }
                    }
                }.frame(width: 380, height: 300).offset(x: 470, y: 100)
                Pointer(style: .classic).grayscale(1).brightness(-0.35).scaleEffect(1.7, anchor: .topLeading).offset(x: 290, y: 235)
                Pointer().scaleEffect(1.9, anchor: .topLeading).offset(x: 502, y: 258)
            }.frame(width: 900, height: 460)
        }
    }

    struct AskFirst: View {
        var body: some View {
            ZStack {
                Ink.inset
                VStack(spacing: 16) {
                    Hearth(active: true).scaleEffect(1.3).frame(height: 92)
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Ready to send").font(.system(size: 25, weight: .medium, design: .serif))
                        Text("Send “Running ten minutes late” to Sam in Messages").font(.system(size: 18))
                        HStack(spacing: 10) {
                            Text("Messages").font(.system(size: 14)).foregroundStyle(Ink.soft)
                            Spacer()
                            Text("Don’t do it").padding(.horizontal, 18).frame(height: 38).background(Ink.inset, in: RoundedRectangle(cornerRadius: 10))
                            Text("Allow once").padding(.horizontal, 18).frame(height: 38).foregroundStyle(Ink.onClay).background(Ink.clay, in: RoundedRectangle(cornerRadius: 10))
                        }.font(.system(size: 16, weight: .medium))
                    }.foregroundStyle(Ink.text).padding(24).frame(width: 540).modifier(Paper(radius: 18))
                }
            }.frame(width: 900, height: 460)
        }
    }

    /// Six seconds: the sentence grows while the work it describes gets done.
    struct Demo: View {
        var t: Double
        private let words = "Open Notes and start a packing list with a charger, a raincoat and sunscreen".split(separator: " ").map(String.init)
        private func ease(_ from: Double, _ to: Double) -> Double { let k = min(1, max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k) }
        private func typed(_ s: String, _ from: Double, _ to: Double) -> String { String(s.prefix(Int(Double(s.count) * min(1, max(0, (t - from) / (to - from)))))) }
        var body: some View {
            let said = min(words.count, Int(t / 0.33) + 1), done = t > 5.1
            let open = ease(0.9, 1.3), a = ease(1.3, 2.0), b = ease(3.0, 3.4), c = ease(3.9, 4.2), d = ease(4.5, 4.8)
            let y = 300 - 98 * a + 38 * b + 34 * c + 34 * d
            ZStack(alignment: .topLeading) {
                Ink.inset
                Hearth(active: false, level: done ? 0 : 0.35 + 0.35 * sin(t * 9)).position(x: 480, y: 52)
                Window(title: "Notes") {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(typed("Packing list", 2.1, 2.9)).font(.system(size: 27, weight: .medium, design: .serif)).frame(height: 34)
                        Text(typed("• Charger", 3.4, 3.8)).frame(height: 22)
                        Text(typed("• Raincoat", 4.1, 4.5)).frame(height: 22)
                        Text(typed("• Sunscreen", 4.75, 5.1)).frame(height: 22)
                    }.font(.system(size: 19)).foregroundStyle(Ink.text)
                }.frame(width: 520, height: 270).scaleEffect(0.94 + 0.06 * open).opacity(open).offset(x: 220, y: 108)
                Pointer().scaleEffect(1.6, anchor: .topLeading).opacity(ease(0.8, 1.1)).offset(x: 660 - 240 * a - 50 * b, y: y)
                Text(done ? "Done. Your packing list is ready." : words.prefix(said).joined(separator: " ")).italic(!done)
                    .font(.system(size: 22, design: .serif)).foregroundStyle(done ? Ink.clay : Ink.text).frame(width: 900, height: 60).position(x: 480, y: 430)
                Text(done ? "Updraft" : "You").font(.system(size: 13, weight: .medium)).foregroundStyle(Ink.soft).position(x: 480, y: 464)
            }.frame(width: 960, height: 490)
        }
    }
}
