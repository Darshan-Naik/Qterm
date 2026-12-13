// Qterm dictation helper.
//
// Turns speech into text with the recognizer macOS already has, so there is
// no model to download and nothing leaves the machine where on-device
// recognition is available. Spoken to over stdin/stdout, one JSON object per
// line, the same way as the computer-use helper:
//
//   in   {"id":1,"method":"status"} | {"id":2,"method":"start","params":{"locale":"en-US"}}
//        {"id":3,"method":"stop"}   | {"id":4,"method":"request"}
//   out  {"id":1,"ok":true,"result":{…}} for each request, and while listening
//        {"event":"partial","text":"…"}  the transcript so far (replaces the last)
//        {"event":"level","value":0.4}   input loudness, 0–1, a few times a second
//        {"event":"final","text":"…"}    listening ended; the finished transcript
//        {"event":"error","code":"…","message":"…"}
//
// Permissions. Microphone and Speech Recognition are the app's: this runs as
// its child, so macOS files what it asks for under the app and reads the
// reasons from the app's Info.plist. Asking for speech recognition from a
// host that gives no reason ends the process. Development hosts often give
// none, so that is checked first and refused with an explanation instead.

import AVFoundation
import Darwin
import Foundation
import Speech

// MARK: - The host app

// Whether the app this runs under says why it wants speech recognition. Found
// from the parent process's bundle, which is the one macOS holds responsible.
let hostDeclaresSpeech: Bool = {
  var buffer = [CChar](repeating: 0, count: 4096)
  guard proc_pidpath(getppid(), &buffer, UInt32(buffer.count)) > 0 else { return false }
  var url = URL(fileURLWithPath: String(cString: buffer))
  while url.path != "/" {
    if url.pathExtension == "app" {
      let plist = url.appendingPathComponent("Contents/Info.plist")
      let info = NSDictionary(contentsOf: plist)
      return info?["NSSpeechRecognitionUsageDescription"] != nil
    }
    url.deleteLastPathComponent()
  }
  return false
}()

// MARK: - Wire

let outputLock = NSLock()

func send(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object),
    let line = String(data: data, encoding: .utf8)
  else { return }
  outputLock.lock()
  print(line)
  fflush(stdout)
  outputLock.unlock()
}

func reply(_ id: Any?, _ result: [String: Any]) {
  send(["id": id ?? NSNull(), "ok": true, "result": result])
}

func refuse(_ id: Any?, _ code: String, _ message: String) {
  send(["id": id ?? NSNull(), "ok": false, "error": ["code": code, "message": message]])
}

// MARK: - Permissions

func microphoneState() -> String {
  switch AVCaptureDevice.authorizationStatus(for: .audio) {
  case .authorized: return "granted"
  case .denied, .restricted: return "denied"
  default: return "not-asked"
  }
}

func speechState() -> String {
  switch SFSpeechRecognizer.authorizationStatus() {
  case .authorized: return "granted"
  case .denied, .restricted: return "denied"
  default: return "not-asked"
  }
}

func status(_ locale: Locale) -> [String: Any] {
  let recognizer = SFSpeechRecognizer(locale: locale)
  return [
    // False when the host app can't ask for speech recognition at all.
    "hostSupported": hostDeclaresSpeech || SFSpeechRecognizer.authorizationStatus() == .authorized,
    "microphone": microphoneState(),
    "speech": speechState(),
    "locale": locale.identifier,
    "supported": recognizer != nil,
    "available": recognizer?.isAvailable ?? false,
    "onDevice": recognizer?.supportsOnDeviceRecognition ?? false,
  ]
}

// Asks for whichever of the two hasn't been asked yet. Each shows the
// system's own prompt once; after a refusal only System Settings changes it.
func requestAccess(_ done: @escaping () -> Void) {
  let askSpeech = {
    if SFSpeechRecognizer.authorizationStatus() == .notDetermined, hostDeclaresSpeech {
      SFSpeechRecognizer.requestAuthorization { _ in DispatchQueue.main.async(execute: done) }
    } else {
      done()
    }
  }
  if AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined {
    AVCaptureDevice.requestAccess(for: .audio) { _ in DispatchQueue.main.async(execute: askSpeech) }
  } else {
    askSpeech()
  }
}

// MARK: - Listening

final class Listener {
  private let engine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var recognizer: SFSpeechRecognizer?
  private var transcript = ""
  private var lastLevel = Date.distantPast
  private(set) var listening = false

  func start(locale: Locale) throws {
    guard !listening else { return }
    guard let recognizer = SFSpeechRecognizer(locale: locale) else {
      throw NSError(
        domain: "dictation", code: 1,
        userInfo: [NSLocalizedDescriptionKey: "macOS has no speech recognition for \(locale.identifier)."])
    }
    guard recognizer.isAvailable else {
      throw NSError(
        domain: "dictation", code: 2,
        userInfo: [
          NSLocalizedDescriptionKey:
            "Speech recognition isn't available right now. It may need an internet connection for this language."
        ])
    }
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    request.addsPunctuation = true
    // Kept on this Mac whenever the language allows it; otherwise macOS
    // sends the audio to Apple to recognize, as its own dictation does.
    if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }

    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw NSError(
        domain: "dictation", code: 3,
        userInfo: [NSLocalizedDescriptionKey: "No microphone was found."])
    }
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      request.append(buffer)
      self?.reportLevel(buffer)
    }
    engine.prepare()
    try engine.start()

    transcript = ""
    self.recognizer = recognizer
    self.request = request
    listening = true
    task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, self.listening || result?.isFinal == true else { return }
        if let result {
          self.transcript = result.bestTranscription.formattedString
          if !result.isFinal { send(["event": "partial", "text": self.transcript]) }
        }
        if result?.isFinal == true || error != nil { self.finish(error: error) }
      }
    }
  }

  // Ends the audio; the recognizer then delivers what it has as final.
  func stop() {
    guard listening else { return }
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    request?.endAudio()
    // A recognizer that never answers shouldn't leave the caller waiting.
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
      if self?.listening == true { self?.finish(error: nil) }
    }
  }

  private func finish(error: Error?) {
    guard listening else { return }
    listening = false
    if engine.isRunning {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
    }
    task?.cancel()
    task = nil
    request = nil
    // Silence ends a request with an error and no words; that is not a
    // failure worth showing.
    if let error, transcript.isEmpty, !isSilence(error) {
      send(["event": "error", "code": "recognition_failed", "message": error.localizedDescription])
    }
    send(["event": "final", "text": transcript])
  }

  private func isSilence(_ error: Error) -> Bool {
    let code = (error as NSError).code
    // "No speech detected" and a request cancelled by stopping.
    return code == 1110 || code == 203 || code == 216 || code == 301
  }

  private func reportLevel(_ buffer: AVAudioPCMBuffer) {
    guard Date().timeIntervalSince(lastLevel) > 0.08, let samples = buffer.floatChannelData?[0] else { return }
    lastLevel = Date()
    let count = Int(buffer.frameLength)
    guard count > 0 else { return }
    var sum: Float = 0
    for index in 0..<count { sum += samples[index] * samples[index] }
    let rms = (sum / Float(count)).squareRoot()
    // Speech sits around -45 to -10 dB; spread that over 0–1.
    let decibels = 20 * log10(max(rms, 0.000_01))
    send(["event": "level", "value": Double(max(0, min(1, (decibels + 50) / 40)))])
  }
}

let listener = Listener()

// The language to listen for. The one asked for, when macOS can recognize it
// on this Mac; otherwise another variety of the same language that it can
// (en-US for en-GB), since keeping the audio here matters more than the
// spelling of "colour". Only when neither exists is the asked-for one used
// as it is, recognized by Apple's servers.
func localeFrom(_ params: [String: Any]) -> Locale {
  var wanted = Locale.current
  if let identifier = params["locale"] as? String, !identifier.isEmpty {
    wanted = Locale(identifier: identifier)
  }
  if SFSpeechRecognizer(locale: wanted)?.supportsOnDeviceRecognition == true { return wanted }
  let language = wanted.language.languageCode?.identifier
  let sameLanguage = SFSpeechRecognizer.supportedLocales()
    .filter { $0.language.languageCode?.identifier == language }
    .sorted { $0.identifier < $1.identifier }
  // The most widely used variety first, where there is an obvious one.
  let preferred = sameLanguage.sorted { a, _ in a.identifier.hasSuffix("US") }
  return preferred.first { SFSpeechRecognizer(locale: $0)?.supportsOnDeviceRecognition == true } ?? wanted
}

func handle(_ message: [String: Any]) {
  let id = message["id"]
  let params = (message["params"] as? [String: Any]) ?? [:]
  let locale = localeFrom(params)
  switch message["method"] as? String {
  case "status":
    reply(id, status(locale))
  case "request":
    requestAccess { reply(id, status(locale)) }
  case "start":
    guard hostDeclaresSpeech || SFSpeechRecognizer.authorizationStatus() == .authorized else {
      return refuse(
        id, "host_unsupported",
        "Dictation needs the installed app: this development build can't ask macOS for speech recognition.")
    }
    requestAccess {
      guard microphoneState() == "granted" else {
        return refuse(id, "microphone_denied", "Microphone access has not been allowed for dictation.")
      }
      guard speechState() == "granted" else {
        return refuse(id, "speech_denied", "Speech Recognition has not been allowed for dictation.")
      }
      do {
        try listener.start(locale: locale)
        reply(id, status(locale))
      } catch {
        refuse(id, "start_failed", error.localizedDescription)
      }
    }
  case "stop":
    listener.stop()
    reply(id, [:])
  default:
    refuse(id, "bad_request", "Unknown method.")
  }
}

// Requests are read off the main thread and handled on it: Speech and the
// audio engine both expect the main run loop.
Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) {
    guard let data = line.data(using: .utf8),
      let message = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { continue }
    DispatchQueue.main.async { handle(message) }
  }
  // The app went away. Queued behind any request still waiting its turn, so
  // one sent just before the pipe closed is still answered.
  DispatchQueue.main.async { exit(0) }
}

RunLoop.main.run()
