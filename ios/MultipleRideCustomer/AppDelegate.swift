import UIKit
import FirebaseCore
import FirebaseAuth
import GoogleSignIn
import GoogleMaps
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  private var reactNativeDelegate: ReactNativeDelegate?
  private var reactNativeFactory: RCTReactNativeFactory?
  private var reactNativeLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?
  private(set) var startupError: String?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    guard let firebaseURL = Bundle.main.url(forResource: "GoogleService-Info", withExtension: "plist"),
          let firebaseData = try? Data(contentsOf: firebaseURL),
          let firebaseConfig = (try? PropertyListSerialization.propertyList(
            from: firebaseData, options: [], format: nil
          )) as? [String: Any] else {
      return recordStartupError("Missing or unreadable GoogleService-Info.plist.")
    }

    guard let firebaseBundleID = firebaseConfig["BUNDLE_ID"] as? String,
          firebaseBundleID == Bundle.main.bundleIdentifier else {
      return recordStartupError("Firebase configuration does not match this app bundle.")
    }

    guard let firebaseAppID = firebaseConfig["GOOGLE_APP_ID"] as? String,
          firebaseAppID.range(of: #"\A1:[0-9]+:ios:[A-Fa-f0-9]+\z"#, options: .regularExpression) != nil else {
      return recordStartupError("Firebase configuration is missing a valid iOS GOOGLE_APP_ID.")
    }

    guard let firebaseAPIKey = firebaseConfig["API_KEY"] as? String,
          firebaseAPIKey.range(of: #"\A[A-Za-z0-9_-]+\z"#, options: .regularExpression) != nil else {
      return recordStartupError("Firebase configuration is missing a valid API_KEY.")
    }

    guard let mapsKey = Bundle.main.object(forInfoDictionaryKey: "CustomerGoogleMapsSDKKey") as? String,
          !mapsKey.isEmpty,
          mapsKey.rangeOfCharacter(from: .whitespacesAndNewlines) == nil,
          !mapsKey.hasPrefix("$("), !mapsKey.hasPrefix("${") else {
      return recordStartupError("CustomerGoogleMapsSDKKey is missing or unresolved.")
    }

    let delegate = ReactNativeDelegate()
#if !DEBUG
    guard delegate.bundleURL() != nil else {
      return recordStartupError("Missing packaged React Native main.jsbundle.")
    }
#endif

    FirebaseApp.configure()
    GMSServices.provideAPIKey(mapsKey)

    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    reactNativeLaunchOptions = launchOptions

    // iOS can deliver a silent notification before creating a window scene.
    if application.applicationState == .background || launchOptions?[.remoteNotification] != nil {
      factory.rootViewFactory.initializeReactHost(withLaunchOptions: launchOptions)
    }

    return true
  }

  func startReactNative(in window: UIWindow, initialProperties: [String: Any]?) -> Bool {
    guard let reactNativeFactory else { return false }
    reactNativeFactory.startReactNative(
      withModuleName: "main",
      in: window,
      initialProperties: initialProperties,
      launchOptions: reactNativeLaunchOptions
    )
    window.rootViewController?.view.backgroundColor = UIColor(named: "LaunchBackground")
    return true
  }

  @discardableResult
  func handleOpenURL(_ url: URL) -> Bool {
    guard FirebaseApp.app() != nil else { return false }
    if Auth.auth().canHandle(url) { return true }
    return GIDSignIn.sharedInstance.handle(url)
  }

  private func recordStartupError(_ reason: String) -> Bool {
    startupError = reason
    NSLog("MultipleRide startup configuration error: %@", reason)
    return true
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
