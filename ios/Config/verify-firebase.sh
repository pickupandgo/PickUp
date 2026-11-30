#!/bin/sh
set -eu

fail() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

firebase_plist="$SRCROOT/PickUpDriver/GoogleService-Info.plist"
[ -f "$firebase_plist" ] || fail "Add the Driver Firebase configuration at ios/PickUpDriver/GoogleService-Info.plist."

bundle_id="$(/usr/libexec/PlistBuddy -c 'Print :BUNDLE_ID' "$firebase_plist" 2>/dev/null)" ||
  fail "The Driver Firebase configuration is missing BUNDLE_ID."
[ "$bundle_id" = "$PRODUCT_BUNDLE_IDENTIFIER" ] || fail "The Driver Firebase and Xcode bundle identifiers must match."

case "${DRIVER_FIREBASE_CALLBACK_SCHEME:-}" in
  ''|[!a-zA-Z]*|*[!a-zA-Z0-9+.-]*) fail "Set DRIVER_FIREBASE_CALLBACK_SCHEME to the Driver iOS Encoded App ID in ios/Config/Driver.local.xcconfig." ;;
esac

[ -n "${GOOGLE_MAPS_API_KEY:-}" ] || fail "Set GOOGLE_MAPS_API_KEY to the Driver Maps SDK for iOS key in ios/Config/Driver.local.xcconfig."
