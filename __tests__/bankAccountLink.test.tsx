import React from 'react';
import { Text, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { PrimaryButton } from '../src/components/atoms/PrimaryButton';
import { BankAccountLinkScreen } from '../src/screens/earnings/BankAccountLinkScreen';
import { createBankAccountLinkApi } from '../src/services/payments/bankAccountLink';

const id = '00000000-0000-4000-8000-000000000001';
const mockUser = { uid: 'driver-a', phoneNumber: '+919999999999' };
const mockRequest = jest.fn();
const mockReauth = jest.fn();
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ currentUser: mockUser }),
  getIdToken: jest.fn(async () => 'token'),
  onAuthStateChanged: () => () => {},
  PhoneAuthProvider: {
    credential: (id: string, code: string) => ({ id, code }),
  },
  reauthenticateWithCredential: (...args: unknown[]) => mockReauth(...args),
  verifyPhoneNumber: jest.fn(() => ({
    on: (_name: string, listener: Function) => {
      listener({ verificationId: 'verification', code: null });
    },
  })),
}));
jest.mock('../src/config/env', () => ({
  env: { PAYMENTS_API_BASE_URL: 'https://payments.example' },
}));
jest.mock('../src/services/payments/paymentsClient', () => ({
  createPaymentsClient: () => ({
    request: (...args: unknown[]) => mockRequest(...args),
  }),
}));

const details = {
  accountHolderName: 'Test Driver',
  ifsc: 'TEST0123456',
  accountNumber: '1234567890',
  confirmAccountNumber: '1234567890',
};

test('rejects an unexpected verification method before using a challenge', async () => {
  const api = createBankAccountLinkApi({
    request: jest.fn().mockResolvedValue({
      changeRequestId: id,
      expiresAt: '2027-01-01T00:00:00Z',
      status: 'PENDING_STEP_UP',
      stepUp: { method: 'EMAIL', phoneNumberHint: '***' },
    }),
  });
  await expect(api.start()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});

test('requires matching accounts and successful phone reauthentication before submitting', async () => {
  mockRequest
    .mockResolvedValueOnce({
      changeRequestId: id,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      status: 'PENDING_STEP_UP',
      stepUp: {
        method: 'FIREBASE_PHONE_REAUTH',
        phoneNumberHint: '+91******9999',
      },
    })
    .mockResolvedValueOnce({
      bankAccountId: id,
      accountHolderName: details.accountHolderName,
      ifsc: details.ifsc,
      accountNumberLast4: '7890',
      status: 'PENDING_VERIFICATION',
      payoutsEnabled: false,
      validationStatus: 'IN_PROGRESS',
    });
  mockReauth
    .mockRejectedValueOnce({ code: 'auth/invalid-verification-code' })
    .mockResolvedValueOnce({ user: mockUser });
  let view!: Renderer.ReactTestRenderer;
  await act(() => {
    view = Renderer.create(
      <BankAccountLinkScreen
        navigation={{ goBack: jest.fn() } as never}
        route={{} as never}
      />,
    );
  });
  const enter = (label: string, value: string) =>
    act(() => {
      view.root
        .findAllByType(TextInput)
        .find(node => node.props.accessibilityLabel === label)!
        .props.onChangeText(value);
    });
  const action = () => view.root.findByType(PrimaryButton).props;
  await enter('Account holder name', details.accountHolderName);
  await enter('IFSC', details.ifsc.toLowerCase());
  await enter('Account number', details.accountNumber);
  await enter('Confirm account number', '1234567891');
  expect(action().disabled).toBe(true);
  await enter('Confirm account number', details.confirmAccountNumber);
  await act(async () => action().onPress());
  expect(mockRequest).toHaveBeenCalledWith({
    method: 'POST',
    path: '/v1/bank-account/change-requests',
  });
  expect(
    jest.requireMock('@react-native-firebase/auth').verifyPhoneNumber,
  ).toHaveBeenCalledWith(expect.anything(), mockUser.phoneNumber, 0, true);
  expect(action().disabled).toBe(true);
  await enter('6-digit verification code', '654321');
  await act(async () => action().onPress());
  expect(mockRequest).toHaveBeenCalledTimes(1);
  await act(async () => action().onPress());
  expect(mockReauth).toHaveBeenLastCalledWith(mockUser, {
    id: 'verification',
    code: '654321',
  });
  expect(mockRequest).toHaveBeenLastCalledWith({
    method: 'POST',
    path: `/v1/bank-account/change-requests/${id}/confirm`,
    body: details,
  });
  expect(
    view.root
      .findAllByType(Text)
      .some(node => node.props.children === 'Bank details submitted'),
  ).toBe(true);
  expect(view.root.findAllByType(TextInput)).toHaveLength(0);
  await act(() => view.unmount());
});

const mockBank = jest.fn();
jest.mock('../src/services/payments', () => ({
  getPaymentsApi: () => ({ getBankAccount: mockBank }),
}));
test.each([
  ['PENDING_VERIFICATION', false, false, 'Bank details submitted'],
  ['VERIFIED', true, false, 'Payouts enabled'],
  ['VERIFIED', true, true, 'Test mode. No real transfers.'],
  ['VERIFIED', false, false, 'Payouts are currently paused.'],
  ['REJECTED', false, false, 'Check bank details'],
] as const)(
  'bank status %s enabled %s sandbox %s',
  async (status, payoutsEnabled, sandbox, message) => {
    mockBank.mockResolvedValueOnce({
      status,
      payoutsEnabled,
      sandbox,
      accountNumberLast4: '7890',
      ifsc: details.ifsc,
      accountHolderName: details.accountHolderName,
    });
    let view!: Renderer.ReactTestRenderer;
    await act(async () => {
      view = Renderer.create(
        <BankAccountLinkScreen
          navigation={{ goBack: jest.fn() } as never}
          route={{ params: { mode: 'status' } } as never}
        />,
      );
    });
    const labels = view.root.findAllByType(Text).map(n => n.props.children);
    expect(labels).toContain(message);
    expect(labels.includes('Payouts enabled')).toBe(
      status === 'VERIFIED' && payoutsEnabled && !sandbox,
    );
    expect(view.root.findAllByType(TextInput)).toHaveLength(0);
    await act(() => view.unmount());
  },
);
