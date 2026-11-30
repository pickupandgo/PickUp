import Foundation
import ImageIO
import React
import UIKit

private enum PreviewFailure: String, Error {
  case unavailable = "PREVIEW_UNAVAILABLE"
  case expired = "EXPIRED"
  case unsupported = "UNSUPPORTED"
}

// The response is bounded during transfer and retained only in memory.
private final class PreviewDownload: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private static let maxBytes = 25 * 1024 * 1024
  private var bytes = Data()
  private var failure: PreviewFailure?
  private let completion: (Result<Data, Error>) -> Void

  init(completion: @escaping (Result<Data, Error>) -> Void) {
    self.completion = completion
  }

  func start(_ url: URL, queue: OperationQueue) -> URLSessionDataTask {
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.timeoutIntervalForRequest = 15
    config.timeoutIntervalForResource = 20
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
    request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
    let session = URLSession(configuration: config, delegate: self, delegateQueue: queue)
    let task = session.dataTask(with: request)
    task.resume()
    session.finishTasksAndInvalidate()
    return task
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    let status = (response as? HTTPURLResponse)?.statusCode
    guard status == 200, response.expectedContentLength <= Int64(Self.maxBytes) else {
      failure = status == 401 || status == 403 ? .expired : .unavailable
      completionHandler(.cancel)
      return
    }
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard failure == nil, data.count <= Self.maxBytes - bytes.count else {
      failure = .unavailable
      dataTask.cancel()
      return
    }
    bytes.append(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    if let failure {
      completion(.failure(failure))
    } else if let error {
      completion(.failure(error))
    } else {
      completion(.success(bytes))
    }
    bytes.removeAll()
  }
}

@objc(PrivateDocuments)
final class PrivateDocuments: NSObject {
  private enum Content {
    case image(CGImageSource)
    case pdf(CGPDFDocument)
  }

  private struct Document {
    let content: Content
    let pages: [CGSize]
    let expiry: DispatchTime
    let sourceBytes: Int
  }

  private let worker = DispatchQueue(label: "driver.private-documents")
  private let downloads = OperationQueue()
  private var tasks: [String: URLSessionDataTask] = [:]
  private var documents: [String: Document] = [:]
  private var handles: [String] = []
  // Accessed on the main thread.
  private var screenProtected = false
  private weak var cover: UIView?

  override init() {
    super.init()
    downloads.maxConcurrentOperationCount = 1
    downloads.underlyingQueue = worker
    NotificationCenter.default.addObserver(
      self, selector: #selector(resigning), name: UIApplication.willResignActiveNotification, object: nil
    )
    NotificationCenter.default.addObserver(
      self, selector: #selector(activated), name: UIApplication.didBecomeActiveNotification, object: nil
    )
  }

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(open:mime:ttlMs:resolver:rejecter:)
  func open(
    _ value: String, mime: String, ttlMs: Double,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let url = URL(string: value), url.scheme == "https", url.host != nil,
          url.user == nil, url.password == nil, ttlMs.isFinite, ttlMs > 0 else {
      reject(PreviewFailure.unavailable.rawValue, "Private preview could not be opened.", nil)
      return
    }
    guard ["image/jpeg", "image/png", "application/pdf"].contains(mime) else {
      reject(PreviewFailure.unsupported.rawValue, "Unsupported document type.", nil)
      return
    }
    let expiry = DispatchTime.now() + .milliseconds(Int(min(ttlMs, 60_000)))
    DispatchQueue.main.async {
      guard UIApplication.shared.applicationState == .active else {
        reject(PreviewFailure.expired.rawValue, "Private preview expired.", nil)
        return
      }
      self.worker.async {
        let handle = UUID().uuidString
        guard self.tasks.count < 8 else {
          reject(PreviewFailure.unavailable.rawValue, "Too many previews. Try again.", nil)
          return
        }
        let download = PreviewDownload { [weak self] result in
          guard let self, self.tasks.removeValue(forKey: handle) != nil,
                DispatchTime.now() < expiry else {
            reject(PreviewFailure.expired.rawValue, "Private preview expired.", nil)
            return
          }
          do {
            let bytes = try result.get()
            let (content, pages) = try Self.read(bytes, mime: mime)
            guard DispatchTime.now() < expiry else { throw PreviewFailure.expired }
            // Keep the most recent previews within both count and byte budgets.
            let resident = self.documents.values.reduce(0) { $0 + $1.sourceBytes }
            var remaining = resident
            while let oldest = self.handles.first,
                  self.handles.count >= 8 || remaining + bytes.count > 32 * 1024 * 1024 {
              self.handles.removeFirst()
              remaining -= self.documents.removeValue(forKey: oldest)?.sourceBytes ?? 0
            }
            self.documents[handle] = Document(content: content, pages: pages, expiry: expiry, sourceBytes: bytes.count)
            self.handles.append(handle)
            resolve(["handle": handle, "pageCount": pages.count, "pages": pages.map {
              ["width": $0.width, "height": $0.height]
            }])
          } catch {
            reject((error as? PreviewFailure ?? .unavailable).rawValue, "Private preview could not be opened.", nil)
          }
        }
        self.tasks[handle] = download.start(url, queue: self.downloads)
        self.worker.asyncAfter(deadline: expiry) {
          self.tasks.removeValue(forKey: handle)?.cancel()
          self.documents.removeValue(forKey: handle)
          self.handles.removeAll { $0 == handle }
        }
      }
    }
  }

  private static func read(_ bytes: Data, mime: String) throws -> (Content, [CGSize]) {
    if mime == "application/pdf" {
      guard let provider = CGDataProvider(data: bytes as CFData), let pdf = CGPDFDocument(provider),
            (!pdf.isEncrypted || pdf.isUnlocked), (1...200).contains(pdf.numberOfPages) else {
        throw PreviewFailure.unsupported
      }
      let pages = try (1...pdf.numberOfPages).map { index -> CGSize in
        guard let page = pdf.page(at: index) else { throw PreviewFailure.unsupported }
        let size = page.getBoxRect(.mediaBox).size
        let angle = abs(page.rotationAngle) % 180
        guard size.width.isFinite, size.height.isFinite, size.width > 0, size.height > 0 else {
          throw PreviewFailure.unsupported
        }
        return angle == 90 ? CGSize(width: size.height, height: size.width) : size
      }
      return (.pdf(pdf), pages)
    }

    let options = [kCGImageSourceShouldCache: false] as CFDictionary
    let expected = mime == "image/jpeg" ? "public.jpeg" : "public.png"
    guard let source = CGImageSourceCreateWithData(bytes as CFData, options),
          let type = CGImageSourceGetType(source), (type as String) == expected,
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, options) as? [String: Any],
          let width = (properties[kCGImagePropertyPixelWidth as String] as? NSNumber)?.doubleValue,
          let height = (properties[kCGImagePropertyPixelHeight as String] as? NSNumber)?.doubleValue,
          width > 0, height > 0, width * height <= 80_000_000 else {
      throw PreviewFailure.unsupported
    }
    let orientation = (properties[kCGImagePropertyOrientation as String] as? NSNumber)?.intValue ?? 1
    let upright = CGSize(width: CGFloat(width), height: CGFloat(height))
    let size = (5...8).contains(orientation)
      ? CGSize(width: upright.height, height: upright.width)
      : upright
    return (.image(source), [size])
  }

  @objc(render:pageIndex:requestedWidth:resolver:rejecter:)
  func render(
    _ handle: String, pageIndex: Int, requestedWidth: Int,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    worker.async {
      guard let document = self.documents[handle], DispatchTime.now() < document.expiry,
            document.pages.indices.contains(pageIndex) else {
        reject("PAGE_UNAVAILABLE", "Private document page could not be rendered.", nil)
        return
      }
      let pageSize = document.pages[pageIndex]
      let scale = min(CGFloat(min(1800, max(100, requestedWidth))) / pageSize.width, 3600 / pageSize.height)
      let size = CGSize(width: max(1, (pageSize.width * scale).rounded()), height: max(1, (pageSize.height * scale).rounded()))
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      format.opaque = true
      let renderer = UIGraphicsImageRenderer(size: size, format: format)
      let renderPage: (CGContext) -> Void
      switch document.content {
      case .image(let source):
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
          kCGImageSourceCreateThumbnailFromImageAlways: true,
          kCGImageSourceCreateThumbnailWithTransform: true,
          kCGImageSourceThumbnailMaxPixelSize: Int(max(size.width, size.height)),
          kCGImageSourceShouldCache: false,
        ] as CFDictionary) else {
          reject("PAGE_UNAVAILABLE", "Private image could not be rendered.", nil)
          return
        }
        renderPage = { _ in UIImage(cgImage: image).draw(in: CGRect(origin: .zero, size: size)) }
      case .pdf(let pdf):
        guard let page = pdf.page(at: pageIndex + 1) else {
          reject("PAGE_UNAVAILABLE", "Private PDF page could not be rendered.", nil)
          return
        }
        renderPage = { context in
          context.translateBy(x: 0, y: size.height)
          context.scaleBy(x: 1, y: -1)
          context.concatenate(page.getDrawingTransform(.mediaBox, rect: CGRect(origin: .zero, size: size),
                                                       rotate: 0, preserveAspectRatio: true))
          context.drawPDFPage(page)
        }
      }
      let data = renderer.pngData { rendering in
        rendering.cgContext.setFillColor(UIColor.white.cgColor)
        rendering.cgContext.fill(CGRect(origin: .zero, size: size))
        renderPage(rendering.cgContext)
      }
      guard DispatchTime.now() < document.expiry else {
        reject("PAGE_UNAVAILABLE", "Private preview expired.", nil)
        return
      }
      resolve("data:image/png;base64," + data.base64EncodedString())
    }
  }

  @objc func clear() {
    worker.async {
      self.tasks.values.forEach { $0.cancel() }
      self.tasks.removeAll()
      self.documents.removeAll()
      self.handles.removeAll()
    }
  }

  @objc(secureScreen:)
  func secureScreen(_ enabled: Bool) {
    DispatchQueue.main.async {
      self.screenProtected = enabled
      if UIApplication.shared.applicationState == .active {
        self.activated()
      } else if enabled {
        self.resigning()
      }
    }
  }

  @objc private func resigning() {
    if screenProtected, cover == nil, let window = (UIApplication.shared.delegate as? AppDelegate)?.window {
      let cover = UIView(frame: window.bounds)
      cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      cover.backgroundColor = .systemBackground
      window.addSubview(cover)
      self.cover = cover
    }
    clear()
  }

  @objc private func activated() {
    cover?.removeFromSuperview()
  }
}
