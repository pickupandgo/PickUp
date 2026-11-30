import CoreLocation
import FirebaseAuth
import React
import UIKit

@objc(PickUpLocationModule)
final class DriverLocationModule: RCTEventEmitter, CLLocationManagerDelegate {
  private typealias FixRequest = (resolve: RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock)
  private struct Fence {
    let center: CLLocation
    let radius: Double
    var inside = false
  }

  private let onlineKey = "driver.location.online-owner"
  private var owner: String?
  private var authHandle: AuthStateDidChangeListenerHandle?
  private var publisher: DriverLocationPublisher?
  private var foregroundTracking = false
  private var observing = false
  private var invalidated = false
  private var lastFix: DriverLocationFix?
  private var fixRequests: [UUID: FixRequest] = [:]
  private var permissionRequests: [RCTPromiseResolveBlock] = []
  private var fences: [String: Fence] = [:]

  private lazy var manager: CLLocationManager = {
    let manager = CLLocationManager()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.activityType = .automotiveNavigation
    manager.pausesLocationUpdatesAutomatically = false
    return manager
  }()

  override func supportedEvents() -> [String]! {
    ["onLocationUpdate", "onLocationError", "onTrackingStateChanged", "onGeofenceEvent", "onGeofenceError"]
  }

  override func startObserving() { DispatchQueue.main.async { self.observing = true } }
  override func stopObserving() { DispatchQueue.main.async { self.observing = false } }

  override func invalidate() {
    super.invalidate()
    DispatchQueue.main.async {
      self.invalidated = true
      self.observing = false
      if let handle = self.authHandle { Auth.auth().removeStateDidChangeListener(handle) }
      self.authHandle = nil
      self.stopAllLocation()
    }
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    if observing && !invalidated { sendEvent(withName: name, body: body) }
  }

  @discardableResult
  private func syncOwner() -> String? {
    guard !invalidated else { return nil }
    let current = Auth.auth().currentUser?.uid
    if current != owner {
      if let owner, UserDefaults.standard.string(forKey: onlineKey) == owner {
        UserDefaults.standard.removeObject(forKey: onlineKey)
      }
      owner = current
      stopAllLocation()
    }
    if authHandle == nil {
      authHandle = Auth.auth().addStateDidChangeListener { [weak self] _, _ in
        DispatchQueue.main.async { self?.syncOwner() }
      }
    }
    return current
  }

  private var permission: String {
    switch manager.authorizationStatus {
    case .notDetermined: return "not_determined"
    case .restricted, .denied: return "permanently_denied"
    case .authorizedAlways, .authorizedWhenInUse:
      return manager.accuracyAuthorization == .fullAccuracy ? "granted" : "denied"
    @unknown default: return "denied"
    }
  }

  private func emitTrackingState() {
    let state: String
    if publisher == nil && !foregroundTracking { state = "stopped" }
    else if UIApplication.shared.applicationState == .background { state = "background_tracking" }
    else { state = "tracking" }
    emit("onTrackingStateChanged", ["state": state])
  }

  private func stopPublishing() {
    publisher?.stop()
    publisher = nil
    manager.allowsBackgroundLocationUpdates = false
    if !foregroundTracking && fixRequests.isEmpty { manager.stopUpdatingLocation() }
    emitTrackingState()
  }

  private func stopAllLocation(clearFences: Bool = true) {
    foregroundTracking = false
    lastFix = nil
    if clearFences { fences.removeAll() }
    let fixes = Array(fixRequests.values)
    fixRequests.removeAll()
    fixes.forEach { $0.reject("LOCATION_UNAVAILABLE", "Location session was stopped.", nil) }
    stopPublishing()
  }

  @objc func getOnlinePreference(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let uid = self.syncOwner() else { resolve(false); return }
      resolve(UserDefaults.standard.string(forKey: self.onlineKey) == uid)
    }
  }

  @objc func setOnlinePreference(_ online: Bool, resolver resolve: @escaping RCTPromiseResolveBlock,
                                 rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let uid = self.syncOwner() else {
        if online { reject("TRACKING_UNAVAILABLE", "Sign in to go online.", nil) }
        else { resolve(false) }
        return
      }
      if online { UserDefaults.standard.set(uid, forKey: self.onlineKey) }
      else if UserDefaults.standard.string(forKey: self.onlineKey) == uid {
        UserDefaults.standard.removeObject(forKey: self.onlineKey)
      }
      resolve(online)
    }
  }

  @objc func configurePublishing(_ enabled: Bool, tripId: String?, engineBaseURL: String?,
                                  resolver resolve: @escaping RCTPromiseResolveBlock,
                                  rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard enabled else { self.stopPublishing(); resolve(false); return }
      guard let uid = self.syncOwner(), uid.range(of: "^[A-Za-z0-9_-]{1,128}$", options: .regularExpression) != nil,
            let origin = DriverLocationPublisher.httpsOrigin(engineBaseURL),
            tripId == nil || UUID(uuidString: tripId ?? "") != nil else {
        self.stopPublishing()
        reject("TRACKING_UNAVAILABLE", "Sign in and verify the Driver Engine configuration.", nil)
        return
      }
      guard self.permission == "granted" else {
        self.stopPublishing()
        reject("PERMISSION_DENIED", "Allow precise location in iPhone Settings to share your live location.", nil)
        return
      }
      let previous = self.publisher
      if let previous, previous.origin == origin, previous.uid == uid, previous.tripId == tripId {
        resolve(true)
        return
      }
      guard previous != nil || UIApplication.shared.applicationState == .active else {
        reject("TRACKING_UNAVAILABLE", "Open MultipleRide Partner to resume live location.", nil)
        return
      }
      previous?.stop()
      self.publisher = DriverLocationPublisher(origin: origin, uid: uid, tripId: tripId) { [weak self] message, fatal in
        if fatal { self?.stopPublishing() }
        self?.emit("onLocationError", ["code": "SERVICE_FAILURE", "message": message])
      }
      self.manager.showsBackgroundLocationIndicator = true
      self.manager.allowsBackgroundLocationUpdates = true
      self.manager.startUpdatingLocation()
      self.emitTrackingState()
      if let fix = self.lastFix { self.publisher?.offer(fix) }
      resolve(true)
    }
  }

  @objc func getConnectionHealth(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.publisher?.health ?? "DISCONNECTED") }
  }

  @objc func getPermissionStatus(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.permission) }
  }

  @objc func requestLocationPermission(_ resolve: @escaping RCTPromiseResolveBlock,
                                       rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let permission = self.permission
      guard permission == "not_determined" else { resolve(permission); return }
      guard UIApplication.shared.applicationState == .active else {
        reject("PERMISSION_DENIED", "Open MultipleRide Partner to grant location access.", nil)
        return
      }
      self.permissionRequests.append(resolve)
      if self.permissionRequests.count == 1 { self.manager.requestWhenInUseAuthorization() }
    }
  }

  @objc func hasBackgroundPermission(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.permission == "granted") }
  }

  @objc func isProviderEnabled(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async { resolve(CLLocationManager.locationServicesEnabled()) }
  }

  @objc func getCurrentLocation(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.syncOwner() != nil, self.permission == "granted" else {
        reject("PERMISSION_DENIED", "Precise location is unavailable. Check iPhone Settings.", nil)
        return
      }
      if let fix = self.lastFix, fix.isFresh { resolve(fix.eventBody); return }
      let ticket = UUID()
      self.fixRequests[ticket] = (resolve, reject)
      if self.fixRequests.count == 1 && self.publisher == nil && !self.foregroundTracking {
        self.manager.startUpdatingLocation()
      }
      DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in
        guard let self, let request = self.fixRequests.removeValue(forKey: ticket) else { return }
        request.reject("TIMEOUT", "A fresh GPS fix is unavailable. Try again in an open area.", nil)
        if self.fixRequests.isEmpty && self.publisher == nil && !self.foregroundTracking {
          self.manager.stopUpdatingLocation()
        }
      }
    }
  }

  @objc func startTracking(_ config: NSDictionary?, resolver resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.syncOwner() != nil, self.permission == "granted" else {
        reject("PERMISSION_DENIED", "Allow precise location to show your position.", nil)
        return
      }
      self.foregroundTracking = true
      self.manager.startUpdatingLocation()
      self.emitTrackingState()
      resolve(true)
    }
  }

  @objc func stopTracking(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.foregroundTracking = false
      if self.publisher == nil && self.fixRequests.isEmpty { self.manager.stopUpdatingLocation() }
      self.emitTrackingState()
      resolve(true)
    }
  }

  @objc func isTracking(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.foregroundTracking || self.publisher != nil) }
  }

  @objc func isForegroundServiceRunning(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.publisher != nil) }
  }

  @objc func addGeofence(_ request: NSDictionary, resolver resolve: @escaping RCTPromiseResolveBlock,
                         rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.syncOwner() != nil, let id = request["id"] as? String, !id.isEmpty,
            let lat = request["latitude"] as? Double, let lng = request["longitude"] as? Double,
            (-90...90).contains(lat), (-180...180).contains(lng) else {
        reject("GEOFENCE_FAILURE", "The delivery stop location is unavailable.", nil)
        return
      }
      let radius = request["radiusMeters"] as? Double ?? 100
      guard radius.isFinite && radius > 0 else {
        reject("GEOFENCE_FAILURE", "The delivery stop radius is invalid.", nil)
        return
      }
      self.fences[id] = Fence(center: CLLocation(latitude: lat, longitude: lng), radius: radius)
      resolve(true)
    }
  }

  @objc func removeGeofence(_ id: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                            rejecter _: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { self.fences.removeValue(forKey: id); resolve(true) }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = permission
    if status != "not_determined" {
      let requests = permissionRequests
      permissionRequests.removeAll()
      requests.forEach { $0(status) }
    }
    if status != "granted" && (publisher != nil || foregroundTracking || !fixRequests.isEmpty) {
      stopAllLocation(clearFences: false)
      emit("onLocationError", ["code": "PERMISSION_DENIED", "message": "Precise location is unavailable."])
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let owner, Auth.auth().currentUser?.uid == owner else { stopAllLocation(); return }
    guard publisher != nil || foregroundTracking || !fixRequests.isEmpty else { return }
    guard permission == "granted", let fix = locations.reversed().map(DriverLocationFix.init).first(where: { $0.isFresh }),
          fix.capturedAt > (lastFix?.capturedAt ?? 0) else { return }
    lastFix = fix
    let requests = Array(fixRequests.values)
    fixRequests.removeAll()
    requests.forEach { $0.resolve(fix.eventBody) }
    emit("onLocationUpdate", fix.eventBody)
    if publisher != nil {
      updateFences(fix)
      publisher?.offer(fix)
      emitTrackingState()
    } else if !foregroundTracking {
      manager.stopUpdatingLocation()
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // A temporary lack of a fix is recoverable. The one-shot callers have a timeout.
    if (error as? CLError)?.code == .locationUnknown { return }
    if (error as? CLError)?.code == .denied { stopAllLocation(clearFences: false) }
    emit("onLocationError", ["code": "LOCATION_UNAVAILABLE", "message": "Could not read an accurate GPS location."])
  }

  private func updateFences(_ fix: DriverLocationFix) {
    for (id, var fence) in Array(fences) {
      let distance = fix.location.distance(from: fence.center)
      let accuracy = fix.location.horizontalAccuracy
      let next = fence.inside ? !(distance - accuracy > fence.radius + 10) : distance + accuracy <= fence.radius
      guard next != fence.inside else { continue }
      fence.inside = next
      fences[id] = fence
      emit("onGeofenceEvent", ["geofenceId": id, "transition": next ? "enter" : "exit",
                               "latitude": fix.location.coordinate.latitude, "longitude": fix.location.coordinate.longitude,
                               "timestamp": fix.capturedAt])
    }
  }
}
