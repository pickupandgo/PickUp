import { getTrip } from '../src/api/engine';
import { registerCustomer } from '../src/api/payments';
import { createRenderReadiness, waitForBackend, waitForEngine } from '../src/api/serviceReadiness';

jest.mock('../src/config/env', () => ({
  env: {
    engineApiBaseUrl: 'https://engine.onrender.com',
    paymentsApiBaseUrl: 'https://backend.onrender.com',
  },
  assertApiConfig: () => undefined,
  hasPaymentsConfig: () => true,
}));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ currentUser: { uid: 'customer-fixture', getIdToken: async () => 'fixture-token' } }),
}));

const reply = (payload: unknown) => ({
  ok: true,
  status: 200,
  json: async () => payload,
  text: async () => JSON.stringify(payload),
});

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

test('a cancelled caller leaves the shared probe running for another caller', async () => {
  jest.useFakeTimers();
  globalThis.fetch = jest.fn()
    .mockResolvedValueOnce({ ...reply(null), json: async () => { throw new SyntaxError('loading page'); } })
    .mockResolvedValueOnce(reply({ status: 'ok' }));
  const wait = createRenderReadiness('https://shared.onrender.com', '/health');
  const controller = new AbortController();
  const cancelled = wait(controller.signal);
  const activeRead = wait();
  expect(fetch).toHaveBeenCalledTimes(1);
  controller.abort();
  await expect(cancelled).resolves.toBe(false);
  await jest.advanceTimersByTimeAsync(1_000);
  await expect(activeRead).resolves.toBe(true);
  await expect(wait()).resolves.toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('a stalled health response has a deadline and a later check can recover', async () => {
  jest.useFakeTimers();
  const fetchMock = jest.fn().mockImplementation(() => new Promise(() => {}));
  globalThis.fetch = fetchMock;
  const wait = createRenderReadiness('https://stalled.onrender.com', '/health');
  const pending = wait();
  await jest.advanceTimersByTimeAsync(75_000);
  await expect(pending).resolves.toBe(false);
  expect(jest.getTimerCount()).toBe(0);
  fetchMock.mockResolvedValueOnce(reply({ status: 'ok' }));
  await expect(wait()).resolves.toBe(true);
});

test('account and trip reads recover from a 55-second cold start on both services', async () => {
  jest.useFakeTimers();
  const started = Date.now();
  const account = { customerId: 'customer' };
  const backendHealthUrl = 'https://backend.onrender.com/health/ready';
  const engineHealthUrl = 'https://engine.onrender.com/health';
  const accountUrl = 'https://backend.onrender.com/v1/customers/me';
  const tripUrl = 'https://engine.onrender.com/trips/trip-fixture';
  const trip = { id: 'trip-fixture' };
  const fetchMock = jest.fn(async (url: string) => {
    if (url === backendHealthUrl || url === engineHealthUrl) {
      return Date.now() - started >= 55_000
        ? reply({ status: 'ok' })
        : { ...reply(null), ok: false, status: 503 };
    }
    return reply(url === accountUrl ? account : { trip });
  });
  const requestedUrls = () => fetchMock.mock.calls.map(([url]) => url);
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const accountWarmUp = waitForBackend();
  const tripWarmUp = waitForEngine();
  const accountRead = registerCustomer();
  const tripRead = getTrip('trip-fixture');
  await jest.advanceTimersByTimeAsync(50_000);
  expect(requestedUrls()).not.toContain(accountUrl);
  expect(requestedUrls()).not.toContain(tripUrl);
  await jest.advanceTimersByTimeAsync(12_000);
  await expect(accountRead).resolves.toEqual(account);
  await expect(tripRead).resolves.toEqual(trip);
  await expect(Promise.all([accountWarmUp, tripWarmUp])).resolves.toEqual([true, true]);
  expect(requestedUrls().filter(url => url === accountUrl)).toHaveLength(1);
  expect(requestedUrls().filter(url => url === tripUrl)).toHaveLength(1);

  // A successful probe from the previous session cannot mask a later cold start.
  jest.setSystemTime(Date.now() + 5 * 60 * 60_000);
  fetchMock.mockClear();
  await expect(Promise.all([waitForBackend(), waitForEngine()])).resolves.toEqual([true, true]);
  expect(requestedUrls()).toEqual([backendHealthUrl, engineHealthUrl]);
});
