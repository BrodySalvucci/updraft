import AVFoundation
import Speech
import CoreAudio

/// On-device transcription. Passes the sentence on while it is still being said, so Claude can
/// act right away, and separately reports when the user is really done. Audio never leaves the Mac.
@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    var onPartial: (String) -> Void = { _ in }
    var onProgress: (String) -> Void = { _ in }        // the sentence so far
    var onFinished: (String) -> Void = { _ in }        // the whole sentence
    var onSay: (String) -> Void = { _ in }
    /// How long a silence counts as finished: 1 is normal.
    var patience = 1.0
    var voiceID = ""
    var muted = false
    /// True from the first word until the user is done. Nothing is spoken during that time.
    private(set) var userTalking = false
    /// Claude's own view of the words so far: true if they sound complete, false if more is coming.
    private var soundsDone: Bool?
    func judge(_ done: Bool, words: [String]) { if userTalking, Self.words(sentence) == words { soundsDone = done } }
    var onLevel: (Float) -> Void = { _ in }
    var onFailure: (String) -> Void = { _ in }
    var note: (String) -> Void = { _ in }              // progress, for the self-test
    private(set) var isListening = false

    private var target: AVAudioFormat?
    let kokoro = Kokoro()
    private var analyzer: SpeechAnalyzer?
    private var feed: AsyncStream<AnalyzerInput>.Continuation?
    private var tasks: [Task<Void, Never>] = []
    private var finals = "", volatile = ""
    private var lastLoud = Date.distantPast
    private var lastHeard = Date(), lastProgress = Date.distantPast
    private var progressed: [String] = []
    private var floor: Float = 0.02
    /// For the microphone check. Levels and counts only.
    private(set) var buffers = 0, results = 0, setup = "", restarts = 0, dropped = 0
    var peak: Float = 0
    private var finishing = false
    private var session = 0

    private let synth = AVSpeechSynthesizer()
    private var spokenWords: [String] = []
    private var spokeUntil = Date.distantPast
    var isSpeaking: Bool { synth.isSpeaking || kokoro.isSpeaking }

    override init() {
        super.init()
        synth.delegate = self
        kokoro.onFinished = { [weak self] in self?.spokeUntil = Date().addingTimeInterval(1) }
    }

    func start() async throws {
        guard !isListening else { return }
        guard await AVCaptureDevice.requestAccess(for: .audio) else { throw UpdraftError("Microphone access is off. Turn it on in Settings.") }
        session += 1
        let id = session
        isListening = true
        do { try await begin(id) } catch { stop(); throw error }
    }

    private func begin(_ id: Int) async throws {
        guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: .current) else {
            throw UpdraftError("Voice isn't available for this Mac's language yet. You can still type.")
        }
        note("locale ready")
        let t = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [t]) {
            onPartial("Getting the voice model ready…")
            try await request.downloadAndInstall()
            onPartial("")
        }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [t]) else { throw UpdraftError("No usable audio format.") }
        note("model ready")
        guard id == session, isListening else { return }
        let analyzer = SpeechAnalyzer(modules: [t])
        let (stream, feed) = AsyncStream<AnalyzerInput>.makeStream()
        self.analyzer = analyzer; self.feed = feed
        finals = ""; volatile = ""

        tasks.append(Task { [weak self] in
            do {
                for try await r in t.results {
                    guard let self, id == self.session else { return }
                    self.results += 1
                    self.heard(String(r.text.characters), final: r.isFinal)
                }
            } catch { if let self, id == self.session { self.onFailure(error.localizedDescription) } }
        })
        try await analyzer.start(inputSequence: stream)
        note("analyzer started")

        self.feed = feed; target = format
        if let source { play(source, into: feed, as: format) } else { try openMicrophone(id) }
        watch(id)
    }

    /// The microphone to use. Empty means the one chosen in System Settings.
    var microphone = ""
    private var mic: Microphone?
    private var opened = Date.distantPast, lastSound = Date.distantPast, silentRestarts = 0

    private func openMicrophone(_ id: Int) throws {
        guard let feed, let target else { return }
        mic?.stop(); mic = nil
        guard let device = Microphone.pick(microphone) else { throw UpdraftError("No microphone found.") }
        opened = Date()
        mic = try Microphone(device: device, format: target) { [weak self] buffer, level in
            feed.yield(AnalyzerInput(buffer: buffer))
            Task { @MainActor in
                guard let self, id == self.session else { return }
                self.lastSound = Date(); self.silentRestarts = 0
                self.loudness(level)
            }
        }
        setup = device.localizedName
        note("opened \(device.localizedName)")
    }

    /// Follows a change of microphone, and starts over if sound stops arriving.
    private func keepHearing(_ id: Int) {
        guard let mic, source == nil else { return }
        let now = Date()
        let moved = Microphone.pick(microphone).map { $0.uniqueID != mic.device.uniqueID } ?? false
        let silent = now.timeIntervalSince(max(opened, lastSound)) > 2
        guard moved || silent else { return }
        if silent && !moved {
            silentRestarts += 1
            if silentRestarts == 4 { onFailure("No sound is coming from \(mic.device.localizedName). Try another microphone in Settings."); return }
        }
        restarts += 1
        do { try openMicrophone(id) } catch { onFailure(error.localizedDescription) }
    }

    private static var usesBuiltInSpeakers: Bool {
        func read(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> UInt32 {
            var address = AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
            var value: UInt32 = 0, size = UInt32(MemoryLayout<UInt32>.size)
            return AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr ? value : 0
        }
        let device = read(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice)
        return device != 0 && read(device, kAudioDevicePropertyTransportType) == kAudioDeviceTransportTypeBuiltIn
    }

    /// Self-test only: hears a recording at normal speed, through the same conversion as the microphone.
    var source: URL?
    private func play(_ url: URL, into feed: AsyncStream<AnalyzerInput>.Continuation, as target: AVAudioFormat) {
        tasks.append(Task { [weak self] in
            guard let file = try? AVAudioFile(forReading: url), let mono = AVAudioFormat(standardFormatWithSampleRate: file.processingFormat.sampleRate, channels: 1),
                  let converter = AVAudioConverter(from: mono, to: target) else { self?.onFailure("bad file"); return }
            while !Task.isCancelled {
                guard let b = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 2048) else { return }
                if file.framePosition < file.length { try? file.read(into: b) } else { b.frameLength = 2048; for i in 0..<2048 { b.floatChannelData?[0][i] = 0 } }
                let l = Self.pass(b, mono: mono, target: target, converter: converter, feed: feed)
                self?.loudness(l)
                try? await Task.sleep(for: .seconds(Double(b.frameLength) / file.processingFormat.sampleRate))
            }
        })
    }

    private func watch(_ id: Int) {
        tasks.append(Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(50))
                guard let self, id == self.session else { return }
                self.keepHearing(id)
                await self.tick()
            }
        })
    }

    private var sentence: String { (finals + volatile).trimmingCharacters(in: .whitespacesAndNewlines) }

    private func tick() async {
        guard !finishing, sentence.contains(where: \.isLetter) else { return }
        let w = Self.words(sentence), quiet = Date().timeIntervalSince(lastHeard)
        // Pass it on at the smallest gap, or every few words if there is none.
        if w != progressed, quiet > 0.2 || (w.count >= progressed.count + 4 && Date().timeIntervalSince(lastProgress) > 0.8) {
            progressed = w; lastProgress = Date()
            onProgress(sentence)
        }
        // Time the silence from when the sound stopped, because words arrive a little late. In a noisy
        // room the sound never quite stops, so fall back on the words.
        let wait = pause(after: sentence, w) * patience, silence = Date().timeIntervalSince(lastLoud)
        if (quiet > 0.4 && silence > wait) || quiet > wait + 0.8 { await finish() }
    }

    /// A sentence that sounds unfinished gets more time.
    private func pause(after s: String, _ w: [String]) -> Double {
        let open: Set = ["and", "then", "or", "but", "so", "to", "the", "a", "an", "of", "in", "on", "with", "for", "my", "um", "uh", "like", "because", "that", "if", "is", "at"]
        if let l = w.last, open.contains(l) { return 3 }
        if let soundsDone { return soundsDone ? 0.8 : 3 }
        return s.last.map { ".?!".contains($0) } == true ? 1.2 : 1.7
    }

    private func finish() async {
        finishing = true
        defer { finishing = false }
        let id = session, before = Self.words(sentence).count
        try? await analyzer?.finalize(through: nil)
        try? await Task.sleep(for: .milliseconds(40))
        guard id == session else { return }
        if Self.words(sentence).count > before { lastHeard = Date(); return }      // more words were on the way
        let done = sentence
        discard()
        if !done.isEmpty { onFinished(done) }
    }

    /// Forgets the current sentence.
    func discard() { finals = ""; volatile = ""; progressed = []; userTalking = false; soundsDone = nil; onPartial("") }

    /// For the self-test: the same timing rules, with words supplied instead of heard.
    func simulate() { session += 1; isListening = true; watch(session) }
    func simulateHearing(_ s: String) { lastLoud = Date(); heard(s, final: false) }

    /// Hands one buffer to the transcriber and returns how loud it was.
    private nonisolated static func pass(_ buf: AVAudioPCMBuffer, mono: AVAudioFormat, target: AVAudioFormat, converter: AVAudioConverter,
                                         feed: AsyncStream<AnalyzerInput>.Continuation) -> Float {
        let n = Int(buf.frameLength)
        guard n > 0, let src = buf.floatChannelData?[0], let m = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buf.frameLength),
              let dst = m.floatChannelData?[0] else { return 0 }
        m.frameLength = buf.frameLength
        let step = buf.stride
        var sum: Float = 0
        for i in 0..<n { let v = src[i * step]; dst[i] = v; sum += v * v }
        let cap = AVAudioFrameCount(Double(n) * target.sampleRate / mono.sampleRate) + 64
        if let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) {
            var given = false
            converter.convert(to: out, error: nil) { _, status in
                if given { status.pointee = .noDataNow; return nil }
                given = true; status.pointee = .haveData; return m
            }
            if out.frameLength > 0 { feed.yield(AnalyzerInput(buffer: out)) }
        }
        return min(1, sqrt(sum / Float(n)) * 9)
    }

    private func loudness(_ l: Float) {
        buffers += 1; peak = max(peak, l)
        floor += (l - floor) * (l < floor ? 0.2 : 0.004)
        if l > max(0.012, floor * 3) { lastLoud = Date() }
        onLevel(l)
    }

    private func heard(_ text: String, final: Bool) {
        if isEcho(text) { dropped += 1; if final { volatile = "" }; return }
        let before = finals + volatile
        if final { finals += text; volatile = "" } else { volatile = text }
        let now = finals + volatile
        if now != before { lastHeard = Date() }
        if Self.words(now) != Self.words(before) { soundsDone = nil }
        guard !now.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        userTalking = true
        if isSpeaking { hush() }             // the user talked over it
        onPartial(now)
    }

    func stop() {
        session += 1
        isListening = false
        tasks.forEach { $0.cancel() }; tasks = []
        mic?.stop(); mic = nil; silentRestarts = 0
        feed?.finish(); feed = nil
        let a = analyzer; analyzer = nil
        Task { await a?.cancelAndFinishNow() }
        discard(); onLevel(0)
    }

    // MARK: Speaking

    static func words(_ s: String) -> [String] {
        s.lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init)
    }
    private func isEcho(_ s: String) -> Bool {
        guard isSpeaking || Date() < spokeUntil, Self.usesBuiltInSpeakers else { return false }
        let w = Self.words(s), said = Set(spokenWords)
        return !w.isEmpty && Double(w.filter(said.contains).count) / Double(w.count) > 0.7
    }

    func hush() { synth.stopSpeaking(at: .immediate); kokoro.stop() }

    static var choices: [AVSpeechSynthesisVoice] {
        let lang = String(AVSpeechSynthesisVoice.currentLanguageCode().prefix(2))
        return AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix(lang) && !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.identifier.contains("eloquence") && !$0.identifier.contains("speech.synthesis") }
            .sorted { ($0.quality.rawValue, $1.name) > ($1.quality.rawValue, $0.name) }
    }

    /// Speaks the whole reply in one go, which sounds far less choppy than line by line.
    func say(_ s: String) {
        let t = s.replacingOccurrences(of: #"[*_`#…]"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.contains(where: \.isLetter), !userTalking else { return }
        onSay(t)
        guard !muted else { return }
        hush()
        spokenWords = Array((spokenWords + Self.words(t)).suffix(120))
        // Kokoro first, unless another voice was chosen or it isn't ready yet.
        if voiceID.isEmpty || voiceID.hasPrefix("kokoro:"), kokoro.state == .ready {
            let v = voiceID.isEmpty ? Kokoro.voices[0].0 : String(voiceID.dropFirst(7))
            kokoro.speak(t, voice: v) { [weak self] in self?.system(t) }
        } else { system(t) }
    }
    private func system(_ t: String) {
        let u = AVSpeechUtterance(string: t)
        u.voice = AVSpeechSynthesisVoice(identifier: voiceID) ?? Self.choices.first
        synth.speak(u)
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        Task { @MainActor in self.spokeUntil = Date().addingTimeInterval(1) }
    }
}
