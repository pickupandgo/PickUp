import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text, Pressable } from 'react-native';
import { TripEarningsDetailScreen } from '../src/screens/earnings/TripEarningsDetailScreen';
const mockTrip = jest.fn(),
  mockEarning = jest.fn();
jest.mock('../src/services/payments', () => ({
  getPaymentsApi: () => ({ getTrip: mockTrip, getTripEarning: mockEarning }),
}));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ currentUser: { uid: 'test' } }),
  onAuthStateChanged: () => () => {},
}));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('react-native', () =>
  Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native')),
      Pressable: { value: 'Pressable' },
    },
  ),
);
const nav = { navigate: jest.fn() };
const item = {
  tripId: 'trip',
  bookingId: 'book',
  grossAmountPaise: 50000,
  netAmountPaise: 45000,
  platformFeePaise: 5000,
  createdAt: '2026-12-16T10:50:00Z',
};
let ui: Renderer.ReactTestRenderer;
async function show(row: object) {
  mockTrip.mockResolvedValueOnce({ ...item, status: 'COMPLETED' });
  mockEarning.mockResolvedValueOnce(row);
  await act(async () => {
    ui = Renderer.create(
      <TripEarningsDetailScreen
        navigation={nav as never}
        route={{ params: { tripId: 'trip' } } as never}
      />,
    );
  });
  return ui.root.findAllByType(Text).map(n => n.props.children);
}
afterEach(() => {
  act(() => ui.unmount());
});
test.each([
  ['CASH', 'SETTLED_IN_CASH', 'View wallet history', 'WalletTab'],
  ['ONLINE', 'AWAITING_SETTLEMENT', 'View payout history', 'PayoutList'],
])('detail and destination %s', async (settlement, status, label, tab) => {
  const words = await show({ ...item, settlement, status });
  expect(words).toEqual(
    expect.arrayContaining([label, 'Commission (10%)', '₹450']),
  );
  const button = ui.root
    .findAllByType(Pressable)
    .find(n => n.findAllByType(Text).some(t => t.props.children === label));
  act(() => {
    button!.props.onPress();
  });
  expect(nav.navigate.mock.calls.at(-1)[0]).toBe(tab);
});
test('wrong booking hides earnings', async () => {
  const words = await show({ ...item, bookingId: 'other' });
  expect(words).toContain('Retry');
  expect(words).not.toContain('₹450');
});
test.each([true, false])('paid receipt distinguishes sandbox=%s', async sandbox => {
  const words = await show({ ...item, sandbox, settlement: 'ONLINE', status: 'PAID' });
  expect(words.includes('earnings.paidHint')).toBe(!sandbox);
  expect(words.includes('earnings.testPaid')).toBe(sandbox);
  expect(words.includes('earnings.testTransferHint')).toBe(sandbox);
});
