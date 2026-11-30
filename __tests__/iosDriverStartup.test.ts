import { NativeModules, Platform } from 'react-native';
import { AuthorizationStatus, requestPermission } from '@react-native-firebase/messaging';
import { enablePushAlerts } from '../src/components/notifications/NotificationRuntime';
import { pushSession } from '../src/services/notifications/notifications';
import { LocationService } from '../src/location/LocationService';
import { TrackingAdapter } from '../src/services/tracking/TrackingAdapter';
import { env } from '../src/config/env';

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('the iOS app can load without a GPS bridge and cannot go live', async () => {
  expect(NativeModules.PickUpLocationModule).toBeUndefined();
  const { NativeLocationModule, LocationEventEmitter, LOCATION_EVENTS } =
    jest.requireActual<typeof import('../src/location/NativeLocationModule')>(
      '../src/location/NativeLocationModule',
    );
  const listener = LocationEventEmitter.addListener(LOCATION_EVENTS.LOCATION_UPDATE, jest.fn());
  listener.remove();

  await expect(NativeLocationModule.getOnlinePreference()).resolves.toBe(false);
  await expect(NativeLocationModule.getConnectionHealth()).resolves.toBe('DISCONNECTED');
  await expect(NativeLocationModule.setOnlinePreference(true)).rejects.toThrow('unavailable');
  await expect(NativeLocationModule.getCurrentLocation()).rejects.toThrow('unavailable');
});

test('iOS tracking uses the configured Engine with the current trip and can stop publishing', async () => {
  jest.replaceProperty(env, 'API_BASE_URL', 'https://engine.example');
  const publish = jest.spyOn(LocationService, 'setPublishing').mockResolvedValue(true);

  await TrackingAdapter.configure(true, 'active-trip');
  await TrackingAdapter.configure(false, null);

  expect(publish.mock.calls).toEqual([
    [true, 'active-trip', 'https://engine.example'],
    [false, null, 'https://engine.example'],
  ]);
});

test('Android tracking still uses its native configuration', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const publish = jest.spyOn(LocationService, 'setPublishing').mockResolvedValue(true);

  await TrackingAdapter.configure(true, 'active-trip');

  expect(publish).toHaveBeenCalledWith(true, 'active-trip');
});

test.each([AuthorizationStatus.AUTHORIZED, AuthorizationStatus.PROVISIONAL])(
  'iOS alert status %s permits an explicit registration retry',
  async status => {
    jest.mocked(requestPermission).mockResolvedValueOnce(status);
    const register = jest.spyOn(pushSession, 'register').mockResolvedValue(undefined);

    await expect(enablePushAlerts()).resolves.toBe(true);
    expect(requestPermission).toHaveBeenCalled();
    expect(register).toHaveBeenCalledTimes(1);
  },
);

test('denied iOS alerts leave the in-app inbox available', async () => {
  jest.mocked(requestPermission).mockResolvedValueOnce(AuthorizationStatus.DENIED);
  const register = jest.spyOn(pushSession, 'register').mockResolvedValue(undefined);

  await expect(enablePushAlerts()).resolves.toBe(false);
  expect(register).not.toHaveBeenCalled();
});
