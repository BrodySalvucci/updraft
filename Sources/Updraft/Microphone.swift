import AVFoundation

/// One microphone, delivered in exactly the format the transcriber wants. The system does the
/// conversion, so a headset changing its mode or sample rate can't break it.
final class Microphone: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate, @unchecked Sendable {
    let device: AVCaptureDevice
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "updraft.microphone")
    private let format: AVAudioFormat
    private let deliver: @Sendable (AVAudioPCMBuffer, Float) -> Void

    static var all: [AVCaptureDevice] {
        AVCaptureDevice.DiscoverySession(deviceTypes: [.microphone, .external], mediaType: .audio, position: .unspecified).devices
    }
    /// The chosen microphone, or the one set in System Settings.
    static func pick(_ uid: String) -> AVCaptureDevice? {
        (uid.isEmpty ? nil : all.first { $0.uniqueID == uid }) ?? AVCaptureDevice.default(for: .audio)
    }

    init(device: AVCaptureDevice, format: AVAudioFormat, deliver: @escaping @Sendable (AVAudioPCMBuffer, Float) -> Void) throws {
        self.device = device; self.format = format; self.deliver = deliver
        super.init()
        let input = try AVCaptureDeviceInput(device: device), output = AVCaptureAudioDataOutput()
        guard session.canAddInput(input), session.canAddOutput(output) else { throw UpdraftError("\(device.localizedName) can't be used right now.") }
        session.addInput(input); session.addOutput(output)
        output.audioSettings = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: format.sampleRate, AVNumberOfChannelsKey: 1,
                                AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]
        output.setSampleBufferDelegate(self, queue: queue)
        queue.async { self.session.startRunning() }
    }
    func stop() { queue.async { self.session.stopRunning() } }

    func captureOutput(_ output: AVCaptureOutput, didOutput b: CMSampleBuffer, from connection: AVCaptureConnection) {
        let n = CMSampleBufferGetNumSamples(b)
        guard n > 0, let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n)) else { return }
        pcm.frameLength = AVAudioFrameCount(n)
        guard CMSampleBufferCopyPCMDataIntoAudioBufferList(b, at: 0, frameCount: Int32(n), into: pcm.mutableAudioBufferList) == noErr,
              let s = pcm.int16ChannelData?[0] else { return }
        var sum: Float = 0
        for i in 0..<n { let v = Float(s[i]) / 32768; sum += v * v }
        deliver(pcm, min(1, sqrt(sum / Float(n)) * 9))
    }
}
