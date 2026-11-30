# Customer iOS port baseline

M00 started on 29 November 2026. The `ios customer` worktree uses the local `ios-customer` branch at Customer commit `252b9b7` from `latest-vicky-customer-app`. It shares Git history with `customer` and has its own working files.

## Verified baseline

- Bare React Native 0.81.5 and React 19.1. The baseline includes the Android target. The dedicated Xcode target belongs to M01.
- Locked JavaScript dependencies installed in the separate Windows checkout using `npm ci`. The existing Android geolocation postinstall patch ran successfully.
- Existing Android application ID is `com.multipleride.customer`. Reusing this string as the iOS bundle ID is proposed, subject to availability under the owning Apple team and confirmation of the production Firebase project.
- TypeScript, route wiring and raw text checks passed at the source commit.
- Seventy targeted tests passed for session persistence, booking recovery, location/geocoding, push registration and the OTP screen. The initial run hit the default five-second OTP timeout and a subsequent mock-count failure. The complete targeted rerun with a 30-second per-test limit passed without changing production or test source.

## M00 dependencies to confirm

| Item | Status |
| --- | --- |
| macOS build host with supported Xcode | Pending. The current Windows host can run JavaScript checks. |
| Real iPhone for phone auth, APNs, location and release QA | Pending availability confirmation. |
| Apple Developer team and App Store Connect role | Pending owner confirmation. |
| Customer iOS bundle identifier | Proposed. Confirm ownership and availability before registration. |
| Production Firebase iOS app and test environment | Confirm the app registration and environments before wiring client settings in M02. |

The M01 Xcode target is now in this worktree. See [M01 setup and verification](IOS_M01_SETUP.md) for the remaining build and launch checks. Keep release credentials and the APNs private key outside the checkout.
