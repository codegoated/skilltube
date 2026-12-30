// On-device speech to text for videos that have no captions.
// Usage: transcribe <audio file> <locale|auto>   -> JSON on stdout, progress on stderr
import AVFoundation
import Foundation
import NaturalLanguage
import Speech

struct Cue: Codable { var t: Double; var d: Double; var text: String }
struct Output: Codable { var locale: String; var cues: [Cue] }

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("ERROR \(message)\n".utf8))
    exit(1)
}

@available(macOS 26.0, *)
func supported(_ id: String) async -> Locale? {
    await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: id))
}

@available(macOS 26.0, *)
func run(_ url: URL, _ locale: Locale, total: Double?) async throws -> ([Cue], Double) {
    let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [],
                                        attributeOptions: [.audioTimeRange, .transcriptionConfidence])
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
        FileHandle.standardError.write(Data("MODEL \(locale.identifier)\n".utf8))
        try await request.downloadAndInstall()
    }
    let analyzer = SpeechAnalyzer(modules: [transcriber])
    let file = try AVAudioFile(forReading: url)
    let collector = Task { () -> ([Cue], Double) in
        var cues: [Cue] = []
        var sum = 0.0, n = 0.0
        for try await result in transcriber.results {
            var start: Double?, end = 0.0
            var line = ""
            func flush() {
                let text = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if let s = start, !text.isEmpty { cues.append(Cue(t: s, d: max(0.1, end - s), text: text)) }
                line = ""; start = nil
            }
            for run in result.text.runs {
                let piece = String(result.text[run.range].characters)
                if let c = run.transcriptionConfidence { sum += c; n += 1 }
                if let range = run.audioTimeRange {
                    if start == nil { start = range.start.seconds }
                    end = range.end.seconds
                }
                line += piece
                if let s = start, end - s > 6 { flush() }
            }
            flush()
            if let total, total > 0 {
                FileHandle.standardError.write(Data("PROGRESS \(min(1, end / total))\n".utf8))
            }
        }
        return (cues, n > 0 ? sum / n : 0)
    }
    if let last = try await analyzer.analyzeSequence(from: file) {
        try await analyzer.finalizeAndFinish(through: last)
    } else {
        await analyzer.cancelAndFinishNow()
    }
    return try await collector.value
}

func sample(_ url: URL, seconds: Double) throws -> URL {
    let input = try AVAudioFile(forReading: url)
    let out = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".caf")
    let output = try AVAudioFile(forWriting: out, settings: input.processingFormat.settings)
    var left = AVAudioFrameCount(min(Double(input.length), seconds * input.processingFormat.sampleRate))
    while left > 0 {
        let size = min(left, 65536)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: input.processingFormat, frameCapacity: size) else { break }
        try input.read(into: buffer, frameCount: size)
        if buffer.frameLength == 0 { break }
        try output.write(from: buffer)
        left -= min(left, buffer.frameLength)
    }
    return out
}

@main
struct Main {
    static func main() async {
        guard CommandLine.arguments.count >= 3 else { fail("usage") }
        guard #available(macOS 26.0, *) else { fail("needs-macos-26") }
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        let wanted = CommandLine.arguments[2]
        do {
            let file = try AVAudioFile(forReading: url)
            let total = Double(file.length) / file.processingFormat.sampleRate
            var locale: Locale?
            if wanted == "auto" {
                let clip = try sample(url, seconds: 40)
                defer { try? FileManager.default.removeItem(at: clip) }
                var best = -1.0
                var bestText = ""
                var candidates: [String: Locale] = [:]
                var seen = Set<String>()
                for id in ["en-US", "es-US", Locale.current.identifier] {
                    guard let candidate = await supported(id),
                          seen.insert(candidate.language.languageCode?.identifier ?? id).inserted else { continue }
                    let (cues, confidence) = try await run(clip, candidate, total: nil)
                    let score = cues.isEmpty ? 0 : confidence
                    candidates[candidate.language.languageCode?.identifier ?? id] = candidate
                    if score > best { best = score; locale = candidate; bestText = cues.map(\.text).joined(separator: " ") }
                }
                // Some models are bilingual: trust the language of the words they heard.
                if let heard = NLLanguageRecognizer.dominantLanguage(for: bestText)?.rawValue,
                   let match = candidates[heard] { locale = match }
            } else {
                locale = await supported(wanted)
            }
            guard let locale else { fail("unsupported-language") }
            let (cues, _) = try await run(url, locale, total: total)
            let data = try JSONEncoder().encode(Output(locale: locale.identifier(.bcp47), cues: cues))
            FileHandle.standardOutput.write(data)
        } catch { fail(error.localizedDescription) }
    }
}
