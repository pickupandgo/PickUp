# Customer iOS integration and first consolidated test

The first TestFlight upload will happen during the consolidated iPhone test cycle after local implementation.

## M07 local verification

- On 30 November 2026, 425 tests across 54 suites passed. TypeScript, route wiring and raw-text checks passed.
- Verified the shared Release archive scheme, version placeholders, APNs and Apple sign-in entitlement declarations, bundled privacy manifest and 1024×1024 icon from source. Validate the resolved settings and actual signed archive on macOS.
- The local checkout is awaiting `GoogleService-Info.plist`, `Auth.local.xcconfig` and the intended `.env`. The first successful CocoaPods install should generate `ios/Podfile.lock`. Keep the configuration files private and record the lockfile for reproducible builds.
- Initial Apple signing, Firebase/APNs delivery, Maps credentials, live trip coverage and M06 account deletion remain open. Keep the account deletion and public policy checks in the App Store submission checklist.

## Configure the target

1. Confirm the Customer bundle ID and Apple team. Enable **Push Notifications** and **Sign in with Apple** on the App ID and ensure signing can see those capabilities.
2. Register the matching iOS app in the intended Customer Firebase project. Enable Phone, Google and Apple authentication for that environment and upload the matching APNs authentication key in Firebase Cloud Messaging. Refresh the local `GoogleService-Info.plist` after enabling Google.
3. Copy `ios/Config/Auth.xcconfig.example` to `ios/Config/Auth.local.xcconfig`. Set `CUSTOMER_FIREBASE_CALLBACK_SCHEME` to the Firebase console's **Encoded App ID** and `CUSTOMER_GOOGLE_CALLBACK_SCHEME` to the plist's **REVERSED_CLIENT_ID**. The Xcode build checks the bundle ID and Google scheme. Supply the plist, local config and environment to the macOS runner before compiling.
4. In Google Cloud, enable **Maps SDK for iOS**. Configure an iOS application-restricted key for the app's bundle ID and restrict its API usage to Maps SDK for iOS. Set it as `CUSTOMER_IOS_MAPS_SDK_KEY` in `Auth.local.xcconfig`.
5. For address search and reverse geocoding, use a separate iOS-restricted key for **Places API (New)** and **Geocoding API**. Set `EXPO_PUBLIC_IOS_GEOCODING_API_KEY` and `EXPO_PUBLIC_IOS_BUNDLE_IDENTIFIER` in the local `.env`. Verify that both web services accept this bundle ID and reject a different identifier before release. If either endpoint cannot enforce the restriction, route that service through an authenticated backend proxy before releasing the feature. The app reports unavailable search and still supports selecting coordinates from the map.
6. Start with the [M01 build instructions](IOS_M01_SETUP.md). Confirm the bundled plist and signed entitlements on the Release build. Use the same authorized Firebase project as Android when testing cross-platform account continuity.

## First TestFlight cycle from Windows and an iPhone

1. Use a hosted Mac or a macOS CI runner with Xcode 26 or later and the iOS 26 SDK or later. Confirm access to the owning Apple Developer team, its App Store Connect app record and the matching Firebase project. [Apple SDK requirements](https://developer.apple.com/news/upcoming-requirements/) · [Signing on a GitHub-hosted macOS runner](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications)
2. On macOS, set up the configuration above. Run `npm ci` and `bundle install` from the app root, then `bundle exec pod install` from `ios`. Open `ios/MultipleRideCustomer.xcworkspace` in Xcode. Select `MultipleRideCustomer`, the appropriate team, and a generic iOS device. Archive the shared scheme with the Release configuration. If an iOS simulator is available, first smoke-test startup on a small simulated iPhone.
3. Confirm the archive's app identifier, unused build number, Firebase project, production APNs and Apple sign-in entitlements. Generate the Xcode privacy report and reconcile the archive with [App Review readiness](IOS_APP_REVIEW.md). Keep logs and the archive with the build number they belong to.
4. Upload the signed archive to App Store Connect once and assign the processed build to a TestFlight internal testing group. Use the regular App Store Connect upload if the same approved build should remain selectable for App Store submission. On your iPhone, accept the invitation and install from TestFlight. [Apple upload instructions](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) · [Apple internal testing instructions](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
5. Run the checklist below against the exact build number on the phone. Record the build number, iOS version and outcome for each failed check. Batch fixes into a single subsequent build when practical. Submit for App Store review only after the required device checks, deletion flow and public policy setup pass.

## End-to-end checks on iPhone

| Area | Check before milestone sign-off |
| --- | --- |
| Login and profile | Phone OTP with silent APNs and reCAPTCHA fallback. Google and Apple returning login, private relay email, and verified-phone linking with the same Firebase UID. Existing phone/account conflict should stay recoverable. |
| Maps and locations | Check Google map tiles, Google attribution visibility, road-route fit and home styling. Check a real pickup, approximate/denied location, manual pin selection, saved address editing, nearby vehicle movement and keyboard. Validate the restricted iOS search and geocoding credentials. |
| Booking and tracking | One single-drop and one multi-drop test with a controlled Driver. Verify app recovery, fare, payment, OTP, unsuccessful delivery, completion and receipt against server state. |
| Push and chat | Foreground, background and cold-start push tap. Verify the target booking or chat, account isolation and token retirement. Test Android and iOS against the same controlled trip. |
| Account deletion | Integrate the backend's agreed Customer deletion API and verify provider revocation and data retention with a controlled account. The workspace currently contains a deletion plan. Release requires a functional in-app deletion flow. |

For privacy policy, App Store Connect and the deletion contract, see [M06 App Review readiness](IOS_APP_REVIEW.md).

### M04 booking and delivery checks

1. On a small iPhone, confirm pickup and two drops. Use the screen's Back arrow while editing and after selecting a vehicle. Reopen the route and confirm the same drops and receiver details are present once each.
2. Change vehicle, payment preference and collection timing before booking. Check that the displayed fare comes from a valid server quote and the booking keeps the selected collection timing.
3. During search, try an edge swipe and the screen's Back arrow. Confirm the screen's cancellation/recovery action controls leaving. After a no-driver result, exercise Retry, Change vehicle and Back to Home. Reopen the app during a pending booking and confirm it recovers the same ride.
4. Complete one order paid at pickup and one multi-drop order paid at delivery. Check each OTP against the server's payment gate, confirm payment status and stop progression, and open the correct receipt. Confirm a completed trip no longer appears as active when returning Home or reopening the app.

### M05 push and chat checks

1. Use the signed build on an iPhone. Allow notifications, trigger a controlled trip update and tap it with the app foregrounded, in the background and closed. Repeat with notifications denied and confirm the inbox remains usable. Verify that the installed app uses the matching Firebase project and APNs environment.
2. Send a Driver message during an active test trip. Check the foreground unread indicator and single banner, and confirm the push tap opens the same booking chat after a cold launch. In chat, enter a message with the iOS keyboard, dismiss it by dragging and check send/retry behavior.
3. Sign out and sign in as a different controlled customer. Tap an old notification to verify it cannot open the previous account's booking or chat. End the active test trip and confirm messaging closes and its local draft clears.

[Firebase phone auth](https://firebase.google.com/docs/auth/ios/phone-auth) · [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging/ios/get-started) · [Google Sign-In iOS setup](https://react-native-google-signin.github.io/docs/setting-up/ios) · [Google Maps iOS setup](https://developers.google.com/maps/documentation/ios-sdk/config) · [Google Maps API restrictions](https://developers.google.com/maps/api-security-best-practices) · [Google Routes display requirements](https://developers.google.com/maps/documentation/routes/policies) · [Apple account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)
