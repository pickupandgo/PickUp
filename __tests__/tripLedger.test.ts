import { selectedTrips, tripTotals } from '../src/screens/earnings/TripLedger';
import type { EarningDto } from '../src/services/payments/earningsDto';
const now = Date.parse('2026-12-15T18:31:00Z');
const cash: EarningDto = {
  earningId: '1',
  tripId: 'trip1',
  bookingId: 'a',
  grossAmountPaise: 50000,
  platformFeePaise: 5000,
  netAmountPaise: 45000,
  tdsAmountPaise: 0,
  otherDeductionsPaise: 0,
  createdAt: new Date(now).toISOString(),
  settlement: 'CASH',
  status: 'SETTLED_IN_CASH',
  payableAt: null,
  paidAt: null,
  merchantSettled: false,
};
const online: EarningDto = {
  ...cash,
  earningId: '2',
  tripId: 'trip2',
  grossAmountPaise: 80000,
  platformFeePaise: 8000,
  netAmountPaise: 72000,
  settlement: 'ONLINE',
  status: 'AWAITING_SETTLEMENT',
};
test('cash and online totals use server net and fees', () => {
  const rows = [cash, online];
  expect(tripTotals(selectedTrips(rows, 'All', 'Today', now))).toEqual({
    gross: 130000,
    fee: 13000,
    net: 117000,
  });
  expect(selectedTrips(rows, 'Cash', 'Today', now)).toEqual([cash]);
  expect(selectedTrips(rows, 'Online', 'Today', now)).toEqual([online]);
  expect(
    tripTotals([
      {
        ...online,
        platformFeePaise: 4000,
        tdsAmountPaise: 125,
        netAmountPaise: 75875,
      },
    ]).net,
  ).toBe(75875);
});
test('India midnight and mixed split count once', () => {
  const yesterday = { ...cash, createdAt: '2026-12-15T18:29:00Z' };
  const mixed: EarningDto = { ...online, settlement: 'MIXED' };
  expect(selectedTrips([yesterday, mixed], 'All', 'Today', now)).toEqual([
    mixed,
  ]);
  expect(selectedTrips([yesterday, mixed], 'All', 'Yesterday', now)).toEqual([
    yesterday,
  ]);
  expect(
    selectedTrips([yesterday, mixed], 'Cash', 'All dates', now),
  ).toHaveLength(2);
});
