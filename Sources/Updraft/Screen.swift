import AppKit
import ScreenCaptureKit
import CoreImage

/// Holds a live stream of one display, so a current frame is always ready.
final class Screen: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    private let queue = DispatchQueue(label: "updraft.screen")
    private let ci = CIContext(options: [.cacheIntermediates: false])
    private var stream: SCStream?
    private var latest: CVPixelBuffer?
    private var lastChange = Date.distantPast
    private var lastSent = Date.distantPast

    private(set) var displayFrame = CGRect.zero      // global, top-left origin, points
    private(set) var imageSize = CGSize(width: 1, height: 1)
    private(set) var displayIndex = 0
    var isRunning: Bool { stream != nil }

    static var hasPermission: Bool { CGPreflightScreenCaptureAccess() }

    func start(display index: Int? = nil, containing point: CGPoint? = nil) async throws {
        await stop()
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        let main = CGMainDisplayID()
        let displays = content.displays.sorted { ($0.displayID == main ? 0 : 1, $0.displayID) < ($1.displayID == main ? 0 : 1, $1.displayID) }
        guard !displays.isEmpty else { throw UpdraftError("No display to look at.") }
        let mouse = point ?? CGEvent(source: nil)?.location ?? .zero
        let i = index.map { min(max(0, $0), displays.count - 1) } ?? displays.firstIndex { $0.frame.contains(mouse) } ?? 0
        let d = displays[i]
        let own = Self.hidden(content)
        let filter = SCContentFilter(display: d, excludingApplications: own, exceptingWindows: [])
        let scale = min(1, 1366 / max(d.frame.width, d.frame.height))
        let size = CGSize(width: (d.frame.width * scale).rounded(), height: (d.frame.height * scale).rounded())
        let c = SCStreamConfiguration()
        c.width = Int(size.width); c.height = Int(size.height)
        c.minimumFrameInterval = CMTime(value: 1, timescale: 12)
        c.showsCursor = false
        c.pixelFormat = kCVPixelFormatType_32BGRA
        c.queueDepth = 4
        displayFrame = d.frame; imageSize = size; displayIndex = i
        let s = SCStream(filter: filter, configuration: c, delegate: self)
        try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
        try await s.startCapture()
        stream = s
        for _ in 0..<40 where queue.sync(execute: { latest == nil }) { try? await Task.sleep(for: .milliseconds(25)) }
    }

    private static func hidden(_ c: SCShareableContent) -> [SCRunningApplication] {
        c.applications.filter { $0.processID == getpid() || PrivateApps.covers($0.bundleIdentifier) }
    }
    /// Applies the hidden apps again, after one was opened or the setting changed.
    func refreshHidden() async {
        guard let s = stream, let c = try? await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false),
              let d = c.displays.first(where: { $0.frame == displayFrame }) else { return }
        try? await s.updateContentFilter(SCContentFilter(display: d, excludingApplications: Self.hidden(c), exceptingWindows: []))
    }

    func stop() async {
        let s = stream
        stream = nil
        try? await s?.stopCapture()
        queue.sync { latest = nil }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        DispatchQueue.main.async { if self.stream === stream { self.stream = nil } }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer b: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, let pixels = b.imageBuffer,
              let info = (CMSampleBufferGetSampleAttachmentsArray(b, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
              let raw = info[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete else { return }
        latest = pixels
        let area = (info[.dirtyRects] as? [NSDictionary])?.reduce(0.0) { sum, d in
            let r = CGRect(dictionaryRepresentation: d as CFDictionary) ?? .zero
            return sum + r.width * r.height
        } ?? .infinity
        if area > 900 { lastChange = Date() }        // ignores a blinking caret
    }

    /// Waits until the picture stops moving, then returns it.
    func settledJPEG(timeout: Double = 0.7) async -> Data? {
        let begin = Date()
        try? await Task.sleep(for: .milliseconds(70))
        while Date().timeIntervalSince(begin) < timeout, queue.sync(execute: { Date().timeIntervalSince(lastChange) < 0.1 }) {
            try? await Task.sleep(for: .milliseconds(30))
        }
        return jpeg()
    }

    func jpeg() -> Data? {
        guard let buf = queue.sync(execute: { latest }) else { return nil }
        lastSent = Date()
        return ci.jpegRepresentation(of: CIImage(cvPixelBuffer: buf), colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
                                     options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.62])
    }

    /// A coarse signature of the picture, to tell whether anything noticeable changed.
    func fingerprint() -> Int {
        guard let buf = queue.sync(execute: { latest }) else { return 0 }
        let i = CIImage(cvPixelBuffer: buf), w = 64, h = 40
        let small = i.transformed(by: CGAffineTransform(scaleX: CGFloat(w) / i.extent.width, y: CGFloat(h) / i.extent.height))
        var px = [UInt8](repeating: 0, count: w * h * 4)
        ci.render(small, toBitmap: &px, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
        var hash = Hasher()
        for v in px { hash.combine(v >> 4) }
        return hash.finalize()
    }

    /// Why the screen can't be seen right now, if it can't.
    static var blocked: String? {
        let session = CGSessionCopyCurrentDictionary() as? [String: Any]
        if session?["CGSSessionScreenIsLocked"] as? Bool == true { return "The Mac is locked." }
        if CGDisplayIsAsleep(CGMainDisplayID()) != 0 { return "The display is asleep." }
        return nil
    }

    func toGlobal(_ x: Double, _ y: Double) -> CGPoint? {
        guard x >= 0, y >= 0, x <= imageSize.width, y <= imageSize.height else { return nil }
        return CGPoint(x: displayFrame.minX + x * displayFrame.width / imageSize.width,
                       y: displayFrame.minY + y * displayFrame.height / imageSize.height)
    }
    func toImage(_ p: CGPoint) -> CGPoint {
        CGPoint(x: ((p.x - displayFrame.minX) * imageSize.width / displayFrame.width).rounded(),
                y: ((p.y - displayFrame.minY) * imageSize.height / displayFrame.height).rounded())
    }
}
