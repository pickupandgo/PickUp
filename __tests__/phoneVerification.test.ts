import {FirebaseAuthService, mapFirebaseAuthError, OtpCooldownManager} from '../src/services/auth/AuthService';

const mockSend = jest.fn();
const mockConfirm = jest.fn();
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({signInWithPhoneNumber: mockSend, currentUser: {uid: 'driver-test', getIdToken: async () => 'test'}}),
}));
jest.mock('../src/services/api/ApiClient', () => ({
  ApiClient: {getInstance: () => ({setToken: jest.fn()})},
}));
jest.mock('../src/services/notifications/notifications', () => ({pushSession: {}}));
jest.mock('../src/config/env', () => ({env: {PAYMENTS_API_BASE_URL: 'https://backend.example'}}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null, setItem: async () => {},
}));

const phone = '9000000000';
let service: FirebaseAuthService;
beforeEach(() => {
  jest.resetAllMocks();
  service = new FirebaseAuthService();
  mockSend.mockResolvedValue({confirm: mockConfirm});
});
afterEach(() => OtpCooldownManager.getInstance().clearCooldown(phone));

test.each(['auth/app-not-authorized','auth/invalid-app-credential','auth/missing-client-identifier','auth/captcha-check-failed','auth/invalid-cert-hash'])('%s blocks repeated sends without starting a session', async code => {
  mockSend.mockRejectedValueOnce({code, message: 'raw Firebase details'});
  await expect(service.requestOtp(phone)).rejects.toThrow('could not verify');
  expect(service.hasActiveSession(phone)).toBe(false);
  expect(service.getRemainingCooldown(phone)).toBeGreaterThan(0);
  await expect(service.requestOtp(phone, true)).rejects.toThrow('Please wait');
  expect(mockSend).toHaveBeenCalledTimes(1);
});
test('unknown native errors stay private', () => {
  expect(mapFirebaseAuthError({code: 'auth/unknown', message: 'raw Firebase details'})).not.toContain('raw');
});
test('a matching pending code can be resumed once without a duplicate SMS', async () => {
  await service.requestOtp(phone);
  await service.requestOtp('+91' + phone);
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(service.hasActiveSession('9000000001')).toBe(false);
  mockConfirm.mockRejectedValueOnce({code:'auth/invalid-verification-code'}).mockResolvedValueOnce({user: {uid: 'driver-test', phoneNumber: '+91' + phone, getIdToken: async () => 'test'}});
  await expect(service.verifyOtp(phone, '111111')).rejects.toThrow('Incorrect OTP');
  expect(service.hasActiveSession(phone)).toBe(true);
  await service.verifyOtp(phone, '222222');
  expect(service.hasActiveSession(phone)).toBe(false);
});
test('expiry invalidates the old session', async () => {
  await service.requestOtp(phone);
  mockConfirm.mockRejectedValueOnce({code:'auth/session-expired'});
  await expect(service.verifyOtp(phone, '111111')).rejects.toThrow('expired');
  expect(service.hasActiveSession(phone)).toBe(false);
});
