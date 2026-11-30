# Driver iOS M01 setup

`PickUpDriver` uses the existing Driver phone sign-in and session flow. The iOS target uses the Driver branding, Google Maps SDK and Firebase. iOS notification permission is requested through **Enable push alerts** in Notifications, and the existing backend token endpoint receives platform `IOS`. The existing inbox can still be opened when alert permission is denied.

On Windows, TypeScript, 56 focused Jest tests and static checks for the Xcode project, bundled resources, signing declarations and asset files passed. CocoaPods resolution, native compilation, signing and iPhone acceptance remain pending.

## Configure the Mac build

1. Confirm the Driver App ID and Apple team. The target currently uses `com.pickup.driver`. Enable Push Notifications for the Driver App ID and register that exact bundle ID as an iOS app in the Driver Firebase project. Use the Driver's intended Engine and backend environments.
2. In Firebase, enable Phone sign-in and configure the Apple APNs authentication key for the Driver iOS app. Download `GoogleService-Info.plist` to `ios/PickUpDriver/GoogleService-Info.plist`.
3. Copy `ios/Config/Driver.xcconfig.example` to `ios/Config/Driver.local.xcconfig`. Set `DRIVER_FIREBASE_CALLBACK_SCHEME` to the iOS **Encoded App ID** shown in Firebase project settings. Set `GOOGLE_MAPS_API_KEY` to the Maps SDK for iOS key restricted to the Driver bundle ID. Create the app-root `.env` from `.env.example` for the intended Engine and backend. Share configuration privately with the build owner.
4. From the app root run `npm ci` and `bundle install`. Run `bundle exec pod install` from `ios`, then open `ios/PickUpDriver.xcworkspace`. Use Debug with a development provisioning profile. For TestFlight, use the signed Release archive and verify its production APNs entitlement. Record the resolved `ios/Podfile.lock` after the first successful native build.

## iPhone acceptance

- Confirm cold launch, icon and splash transition. Sign in with a controlled Driver account and validate OTP entry, resend and the reCAPTCHA callback. Exercise approved, onboarding and blocked accounts and verify the same account is restored after restart.
- Allow push alerts from Notifications and trigger a controlled Driver notification. Verify foreground receipt, background receipt and a tap from a cold launch. Repeat with alerts denied and verify the inbox still loads. After logout check that the device stops receiving the previous Driver's alerts.
- The native Go Online and locked-screen tracking flow is covered in [M02 live location](IOS_M02_TRACKING.md). A build without its native GPS bridge keeps the account offline and prevents location publishing.

[Firebase phone authentication](https://firebase.google.com/docs/auth/ios/phone-auth) · [Firebase Cloud Messaging for iOS](https://firebase.google.com/docs/cloud-messaging/ios/get-started) · [Google Maps provider setup](https://github.com/react-native-maps/react-native-maps/blob/master/docs/installation.md)
