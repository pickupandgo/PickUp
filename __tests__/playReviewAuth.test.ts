import { getApp, getApps, initializeApp } from '@react-native-firebase/app';
import { getAuth, signInWithPhoneNumber, signOut } from '@react-native-firebase/auth';
import { requestReviewCode } from '../src/services/auth/playReviewAuth';

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: {
    PLAY_REVIEW_FIREBASE_PROJECT_ID: 'review-fixture',
    PLAY_REVIEW_FIREBASE_APP_ID: '1:123:android:abc',
    PLAY_REVIEW_FIREBASE_API_KEY: 'fixture-api-key',
    PLAY_REVIEW_FIREBASE_UID: 'fixture-uid',
  },
}));

jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(),
  getApps: jest.fn(),
  initializeApp: jest.fn(),
}));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(),
  signInWithPhoneNumber: jest.fn(),
  signOut: jest.fn(),
}));

const reviewerApp = {
  name: 'multiple-ride-play-review',
  options: { projectId: 'review-fixture', appId: '1:123:android:abc', apiKey: 'fixture-api-key' },
} as ReturnType<typeof getApp>;

const productionApp = {
  name: '[DEFAULT]',
  options: { projectId: 'production-fixture', appId: '1:456:android:def', apiKey: 'production-fixture-key' },
} as ReturnType<typeof getApp>;

const auth = { currentUser: null } as ReturnType<typeof getAuth>;
const samplePhone = '6505550199';
const confirm = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getApp).mockReturnValue(productionApp);
  jest.mocked(getApps).mockReturnValue([productionApp, reviewerApp]);
  jest.mocked(getAuth).mockReturnValue(auth);
  jest.mocked(signInWithPhoneNumber).mockResolvedValue({ confirm, verificationId: 'fixture' });
  confirm.mockResolvedValue({ user: { uid: 'fixture-uid', phoneNumber: `+1${samplePhone}` } });
});

it('routes both OTP steps through isolated Review Auth', async () => {
  const verify = await requestReviewCode(samplePhone);
  await expect(verify('000000')).resolves.toBeUndefined();
  expect(getAuth).toHaveBeenCalledTimes(1);
  expect(getAuth).toHaveBeenCalledWith(reviewerApp);
  expect(signInWithPhoneNumber).toHaveBeenCalledWith(auth, `+1${samplePhone}`);
  expect(confirm).toHaveBeenCalledWith('000000');
});

it('blocks using production Firebase for review', async () => {
  jest.mocked(getApp).mockReturnValue(reviewerApp);
  await expect(requestReviewCode(samplePhone)).rejects.toThrow('unavailable');
  expect(initializeApp).not.toHaveBeenCalled();
  expect(getAuth).not.toHaveBeenCalled();
});

it('does not submit numbers outside the fictional range', async () => {
  await expect(requestReviewCode('6505550200')).rejects.toThrow('test number');
  expect(signInWithPhoneNumber).not.toHaveBeenCalled();
});

it('signs out a valid OTP session for a different Firebase account', async () => {
  confirm.mockResolvedValue({ user: { uid: 'another-uid', phoneNumber: `+1${samplePhone}` } });
  const verify = await requestReviewCode(samplePhone);
  await expect(verify('000000')).rejects.toThrow('cannot access');
  expect(signOut).toHaveBeenCalledWith(auth);
});

it('provides the native options needed to initialize an Auth-only app', async () => {
  jest.mocked(getApps).mockReturnValue([productionApp]);
  jest.mocked(initializeApp).mockResolvedValue(reviewerApp);
  await requestReviewCode(samplePhone);
  expect(initializeApp).toHaveBeenCalledWith({
    ...reviewerApp.options,
    messagingSenderId: '123',
    databaseURL: '',
    storageBucket: '',
  }, { name: reviewerApp.name });
});
