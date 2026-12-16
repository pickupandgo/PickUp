import { toTransaction } from '../src/services/wallet/walletMapping';
import {
  before,
  details,
  ledger,
  signed,
} from '../src/screens/wallet/WalletLedger';
const top = toTransaction({
  id: 'top',
  type: 'TOPUP',
  direction: 'CREDIT',
  amountPaise: 50000,
  balanceAfterPaise: 150000,
  sequence: 1,
  providerPaymentId: 'pay_1',
  paymentMethod: 'UPI',
  reason: null,
  createdAt: '2026-12-15T18:30:00Z',
});
const fee = toTransaction({
  id: 'fee',
  type: 'CASH_RIDE_FEE',
  direction: 'DEBIT',
  amountPaise: 5000,
  balanceAfterPaise: 145000,
  sequence: 2,
  providerPaymentId: null,
  reason: null,
  createdAt: '2026-12-16T10:50:00Z',
  cashFarePaise: 50000,
  tripId: 'MR1042',
});
it('uses posted balances and payment references', () => {
  expect(before(top)).toBe(100000);
  expect(details(top).rows).toContainEqual(['Payment ID', 'pay_1']);
  expect(signed(top)).toBe('+₹500');
  expect(details(top).balances[2][1]).toBe('₹1,500');
});
it('uses the charged collection and does not assume a default fee', () => {
  expect(before(fee)).toBe(150000);
  expect(details(fee).rows).toContainEqual(['Commission rate', '10%']);
  expect(details({ ...fee, amount: 45 }).rows).toContainEqual([
    'Commission rate',
    '9%',
  ]);
  expect(details({ ...fee, cashFarePaise: undefined }).rows).toHaveLength(2);
  expect(signed(fee)).toBe('−₹50');
});
it('uses India day boundaries, shows opening only for complete data', () => {
  const now = Date.parse(fee.createdAt!);
  expect(ledger([fee, top], 'Today', now, false)).toMatchObject({
    totals: { credit: 50000, debit: 5000 },
    opening: 100000,
  });
  expect(ledger([fee], 'Today', now, true).opening).toBeUndefined();
  expect(ledger([top], 'Yesterday', now, false).filtered).toHaveLength(0);
});
it('keeps paise and reversals distinct', () => {
  expect(before({ ...fee, amount: 0.29, balanceAfterPaise: -29 })).toBe(0);
  expect(details({ ...fee, category: 'refund', type: 'credit' }).rows).toEqual([
    ['Transaction ID', 'fee'],
  ]);
});
