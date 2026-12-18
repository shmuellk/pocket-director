import AVFoundation

/// The JS timeline uses milliseconds relative to the overlap of both clips.
/// Decode before crossing queues so only immutable values enter the renderer.
struct EditPlan: Decodable {
  struct Segment: Decodable {
    let start: Double
    let end: Double
    let angle: String
  }

  let a: String
  let b: String
  let startA: Double
  let startB: Double
  let trimStart: Double
  let trimEnd: Double
  let aspect: String
  let resolution: Int
  let audio: String
  let segments: [Segment]

  func validate() throws {
    guard [720, 1080].contains(resolution), ["source", "16:9", "9:16", "1:1"].contains(aspect),
          ["A", "B", ""].contains(audio), !segments.isEmpty,
          [startA, startB, trimStart, trimEnd].allSatisfy({ $0.isFinite && $0 >= 0 && $0 < 1e12 }),
          trimStart < trimEnd else { throw ClipError.invalidEdit }
    var cursor = trimStart
    for segment in segments {
      guard segment.start == cursor, segment.end > cursor, segment.end <= trimEnd,
            segment.angle == "A" || segment.angle == "B" else { throw ClipError.invalidEdit }
      cursor = segment.end
    }
    guard cursor == trimEnd else { throw ClipError.invalidEdit }
  }

  func size(for source: CGSize) -> CGSize {
    let height = CGFloat(resolution)
    let width = height * 16 / 9
    switch aspect {
    case "16:9": return CGSize(width: width, height: height)
    case "9:16": return CGSize(width: height, height: width)
    case "1:1": return CGSize(width: height, height: height)
    default:
      let scale = min(width / max(source.width, source.height), height / min(source.width, source.height))
      func even(_ value: CGFloat) -> CGFloat { max(2, floor(value * scale / 2) * 2) }
      return CGSize(width: even(source.width), height: even(source.height))
    }
  }
}

private func time(_ milliseconds: Double) -> CMTime {
  CMTime(seconds: milliseconds / 1000, preferredTimescale: 1_000_000)
}

private struct AngleSource {
  let asset: AVURLAsset
  let video: AVAssetTrack
  let bounds: CGRect
  let orientation: CGAffineTransform
  let duration: CMTime
  let offset: Double

  init(uri: String, offset: Double, bundle: Bundle) async throws {
    let url = try ClipFiles.resolve(uri, bundle: bundle)
    asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw ClipError.missingVideo }
    video = track
    let size = try await video.load(.naturalSize)
    orientation = try await video.load(.preferredTransform)
    bounds = CGRect(origin: .zero, size: size).applying(orientation)
    guard bounds.width > 0, bounds.height > 0 else { throw ClipError.missingVideo }
    duration = try await video.load(.timeRange).end
    self.offset = offset
  }

  // First orient the encoded frame, then center it in the same box as the preview.
  func transform(to size: CGSize, crop: Bool) -> CGAffineTransform {
    let x = size.width / bounds.width, y = size.height / bounds.height
    let scale = crop ? max(x, y) : min(x, y)
    let shift = CGAffineTransform(translationX: size.width / 2 - bounds.midX * scale,
                                  y: size.height / 2 - bounds.midY * scale)
    return orientation.concatenating(CGAffineTransform(scaleX: scale, y: scale)).concatenating(shift)
  }
}

struct ClipComposition {
  let timeline: AVMutableComposition
  let video: AVMutableVideoComposition

  init(_ plan: EditPlan, bundle: Bundle = .main) async throws {
    try plan.validate()
    let first = try await AngleSource(uri: plan.a, offset: plan.startA, bundle: bundle)
    let second = try await AngleSource(uri: plan.b, offset: plan.startB, bundle: bundle)
    let size = plan.size(for: first.bounds.size)
    let result = AVMutableComposition()
    var tracks: [String: AVMutableCompositionTrack] = [:]
    var instructions: [AVMutableVideoCompositionInstruction] = []

    // One composition track per source avoids mixing rotations and codecs in
    // the same track. Instructions select exactly one camera for each interval.
    for segment in plan.segments {
      try Task.checkCancellation()
      let source = segment.angle == "A" ? first : second
      if tracks[segment.angle] == nil {
        tracks[segment.angle] = result.addMutableTrack(withMediaType: .video,
                                                       preferredTrackID: kCMPersistentTrackID_Invalid)
      }
      guard let track = tracks[segment.angle] else { throw ClipError.failedToExport }
      let at = time(segment.start - plan.trimStart)
      let stop = time(segment.end - plan.trimStart)
      let begin = time(source.offset + segment.start)
      let finish = time(source.offset + segment.end)
      // The app rounds source durations to the nearest millisecond.
      guard begin < source.duration, finish <= source.duration + time(1) else { throw ClipError.invalidEdit }
      let range = CMTimeRange(start: begin, end: min(finish, source.duration))
      try track.insertTimeRange(range, of: source.video, at: at)
      let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
      layer.setTransform(source.transform(to: size, crop: plan.aspect != "source"), at: at)
      let instruction = AVMutableVideoCompositionInstruction()
      instruction.timeRange = CMTimeRange(start: at, end: stop)
      instruction.layerInstructions = [layer]
      instructions.append(instruction)
    }

    if !plan.audio.isEmpty {
      // Insert one uninterrupted audio source. Offset and trim apply once even
      // if the selected camera is absent from the visible sequence.
      let source = plan.audio == "A" ? first : second
      guard let track = try await source.asset.loadTracks(withMediaType: .audio).first,
            let destination = result.addMutableTrack(withMediaType: .audio,
                                                     preferredTrackID: kCMPersistentTrackID_Invalid)
      else { throw ClipError.invalidEdit }
      let start = time(source.offset + plan.trimStart)
      let requested = CMTimeRange(start: start, end: time(source.offset + plan.trimEnd))
      let available = try await track.load(.timeRange)
      let range = CMTimeRangeGetIntersection(requested, otherRange: available)
      if range.duration > .zero { try destination.insertTimeRange(range, of: track, at: range.start - start) }
    }

    let render = AVMutableVideoComposition()
    render.renderSize = size
    let fps = try await first.video.load(.nominalFrameRate)
    let rate = (1...240).contains(fps) ? min(fps, 60) : 30
    render.frameDuration = CMTime(seconds: 1 / Double(rate), preferredTimescale: 60_000)
    render.instructions = instructions
    timeline = result
    video = render
  }

  func session(to output: URL) throws -> AVAssetExportSession {
    guard let session = AVAssetExportSession(asset: timeline, presetName: AVAssetExportPresetHighestQuality),
          session.supportedFileTypes.contains(.mp4) else { throw ClipError.failedToExport }
    session.videoComposition = video
    session.outputFileType = .mp4
    session.outputURL = output
    session.shouldOptimizeForNetworkUse = true
    return session
  }

  static func render(_ session: AVAssetExportSession) async throws {
    try Task.checkCancellation()
    await session.export()
    guard session.status == .completed else { throw session.error ?? ClipError.failedToExport }
  }
}
