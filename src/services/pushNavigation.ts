import { createNavigationContainerRef } from "@react-navigation/native";
import type { RemoteMessage } from "@react-native-firebase/messaging";
import { ownsPush, pushSessionReady } from "./pushRegistration";
type Routes = {
  ActiveTripStack: { screen: string; params: { bookingId: string } };
  BookingStack: { screen: string; params: { paymentBookingId: string } };
  NotificationCenterScreen: undefined;
};
export const pushNavigationRef = createNavigationContainerRef<Routes>();
let pending: RemoteMessage | null = null;
let flushing = false;
const seen = new Set<string>();
export const clearPendingPush = () => {
  pending = null;
};
const canOpenPush = () => pushSessionReady() && pushNavigationRef.isReady();
const openPush = (message: RemoteMessage) => {
  const notificationId = message.data?.notificationId;
  const key = typeof notificationId === "string" && notificationId
    ? notificationId
    : message.messageId;
  if (key && seen.has(key)) return;
  if (key) {
    seen.add(key);
    if (seen.size > 100) seen.delete(seen.values().next().value!);
  }
  const id = message.data?.bookingId;
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    pushNavigationRef.navigate("NotificationCenterScreen");
    return;
  }
  if (message.data?.notificationType === "NEW_CHAT_MESSAGE")
    pushNavigationRef.navigate("ActiveTripStack", {
      screen: "ActiveTripChatScreen",
      params: { bookingId: id },
    });
  else
    pushNavigationRef.navigate("BookingStack", {
      screen: "DigitalReceiptScreen",
      params: { paymentBookingId: id },
    });
};

export const flushPendingPush = async () => {
  if (flushing || !pending || !canOpenPush()) return;
  flushing = true;
  try {
    while (pending && canOpenPush()) {
      const message: RemoteMessage = pending;
      const owned = await ownsPush(message.data);
      // An explicit newer tap takes precedence over the tap being checked.
      if (pending !== message) continue;
      if (!canOpenPush()) return;
      pending = null;
      if (owned) openPush(message);
    }
  } finally {
    flushing = false;
  }
};
export const queuePushOpen = (message: RemoteMessage) => {
  pending = message;
  void flushPendingPush().catch(() => {});
};
