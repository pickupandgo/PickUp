# M06 — Customer iOS App Review readiness

The iOS branch declares the data collected by the current Customer app for app functionality. In the signed archive, generate the Xcode privacy report and reconcile the required-reason APIs, third-party manifests, runtime behavior and App Store Connect privacy answers.

| Data | Source or use |
| --- | --- |
| Name, email and phone | Account, verified phone, and sender/receiver contact fields |
| Physical address and precise location | Saved addresses, pickup/drop coordinates and booking |
| User ID and device ID | Firebase account and backend-bound push token |
| Text messages and other user content | Active-trip chat, goods description and delivery instructions |
| Payment info and purchase history | Cash/UPI preference, booking charges, collection state and receipts |
| Other data types | Profile age |

Review the actual Firebase, Google Sign-In and Google Maps SDK disclosures after Pods resolve. Also check production logging, diagnostic retention and support data handling before finalizing the labels. The project collects a payment preference. The Customer app does not ask for a customer's card number or UPI PIN.

## Public pages and reviewer access

- Publish the company-approved Privacy Policy and Terms of Service. Set their exact public HTTPS URLs as `EXPO_PUBLIC_PRIVACY_POLICY_URL` and `EXPO_PUBLIC_TERMS_OF_SERVICE_URL` in the release environment. Login and Profile expose the privacy link. Booking review links to the configured terms.
- Confirm the public Privacy Policy and Support URLs in App Store Connect. Open each URL from a signed-out device and verify it loads. Use the actual company name, support details and approved data retention terms.
- Prepare a controlled reviewer account and working sign-in instructions in App Review Information. Explain how to test pickup, booking, tracking, payment at pickup or drop, and how to start account deletion. Include a supervised test booking or review video for steps that depend on a nearby driver. Verify the reviewer path against the same backend configuration as the submitted build.
- Finish current iPhone screenshots, age rating and any export compliance questions in App Store Connect. Confirm that the uploaded build and version match the device-tested archive.

## Backend contract required for account deletion

No authenticated Customer deletion route was found in the inspected backend checkout at `4bce234`. The existing whole-system deletion plan assigns backend implementation to its owning engineer. Ask that engineer for a test deployment and the following contract details:

1. Authenticated initiation and status endpoints, confirmation/reauthentication rules, idempotency, and a stable request reference.
2. How active trips, pending payments or refunds, and records kept for legal purposes affect eligibility, processing and the message shown to the user. Include the expected completion time and how final confirmation reaches the user.
3. How the backend handles the app account, Firebase sessions, Sign in with Apple token revocation, saved addresses, booking/contact data, chat, device tokens and associated storage.

Once the contract exists, add **Profile → Delete account** and wire confirmation, status and session cleanup to the server. Verify against fresh, active-trip, payment-pending, repeated-request and completed-deletion test accounts. Apple permits processing time with a clear explanation and completion confirmation. [Apple deletion requirement](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)

[Apple App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/) · [Privacy manifest data declaration](https://developer.apple.com/documentation/technotes/tn3184-adding-data-collection-details-to-your-privacy-manifest) · [App Review information](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/)
