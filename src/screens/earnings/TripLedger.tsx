import React from 'react';
import { Alert, View, Text, Pressable, StyleSheet } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import Icon from '../../components/atoms/Icon';
import type { EarningDto as Trip } from '../../services/payments/earningsDto';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import { green, mint, ink, muted } from './PayoutArt';
import { EARNING_STATUS_VIEW } from './earningsPresentation';
import { useI18n } from '../../i18n';
const money = (n: number) => formatRupees(paiseToRupees(n));
const methods = ['All', 'Cash', 'Online'] as const;
const periods = ['Today', 'Yesterday', 'All dates'] as const;
export type Method = (typeof methods)[number];
export type Period = (typeof periods)[number];
const day = (ms: number) => new Date(ms + 19800000).toISOString().slice(0, 10);
export function selectedTrips(
  rows: readonly Trip[],
  method: Method,
  period: Period,
  now: number,
) {
  const key = day(now - (period === 'Yesterday' ? 86400000 : 0));
  return rows.filter(
    r =>
      (period === 'All dates' || day(Date.parse(r.createdAt)) === key) &&
      (method === 'All' ||
        r.settlement === 'MIXED' ||
        r.settlement === method.toUpperCase()),
  );
}
export function tripTotals(rows: readonly Trip[]) {
  return rows.reduce(
    (a, r) => ({
      net: a.net + r.netAmountPaise,
      fee: a.fee + r.platformFeePaise,
      gross: a.gross + r.grossAmountPaise,
    }),
    { net: 0, fee: 0, gross: 0 },
  );
}
export function Truck() {
  return (
    <Svg
      width={126}
      height={68}
      viewBox="0 0 126 68"
      fill="none"
      stroke={green}
      strokeWidth={1.8}
      strokeLinejoin="round"
    >
      <Path d="M8 38Q16 54 27 42T43 41" strokeDasharray="2 3" />
      <Path d="M8 38Q-3 25 8 23Q19 25 8 38" fill={green} />
      <Circle cx={8} cy={28} r={1.5} fill="white" stroke="none" />
      <Rect x={42} y={14} width={44} height={30} rx={3} fill="white" />
      <Path d="M86 22H100L111 35V47H86Z M42 44V48H86" fill="white" />
      <Path d="M91 26H98L104 34H91Z" fill="#B5E5CD" />
      {[54, 93].map(x => (
        <Circle key={x} cx={x} cy={48} r={6} fill="#B5E5CD" />
      ))}
      <Circle cx={109} cy={46} r={14} fill="white" />
      <Path d="M104 39H114 M104 43H114 M106 39Q115 46 105 47L112 54 M96 15L99 9 M103 18L109 14 M107 23L114 22" />
    </Svg>
  );
}
export function TripHeader({
  rows,
  method,
  period,
  choose,
  range,
  partial,
  unavailable,
  now,
}: {
  rows: Trip[];
  method: Method;
  period: Period;
  choose: (x: Method) => void;
  range: (x: Period) => void;
  partial: boolean;
  unavailable: boolean;
  now: number;
}) {
  const a = tripTotals(rows),
    display = (n: number) => (unavailable ? '—' : money(n));
  const label =
    period === 'All dates'
      ? period
      : new Date(
          now - (period === 'Yesterday' ? 86400000 : 0),
        ).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        });
  return (
    <View style={s.group}>
      <View style={s.hero}>
        <View style={s.row}>
          <View style={s.grow}>
            <Text style={s.body}>Net earnings</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={s.big}>
              {display(a.net)}
            </Text>
            <View style={s.row}>
              <Icon name="calendar_today" size={14} color={muted} />
              <Text style={s.small}>
                {label}
                {unavailable
                  ? ''
                  : ' · ' +
                    rows.length +
                    (rows.length === 1 ? ' trip' : ' trips')}
              </Text>
            </View>
          </View>
          <Truck />
        </View>
        <View style={[s.row, s.rule]}>
          {['Total fare', 'Commission'].map((x, i) => (
            <View key={x} style={[s.grow, i === 1 && s.split]}>
              <Text style={s.body}>{x}</Text>
              <Text style={s.number}>
                {i === 1 && a.fee && !unavailable ? '−' : ''}
                {display(i ? a.fee : a.gross)}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={s.row}>
        {methods.map(m => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: method === m }}
            key={m}
            onPress={() => choose(m)}
            style={[s.chip, method === m && s.active]}
          >
            <Text style={[s.chipText, m === method && s.white]}>{m}</Text>
          </Pressable>
        ))}
        <View style={s.divider} />
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.alert(
              'Trip date',
              'India time',
              periods.map(x => ({ text: x, onPress: () => range(x) })),
              { cancelable: true },
            )
          }
          style={[s.chip, s.date]}
        >
          <Icon name="calendar_today" size={15} color={ink} />
          <Text style={s.chipText}>{period}</Text>
          <Icon name="expand_more" size={16} color={ink} />
        </Pressable>
      </View>
      {partial ? (
        <Text style={s.small}>
          Totals cover loaded trips. Load more to include older trips.
        </Text>
      ) : null}
      {method !== 'All' && rows.some(r => r.settlement === 'MIXED') ? (
        <Text style={s.small}>
          Mixed trips appear in both filters with their full value.
        </Text>
      ) : null}
    </View>
  );
}
export function TripCard({
  item: r,
  onPress,
}: {
  item: Trip;
  onPress: () => void;
}) {
  const { t } = useI18n(),
    cash = r.settlement === 'CASH',
    mixed = r.settlement === 'MIXED',
    tone = cash ? '#B77500' : '#1565D8',
    bg = cash ? '#FFF6E7' : '#EDF5FF';
  const pct = r.grossAmountPaise
    ? Number(((100 * r.platformFeePaise) / r.grossAmountPaise).toFixed(2))
    : 0;
  const status = r.sandbox && r.status === 'PAID'
    ? t('earnings.testPaid')
    : t(EARNING_STATUS_VIEW[r.status].labelKey);
  const hint =
    cash && r.status === 'SETTLED_IN_CASH'
      ? money(r.grossAmountPaise) +
        ' collected in cash · ' +
        money(r.platformFeePaise) +
        ' debited from wallet'
      : mixed
      ? 'Cash + online · ' + status
      : money(r.netAmountPaise) + ' ' + status.toLowerCase();
  const time = new Date(r.createdAt).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.card}>
      <View style={s.row}>
        <View style={[s.icon, { backgroundColor: bg }]}>
          <Icon
            name={cash ? 'payments' : 'credit_card'}
            size={21}
            color={tone}
          />
        </View>
        <View style={s.grow}>
          <Text style={s.number}>
            {cash ? 'Cash' : mixed ? 'Mixed' : 'Online'}
          </Text>
          <Text style={s.small}>
            Trip #{r.tripId.slice(0, 8)} · {time}
          </Text>
        </View>
        <Icon name="chevron_right" size={19} color={ink} />
      </View>
      <View style={s.row}>
        <Text style={[s.body, s.grow]}>Customer fare</Text>
        <Text style={s.price}>{money(r.grossAmountPaise)}</Text>
      </View>
      {[
        [
          'Commission' + (r.grossAmountPaise ? ' (' + pct + '%)' : ''),
          r.platformFeePaise,
        ],
        ['TDS', r.tdsAmountPaise],
        ['Other deductions', r.otherDeductionsPaise],
      ].map(([k, n], i) =>
        i && !n ? null : (
          <View key={k} style={s.row}>
            <Text style={[s.body, s.grow]}>{k}</Text>
            <Text style={s.red}>
              {n ? '−' : ''}
              {money(Number(n))}
            </Text>
          </View>
        ),
      )}
      <View style={[s.row, s.rule]}>
        <Text style={[s.bold, s.grow]}>Your earnings</Text>
        <Text style={s.net}>{money(r.netAmountPaise)}</Text>
      </View>
      <View style={[s.row, s.hint, { backgroundColor: bg }]}>
        <Icon
          name={
            cash
              ? 'account_balance_wallet'
              : r.status === 'AWAITING_SETTLEMENT'
              ? 'schedule'
              : EARNING_STATUS_VIEW[r.status].icon
          }
          color={tone}
          size={15}
        />
        <Text style={[s.grow, s.note]}>{hint}</Text>
      </View>
    </Pressable>
  );
}
const edge = '#DCE2EB';
const s = StyleSheet.create({
  group: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  grow: { flex: 1 },
  hero: { backgroundColor: mint, borderRadius: 13, padding: 13, gap: 10 },
  body: { color: muted, fontSize: 14 },
  big: { fontSize: 26, color: ink, fontWeight: '700', marginVertical: 4 },
  small: { fontSize: 12, color: muted, lineHeight: 17 },
  number: { fontSize: 16, color: ink, fontWeight: '700' },
  rule: { borderTopWidth: 1, borderTopColor: edge, paddingTop: 7 },
  split: { borderLeftWidth: 1, borderLeftColor: '#CEE3D9', paddingLeft: 17 },
  chip: {
    flex: 1,
    minHeight: 33,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: edge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  date: { flex: 1.85, flexDirection: 'row', gap: 4 },
  active: { backgroundColor: green, borderColor: green },
  chipText: { fontSize: 13, color: ink, fontWeight: '500' },
  white: { color: 'white' },
  divider: { height: 18, width: 1, backgroundColor: edge, marginHorizontal: 3 },
  card: {
    padding: 11,
    borderWidth: 1,
    borderColor: edge,
    borderRadius: 13,
    gap: 6,
  },
  icon: {
    width: 38,
    height: 35,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  price: { color: ink, fontSize: 14, fontWeight: '500' },
  red: { color: '#A41A26', fontSize: 14, fontWeight: '500' },
  bold: { color: ink, fontWeight: '700', fontSize: 15 },
  net: { color: green, fontWeight: '700', fontSize: 16 },
  hint: { borderRadius: 8, paddingVertical: 7, paddingHorizontal: 8, gap: 5 },
  note: { color: ink, fontSize: 11.5, lineHeight: 15 },
});
