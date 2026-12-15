import AVFoundation
import FluidAudio

/// The Kokoro voice, running on this Mac. Its files download once, then it works offline.
@MainActor
final class Kokoro {
    enum State: Equatable { case idle, loading, ready, failed(String) }
    private(set) var state = State.idle
    var onFinished: () -> Void = {}
    private(set) var isSpeaking = false
    static let voices = [("af_heart", "Heart"), ("af_bella", "Bella"), ("am_michael", "Michael"), ("am_puck", "Puck")]

    private let manager = KokoroAneManager(variant: .english, directory: Store.folder.appendingPathComponent("Models"), version: .v3, foldedGenerator: false)
    private let format = AVAudioFormat(standardFormatWithSampleRate: 24_000, channels: 1)!
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayerNode?
    private var task: Task<Void, Never>?
    private var turn = 0

    func load() async {
        guard state != .ready, state != .loading else { return }
        state = .loading
        do {
            try await manager.initialize(preloadVoices: Set(Self.voices.map(\.0)), prewarm: .stages)
            state = .ready
        } catch { state = .failed(error.localizedDescription) }
    }

    func samples(_ text: String, voice: String) async throws -> [Float] { try await manager.synthesizeDetailed(text: text, voice: voice).samples }

    /// Starts on the first sentence while the rest is still being made.
    func speak(_ text: String, voice: String, onFailure: @escaping () -> Void) {
        stop()
        turn += 1
        let id = turn
        isSpeaking = true
        task = Task { [weak self] in
            guard let self else { return }
            do {
                // A new engine each time follows whatever headphones or speakers are in use now.
                let engine = AVAudioEngine(), player = AVAudioPlayerNode()
                engine.attach(player)
                engine.connect(player, to: engine.mainMixerNode, format: self.format)
                try engine.start()
                self.engine = engine; self.player = player
                player.play()
                var end = Date()
                for try await chunk in self.manager.synthesizeStreaming(text: text, voice: voice) {
                    guard id == self.turn else { return }
                    let n = chunk.samples.count
                    guard n > 0, let b = AVAudioPCMBuffer(pcmFormat: self.format, frameCapacity: AVAudioFrameCount(n)) else { continue }
                    b.frameLength = AVAudioFrameCount(n)
                    chunk.samples.withUnsafeBufferPointer { b.floatChannelData![0].update(from: $0.baseAddress!, count: n) }
                    player.scheduleBuffer(b, completionHandler: nil)
                    end = max(end, Date()).addingTimeInterval(Double(n) / 24_000)
                }
                try await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow) + 0.25))
                guard id == self.turn else { return }
                self.stop(); self.onFinished()
            } catch {
                guard id == self.turn, !(error is CancellationError) else { return }
                self.stop(); onFailure()
            }
        }
    }

    func stop() {
        turn += 1
        task?.cancel(); task = nil
        player?.stop(); engine?.stop()
        player = nil; engine = nil; isSpeaking = false
    }
}
