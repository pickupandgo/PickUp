# M01 — Customer iOS target

The `ios customer` worktree contains an iPhone target named `MultipleRideCustomer`, based on the official React Native Community template 0.81.5. The display name is **Multiple Ride**. The target launches the existing `main` React Native component from `index.js`.

- The native launch frame uses the same pale-blue background as the existing animated splash. The app icon uses the existing blue pin.
- The target starts at iOS 15.1, the minimum for this React Native version. Confirm the effective minimum after CocoaPods resolves all dependencies on macOS.
- CocoaPods uses static frameworks for Firebase. The target bundles the project's privacy manifest and declares the Feather and Material Icons fonts provided by the vector-icons pod.
- M03 adds Google Maps for iOS to match the server's Google road routes. See the integration checklist for the two iOS maps credentials. Real login and location tests still require an iPhone.

## First build on macOS

1. Use a supported Xcode version with an installed iOS simulator. Install Node and Ruby/Bundler. From the repository root, run `npm ci` and `bundle install`.
2. Create the local root `.env` using `.env.example` and the intended environment's HTTPS endpoints. Use the separate test environment for development where available.
3. Get the iOS `GoogleService-Info.plist` for that environment and put it at `ios/MultipleRideCustomer/GoogleService-Info.plist`. Match the plist's `BUNDLE_ID` to the target's `CUSTOMER_BUNDLE_IDENTIFIER`. The proposed value is `com.multipleride.customer`. The Firebase download and local environment file are ignored by Git.
4. Configure the two Firebase/Google callback schemes and Apple capabilities using [the iOS integration checklist](IOS_INTEGRATION_CHECKLIST.md). Run `cd ios`, `bundle exec pod install` and `cd ..`. Record the resolved `ios/Podfile.lock` for reproducible future builds. Open `ios/MultipleRideCustomer.xcworkspace` in Xcode.
5. Run the shared scheme on an iPhone simulator with `npm run ios`. To run Metro separately for iOS, use `npx react-native start --port 8081`. If Xcode cannot find Node, set its absolute path in `ios/.xcode.env.local`.
6. In **Signing & Capabilities**, select the authorized Apple development team. Test the launch on a physical iPhone. For the Release check, select a generic iOS device and use **Product → Archive**. An archive should open to the login shell without Metro.

## Sign-off

- Simulator and device cold launch reach the existing Customer screen without a startup crash or blank icon glyphs.
- Splash transition, system safe areas, bottom tabs and small iPhone layout are checked visually.
- Release archive succeeds with matching bundle ID, Firebase project and signing.

Windows checks passed for TypeScript, iOS autolinking discovery, project references, the launch assets and the iOS Metro Release bundle. CocoaPods resolution, Xcode compilation, simulator launch, physical-device launch and Release signing are still pending on macOS.

[React Native Community template](https://github.com/react-native-community/template/tree/0.81-stable/template/ios) · [React Native Firebase iOS setup](https://rnfirebase.io/) · [Apple archive and distribution](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases/)
