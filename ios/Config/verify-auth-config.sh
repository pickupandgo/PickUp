#!/bin/sh
set -eu

fail() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

firebase_plist="$SRCROOT/MultipleRideCustomer/GoogleService-Info.plist"
[ -f "$firebase_plist" ] || fail "Add the Firebase iOS configuration at ios/MultipleRideCustomer/GoogleService-Info.plist."

bundle_id="$(/usr/libexec/PlistBuddy -c 'Print :BUNDLE_ID' "$firebase_plist" 2>/dev/null)" ||
  fail "The Firebase iOS configuration is missing BUNDLE_ID."
[ "$bundle_id" = "$PRODUCT_BUNDLE_IDENTIFIER" ] ||
  fail "The Firebase configuration and Xcode bundle ID must match."

firebase_app_id="$(/usr/libexec/PlistBuddy -c 'Print :GOOGLE_APP_ID' "$firebase_plist" 2>/dev/null)" ||
  fail "The Firebase iOS configuration is missing GOOGLE_APP_ID."
printf '%s' "$firebase_app_id" | LC_ALL=C grep -Eq '^1:[0-9]+:ios:[A-Fa-f0-9]+$' ||
  fail "GOOGLE_APP_ID must be from the Firebase iOS app configuration."

firebase_api_key="$(/usr/libexec/PlistBuddy -c 'Print :API_KEY' "$firebase_plist" 2>/dev/null)" ||
  fail "The Firebase iOS configuration is missing API_KEY."
case "$firebase_api_key" in
  ''|*[!A-Za-z0-9_-]*) fail "API_KEY in the Firebase iOS configuration is invalid." ;;
esac

client_id="$(/usr/libexec/PlistBuddy -c 'Print :CLIENT_ID' "$firebase_plist" 2>/dev/null)" ||
  fail "Enable Google sign-in and download the updated Firebase iOS configuration."
[ -n "$client_id" ] || fail "The Firebase iOS configuration is missing the Google client ID."
reversed_client_id="$(/usr/libexec/PlistBuddy -c 'Print :REVERSED_CLIENT_ID' "$firebase_plist" 2>/dev/null)" ||
  fail "The Firebase iOS configuration is missing REVERSED_CLIENT_ID."
[ -n "$reversed_client_id" ] && [ "$reversed_client_id" = "${CUSTOMER_GOOGLE_CALLBACK_SCHEME:-}" ] ||
  fail "Set CUSTOMER_GOOGLE_CALLBACK_SCHEME to REVERSED_CLIENT_ID in ios/Config/Auth.local.xcconfig."

case "${CUSTOMER_FIREBASE_CALLBACK_SCHEME:-}" in
  ''|[!a-zA-Z]*|*[!a-zA-Z0-9+.-]*) fail "Set CUSTOMER_FIREBASE_CALLBACK_SCHEME to the Encoded App ID from Firebase." ;;
esac
[ "$CUSTOMER_FIREBASE_CALLBACK_SCHEME" != "$reversed_client_id" ] ||
  fail "The Firebase phone and Google callbacks must have separate URL schemes."

case "${CUSTOMER_IOS_MAPS_SDK_KEY:-}" in
  ''|*[!A-Za-z0-9_-]*) fail "Set CUSTOMER_IOS_MAPS_SDK_KEY to the restricted Maps SDK for iOS key in Auth.local.xcconfig." ;;
esac
