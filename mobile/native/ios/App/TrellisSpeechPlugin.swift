// Wave H (offline speech engine; not built or run in CI here): the phone's own speech recogniser for Ramble / voice capture.
// JS: app/js/ai/stt-native.js registers it in window.TrellisSttEngines (Settings → AI → Voice capture → Speech engine).
// Privacy: SFSpeechRecognizer with requiresOnDeviceRecognition, so the audio never leaves the phone; available() answers
// false where the recogniser for the language can't run on the device (supportsOnDeviceRecognition).
// The recording is made by the web page; its 16 kHz mono 16-bit PCM is written to a temporary WAV file, recognised with an
// SFSpeechURLRecognitionRequest and deleted.
//   available({lang}) → {available, onDevice, reason}
//   transcribe({audio: base64 PCM16LE, sampleRate: 16000, lang: "en" | "" …}) → {text}
//   cancel() → {}
// Registered by TrellisBridgeViewController; scripts/setup-native.js adds NSSpeechRecognitionUsageDescription to Info.plist.
import Capacitor
import Foundation
import Speech

@objc(TrellisSpeechPlugin)
public class TrellisSpeechPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrellisSpeechPlugin"
    public let jsName = "TrellisSpeech"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transcribe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
    ]
    private var task: SFSpeechRecognitionTask?

    private func recognizer(_ lang: String) -> SFSpeechRecognizer? {
        return lang.isEmpty ? SFSpeechRecognizer() : SFSpeechRecognizer(locale: Locale(identifier: lang))
    }

    @objc func available(_ call: CAPPluginCall) {
        let r = recognizer(call.getString("lang") ?? "")
        let denied = SFSpeechRecognizer.authorizationStatus() == .denied || SFSpeechRecognizer.authorizationStatus() == .restricted
        let ok = r != nil && r!.supportsOnDeviceRecognition && !denied
        call.resolve(["available": ok, "onDevice": ok, "reason": ok ? "" : denied ? "speech recognition is not allowed in Settings" : "no on-device recogniser for this language"])
    }

    @objc func cancel(_ call: CAPPluginCall) {
        task?.cancel()
        task = nil
        call.resolve([:])
    }

    @objc func transcribe(_ call: CAPPluginCall) {
        guard let pcm = Data(base64Encoded: call.getString("audio") ?? ""), !pcm.isEmpty else { return call.reject("no audio") }
        let rate = call.getInt("sampleRate") ?? 16000
        guard let rec = recognizer(call.getString("lang") ?? ""), rec.supportsOnDeviceRecognition else { return call.reject("on-device speech recognition isn't available") }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async {
                guard status == .authorized else { return call.reject("speech recognition is not allowed") }
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("trellis-stt-\(UUID().uuidString).wav")
                do { try TrellisSpeechPlugin.wav(pcm, rate: rate).write(to: url) } catch { return call.reject("couldn't write the audio") }
                let req = SFSpeechURLRecognitionRequest(url: url)
                req.requiresOnDeviceRecognition = true // never sent to a server
                req.shouldReportPartialResults = false
                var done = false
                self.task = rec.recognitionTask(with: req) { result, error in
                    if done { return }
                    if let result = result, result.isFinal {
                        done = true; self.task = nil; try? FileManager.default.removeItem(at: url)
                        call.resolve(["text": result.bestTranscription.formattedString])
                    } else if let error = error {
                        done = true; self.task = nil; try? FileManager.default.removeItem(at: url)
                        call.reject("recognition failed: \(error.localizedDescription)")
                    }
                }
            }
        }
    }

    /// A RIFF/WAVE container (mono, 16-bit) around raw little-endian PCM.
    static func wav(_ pcm: Data, rate: Int) -> Data {
        var d = Data()
        func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
        d.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + pcm.count)); d.append("WAVE".data(using: .ascii)!)
        d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
        d.append("data".data(using: .ascii)!); u32(UInt32(pcm.count)); d.append(pcm)
        return d
    }
}
