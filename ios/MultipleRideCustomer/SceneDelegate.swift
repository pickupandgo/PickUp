import UIKit
import UserNotifications

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window

    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          appDelegate.startReactNative(
            in: window,
            initialProperties: initialProperties(from: connectionOptions.notificationResponse)
          ) else {
      showStartupError(in: window)
      return
    }

    forwardURLs(connectionOptions.urlContexts)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    forwardURLs(URLContexts)
  }

  private func forwardURLs(_ contexts: Set<UIOpenURLContext>) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    for context in contexts {
      appDelegate.handleOpenURL(context.url)
    }
  }

  private func initialProperties(from response: UNNotificationResponse?) -> [String: Any]? {
    guard let response,
          response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return nil }

    let payload = response.notification.request.content.userInfo
    guard let messageID = payload["gcm.message_id"] as? String, !messageID.isEmpty else { return nil }

    // Use the same fields as the Firebase tap handler and keep recipient checks in JavaScript.
    let keys = ["role", "recipientId", "bookingId", "notificationId", "notificationType"]
    var data: [String: String] = [:]
    for key in keys {
      if let value = payload[key] as? String {
        data[key] = value
      }
    }

    let notification: [String: Any] = ["messageId": messageID, "data": data]
    return ["sceneNotification": notification]
  }

  private func showStartupError(in window: UIWindow) {
    let controller = UIViewController()
    controller.view.backgroundColor = .systemBackground

    let message = UILabel()
    message.text = "MultipleRide could not start. Please check for an app update. If the problem continues, contact support."
    message.textColor = .label
    message.font = .preferredFont(forTextStyle: .body)
    message.adjustsFontForContentSizeCategory = true
    message.textAlignment = .center
    message.numberOfLines = 0
    message.translatesAutoresizingMaskIntoConstraints = false
    controller.view.addSubview(message)

    let content = controller.view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      message.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 24),
      message.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -24),
      message.centerYAnchor.constraint(equalTo: content.centerYAnchor),
    ])

    window.rootViewController = controller
    window.makeKeyAndVisible()
  }
}
