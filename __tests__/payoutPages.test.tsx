import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text, Pressable } from 'react-native';
import {
  presentation,
  receiptLines,
  ReceiptPage,
  HistoryPage,
} from '../src/screens/earnings/PayoutPages';
import type { PayoutDto } from '../src/services/payments/earningsDto';
jest.mock('react-native', () =>
  Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native')),
      Pressable: { value: 'Pressable' },
    },
  ),
);
const mockList = jest.fn();
jest.mock('../src/services/payments', () => ({
  getPaymentsApi: () => ({ listPayouts: mockList }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    require('react').useEffect(effect, [effect]),
}));
const p: PayoutDto = {
  payoutId: 'abc',
  bankAccountLast4: '1234',
  status: 'PREPARED',
  createdAt: '2026-12-16T12:00:00Z',
  processedAt: null,
  failedAt: null,
  utr: null,
  amountPaise: 9000,
  grossAmountPaise: 10000,
  otherDeductionsPaise: 900,
  tdsAmountPaise: 100,
  earningCount: 1,
};
test('breakdown retains tax and deductions and never claims a sandbox credit', () => {
  expect(receiptLines({ ...p, status: 'PROCESSED', sandbox: true })).toEqual([
    ['Gross payout', '₹100'],
    ['TDS', '−₹1'],
    ['Other deductions', '−₹9'],
    ['Payout amount', '₹90'],
  ]);
  expect(presentation({ ...p, status: 'REVERSED' }).label).toBe('Reversed');
  expect(
    presentation({ ...p, status: 'FAILED', issue: 'NOT_SENT' }).label,
  ).toBe('Not sent');
  expect(presentation({ ...p, status: 'SUBMITTED' }).title).toBe(
    'Processing transfer',
  );
});
let ui: Renderer.ReactTestRenderer;
const nav = { navigate: jest.fn(), goBack: jest.fn() };
const labels = () => ui.root.findAllByType(Text).map(n => n.props.children);
async function tap(label: string) {
  const target = ui.root
    .findAllByType(Pressable)
    .find(b => b.findAllByType(Text).some(t => t.props.children === label))!;
  await act(async () => {
    await target.props.onPress();
  });
}
test('pending refresh resolves by ID, not position, and displays the paid UTR', async () => {
  mockList.mockResolvedValueOnce([p]).mockResolvedValueOnce([
    { ...p, payoutId: 'other' },
    { ...p, status: 'PROCESSED', utr: 'TEST123' },
  ]);
  await act(async () => {
    ui = Renderer.create(
      <ReceiptPage
        route={{ params: { payoutId: p.payoutId } } as never}
        navigation={nav as never}
      />,
    );
  });
  expect(labels()).toContain('Awaiting approval');
  await tap('Refresh status');
  expect(labels()).toEqual(
    expect.arrayContaining(['Paid', 'TEST123', 'Download receipt']),
  );
  await act(() => ui.unmount());
});
test('failed history filter preserves support and opens correct receipt', async () => {
  mockList.mockResolvedValueOnce([
    p,
    { ...p, status: 'FAILED', payoutId: 'bad', issue: 'BANK_UNAVAILABLE' },
  ]);
  await act(async () => {
    ui = Renderer.create(
      <HistoryPage navigation={nav as never} route={{} as never} />,
    );
  });
  await tap('Failed');
  expect(labels()).not.toContain('Awaiting approval');
  await tap('Get help');
  expect(nav.navigate).toHaveBeenCalledWith('Support');
  await tap('₹90');
  expect(nav.navigate).toHaveBeenCalledWith('PayoutReceipt', {
    payoutId: 'bad',
  });
  await act(() => ui.unmount());
});
