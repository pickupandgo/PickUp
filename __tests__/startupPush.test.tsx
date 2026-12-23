import React from 'react';
import { AppRegistry, Platform, Text } from 'react-native';
import Renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import {
  getMessaging,
  getInitialNotification,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  setBackgroundMessageHandler,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { usePushNotifications } from '../src/hooks/usePushNotifications';
import { queuePushOpen } from '../src/services/pushNavigation';
import { startPushSession } from '../src/services/pushRegistration';
import { name as appName } from '../app.json';

jest.mock('../App', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native/Libraries/ReactNative/AppRegistry', () => ({
  AppRegistry: { registerComponent: jest.fn() },
}));
jest.mock('../src/services/pushNavigation', () => ({
  queuePushOpen: jest.fn(),
  flushPendingPush: jest.fn(),
  clearPendingPush: jest.fn(),
}));
jest.mock('../src/services/pushRegistration', () => ({
  startPushSession: jest.fn(),
  stopPushSession: jest.fn(),
  syncPushRegistration: jest.fn(),
  ownsPush: jest.fn(),
}));

function PushConsumer({ sceneNotification }: { sceneNotification?: RemoteMessage }) {
  usePushNotifications('customer-1', true, sceneNotification);
  return <Text>Customer content</Text>;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'ios');
});

afterEach(() => jest.restoreAllMocks());

it('still registers the main app if background notification setup throws', () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (setBackgroundMessageHandler as jest.Mock).mockImplementationOnce(() => {
    throw new Error('Notification native module unavailable');
  });

  jest.requireActual('../index');

  expect(setBackgroundMessageHandler).toHaveBeenCalledWith(expect.anything(), expect.any(Function));
  expect(AppRegistry.registerComponent).toHaveBeenCalledWith(appName, expect.any(Function));
});

it('renders signed-in content when the native messaging instance is unavailable', async () => {
  (getMessaging as jest.Mock).mockImplementationOnce(() => {
    throw new Error('Notification native module unavailable');
  }).mockImplementationOnce(() => {
    throw new Error('Notification native module unavailable');
  });

  let root: ReactTestRenderer | undefined;
  try {
    await act(async () => { root = Renderer.create(<PushConsumer />); });
    expect(root!.root.findByType(Text).props.children).toBe('Customer content');
    expect(onMessage).not.toHaveBeenCalled();
    expect(onNotificationOpenedApp).not.toHaveBeenCalled();
    expect(onTokenRefresh).not.toHaveBeenCalled();
    expect(startPushSession).not.toHaveBeenCalled();
  } finally {
    if (root) await act(async () => { root?.unmount(); });
  }
});

it('opens the scene notification once when Firebase also exposes an initial tap', async () => {
  const sceneNotification: RemoteMessage = {
    messageId: 'tap-from-scene',
    data: { role: 'CUSTOMER', recipientId: 'customer-1', notificationId: 'notice-1' },
  };
  (getInitialNotification as jest.Mock).mockResolvedValueOnce({ ...sceneNotification });

  let root: ReactTestRenderer | undefined;
  try {
    await act(async () => { root = Renderer.create(<PushConsumer sceneNotification={sceneNotification} />); });
    expect(getInitialNotification).toHaveBeenCalled();
    expect(queuePushOpen).toHaveBeenCalledTimes(1);
    expect(queuePushOpen).toHaveBeenCalledWith(sceneNotification);
  } finally {
    if (root) await act(async () => { root?.unmount(); });
  }
});
