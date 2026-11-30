# Driver iOS M00 baseline

The separate `ios driver` worktree uses branch `ios-driver` at `9506e31`, verified against `origin/raj_driver` on 30 November 2026. The original Driver checkout contains local UI and trip-flow edits. Those edits remain in that checkout and require a separate review before incorporating them into the iOS branch.

The committed Driver uses bare React Native 0.87.0 and already has the `PickUpDriver` Xcode target and shared scheme. Its configured bundle identifier is `com.pickup.driver`. Verify that identifier belongs to the intended Apple team and Driver Firebase registration before signing. Resolve the effective iOS minimum against React Native and CocoaPods on macOS.

## Windows baseline results

- Installed the locked dependencies with `npm ci` using a workspace-local cache. TypeScript and 57 focused tests passed across authentication, startup, location policy, dispatch lifecycle and trip recovery.
- The React Native CLI recognized the iOS target and the Firebase, Maps, camera and Razorpay dependencies. The Release scheme and plists passed static checks. CocoaPods resolution, Xcode compilation, signing and iPhone verification are pending.

## Milestones

| Milestone | Source observations and acceptance target |
| --- | --- |
| M01 · Xcode, login and push | The target starts React Native and reads a Google Maps setting. The checkout has no Firebase iOS resource or phone callback wiring. Wire the existing OTP/session flow and verify reCAPTCHA return, push delivery and account state against the matching Driver Firebase project. |
| M02 · Go Online and live GPS | `TrackingAdapter` declines background publishing outside Android. The `PickUpLocationModule` implementation exists under Android. Add an iOS Core Location implementation and verify Engine updates on a physical iPhone while the screen is locked. Confirm location stops after logout or going offline without an active trip. Record the expected recovery behavior after iOS force-quit. |
| M03 · Dispatch and maps | Google Maps initialization already exists in the iOS delegate. Verify SDK and key wiring, map fit and follow mode, location freshness, offer expiry, and returning to the same active trip after restart. |
| M04 · Pickup and delivery | The committed delivery-proof flow uses image-picker camera capture and the iOS plist lacks a camera usage description. Verify pickup and drop OTP/payment gates, one single-drop and one multi-drop delivery, proof upload/retry, and server-confirmed completion. |
| [M05 · Wallet, earnings and chat](IOS_M05_WALLET_CHAT.md) | The app uses a Razorpay native checkout. Validate the iOS checkout, cancellation and restart with test transactions. Verify no duplicate debit and active-trip chat push on the correct booking. |
| [M06 · KYC, privacy and App Review](IOS_M06_KYC_APP_REVIEW.md) | The private document preview calls an Android native module. Verify iOS camera/library permissions, private preview and temporary file cleanup. Wire Driver account deletion once the backend contract is available. Review the actual archive privacy report and remove test-only controls from the release path. |
| [M07 · Consolidated TestFlight](IOS_M07_TESTFLIGHT.md) | Build and sign on macOS, then verify locked-screen tracking, offers, call/chat, delivery and payment against the same controlled trip on Driver iPhone and Customer app. |

Engine continues to own availability, dispatch and trip state. Backend continues to own KYC, fare, payment confirmation, delivery proof and account deletion. The iOS app integrates with those contracts. Keep Firebase, Maps, signing and other local configuration private.

See [M01 setup](IOS_M01_SETUP.md) for the current Firebase, signing and device checks.
