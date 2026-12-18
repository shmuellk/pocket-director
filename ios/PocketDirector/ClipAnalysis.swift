import AVFoundation
import UIKit

enum ClipError: Error {
  case missingVideo, badDuration, badReference, missingFrame, invalidEdit, failedToExport
}

/// Local sources are read only. Photos picker URLs are transient, so the bridge
/// copies selections before inspecting them. Bundle and container IDs can change
/// on an app update. Resolve saved URIs against the current sandbox every time.
enum ClipFiles {
  static let demo = ["Ramp-A-Wide.mp4", "Ramp-B-Low.mp4"]
  static var imports: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("PocketDirectorImports", isDirectory: true)
  }

  static func resolve(_ value: String, bundle: Bundle = .main) throws -> URL {
    guard let saved = URL(string: value), saved.isFileURL else { throw ClipError.badReference }
    let file = saved.lastPathComponent
    if demo.contains(file), let url = bundle.url(forResource: file, withExtension: nil) {
      return url
    }
    guard saved.deletingLastPathComponent().lastPathComponent == imports.lastPathComponent,
          UUID(uuidString: saved.deletingPathExtension().lastPathComponent) != nil else {
      throw ClipError.badReference
    }
    let current = imports.appendingPathComponent(file)
    guard FileManager.default.fileExists(atPath: current.path) else { throw ClipError.badReference }
    return current
  }

  static func copySelection(_ original: URL) throws -> URL {
    try FileManager.default.createDirectory(at: imports, withIntermediateDirectories: true)
    let file = imports.appendingPathComponent(UUID().uuidString)
      .appendingPathExtension(original.pathExtension.isEmpty ? "mov" : original.pathExtension)
    try FileManager.default.copyItem(at: original, to: file)
    return file
  }

  static func discardSelection(_ uri: String) {
    // Each pick owns a fresh UUID. Never remove demo resources or Photos originals.
    guard let resolved = try? resolve(uri),
          resolved.deletingLastPathComponent().standardizedFileURL == imports.standardizedFileURL else { return }
    try? FileManager.default.removeItem(at: resolved)
  }
}

struct ClipInfo: Codable {
  let duration: Int
  let width: Int
  let height: Int
  let fps: Double
  let clap: Int?
  let hasAudio: Bool
  let waveform: [Double]
  let thumbnails: [String]

  func payload(url: URL) -> [String: Any] {
    ["uri": url.absoluteString, "duration": duration, "width": width, "height": height,
     "fps": fps, "hasAudio": hasAudio, "clap": (clap as Any?) ?? NSNull(),
     "waveform": waveform, "thumbnails": thumbnails]
  }

  static func read(_ url: URL) async throws -> ClipInfo {
    // Cache a single atomic preview record, never the input movie. Losing this
    // directory to iOS cache eviction is safe, including between launches.
    let attrs = try url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
    let stamp = Int(attrs.contentModificationDate?.timeIntervalSince1970 ?? 0)
    let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("ClipPreviews/v1", isDirectory: true)
    let cache = folder.appendingPathComponent("\(url.lastPathComponent)-\(attrs.fileSize ?? 0)-\(stamp).json")
    if let data = try? Data(contentsOf: cache),
       let cached = try? JSONDecoder().decode(ClipInfo.self, from: data) {
      return cached
    }
    try Task.checkCancellation()
    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    guard let track = try await asset.loadTracks(withMediaType: .video).first else {
      throw ClipError.missingVideo
    }
    // AAC padding can make the container slightly longer than the last video frame.
    let seconds = try await track.load(.timeRange).end.seconds
    guard seconds.isFinite && seconds >= 0.2 && seconds < 1e9 else { throw ClipError.badDuration }
    let duration = Int((seconds * 1000).rounded())
    let size = try await track.load(.naturalSize)
    let transform = try await track.load(.preferredTransform)
    let dimensions = CGRect(origin: .zero, size: size).applying(transform)
    guard dimensions.width >= 1, dimensions.height >= 1 else { throw ClipError.missingVideo }
    let fps = Double(try await track.load(.nominalFrameRate))
    let audio = try await asset.loadTracks(withMediaType: .audio).first
    let meter = audio.flatMap { try? AudioPeaks.read(asset, track: $0, duration: duration) }
    try Task.checkCancellation()
    let demo = ClipFiles.demo.contains(url.lastPathComponent)
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: demo ? 256 : 224, height: 144)
    let tolerance = CMTime(seconds: 1 / ((1...240).contains(fps) ? fps : 30), preferredTimescale: 60000)
    let count = demo ? 16 : min(20, max(8, duration / 700))
    var frames: [String] = []
    for index in 0..<count {
      try Task.checkCancellation()
      let time = CMTime(seconds: (Double(index) + 0.5) * seconds / Double(count), preferredTimescale: 60000)
      func frame(with window: CMTime) async throws -> CGImage {
        generator.requestedTimeToleranceBefore = window
        generator.requestedTimeToleranceAfter = window
        if #available(iOS 16.0, *) {
          return try await generator.image(at: time).image
        }
        return try generator.copyCGImage(at: time, actualTime: nil)
      }
      let image: CGImage
      do {
        image = try await frame(with: tolerance)
      } catch {
        // Variable-frame-rate captures can have gaps longer than one frame.
        try Task.checkCancellation()
        image = try await frame(with: .positiveInfinity)
      }
      let data = autoreleasepool { UIImage(cgImage: image).jpegData(compressionQuality: demo ? 0.85 : 0.72) }
      guard let jpeg = data else { throw ClipError.missingFrame }
      frames.append("data:image/jpeg;base64," + jpeg.base64EncodedString())
    }
    let result = ClipInfo(duration: duration, width: Int(dimensions.width.rounded()),
                          height: Int(dimensions.height.rounded()), fps: (1...240).contains(fps) ? fps : 30,
                          clap: meter?.clap, hasAudio: audio != nil, waveform: meter?.waveform ?? [],
                          thumbnails: frames)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try? JSONEncoder().encode(result).write(to: cache, options: .atomic)
    return result
  }
}

/// Parallel to Android's AudioClap: normalize the whole track into up to 512 bars
/// and detect onsets in 10 ms buckets during the first 15 seconds.
struct AudioPeaks {
  private var peaks = [Float](repeating: 0, count: 1500)
  private var bars: [Float]
  private let duration: Int

  init(duration: Int) {
    self.duration = duration
    bars = Array(repeating: 0, count: min(512, duration / 10 + 1))
  }

  static func read(_ asset: AVAsset, track: AVAssetTrack, duration: Int) throws -> AudioPeaks {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32,
      AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false,
    ])
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw ClipError.badReference }
    reader.add(output)
    guard reader.startReading() else { throw reader.error ?? ClipError.badReference }
    defer { reader.cancelReading() }
    var meter = AudioPeaks(duration: duration)
    while let sample = output.copyNextSampleBuffer() {
      try Task.checkCancellation()
      meter.collect(sample)
    }
    guard reader.status == .completed else { throw reader.error ?? ClipError.badReference }
    return meter
  }

  private mutating func collect(_ buffer: CMSampleBuffer) {
    guard let format = buffer.formatDescription,
          let description = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee,
          let block = CMSampleBufferGetDataBuffer(buffer) else { return }
    let count = CMSampleBufferGetNumSamples(buffer)
    let channels = Int(description.mChannelsPerFrame)
    let start = buffer.presentationTimeStamp.seconds * 1000
    let rate = description.mSampleRate
    guard rate > 0, channels > 0, start.isFinite, count > 0 else { return }
    var pcm = [Float](repeating: 0, count: count * channels)
    let status = pcm.withUnsafeMutableBytes {
      CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: $0.count, destination: $0.baseAddress!)
    }
    guard status == kCMBlockBufferNoErr else { return }
    for i in 0..<count {
      let ms = start + Double(i) * 1000 / rate
      guard ms >= 0, ms < Double(duration) else { continue }
      var peak: Float = 0
      for c in 0..<channels { peak = max(peak, abs(pcm[i * channels + c])) }
      let bar = Int(ms * Double(bars.count) / Double(duration))
      bars[bar] = max(bars[bar], peak)
      let bucket = Int(ms / 10)
      if bucket < peaks.count { peaks[bucket] = max(peaks[bucket], peak) }
    }
  }

  var waveform: [Double] {
    let highest = bars.max() ?? 0
    return bars.map { highest > 0 ? Double($0 / highest) : 0 }
  }

  var clap: Int? {
    var best: Float = 0.1
    var found: Int?
    for i in 2..<(peaks.count - 10) where peaks[i] > 0.13 {
      let prior = peaks[max(0, i - 10)..<i]
      let following = peaks[(i + 5)...(i + 10)]
      let before = prior.reduce(0, +) / Float(prior.count)
      let after = following.reduce(0, +) / Float(following.count)
      let score = peaks[i] - max(before * 2, after * 1.4)
      if score > best { best = score; found = i * 10 }
    }
    return found
  }
}
