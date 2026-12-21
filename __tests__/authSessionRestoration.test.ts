import type { User } from '@react-native-firebase/auth';
import { FirebaseAuthService, OtpCooldownManager } from '../src/services/auth/AuthService';
import { LocalAvatarStore } from '../src/services/account/LocalAvatarStore';

const mockSession: { currentUser: User | null } = { currentUser: null };
const mockSetToken = jest.fn();
const mockStop = jest.fn();
let mockEvent: (user: User | null) => Promise<void>;
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => mockSession,
  onAuthStateChanged: (_auth: unknown, event: typeof mockEvent) => {
    mockEvent = event;
    return mockStop;
  },
}));
jest.mock('../src/services/api/ApiClient', () => ({
  ApiClient: { getInstance: () => ({ setToken: mockSetToken }) },
}));
jest.mock('../src/services/notifications/notifications', () => ({
  pushSession: {},
}));
jest.mock('../src/config/env', () => ({
  env: { PAYMENTS_API_BASE_URL: 'https://backend.example' },
}));

describe('Firebase session restoration never reuses an obsolete identity', () => {
  let service: FirebaseAuthService;
  let listener: jest.Mock;
  let stop: () => void;
  beforeEach(() => {
    jest.clearAllMocks();
    mockSession.currentUser = null;
    service = new FirebaseAuthService();
    listener = jest.fn();
    stop = service.observeAuthState(listener);
  });
  afterEach(() => {
    stop();
  });
  const pendingUser = () => {
    let resolve!: (token: string) => void;
    const token = new Promise<string>(yes => {
      resolve = yes;
    });
    return {
      user: { uid: 'fixture-driver', getIdToken: () => token } as User,
      resolve,
    };
  };
  it('sets the current signed-in identity token and notifies its subscriber', async () => {
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = mockEvent(user);
    resolve('synthetic-current-token');
    await pending;
    expect(mockSetToken).toHaveBeenCalledWith('synthetic-current-token');
    expect(listener).toHaveBeenCalledWith(user);
  });
  it('invalidates only the previous identity avatar at an account change', async () => {
    const clear = jest.spyOn(LocalAvatarStore, 'clear').mockResolvedValue(undefined);
    const { user, resolve } = pendingUser(); mockSession.currentUser = user;
    const first = mockEvent(user); resolve('synthetic-current-token'); await first;
    const next = { uid: 'next-fixture-driver', getIdToken: async () => 'synthetic-next-token' } as User;
    mockSession.currentUser = next; await mockEvent(next);
    expect(clear).toHaveBeenLastCalledWith(user.uid);
    clear.mockRestore();
  });
  it('notifies the identity boundary before waiting for token restoration', async () => {
    stop();
    const identity = jest.fn();
    stop = service.observeAuthState(listener, identity);
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = mockEvent(user);
    expect(identity).toHaveBeenCalledWith(user.uid);
    expect(listener).not.toHaveBeenCalled();
    resolve('synthetic-current-token'); await pending;
    expect(listener).toHaveBeenCalledWith(user);
  });
  it('cannot restore a token that finishes after signout', async () => {
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = mockEvent(user);
    mockSession.currentUser = null;
    await mockEvent(null);
    resolve('synthetic-obsolete-token');
    await pending;
    expect(mockSetToken.mock.calls).toEqual([[null]]);
    expect(listener.mock.calls).toEqual([[null]]);
  });
  it('retains the newer identity when old token restoration finishes late', async () => {
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = mockEvent(user);
    const next = {
      uid: 'second-fixture-driver',
      getIdToken: async () => 'synthetic-new-token',
    } as User;
    mockSession.currentUser = next;
    await mockEvent(next);
    resolve('synthetic-obsolete-token');
    await pending;
    expect(mockSetToken.mock.calls).toEqual([['synthetic-new-token']]);
    expect(listener.mock.calls).toEqual([[next]]);
  });
  it('does not update token cache or call a subscriber after unsubscribe', async () => {
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = mockEvent(user);
    stop();
    resolve('synthetic-obsolete-token');
    await pending;
    expect(mockSetToken).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });
  it('does not start backend bootstrap with a token for a session that has changed', async () => {
    const { user, resolve } = pendingUser();
    mockSession.currentUser = user;
    const pending = service.bootstrapDriver();
    const asserted = expect(pending).rejects.toThrow(
      'Your sign-in session changed',
    );
    mockSession.currentUser = null;
    resolve('synthetic-obsolete-token');
    await asserted;
    expect(mockSetToken).not.toHaveBeenCalled();
  });
});

describe('phone confirmation ownership', () => {
  const phone = '+919000000000';
  const confirm = jest.fn();
  const send = jest.fn(async () => ({ confirm }));
  let auth: FirebaseAuthService;
  beforeEach(async () => {
    jest.clearAllMocks();
    mockSession.currentUser = null;
    Object.assign(mockSession, { signInWithPhoneNumber: send });
    auth = new FirebaseAuthService();
    jest.spyOn(auth, 'getRemainingCooldown').mockReturnValue(0);
    await auth.requestOtp(phone);
  });
  afterEach(() => {
    OtpCooldownManager.getInstance().clearCooldown(phone);
    jest.restoreAllMocks();
    mockSession.currentUser = null;
  });
  it('resumes during cooldown and prevents forced duplicate sends', async () => {
    jest.spyOn(auth, 'getRemainingCooldown').mockReturnValue(30);
    await auth.requestOtp(phone);
    await expect(auth.requestOtp(phone, true)).rejects.toThrow('wait');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('rejects a missing or changed phone and non-digit code before Firebase', async () => {
    for (const number of ['', 'bad', '+919000000001']) {
      await expect(auth.verifyOtp(number, '123456')).rejects.toThrow('session');
    }
    await expect(auth.verifyOtp(phone, 'abcdef')).rejects.toThrow('6-digit');
    expect(confirm).not.toHaveBeenCalled();
  });
  it('allows correcting a typo and consumes the challenge on success', async () => {
    const user = { uid: 'a', phoneNumber: phone, getIdToken: async () => 'fixture' } as User;
    confirm.mockRejectedValueOnce({code:'auth/invalid-verification-code'}).mockResolvedValueOnce({user});
    await expect(auth.verifyOtp(phone, '123456')).rejects.toThrow('Incorrect');
    mockSession.currentUser = user;
    await expect(auth.verifyOtp(phone, '654321')).resolves.toMatchObject({ token: 'fixture' });
    expect(auth.hasActiveSession(phone)).toBe(false);
  });
  it('clears an expired session', async () => {
    confirm.mockRejectedValueOnce({ code: 'auth/session-expired' });
    await expect(auth.verifyOtp(phone, '123456')).rejects.toThrow('expired');
    expect(auth.hasActiveSession(phone)).toBe(false);
  });
  it('blocks concurrent verification, resend and stale token writes', async () => {
    const user = { uid: 'a', phoneNumber: phone, getIdToken: async () => {
      mockSession.currentUser = null;
      return 'obsolete';
    } } as User;
    mockSession.currentUser = user;
    confirm.mockResolvedValueOnce({user});
    await Promise.all([
      expect(auth.verifyOtp(phone, '123456')).rejects.toThrow('changed'),
      expect(auth.verifyOtp(phone, '123456')).rejects.toThrow('progress'),
      expect(auth.requestOtp(phone, true)).rejects.toThrow('progress'),
    ]);
    expect(mockSetToken).not.toHaveBeenCalled();
  });
});
