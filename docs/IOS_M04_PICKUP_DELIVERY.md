# Driver iOS M04 pickup and delivery

The pickup and receiver OTPs use the existing Engine and payment-gate APIs. When the current receiver OTP is verified, the driver can open the photo step. Leaving the system camera retains the verified drop and lets the driver retry capture. If camera access was denied, the iOS screen provides a Settings action.

The iPhone camera declares its purpose in `Info.plist` and captures a photo to temporary app storage. JPEG images reported as `image/jpg` are sent as `image/jpeg` for the existing proof API. The service uploads bytes via the signed URL, then requests server verification. Confirm delivery passes only the verified proof reference to Engine. Leaving the preview cancels an active upload. A failed verification can retry the same uploaded object during that preview session. Server confirmation controls drop progression and the final trip completion remains a separate driver action.

TypeScript, the camera plist check and 78 focused tests passed on Windows. The signed iPhone test below still needs live Engine and Backend verification.

## Signed iPhone acceptance

1. Run one pay-at-pickup trip. Confirm that the pickup OTP stays locked until the payment gate opens. Check incorrect and valid OTPs, then explicitly start the trip.
2. Run a two-drop pay-at-delivery trip. Confirm each receiver OTP is tied to that drop's payment state. Check that a keyboard dismissal or Back does not advance the trip. Confirm OTP verification leaves a visible photo action.
3. Deny and restore camera permission, cancel and reopen the camera, then capture a photo on a real iPhone. Check portrait preview, retake, upload, failed verification retry and that no photo is added to the public Photos library.
4. Verify storage access and proof creation against the deployed Engine and Backend. The intended database needs the `delivery_proofs` migration and the runtime storage identity needs access to the uploaded object version. Check that the next stop becomes actionable only after proof and delivery confirmation. On the last stop, verify the pending and completed outcomes separately.

[Apple camera authorization](https://developer.apple.com/documentation/avfoundation/requesting-authorization-to-capture-and-save-media)
