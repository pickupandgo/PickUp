import type { Transaction as T } from '../../types/wallet';
import { formatRupees } from '../../services/payments/money';
export const money = (n: number) => formatRupees(n / 100);
export const amount = (t: T) => Math.round(t.amount * 100);
export const signed = (t: T) =>
  (t.type === 'credit' ? '+' : '−') + money(amount(t));
export const before = (t: T) =>
  t.balanceAfterPaise === undefined
    ? undefined
    : t.balanceAfterPaise + (t.type === 'credit' ? -1 : 1) * amount(t);
export const recharge = (t: T) =>
  t.category === 'recharge' && t.type === 'credit';
export const fee = (t: T) =>
  t.category === 'platform_commission' && t.type === 'debit';
export const label = (t: T) =>
  recharge(t) ? 'Wallet recharge' : fee(t) ? 'Platform commission' : t.title;
export const periods = ['Today', 'Yesterday', 'All dates'] as const;
export type Period = (typeof periods)[number];
const day = (ms: number) => new Date(ms + 19800000).toISOString().slice(0, 10);
export function ledger(
  rows: readonly T[],
  period: Period,
  now: number,
  hasMore: boolean,
) {
  const key = day(now - (period === 'Yesterday' ? 86400000 : 0));
  const date = (t: T) => Date.parse(t.createdAt ?? '');
  const all = period === 'All dates';
  const filtered = all
    ? rows
    : rows.filter(t => Number.isFinite(date(t)) && day(date(t)) === key);
  const last = rows[rows.length - 1];
  const incomplete =
    hasMore &&
    (all || !last || !Number.isFinite(date(last)) || day(date(last)) >= key);
  const totals = filtered.reduce(
    (a, t) => {
      a[t.type] += amount(t);
      return a;
    },
    { credit: 0, debit: 0 },
  );
  return {
    filtered,
    incomplete,
    totals,
    opening:
      !incomplete && filtered.length
        ? before(filtered[filtered.length - 1])
        : undefined,
  };
}
export function details(t: T) {
  const cash = fee(t),
    top = recharge(t),
    fare = t.cashFarePaise;
  const rows: [string, string][] = [];
  if (top && t.paymentMethod) rows.push(['Payment method', t.paymentMethod]);
  if (cash && t.tripId) rows.push(['Cash trip', '#' + t.tripId]);
  if (cash && fare !== undefined && fare > 0) {
    rows.push(
      ['Customer fare', money(fare)],
      ['Commission rate', Number(((amount(t) * 100) / fare).toFixed(2)) + '%'],
    );
  }
  rows.push(['Transaction ID', t.id]);
  if (t.referenceId) rows.push(['Payment ID', t.referenceId]);
  const word = top ? 'recharge' : t.type;
  const start = before(t);
  const balances: [string, string][] = [];
  if (start !== undefined) balances.push(['Before ' + word, money(start)]);
  balances.push([
    cash
      ? 'Commission deducted'
      : t.type === 'credit'
      ? 'Amount added'
      : 'Amount deducted',
    signed(t),
  ]);
  if (t.balanceAfterPaise !== undefined)
    balances.push(['After ' + word, money(t.balanceAfterPaise)]);
  const note = cash
    ? fare !== undefined && fare >= amount(t)
      ? 'You kept ' +
        money(fare) +
        ' in cash. After commission: ' +
        money(fare - amount(t)) +
        '.'
      : 'Commission for a cash trip was debited from your wallet.'
    : top
    ? money(amount(t)) + ' added to your wallet.'
    : t.description;
  return { rows, balances, note };
}
