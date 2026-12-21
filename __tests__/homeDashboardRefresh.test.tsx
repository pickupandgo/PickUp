import { NetworkError } from '../src/services/api/ApiError';
import { OnboardingRequestError } from '../src/services/onboarding/DriverOnboardingService';
import { PaymentsApiError } from '../src/services/payments/paymentsErrors';
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';
import { useHomeDashboard } from '../src/hooks/useHomeDashboard';
import { HomeDashboardService } from '../src/services/dashboard/HomeDashboardService';

let mockUser: { uid: string } | null = { uid: 'partner-a' };
let mockAuthListener: (user: typeof mockUser) => void;
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ currentUser: mockUser }),
  onAuthStateChanged: (_auth: unknown, listener: typeof mockAuthListener) => {
    mockAuthListener = listener; return () => {};
  },
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => (() => void)) => require('react').useEffect(callback, [callback]),
}));
let state: ReturnType<typeof useHomeDashboard>;
function Harness({ trip = '' }) { state = useHomeDashboard(trip); return null; }
let view: Renderer.ReactTestRenderer;
let wallet: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(new Date('2026-11-01T12:00:00Z'));
  mockUser = { uid: 'partner-a' };
  wallet = jest.spyOn(HomeDashboardService.prototype, 'getWallet').mockResolvedValue({ balance: 0, currency: '₹', minimumBalance: null, isLowBalance: false });
  jest.spyOn(HomeDashboardService.prototype, 'getVehicles').mockRejectedValue(new Error('Vehicle network failure'));
});
afterEach(async () => {
  if (view) await act(() => view.unmount());
  jest.restoreAllMocks(); jest.useRealTimers();
});
const mount = async () => { await act(async () => { view = Renderer.create(<Harness />); }); };
test('independent resources preserve actual wallet zero when vehicle/daily data fail', async () => {
  await mount();
  expect(state.wallet.data?.balance).toBe(0);
  expect(state.vehicle.data).toBeNull(); expect(state.vehicle.error).toBe('Vehicle network failure');
  expect(state.today.data).toBeNull(); expect(state.today.error).toContain('unavailable');
});
test('trip completion transition refreshes the wallet and manual retry sees confirmed recharge balance', async () => {
  await mount();
  wallet.mockResolvedValue({ balance: 120, currency: '₹', minimumBalance: null, isLowBalance: false });
  await act(async () => { view.update(<Harness trip="trip:completed" />); });
  expect(wallet).toHaveBeenCalledTimes(2); expect(state.wallet.data?.balance).toBe(120);
  wallet.mockResolvedValue({ balance: 170, currency: '₹', minimumBalance: null, isLowBalance: false });
  await act(() => state.refresh());
  expect(state.wallet.data?.balance).toBe(170);
});
test('failed refresh removes earlier wallet value instead of presenting stale money as current', async () => {
  await mount(); wallet.mockRejectedValue(new Error('Wallet offline'));
  await act(() => state.refresh());
  expect(state.wallet.data).toBeNull(); expect(state.wallet.error).toBe('Wallet offline');
});
test('IST midnight refreshes without a frequent polling interval', async () => {
  await mount();
  await act(async () => { jest.advanceTimersByTime(6.5 * 60 * 60 * 1000); });
  expect(wallet).toHaveBeenCalledTimes(2);
});
test('resume refreshes the dashboard after a recharge or payment on another screen', async () => {
  const spy = jest.mocked(AppState.addEventListener);
  await mount();
  const listener = spy.mock.calls.filter(([event]) => event === 'change').slice(-1)[0][1];
  await act(async () => listener('active'));
  expect(wallet).toHaveBeenCalledTimes(2);
});
test('bounds recovery after a complete outage and cancels retries on blur', async () => {
  jest.spyOn(HomeDashboardService.prototype, 'getToday').mockRejectedValue(new Error('offline'));
  wallet.mockRejectedValue(new Error('offline'));
  await mount();
  for (const delay of [4000, 10000, 25000, 60000]) {
    await act(async () => { await jest.advanceTimersByTimeAsync(delay); });
  }
  expect(wallet).toHaveBeenCalledTimes(4);
  await act(async () => { await state.refresh(); });
  await act(async () => view.unmount());
  await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
  expect(wallet).toHaveBeenCalledTimes(5);
});

test('deduplicates simultaneous refreshes', async () => {
  await mount();
  let resolve!: (value: unknown) => void;
  wallet.mockImplementation(() => new Promise(done => { resolve = done; }));
  let first!: Promise<void>, second!: Promise<void>;
  await act(async () => { first = state.refresh(); second = state.refresh(); });
  expect(first).toBe(second);
  await act(async () => { resolve({ balance: 50, currency: '₹', minimumBalance: null, isLowBalance: false }); await first; });
  expect(state.wallet.data?.balance).toBe(50);
});
test('logout invalidates late financial responses', async () => {
  let resolve!: (value: unknown) => void;
  wallet.mockImplementation(() => new Promise(done => { resolve = done; }));
  await mount();
  await act(async () => { mockUser = null; mockAuthListener(null); });
  await act(async () => { resolve({ balance: 999, currency: '₹', minimumBalance: null, isLowBalance: false }); });
  expect(state.wallet.data).toBeNull(); expect(state.wallet.error).toContain('sign in');
});

test('a partial network outage recovers without refetching the successful cards', async () => {
  wallet.mockRejectedValueOnce(new Error('Network request failed'));
  await mount();
  expect(state.wallet.error).toBeTruthy();
  await act(async () => { await jest.advanceTimersByTimeAsync(4000); });
  expect(state.wallet.data?.balance).toBe(0);
  expect(wallet).toHaveBeenCalledTimes(2);
  await act(async () => { await jest.advanceTimersByTimeAsync(35000); });
  expect(wallet).toHaveBeenCalledTimes(2);
});

test('background pauses midnight, recovery and trip reads until resume', async () => {
  wallet.mockRejectedValueOnce(new Error('offline'));
  await mount();
  const listener = jest.mocked(AppState.addEventListener).mock.calls.filter(([key]) => key === 'change').slice(-1)[0][1];
  await act(async () => { listener('background'); view.update(<Harness trip="completed" />); });
  await act(async () => { await jest.advanceTimersByTimeAsync(7 * 3600000); });
  expect(wallet).toHaveBeenCalledTimes(1);
  await act(async () => { listener('active'); });
  expect(wallet).toHaveBeenCalledTimes(2);
  expect(state.wallet.data?.balance).toBe(0);
});

test('permanent access errors do not join the network retry loop', async () => {
  wallet.mockRejectedValue(new PaymentsApiError('FORBIDDEN', 'denied', 403));
  await mount();
  await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
  expect(wallet).toHaveBeenCalledTimes(1);
});

test('vehicle recovers from gateway and connection errors without resetting money cards', async () => {
  const vehicle = jest.mocked(HomeDashboardService.prototype.getVehicles)
    .mockRejectedValueOnce(new OnboardingRequestError('unavailable', 503))
    .mockRejectedValueOnce(new NetworkError('Could not connect to the account service.'));
  await mount();
  await act(async () => { await jest.advanceTimersByTimeAsync(14000); });
  expect(vehicle).toHaveBeenCalledTimes(3);
  expect(wallet).toHaveBeenCalledTimes(1);
});
