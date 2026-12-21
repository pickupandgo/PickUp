import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';
import { useDriverLocation } from '../src/location/useDriverLocation';
import { useConnectionHealth } from '../src/hooks/useConnectionHealth';
import { LocationService } from '../src/location/LocationService';
import { NativeLocationModule } from '../src/location/NativeLocationModule';

const mockRemove = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));
jest.mock('../src/location/LocationService', () => ({
  LocationService: {
    getPermissionStatus: async () => 'granted',
    isProviderEnabled: async () => true,
    isTracking: async () => true,
    getCurrentLocation: jest.fn(async () => ({ latitude: 1, longitude: 2, accuracy: 5, timestamp: Date.now() })),
    subscribeToLocationUpdates: jest.fn(() => ({ remove: mockRemove })),
    subscribeToLocationErrors: () => ({ remove: mockRemove }),
    subscribeToTrackingState: () => ({ remove: mockRemove }),
  },
}));
jest.mock('../src/location/NativeLocationModule', () => ({
  NativeLocationModule: { getConnectionHealth: jest.fn(async () => 'CONNECTED') },
}));
function Harness({ enabled }: { enabled: boolean }) {
  useDriverLocation(enabled);
  useConnectionHealth(enabled);
  return null;
}
let view: Renderer.ReactTestRenderer;
beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
afterEach(() => { act(() => view.unmount()); jest.useRealTimers(); });

test('offline Home and absent offers do not wake GPS or poll tracking health', async () => {
  await act(async () => { view = Renderer.create(<Harness enabled={false} />); });
  await act(async () => { jest.advanceTimersByTime(70000); });
  expect(LocationService.subscribeToLocationUpdates).not.toHaveBeenCalled();
  expect(LocationService.getCurrentLocation).not.toHaveBeenCalled();
  expect(NativeLocationModule.getConnectionHealth).not.toHaveBeenCalled();
});
test('background detaches UI listeners and foreground reacquires one fix', async () => {
  await act(async () => { view = Renderer.create(<Harness enabled />); });
  const listeners = jest.mocked(AppState.addEventListener).mock.calls.filter(([event]) => event === 'change');
  expect(LocationService.getCurrentLocation).toHaveBeenCalledTimes(1);
  await act(async () => { listeners.forEach(([, callback]) => callback('background')); });
  await act(async () => { jest.advanceTimersByTime(70000); });
  expect(mockRemove).toHaveBeenCalledTimes(3);
  expect(LocationService.getCurrentLocation).toHaveBeenCalledTimes(1);
  expect(NativeLocationModule.getConnectionHealth).toHaveBeenCalledTimes(1);
  await act(async () => { listeners.forEach(([, callback]) => callback('active')); });
  expect(LocationService.getCurrentLocation).toHaveBeenCalledTimes(2);
  expect(NativeLocationModule.getConnectionHealth).toHaveBeenCalledTimes(2);
});
