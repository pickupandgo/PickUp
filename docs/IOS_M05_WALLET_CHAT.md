# Driver iOS M05 wallet, earnings and trip chat

## Wallet and earnings

The existing iOS Razorpay integration uses the server order and the currently signed-in driver. The app saves the latest checkout reference and amount under that account before opening Checkout. After relaunch, Wallet > Recharge > Check last recharge reads the original payment from the backend. This action issues a status request and creates no new order. The saved reference covers the most recent checkout on this installation.

If Checkout closes or loses its connection and the backend has no final status, the result stays pending. An unconfirmed payment can be checked again using the same reference. A checkout callback from a screen or account that has been left is ignored. Wallet balance and earnings refresh when their focused screen returns to the foreground on iOS. The backend remains responsible for crediting the wallet and reporting earnings and payouts.

## Trip chat

The composer clears its draft when leaving the conversation, switching account, backgrounding, or ending the trip. The keyboard can be dismissed by scrolling on iPhone, and the send icon stays within its button. Chat continues using the existing authenticated booking or backend trip reference and closes when the trip ends.

## Verification

Windows TypeScript and 150 focused tests passed. Mocked coverage includes checkout return after session change, unresolved and paid outcomes, same-account reference recovery, draft clearing, chat authorization, and notification routing.

1. Use a signed iPhone and the Razorpay test environment to check Checkout success, cancellation, network loss, UPI return and relaunch. Recheck the original reference and verify a single backend wallet credit for one paid recharge.
2. Return to Wallet and Earnings while each screen is focused. Compare balance, settlement and payout values with the backend.
3. Open a controlled assigned trip. Check chat and keyboard on iPhone. Send a message to the driver while the app is foregrounded, backgrounded and closed. Tap the alert and verify it opens the correct active trip. End the trip and verify chat can no longer send.

[Razorpay iOS integration](https://razorpay.com/docs/payments/payment-gateway/react-native-integration/standard/integration-steps-ios/)

[Firebase iOS message delivery](https://firebase.google.com/docs/cloud-messaging/ios/receive-messages)
