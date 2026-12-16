import React from 'react';
import { Pressable, Text } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { PayoutHistory } from '../src/screens/earnings/PayoutHistory';
import { useDriverEarnings } from '../src/hooks/useDriverEarnings';
import type { PayoutDto } from '../src/services/payments/earningsDto';
jest.mock('../src/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (run: () => void) => require('react').useEffect(run, [run]),
}));
jest.mock('react-native', () =>
  Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native')),
      Pressable: { value: 'Pressable' },
    },
  ),
);
const mockApi = {
  listEarnings: jest.fn(),
  getBankAccount: jest.fn(),
  listPayouts: jest.fn(),
  getEarningsSummary: jest.fn(),
};
jest.mock('../src/services/payments', () => ({
  getPaymentsApi: () => mockApi,
}));
const base: PayoutDto = {
  payoutId: 'test1',
  createdAt: '2026-10-12T05:30:00Z',
  status: 'FAILED',
  failedAt: null,
  processedAt: null,
  amountPaise: 9000,
  grossAmountPaise: 10000,
  tdsAmountPaise: 1000,
  otherDeductionsPaise: 0,
  bankAccountLast4: '1234',
  earningCount: 1,
  utr: null,
};
test('exposes recovery actions, shows references on demand and distinguishes returns and rejected batches', async () => {
  const payouts: PayoutDto[] = [
    base,
    { ...base, payoutId: 'test2', issue: 'NOT_SENT' },
    { ...base, payoutId: 'test3', status: 'REVERSED' },
    { ...base, payoutId: 'test4', status: 'PREPARED' },
  ];
  const bank = jest.fn(),
    help = jest.fn();
  let ui!: Renderer.ReactTestRenderer;
  await act(async () => {
    ui = Renderer.create(
      <PayoutHistory
        known
        loading={false}
        payouts={payouts}
        onBank={bank}
        onSupport={help}
      />,
    );
  });
  const text = () =>
    ui.root
      .findAllByType(Text)
      .map(n => n.props.children)
      .flat();
  const tap = (key: string) =>
    act(() => {
      ui.root
        .findAllByType(Pressable)
        .find(p => p.props.children.props?.children === key)!
        .props.onPress();
    });
  expect(text()).toEqual(
    expect.arrayContaining([
      'earnings.failedHint',
      'earnings.reviewHint',
      'earnings.returnHint',
    ]),
  );
  expect(text()).not.toContain('earnings.preparedHint');
  tap('earnings.bankDetails');
  tap('earnings.support');
  expect(bank).toHaveBeenCalledTimes(1);
  expect(help).toHaveBeenCalledTimes(1);
  act(() => {
    ui.root.findAllByType(Pressable)[0].props.onPress();
  });
  expect(text()).toContain('test1');
  tap('earnings.showMore');
  expect(text()).toContain('earnings.preparedHint');
  tap('earnings.showLess');
  expect(text()).not.toContain('earnings.preparedHint');
  act(() => ui.unmount());
});
test('payout outage keeps trip earnings and bank information, refresh recovers', async () => {
  mockApi.listEarnings.mockResolvedValue({
    items: [{ earningId: 'trip' }],
    nextCursor: null,
  });
  mockApi.getEarningsSummary.mockResolvedValue({ payablePaise: 9000 });
  mockApi.listPayouts
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue([base]);
  mockApi.getBankAccount.mockResolvedValue({ sandbox: true });
  let state!: ReturnType<typeof useDriverEarnings>;
  function Harness() {
    state = useDriverEarnings();
    return null;
  }
  let ui!: Renderer.ReactTestRenderer;
  await act(async () => {
    ui = Renderer.create(<Harness />);
  });
  expect(state).toMatchObject({
    earnings: [{ earningId: 'trip' }],
    bankAccountKnown: true,
    payoutsKnown: false,
    summary: { payablePaise: 9000 },
  });
  expect(state.error).toBeTruthy();
  await act(async () => {
    await state.refresh();
  });
  expect(state).toMatchObject({
    error: null,
    payoutsKnown: true,
    payouts: [base],
  });
  act(() => ui.unmount());
});

test('sandbox transfers show the test label and expose UTR only on expansion', async () => {
  const processed: PayoutDto = {
    ...base,
    sandbox: true,
    status: 'PROCESSED',
    utr: 'demo-reference',
  };
  let ui!: Renderer.ReactTestRenderer;
  await act(async () => {
    ui = Renderer.create(
      <PayoutHistory
        payouts={[processed]}
        known
        loading={false}
        onBank={jest.fn()}
        onSupport={jest.fn()}
      />,
    );
  });
  const labels = () => ui.root.findAllByType(Text).map(n => n.props.children);
  expect(labels()).toContain('earnings.testLabel');
  expect(labels()).not.toContain('earnings.utr');
  act(() => {
    ui.root.findByType(Pressable).props.onPress();
  });
  expect(labels()).toContain('earnings.utr');
  act(() => ui.unmount());
});
