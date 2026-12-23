import { APP_NAME } from '../config/brand';
import { useEffect } from "react";
import { Alert, AppState, Platform } from "react-native";
import {
  getMessaging,
  getInitialNotification,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  type RemoteMessage,
} from "@react-native-firebase/messaging";
import {
  startPushSession,
  stopPushSession,
  syncPushRegistration,
  ownsPush,
} from "../services/pushRegistration";
import {
  queuePushOpen,
  flushPendingPush,
  clearPendingPush,
} from "../services/pushNavigation";
function getAvailableMessaging() {
  try {
    return getMessaging();
  } catch {
    return null;
  }
}

export const usePushNotifications = (
  uid: string | null,
  enabled: boolean,
  sceneNotification?: RemoteMessage,
) => {
  useEffect(() => {
    if (Platform.OS !== "android" && Platform.OS !== "ios") return;
    const messaging = getAvailableMessaging();
    if (!messaging) return;
    let disposed = false;
    let receivedTap = false;
    const unsubscribeOpen = onNotificationOpenedApp(
      messaging,
      message => {
        receivedTap = true;
        queuePushOpen(message);
      },
    );
    if (!receivedTap && sceneNotification) queuePushOpen(sceneNotification);
    void getInitialNotification(messaging)
      .then((message) => {
        if (!disposed && !receivedTap && !sceneNotification && message) queuePushOpen(message);
      })
      .catch(() => {});
    const unsubscribeMessage = onMessage(messaging, async (message) => {
      // Foreground chat already shows its own unread indicator and banner.
      if (message.data?.notificationType === "NEW_CHAT_MESSAGE") return;
      if (
        !disposed &&
        AppState.currentState === "active" &&
        (await ownsPush(message.data))
      ) {
        if (disposed || AppState.currentState !== "active") return;
        Alert.alert(`${APP_NAME} update`, "Open to view this update.", [
          { text: "Later", style: "cancel" },
          {
            text: "Open",
            onPress: () => {
              if (!disposed) queuePushOpen(message);
            },
          },
        ]);
      }
    });
    return () => {
      disposed = true;
      unsubscribeOpen();
      unsubscribeMessage();
      clearPendingPush();
    };
  }, [sceneNotification]);
  useEffect(() => {
    if (!uid || !enabled || (Platform.OS !== "android" && Platform.OS !== "ios")) return;
    const messaging = getAvailableMessaging();
    if (!messaging) return;
    const epoch = startPushSession(uid);
    let disposed = false;
    let running = false;
    let again = false;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const sync = async (prompt = false) => {
      if (disposed) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      if (retry) clearTimeout(retry);
      try {
        await syncPushRegistration(uid, epoch, prompt);
        attempts = 0;
        if (!disposed) await flushPendingPush();
      } catch {
        if (!disposed)
          retry = setTimeout(
            () => {
              void sync();
            },
            Math.min(60000, 5000 * 2 ** Math.min(attempts++, 4)),
          );
      } finally {
        running = false;
        if (again && !disposed) {
          again = false;
          void sync();
        }
      }
    };
    void sync(true);
    const refresh = onTokenRefresh(messaging, () => {
      void sync();
    });
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
    });
    return () => {
      disposed = true;
      stopPushSession(epoch);
      refresh();
      foreground.remove();
      if (retry) clearTimeout(retry);
    };
  }, [uid, enabled]);
};
