import AVFoundation
import XCTest

final class MediaTests: XCTestCase {
  private var bundle: Bundle { Bundle(for: MediaTests.self) }

  private func demo(_ index: Int) throws -> URL {
    try XCTUnwrap(bundle.url(forResource: ClipFiles.demo[index], withExtension: nil))
  }

  func testDemoSyncAndPreviewCache() async throws {
    let wide = try demo(0)
    let a = try await ClipInfo.read(wide)
    let b = try await ClipInfo.read(demo(1))
    XCTAssertEqual(a.duration, 5000)
    XCTAssertEqual(b.duration, 6000)
    XCTAssertEqual(a.width, 1920)
    XCTAssertEqual(a.height, 1080)
    XCTAssertEqual(a.fps, 25)
    XCTAssertEqual(try XCTUnwrap(b.clap) - XCTUnwrap(a.clap), 1000)
    XCTAssertEqual(a.waveform.max(), 1)
    XCTAssertEqual(b.waveform.count, 512)
    XCTAssertEqual(a.thumbnails.count, 16)
    XCTAssertTrue(a.thumbnails.allSatisfy { $0.hasPrefix("data:image/jpeg;base64,") })
    let cached = try await ClipInfo.read(wide)
    XCTAssertEqual(cached.thumbnails, a.thumbnails)
  }

  func testDraftImportsRebaseOnCurrentContainer() throws {
    let original = try demo(1)
    let local = try ClipFiles.copySelection(original)
    defer { try? FileManager.default.removeItem(at: local) }
    let old = "file:///old/container/PocketDirectorImports/" + local.lastPathComponent
    XCTAssertEqual(try ClipFiles.resolve(old), local)
    XCTAssertThrowsError(try ClipFiles.resolve("file:///unrelated/Other.mp4"))
    XCTAssertThrowsError(try ClipFiles.resolve("https://example.com/Ramp-A-Wide.mp4"))
    ClipFiles.discardSelection(old)
    XCTAssertFalse(FileManager.default.fileExists(atPath: local.path))
    XCTAssertTrue(FileManager.default.fileExists(atPath: original.path))
  }

  func testAlternatingAnglesWithContinuousAudio() async throws {
    let plan = try EditPlan(a: demo(0).absoluteString, b: demo(1).absoluteString,
                            startA: 0, startB: 1000, trimStart: 0, trimEnd: 5000,
                            aspect: "source", resolution: 720, audio: "A", segments: [
      .init(start: 0, end: 2000, angle: "A"),
      .init(start: 2000, end: 3120, angle: "B"),
      .init(start: 3120, end: 5000, angle: "A"),
    ])
    try await checkExport(plan, width: 1280, height: 720, audio: true, length: 5000)
  }

  func testPortraitCropMutedTrim() async throws {
    let plan = try EditPlan(a: demo(0).absoluteString, b: demo(1).absoluteString,
                            startA: 0, startB: 1000, trimStart: 2000, trimEnd: 3000,
                            aspect: "9:16", resolution: 720, audio: "", segments: [
      .init(start: 2000, end: 3000, angle: "B"),
    ])
    try await checkExport(plan, width: 720, height: 1280, audio: false, length: 1000)
  }

  func testInvalidCutRejected() throws {
    let plan = EditPlan(a: "", b: "", startA: 0, startB: 0, trimStart: 0, trimEnd: 1000,
                        aspect: "1:1", resolution: 1080, audio: "B", segments: [
      .init(start: 0, end: 500, angle: "B"),
      .init(start: 600, end: 1000, angle: "A"),
    ])
    XCTAssertThrowsError(try plan.validate())
  }

  private func checkExport(_ plan: EditPlan, width: Int, height: Int, audio: Bool, length: Int) async throws {
    let output = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
    defer { try? FileManager.default.removeItem(at: output) }
    let composition = try await ClipComposition(plan, bundle: bundle)
    XCTAssertEqual(composition.video.instructions.count, plan.segments.count)
    let session = try composition.session(to: output)
    try await ClipComposition.render(session)
    let movie = try await ClipInfo.read(output)
    XCTAssertEqual(movie.width, width)
    XCTAssertEqual(movie.height, height)
    XCTAssertEqual(movie.hasAudio, audio)
    XCTAssertEqual(movie.duration, length, accuracy: 40)
    XCTAssertGreaterThan(Set(movie.thumbnails).count, 1)
    if audio { XCTAssertEqual(movie.waveform.max(), 1) }
    if plan.aspect == "source" {
      // Compare the output to the decoded source in the middle of each cut.
      // A small luma grid tolerates changes from downsampling and re-encoding.
      for cut in plan.segments {
        let t = (cut.start + cut.end) / 2
        let wide = cut.angle == "A"
        let expected = try frame(demo(wide ? 0 : 1), ms: t + (wide ? plan.startA : plan.startB))
        let actual = try frame(output, ms: t - plan.trimStart)
        let difference = zip(expected, actual).map { abs(Int($0) - Int($1)) }
        let meanError = Double(difference.reduce(0, +)) / Double(expected.count)
        XCTAssertLessThan(meanError, 10, "Unexpected frame in angle \(cut.angle)")
      }
    }
  }

  private func frame(_ file: URL, ms: Double) throws -> [UInt8] {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: file))
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    let time = CMTime(seconds: ms / 1000, preferredTimescale: 60000)
    let image = try generator.copyCGImage(at: time, actualTime: nil)
    let context = try XCTUnwrap(CGContext(data: nil, width: 32, height: 18, bitsPerComponent: 8,
                                          bytesPerRow: 32, space: CGColorSpaceCreateDeviceGray(),
                                          bitmapInfo: CGImageAlphaInfo.none.rawValue))
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: 32, height: 18))
    let data = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
    return Array(UnsafeBufferPointer(start: data, count: 32 * 18))
  }
}
