import {FirebaseAuthService} from '../src/services/auth/AuthService';

const mockToken = jest.fn();
const mockUser = {uid: 'fixture', getIdToken: mockToken};
jest.mock('@react-native-firebase/auth', () => ({getAuth: () => ({currentUser: mockUser})}));
jest.mock('../src/services/serviceReadiness', () => ({waitForBackend: async () => true}));
jest.mock('../src/config/env', () => ({env: {
  PAYMENTS_API_BASE_URL: 'https://backend.example', REQUEST_TIMEOUT_MS: 15000,
}}));
jest.mock('../src/services/api/ApiClient', () => ({ApiClient: {getInstance: () => ({setToken: jest.fn()})}}));
jest.mock('../src/services/notifications/notifications', () => ({pushSession: {}}));

const original = globalThis.fetch;
const request = jest.fn();
const account = {driverId:'d', userId:'u', phone:'fixture', approvalStatus:'APPROVED', createdAt:'fixture'};
const response = (status = 200) => ({status, ok: status === 200, text: async () => JSON.stringify(account)});
const stalled = () => new Promise(() => {});
const load = () => new FirebaseAuthService().bootstrapDriver();

beforeEach(() => {
  jest.useFakeTimers();
  mockUser.uid = 'fixture';
  mockToken.mockReset().mockResolvedValue('fixture');
  globalThis.fetch = request.mockReset().mockResolvedValue(response());
});
afterEach(() => {
  globalThis.fetch = original;
  jest.useRealTimers();
});

test('delayed Firebase token does not consume the account request budget', async () => {
  mockToken.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve('fixture'), 12000)));
  request.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(response()), 12000)));
  const loading = load();
  await jest.advanceTimersByTimeAsync(25000);
  await expect(loading).resolves.toEqual(account);
  expect(request).toHaveBeenCalledTimes(1);
});
test('a stalled response body is aborted and retried once without asking for OTP', async () => {
  request.mockResolvedValueOnce({...response(), text: stalled});
  const loading = load();
  await jest.advanceTimersByTimeAsync(16000);
  await expect(loading).resolves.toEqual(account);
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  expect(mockToken).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});
test('no endless retry on a stalled connection', async () => {
  request.mockImplementation(stalled);
  const result = expect(load()).rejects.toThrow('timed out');
  await jest.advanceTimersByTimeAsync(32000);
  await result;
  expect(request).toHaveBeenCalledTimes(2);
});
test('a stalled token fails before any network request', async () => {
  mockToken.mockImplementation(stalled);
  const result = expect(load()).rejects.toThrow('Sign-in is taking longer');
  await jest.advanceTimersByTimeAsync(15000);
  await result;
  expect(request).not.toHaveBeenCalled();
});
test.each([401,403,429])('never replay status %i', async status => {
  request.mockResolvedValueOnce(response(status));
  await expect(load()).rejects.toMatchObject({statusCode: status});
  expect(request).toHaveBeenCalledTimes(1);
});
test('session change during backoff cancels retry', async () => {
  request.mockResolvedValueOnce(response(503));
  const result = expect(load()).rejects.toThrow('session changed');
  await jest.advanceTimersByTimeAsync(500);
  mockUser.uid = 'other';
  await jest.advanceTimersByTimeAsync(500);
  await result;
  expect(request).toHaveBeenCalledTimes(1);
});
