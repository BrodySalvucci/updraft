// Turns every string in strings.json into glyph outlines, plus the app's own arch shape.
import AppKit
import SwiftUI
struct S: Decodable { let id, t, f: String; let w, s, k: Double }
let args = CommandLine.arguments
let list = try JSONDecoder().decode([S].self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
func r(_ v: CGFloat) -> Double { (Double(v) * 100).rounded() / 100 }
func flat(_ path: CGPath, _ step: CGFloat, _ flip: CGFloat) -> [[Double]] {
    var out: [[Double]] = [], cur: [Double] = [], p = CGPoint.zero, start = CGPoint.zero
    func add(_ q: CGPoint) { cur += [r(q.x), r(flip * q.y)] }
    func close() { if cur.count > 4 { out.append(cur) }; cur = [] }
    func line(_ q: CGPoint) { let n = max(1, Int((hypot(q.x - p.x, q.y - p.y) / step).rounded(.up))); for i in 1...n { let k = CGFloat(i) / CGFloat(n); add(CGPoint(x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k)) }; p = q }
    path.applyWithBlock { e in
        let a = e.pointee.points
        switch e.pointee.type {
        case .moveToPoint: close(); p = a[0]; start = p; add(p)
        case .addLineToPoint: line(a[0])
        case .addQuadCurveToPoint:
            let c = a[0], q = a[1], o = p; for i in 1...12 { let k = CGFloat(i) / 12, m = 1 - k; add(CGPoint(x: m*m*o.x + 2*m*k*c.x + k*k*q.x, y: m*m*o.y + 2*m*k*c.y + k*k*q.y)) }; p = q
        case .addCurveToPoint:
            let c = a[0], d = a[1], q = a[2], o = p; for i in 1...14 { let k = CGFloat(i) / 14, m = 1 - k
                add(CGPoint(x: m*m*m*o.x + 3*m*m*k*c.x + 3*m*k*k*d.x + k*k*k*q.x, y: m*m*m*o.y + 3*m*m*k*c.y + 3*m*k*k*d.y + k*k*k*q.y)) }; p = q
        case .closeSubpath: line(start); close()
        @unknown default: break
        }
    }
    close(); return out
}
var result: [String: Any] = [:]
for s in list {
    var font = NSFont.systemFont(ofSize: s.s, weight: NSFont.Weight(s.w))
    if s.f == "serif", let d = font.fontDescriptor.withDesign(.serif) { font = NSFont(descriptor: d, size: s.s)! }
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: s.t, attributes: [.font: font, .kern: s.k]))
    var glyphs: [[String: Any]] = []
    let chars = Array(s.t.utf16)
    for run in CTLineGetGlyphRuns(line) as! [CTRun] {
        let n = CTRunGetGlyphCount(run); var g = [CGGlyph](repeating: 0, count: n), pos = [CGPoint](repeating: .zero, count: n), idx = [CFIndex](repeating: 0, count: n)
        CTRunGetGlyphs(run, CFRange(), &g); CTRunGetPositions(run, CFRange(), &pos); CTRunGetStringIndices(run, CFRange(), &idx)
        let f = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont
        for i in 0..<n {
            guard let path = CTFontCreatePathForGlyph(f, g[i], nil), !path.isEmpty else { continue }
            let word = chars[0..<idx[i]].filter { $0 == 32 }.count
            var m = CGAffineTransform(translationX: pos[i].x, y: pos[i].y); let b = path.boundingBox
            glyphs.append(["w": word, "x": r(pos[i].x + b.midX), "p": flat(path.copy(using: &m)!, CGFloat(s.s) / 14, -1)])
        }
    }
    result[s.id] = ["width": r(CTLineGetTypographicBounds(line, nil, nil, nil)), "size": s.s, "g": glyphs]
}
let arch = UnevenRoundedRectangle(topLeadingRadius: 30, bottomLeadingRadius: 13, bottomTrailingRadius: 13, topTrailingRadius: 30, style: .continuous)
result["_arch"] = flat(arch.path(in: CGRect(x: 0, y: 0, width: 60, height: 66)).cgPath, 2, 1)
result["_archIn"] = flat(arch.inset(by: 4.5).path(in: CGRect(x: 0, y: 0, width: 60, height: 66)).cgPath, 2, 1)
try JSONSerialization.data(withJSONObject: result).write(to: URL(fileURLWithPath: args[2]))
for s in list { print(s.id, (result[s.id] as! [String: Any])["width"]!, terminator: "; ") }
