# Driver iOS M06 KYC and App Review

## Document handling

Onboarding and Account use the same authenticated preview and document viewer. The current backend has the driver-owned preview endpoint. It issues a short-lived link for the saved, scanned object version when the document is eligible. The deployment must provide the same route, scan state and private storage permissions.

On iPhone the app downloads the PDF, JPEG or PNG into memory through an ephemeral HTTPS session. It rejects redirects and caps download size. It uses an opaque local handle, expires it after at most 60 seconds, and drops preview data on background or account change. The native cover hides the document UI in the iOS app switcher. Regular iOS screenshots are still possible. Signed URLs stay out of the image props and local storage.

KYC uses the iOS camera or system photo picker. The selected copy is staged under the app's protected temporary directory and removed after the upload attempt. The onboarding flow prunes abandoned staged copies older than one hour when it opens. Camera denial offers Settings. JPEG files reported by the picker as image/jpg are uploaded as image/jpeg. Existing scan, approval and vehicle eligibility rules remain backend-owned.

## Release and privacy

An iOS Release requires configured Engine and Payments Backend endpoints at startup. A missing configuration shows a service error before navigation starts. No Driver test-cancel control was found in this worktree. Confirm the deployment also has test-only controls disabled for real users.

The app manifest declares linked data used for app functionality, including contact and identity details, precise location, device and user IDs, chat and other content, KYC and proof photos, and wallet and payment history. In Xcode Organizer, generate the archive privacy report and reconcile it with the actual SDKs, permissions, App Store Connect answers, and approved public privacy and support pages.

## Account deletion

The inspected backend source has no Driver account-deletion initiation or status contract. The app's Privacy Support screen provides information. It does not submit a deletion request. Public App Store submission stays pending until the backend owner supplies the authenticated contract and the Driver app can initiate deletion and show status. Validate active-trip and unsettled-wallet cases against the agreed lifecycle, including what the user sees and how they receive completion confirmation.

## Signed build acceptance

TypeScript, 58 focused tests and static iOS plist and native bridge checks passed on Windows.

1. On a signed iPhone, start onboarding using a controlled Driver account. Exercise camera denial, system photo selection, JPEG/HEIC library photos, picker cancellation and a failed upload. Confirm the selected copy is cleaned on either upload outcome and no copy is added to Photos.
2. Test eligible JPEG, PNG and multipage PDF previews against the configured backend from onboarding and Account. Verify expiry, Retry, app switcher cover, logout during download and a denied cross-account read. Confirm the scanner and version-specific storage grants in the tested deployment.
3. Verify the actual release archive and privacy report. Prepare reviewer sign-in instructions, a route through KYC or a controlled approved Driver account, and an explanation of when GPS runs with the screen locked. Verify the exact public privacy/support URLs and account deletion before submitting.

[Apple account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)

[Apple privacy manifest data types](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatype)

[Apple app-switcher snapshot guidance](https://developer.apple.com/documentation/UIKit/preparing-your-ui-to-run-in-the-background)
