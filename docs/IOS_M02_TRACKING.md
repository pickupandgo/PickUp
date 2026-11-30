# Driver iOS M02 live location

Go Online requests precise location after the driver confirms the disclosure. On iOS, Home checks for a fresh fix before asking Engine to enable availability. The same tracking session resumes an assigned trip for the authenticated driver even when the driver is unavailable for new offers.

The iOS native module starts Core Location while the app is open and enables background updates for that tracking session. It uses When In Use authorization and the iOS location indicator. Swift sends the latest fresh fix to the configured Engine's existing `PATCH /drivers/:id/location` endpoint. The driver UID and ID token come from the native Firebase user. An assigned trip adds its current Engine `tripId`. The uploader uses one request at a time, retries temporary failures while a fix is still fresh, refreshes the token once on a 401 and cancels pending work on account or trip changes. It retains no location history or credentials on disk. The local Online preference is stored for the current account.

Going offline with no trip stops publishing after Engine confirms availability. An assigned trip keeps tracking until its server state ends. Logout, a changed Firebase UID and a loss of precise location stop the native publisher. The existing near-stop hint uses current fixes during a trip. The driver still confirms arrival in the app.

Windows checks passed for TypeScript, 67 focused tests, native bridge declaration matching, Xcode source inclusion and the location background mode. Swift compilation and real iPhone behavior remain pending.

## Consolidated iPhone acceptance

1. Sign in with a controlled, approved Driver account on the configured iOS build. Deny location, then allow approximate location only. Check that neither allows Go Online. Enable Precise Location and go online at an outdoor pickup using the matching test vehicle category.
2. Verify a recent location is visible through Engine. Start a controlled booking in Customer and accept it. Walk along the test route with the iPhone locked and check that Customer sees new coordinates with new capture times. Repeat with another app in the foreground. Check the iOS location indicator and the Driver connection state after reopening.
3. Drop connectivity briefly mid-trip. Check that the Driver shows stale/reconnecting state when appropriate. Restore connectivity and confirm the latest new fix is published without replaying the route history. Verify a trip/stop change does not reuse a response from the previous trip.
4. Force-quit the app during a controlled trip. Expect updates to stop while the app is terminated. Reopen it and confirm it recovers the same active trip and resumes sending when precision is granted. Verify restored idle availability against Engine, especially after an Engine process restart.
5. Verify that confirmed Offline with no trip and logout stop new location writes. Sign in to a second controlled account and confirm it cannot inherit availability from the first. Existing Engine coordinates may remain visible until the freshness window expires.

[Apple background location guide](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background) · [Apple authorization guide](https://developer.apple.com/documentation/corelocation/requesting-authorization-to-use-location-services)

See [M03 dispatch and maps](IOS_M03_DISPATCH_NAVIGATION.md) for the offer and navigation checks.
