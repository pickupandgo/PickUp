# Driver iOS M07 TestFlight handoff

## Status

The Driver iOS port is in the separate ios-driver worktree, based on Driver commit 9506e31. The iOS production JavaScript bundle, TypeScript, 691 tests across 70 suites and static Xcode configuration passed on Windows. This source package can be used to build on a Mac. CocoaPods resolution, archive, Apple signing, TestFlight upload and physical iPhone acceptance are pending.

## Archive on macOS

1. Use Xcode 26 or later with an iOS 26 SDK. Install Node 22.11 or later, Ruby and Bundler. Use the Driver App Store Connect record and Apple Developer team. Confirm whether com.pickup.driver is the registered bundle ID before creating or changing any Apple or Firebase record.
2. Follow [M01 configuration](IOS_M01_SETUP.md). Add the Driver iOS GoogleService-Info.plist, the Firebase encoded App ID and the iOS-restricted Maps key. Keep these files in the Mac build workspace. Populate app-root .env with matching HTTPS API_BASE_URL and PAYMENTS_API_BASE_URL for the controlled test deployment.
3. From the extracted project root run the commands below. Keep the first successful Podfile.lock with the build record.
4. In Xcode choose the PickUpDriver scheme and the intended team under Signing & Capabilities. Enable Push Notifications for this App ID and confirm that its Firebase APNs key is configured. Use a build number above the last one uploaded for this app version. Archive for Any iOS Device and inspect Organizer for validation, signed entitlements and the privacy report.
5. In Organizer distribute the archive to App Store Connect for internal TestFlight. Confirm successful processing, then add it to the internal Driver testers group and install from TestFlight. Verify the app opens on the iPhone and that the tester sees the expected version and build.

```sh
npm ci
bundle install
cd ios
bundle exec pod install
open PickUpDriver.xcworkspace
```

[Apple upload requirements](https://developer.apple.com/news/upcoming-requirements/)

[Apple internal TestFlight setup](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers)

## One controlled trip across both apps

- Sign in as an approved Driver. Verify OTP and fallback browser return, notifications and cold launch. Confirm onboarding and KYC separately with a controlled onboarding account.
- Go Online on the iPhone. From the matching Customer environment, create a controlled delivery near that Driver with the matching vehicle type. Accept once and check Customer assignment, road route and moving Driver marker. Lock the iPhone briefly and confirm location reaches Engine. Reopen, resume the same trip and verify route and navigation.
- Check the driver and customer contact and chat route where enabled. Verify the actual APNs delivery for chat and trip events. Offer-specific push production and delivery remain unverified in the deployed stack.
- Verify pickup OTP and start. Use a two-drop booking to check that payment and OTP are scoped to the current stop, verify the delivery photo, and confirm that Engine advances each stop only after the existing gate succeeds. Check completed history and the Customer completed state.
- In the Razorpay test environment, check one wallet recharge, cancellation or interruption, reopen the app and recheck the original payment. Confirm the backend credits a paid recharge once.
- Record the build number, Engine and Backend deployment revisions, iPhone model/iOS version and each result. Keep account credentials, payment data and document URLs out of the report.

The public release gate stays open until the in-app Driver account-deletion contract and archive privacy review are complete. See [M06 KYC and App Review](IOS_M06_KYC_APP_REVIEW.md).
