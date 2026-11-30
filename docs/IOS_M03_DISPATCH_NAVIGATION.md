# Driver iOS M03 dispatch and maps

Offers come from the authenticated Engine inbox. Returning to the app clears any previous foreground read and starts a fresh read. Accept and Decline recheck the rendered offer, its server deadline and its attempt ID before calling the existing Engine action. A confirmed acceptance that finishes while the app is inactive leaves the recovered trip available from Home. A legacy offer route also reads the live inbox.

The in-app Navigate screen starts in follow mode when there is a fresh driver fix. It fits the known stops while waiting for GPS and never creates a straight-line route. The marker uses the trip's vehicle category where artwork exists. Pan, pinch and zoom buttons pause camera following. The Follow control recenters on the driver. Other trip maps start in overview mode. GPS and location permission continue to use the M02 bridge.

TypeScript and 108 focused tests passed across offer transitions, the compatibility route, camera behavior, road routes and trip recovery.

## iPhone acceptance

1. With an approved Driver online and a fresh fix near a controlled Customer pickup, confirm an offer for the matching vehicle. Exercise Accept, Decline and expiry on separate test offers. Background the app until an offer expires, then reopen and confirm it cannot be accepted. Check the exact trip shown if a confirmed acceptance completes while the app is inactive.
2. Reopen the app during a controlled active trip. Confirm Home opens the same trip without a second Accept or Go Online action. Verify dispatch does not advertise new work during that trip.
3. On a small iPhone, verify Google tiles, provider attribution, actual road geometry, one pickup and multiple drop markers. Confirm Navigate follows from a fresh fix, pinch does not snap back, zoom buttons move the map and Follow recenters. Turn location off and confirm the app stops showing an expired fix. Restore permission through iPhone Settings and retry.
4. Verify an actual background offer notification and open it from the lock screen. The iOS app refreshes on foreground and listens for authorized push hints. An offer-specific push producer was not found in the checked-out Engine/backend source. The Engine/backend owners need to verify or wire that event if the deployed stack lacks it.

Engine currently accepts or rejects by ride ID. Atomic comparison of the exact offer attempt would require an Engine contract change. The app revalidates immediately before acting. Mac compilation and real iPhone/Engine tests remain pending.

See [M04 pickup and delivery](IOS_M04_PICKUP_DELIVERY.md) for the handover and proof checks.
