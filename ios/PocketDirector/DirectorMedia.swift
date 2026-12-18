import AVFoundation
import Photos
import PhotosUI
import React
import UniformTypeIdentifiers

@objc(DirectorMedia)
final class DirectorMedia: NSObject, PHPickerViewControllerDelegate, RCTInvalidating {
  private typealias Promise = (resolve: RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock)
  // Only access the picker and export state on the main actor. ClipAnalysis
  // and ClipComposition do their decoding on Swift's background executor.
  @MainActor private var pendingPicker: Promise?
  @MainActor private var exportTask: Task<Void, Never>?
  @MainActor private var session: AVAssetExportSession?
  @MainActor private var lastExport: URL?

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func invalidate() {
    Task { @MainActor in
      self.session?.cancelExport()
      self.exportTask?.cancel()
      self.pendingPicker = nil
    }
  }

  @objc(demo:rejecter:)
  func demo(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task {
      do {
        var clips: [[String: Any]] = []
        for name in ClipFiles.demo {
          guard let url = Bundle.main.url(forResource: name, withExtension: nil) else { throw ClipError.badReference }
          clips.append(try await ClipInfo.read(url).payload(url: url))
        }
        resolve(clips)
      } catch { reject("IMPORT", "Could not load the demo clips.", error) }
    }
  }

  @objc(restore:resolver:rejecter:)
  func restore(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock,
               rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task {
      do {
        let url = try ClipFiles.resolve(uri)
        resolve(try await ClipInfo.read(url).payload(url: url))
      } catch { reject("IMPORT", "The source video is unavailable.", error) }
    }
  }

  @objc(pick:rejecter:)
  func pick(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      guard self.pendingPicker == nil, let screen = RCTPresentedViewController() else {
        reject("PICK", "The photo picker is unavailable.", nil)
        return
      }
      var config = PHPickerConfiguration()
      config.filter = .videos
      config.selectionLimit = 1
      config.preferredAssetRepresentationMode = .current
      let picker = PHPickerViewController(configuration: config)
      picker.delegate = self
      self.pendingPicker = (resolve, reject)
      screen.present(picker, animated: true)
    }
  }

  @MainActor
  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let pending = pendingPicker else { return }
    pendingPicker = nil
    guard let provider = results.first?.itemProvider else { pending.resolve(nil); return }
    provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { url, error in
      guard let url else { pending.reject("PICK", "Could not load this selection.", error); return }
      do {
        // The picker removes its temporary file as soon as this callback returns.
        let local = try ClipFiles.copySelection(url)
        Task {
          do { pending.resolve(try await ClipInfo.read(local).payload(url: local)) }
          catch {
            try? FileManager.default.removeItem(at: local)
            pending.reject("IMPORT", "Could not read this movie.", error)
          }
        }
      } catch { pending.reject("PICK", "Could not store this movie.", error) }
    }
  }

  @objc(exportProgress:rejecter:)
  func exportProgress(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      guard let session = self.session else { resolve(nil); return }
      resolve(Int((session.progress * 100).rounded()))
    }
  }

  @objc(sameImport:other:resolver:rejecter:)
  func sameImport(_ first: String, other: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                  rejecter reject: @escaping RCTPromiseRejectBlock) {
    // PHPicker can return a different temporary path for every selection.
    // Compare local copies only when the user selects both angles.
    Task {
      guard let a = try? ClipFiles.resolve(first), let b = try? ClipFiles.resolve(other) else {
        resolve(false)
        return
      }
      resolve(FileManager.default.contentsEqual(atPath: a.path, andPath: b.path))
    }
  }

  @objc(discardImport:)
  func discardImport(_ uri: String) {
    ClipFiles.discardSelection(uri)
  }

  @objc(exportClip:resolver:rejecter:)
  func exportClip(_ options: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock,
                  rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      guard self.exportTask == nil else { reject("BUSY", "An export is already running.", nil); return }
      self.exportTask = Task { @MainActor in
        defer { self.session = nil; self.exportTask = nil }
        let access = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard access == .authorized || access == .limited else {
          reject("SAVE", "Allow Pocket Director to add videos to Photos.", nil)
          return
        }
        let output = FileManager.default.temporaryDirectory
          .appendingPathComponent("PocketDirector-\(UUID().uuidString).mp4")
        do {
          try Task.checkCancellation()
          let data = try JSONSerialization.data(withJSONObject: options)
          let plan = try JSONDecoder().decode(EditPlan.self, from: data)
          let composition = try await ClipComposition(plan)
          let session = try composition.session(to: output)
          self.session = session
          try await ClipComposition.render(session)
          try Task.checkCancellation()
        } catch {
          try? FileManager.default.removeItem(at: output)
          reject("EXPORT", "Could not export this edit.", error)
          return
        }
        do {
          try await PHPhotoLibrary.shared().performChanges {
            PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: output, options: nil)
          }
          // Photos owns a separate copy. Keep this session's local file for
          // immediate playback and sharing without reading the photo library.
          if let previous = self.lastExport { try? FileManager.default.removeItem(at: previous) }
          self.lastExport = output
          resolve(output.absoluteString)
        } catch {
          try? FileManager.default.removeItem(at: output)
          reject("SAVE", "Could not add the export to Photos.", error)
        }
      }
    }
  }

  @objc(share:resolver:rejecter:)
  func share(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock,
             rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      guard let output = self.lastExport, output.absoluteString == uri,
            FileManager.default.fileExists(atPath: output.path),
            let screen = RCTPresentedViewController() else {
        reject("SHARE", "This export is no longer available.", nil)
        return
      }
      let sheet = UIActivityViewController(activityItems: [output], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = screen.view
      sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX,
                                                               y: screen.view.bounds.midY, width: 1, height: 1)
      screen.present(sheet, animated: true) { resolve(nil) }
    }
  }
}
