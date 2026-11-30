import CoreLocation
import FirebaseAuth
import Foundation

struct DriverLocationFix {
  let location: CLLocation

  var capturedAt: Int64 { Int64(location.timestamp.timeIntervalSince1970 * 1_000) }

  var isFresh: Bool {
    let age = Date().timeIntervalSince(location.timestamp)
    return CLLocationCoordinate2DIsValid(location.coordinate)
      && (0...100).contains(location.horizontalAccuracy)
      && (-5...30).contains(age)
  }

  var payload: [String: Any] {
    ["latitude": location.coordinate.latitude, "longitude": location.coordinate.longitude,
     "accuracy": location.horizontalAccuracy, "capturedAt": capturedAt]
  }

  var eventBody: [String: Any] {
    var body = payload
    body.removeValue(forKey: "capturedAt")
    body["timestamp"] = capturedAt
    body["altitude"] = location.altitude
    body["speed"] = max(0, location.speed)
    body["bearing"] = location.course
    body["provider"] = "core-location"
    return body
  }
}

private final class LocationRedirectHandler: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest,
                  completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

/// Main-queue state. The native session owns the request even if the JS runtime is suspended.
final class DriverLocationPublisher {
  let origin: URL
  let uid: String
  let tripId: String?

  private let url: URL
  private let reportError: (String, Bool) -> Void
  private let session: URLSession
  private var active = true
  private var pending: DriverLocationFix?
  private var inFlight: DriverLocationFix?
  private var attempt = UUID()
  private var task: URLSessionDataTask?
  private var scheduled: DispatchWorkItem?
  private var tokenTimeout: DispatchWorkItem?
  private var notBefore: TimeInterval = 0
  private var retryDelay: TimeInterval = 2
  private var processedThrough: Int64 = 0
  private var lastAcknowledged: Date?
  private let startedAt = Date()

  static func httpsOrigin(_ input: String?) -> URL? {
    guard let input, let parts = URLComponents(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
          parts.scheme?.lowercased() == "https", let host = parts.host,
          host.range(of: "^[A-Za-z0-9.-]+$", options: .regularExpression) != nil,
          parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
          parts.path == "" || parts.path == "/" else { return nil }
    var origin = parts
    origin.path = ""
    return origin.url
  }

  init(origin: URL, uid: String, tripId: String?, reportError: @escaping (String, Bool) -> Void) {
    self.origin = origin
    self.uid = uid
    self.tripId = tripId
    self.url = origin.appendingPathComponent("drivers").appendingPathComponent(uid).appendingPathComponent("location")
    self.reportError = reportError
    let config = URLSessionConfiguration.ephemeral
    config.timeoutIntervalForRequest = 10
    config.timeoutIntervalForResource = 15
    config.requestCachePolicy = .reloadIgnoringLocalCacheData
    config.httpShouldSetCookies = false
    session = URLSession(configuration: config, delegate: LocationRedirectHandler(), delegateQueue: nil)
  }

  var health: String {
    guard active else { return "DISCONNECTED" }
    if let lastAcknowledged {
      return Date().timeIntervalSince(lastAcknowledged) <= 30 ? "CONNECTED" : "STALE"
    }
    return Date().timeIntervalSince(startedAt) <= 30 ? "RECONNECTING" : "STALE"
  }

  func offer(_ fix: DriverLocationFix) {
    guard active, fix.isFresh, fix.capturedAt > processedThrough,
          fix.capturedAt > (pending?.capturedAt ?? 0),
          fix.capturedAt > (inFlight?.capturedAt ?? 0) else { return }
    pending = fix
    schedule()
  }

  func stop() {
    active = false
    scheduled?.cancel()
    tokenTimeout?.cancel()
    task?.cancel()
    session.invalidateAndCancel()
    pending = nil
    inFlight = nil
  }

  private func schedule() {
    guard active, scheduled == nil, inFlight == nil, pending != nil else { return }
    let delay = max(0, notBefore - ProcessInfo.processInfo.systemUptime)
    let work = DispatchWorkItem { [weak self] in self?.startNext() }
    scheduled = work
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
  }

  private func startNext() {
    scheduled = nil
    guard active, let fix = pending else { return }
    pending = nil
    guard fix.isFresh else { return }
    inFlight = fix
    authorize(fix, forceRefresh: false)
  }

  private func authorize(_ fix: DriverLocationFix, forceRefresh: Bool) {
    guard let user = Auth.auth().currentUser, user.uid == uid else {
      stop()
      reportError("Driver sign-in changed. Location sharing stopped.", true)
      return
    }
    let ticket = UUID()
    attempt = ticket
    let timeout = DispatchWorkItem { [weak self] in
      guard let self, self.active, self.attempt == ticket else { return }
      self.finish(fix, retry: true)
    }
    tokenTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 10, execute: timeout)
    user.getIDTokenForcingRefresh(forceRefresh) { [weak self] token, _ in
      DispatchQueue.main.async {
        guard let self, self.active, self.attempt == ticket else { return }
        self.tokenTimeout?.cancel()
        self.tokenTimeout = nil
        guard Auth.auth().currentUser?.uid == self.uid else {
          self.stop()
          self.reportError("Driver sign-in changed. Location sharing stopped.", true)
          return
        }
        guard fix.isFresh else { self.finish(fix, retry: false); return }
        guard let token else { self.finish(fix, retry: true); return }
        self.send(fix, token: token, ticket: ticket, refreshed: forceRefresh)
      }
    }
  }

  private func send(_ fix: DriverLocationFix, token: String, ticket: UUID, refreshed: Bool) {
    var body = fix.payload
    if let tripId { body["tripId"] = tripId }
    guard let data = try? JSONSerialization.data(withJSONObject: body) else {
      finish(fix, retry: false)
      return
    }
    var request = URLRequest(url: url)
    request.httpMethod = "PATCH"
    request.httpBody = data
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    task = session.dataTask(with: request) { [weak self] data, response, _ in
      DispatchQueue.main.async {
        guard let self, self.active, self.attempt == ticket else { return }
        self.task = nil
        guard Auth.auth().currentUser?.uid == self.uid else {
          self.stop()
          self.reportError("Driver sign-in changed. Location sharing stopped.", true)
          return
        }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401 && !refreshed {
          if fix.isFresh { self.authorize(fix, forceRefresh: true) }
          else { self.finish(fix, retry: false) }
        } else if code == 401 || code == 403 {
          self.stop()
          self.reportError("Engine could not authorize location sharing.", true)
        } else if (200...299).contains(code),
                  let data, let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  reply["success"] as? Bool == true, let driver = reply["driver"] as? [String: Any],
                  let accepted = driver["accepted"] as? Bool {
          if accepted { self.lastAcknowledged = fix.location.timestamp }
          self.finish(fix, retry: false)
        } else {
          let retry = code == 0 || code == 429 || code >= 500
          if !retry { self.reportError("Engine did not confirm the location update.", false) }
          self.finish(fix, retry: retry)
        }
      }
    }
    task?.resume()
  }

  private func finish(_ fix: DriverLocationFix, retry: Bool) {
    attempt = UUID()
    tokenTimeout?.cancel()
    tokenTimeout = nil
    inFlight = nil
    let now = ProcessInfo.processInfo.systemUptime
    if retry {
      if pending == nil && fix.isFresh { pending = fix }
      notBefore = now + retryDelay
      retryDelay = min(15, retryDelay * 2)
    } else {
      processedThrough = max(processedThrough, fix.capturedAt)
      notBefore = now + 5
      retryDelay = 2
    }
    schedule()
  }
}
