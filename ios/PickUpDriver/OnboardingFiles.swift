import Foundation
import React

@objc(OnboardingFiles)
final class OnboardingFiles: NSObject {
  private let files = FileManager.default
  private let worker = DispatchQueue(label: "driver.onboarding-files")
  private var directory: URL {
    files.temporaryDirectory.appendingPathComponent("driver-kyc-uploads", isDirectory: true)
  }

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private func pickerFile(_ uri: String, under parent: URL) -> URL? {
    guard let url = URL(string: uri), url.isFileURL, url.host == nil || url.host == "",
          UUID(uuidString: url.deletingPathExtension().lastPathComponent) != nil,
          ["jpg", "jpeg", "png", "gif"].contains(url.pathExtension.lowercased()),
          url.deletingLastPathComponent().resolvingSymlinksInPath().path == parent.resolvingSymlinksInPath().path,
          (try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) != true else {
      return nil
    }
    return url
  }

  @objc(stageTemporary:resolver:rejecter:)
  func stageTemporary(
    _ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    worker.async {
      guard let source = self.pickerFile(uri, under: self.files.temporaryDirectory) else {
        reject("FILE_UNAVAILABLE", "The selected photo could not be prepared.", nil)
        return
      }
      let target = self.directory.appendingPathComponent(source.lastPathComponent)
      do {
        try self.files.createDirectory(at: self.directory, withIntermediateDirectories: true,
                                       attributes: [.protectionKey: FileProtectionType.complete])
        try self.files.moveItem(at: source, to: target)
        do {
          try self.files.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: target.path)
        } catch {
          try? self.files.removeItem(at: target)
          throw error
        }
        resolve(target.absoluteString)
      } catch {
        reject("FILE_UNAVAILABLE", "The selected photo could not be prepared.", nil)
      }
    }
  }

  @objc(removeTemporary:resolver:rejecter:)
  func removeTemporary(
    _ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    worker.async {
      if let url = self.pickerFile(uri, under: self.directory) ?? self.pickerFile(uri, under: self.files.temporaryDirectory) {
        do {
          if self.files.fileExists(atPath: url.path) { try self.files.removeItem(at: url) }
        } catch {
          reject("FILE_UNAVAILABLE", "The temporary photo could not be removed.", nil)
          return
        }
      }
      resolve(nil)
    }
  }

  @objc(pruneTemporary:rejecter:)
  func pruneTemporary(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    worker.async {
      let urls = (try? self.files.contentsOfDirectory(at: self.directory,
                                                      includingPropertiesForKeys: [.creationDateKey])) ?? []
      let cutoff = Date().addingTimeInterval(-3600)
      for url in urls {
        if let created = try? url.resourceValues(forKeys: [.creationDateKey]).creationDate, created < cutoff {
          try? self.files.removeItem(at: url)
        }
      }
      resolve(nil)
    }
  }
}
