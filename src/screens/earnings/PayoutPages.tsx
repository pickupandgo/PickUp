import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Alert,
  Clipboard,
  ToastAndroid,
  Share,
  NativeModules,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { EarningsScreenProps } from '../../types/navigation';
import { getPaymentsApi } from '../../services/payments';
import type { PayoutDto as P } from '../../services/payments/earningsDto';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import { HomeBrandMark } from '../../components/molecules/HomeArtwork';
import Icon from '../../components/atoms/Icon';
import { green, mint, muted, ink, PayoutArt } from './PayoutArt';
const amount = (n: number) => formatRupees(paiseToRupees(n));
const groups = ['All', 'Paid', 'Pending', 'Failed'] as const;
const date = (p: P) =>
  new Date(p.reversedAt ?? p.failedAt ?? p.processedAt ?? p.createdAt);
const month = (d: Date) =>
  d.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
const day = (p: P) =>
  date(p).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
const bank = (p: P) => '•••• ' + p.bankAccountLast4;
export function presentation(p: P) {
  const failed = {
    group: 'Failed',
    color: '#BC1B28',
    bg: '#FFF0F2',
    wash: '#FFD8DE',
    icon: 'error_outline',
  };
  if (p.status === 'REVERSED')
    return {
      ...failed,
      label: 'Reversed',
      title: 'Payment returned',
      hint: 'The bank returned this payment.',
    };
  if (p.status === 'FAILED') {
    if (p.issue === 'NOT_SENT')
      return {
        ...failed,
        label: 'Not sent',
        title: 'Payout not sent',
        hint: 'The batch was declined during review.',
      };
    return {
      ...failed,
      label: 'Failed',
      title: 'Bank transfer failed',
      hint:
        p.issue === 'BANK_UNAVAILABLE'
          ? 'Bank unavailable'
          : 'Contact support for the transfer details.',
    };
  }
  if (p.status === 'PROCESSED')
    return {
      group: 'Paid',
      label: 'Paid',
      color: green,
      bg: mint,
      wash: '#CDEFE0',
      icon: 'check_circle_outline',
      title: 'Transfer successful',
      hint: p.sandbox
        ? 'Test transfer completed.'
        : 'Credited to your bank account.',
    };
  const ready = p.status === 'PREPARED';
  return {
    group: 'Pending',
    label: 'Pending',
    color: '#A75B00',
    bg: '#FFF7E9',
    wash: '#FFE5BD',
    icon: 'schedule',
    title: ready ? 'Awaiting approval' : 'Processing transfer',
    hint: ready
      ? 'Your payout is being reviewed.'
      : 'Waiting for transfer confirmation.',
  };
}
export function receiptLines(p: P) {
  const rows = [['Gross payout', amount(p.grossAmountPaise)]];
  if (p.tdsAmountPaise) rows.push(['TDS', '−' + amount(p.tdsAmountPaise)]);
  if (p.otherDeductionsPaise)
    rows.push(['Other deductions', '−' + amount(p.otherDeductionsPaise)]);
  rows.push([
    p.status === 'PROCESSED' && !p.sandbox ? 'Paid to bank' : 'Payout amount',
    amount(p.amountPaise),
  ]);
  return rows;
}
function useRows() {
  const [rows, setRows] = useState<readonly P[]>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    setBusy(true);
    setError(false);
    try {
      const api = getPaymentsApi();
      if (!api) throw Error();
      const response = await api.listPayouts();
      if (id === sequence.current)
        setRows(
          [...response].sort((a, b) => date(b).getTime() - date(a).getTime()),
        );
    } catch {
      if (id === sequence.current) {
        setError(true);
        setRows([]);
      }
    } finally {
      if (id === sequence.current) setBusy(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        sequence.current++;
      };
    }, [refresh]),
  );
  return { rows, busy, refresh, error };
}
type Nav =
  | EarningsScreenProps<'PayoutList'>['navigation']
  | EarningsScreenProps<'PayoutReceipt'>['navigation'];
function Page({
  nav,
  title,
  children,
  state,
}: {
  nav: Nav;
  title: string;
  children: React.ReactNode;
  state: ReturnType<typeof useRows>;
}) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
      <View style={s.header}>
        <HomeBrandMark />
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => nav.goBack()}
        >
          <Icon name="arrow_back" size={22} color={ink} />
        </Pressable>
        <Text style={[s.fill, s.head]}>{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Payout help"
          hitSlop={10}
          onPress={() => nav.navigate('Support')}
        >
          <Icon name="help_outline" size={23} color={ink} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={state.busy && !!state.rows.length}
            onRefresh={state.refresh}
          />
        }
      >
        {state.error ? (
          <>
            <Text style={s.body}>
              Could not load payouts. Check your connection.
            </Text>
            <Action label="Try again" onPress={state.refresh} />
          </>
        ) : state.busy && !state.rows.length ? (
          <ActivityIndicator color={green} />
        ) : (
          children
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
function Action({
  label,
  onPress,
  filled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  filled?: boolean;
  icon?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[s.button, filled && s.solid]}
    >
      {icon ? (
        <Icon name={icon} size={20} color={filled ? 'white' : green} />
      ) : null}
      <Text style={[s.link, filled && s.white]}>{label}</Text>
    </Pressable>
  );
}
function Pill({ p }: { p: P }) {
  const a = presentation(p);
  return (
    <Text style={[s.pill, { color: a.color, backgroundColor: a.wash }]}>
      {a.label}
    </Text>
  );
}
function Hero({ p, total }: { p?: P; total?: number }) {
  const a = p && presentation(p);
  return (
    <View style={[s.hero, { backgroundColor: a?.bg ?? mint }]}>
      <View style={[s.fill, s.stack]}>
        {p ? <Pill p={p} /> : <Text style={s.body}>Paid this month</Text>}
        <Text adjustsFontSizeToFit numberOfLines={1} style={s.amount}>
          {amount(p?.amountPaise ?? total ?? 0)}
        </Text>
        <View style={s.row}>
          <Icon name="calendar_today" color={muted} size={15} />
          <Text style={s.body}>{p ? day(p) : month(new Date())}</Text>
        </View>
      </View>
      <PayoutArt width={111} tint={a?.color} wash={a?.wash} />
    </View>
  );
}
export function HistoryPage({
  navigation: nav,
}: EarningsScreenProps<'PayoutList'>) {
  const state = useRows(),
    [filter, set] = useState<(typeof groups)[number]>('All');
  const rows = state.rows.filter(
    p => filter === 'All' || presentation(p).group === filter,
  );
  const total = state.rows.reduce(
    (n, p) =>
      p.status === 'PROCESSED' && month(date(p)) === month(new Date())
        ? n + p.amountPaise
        : n,
    0,
  );
  return (
    <Page nav={nav} title="Payout history" state={state}>
      <Hero total={total} />
      {state.rows.length >= 50 ? (
        <Text style={s.note}>
          Monthly total and filters cover the latest 50 payouts only.
        </Text>
      ) : null}
      {state.rows.some(p => p.sandbox) ? (
        <Text style={s.note}>Test mode · No real transfers</Text>
      ) : null}
      <View style={s.row}>
        {groups.map(g => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: g === filter }}
            key={g}
            style={[s.chip, g === filter && s.solid]}
            onPress={() => set(g)}
          >
            <Text style={[s.filter, g === filter && s.white]}>{g}</Text>
          </Pressable>
        ))}
      </View>
      {!rows.length ? (
        <Text style={s.body}>No payouts in this view.</Text>
      ) : null}
      <View>
        {rows.map((p, i) => {
          const a = presentation(p),
            m = month(date(p));
          return (
            <View key={p.payoutId}>
              {!i || month(date(rows[i - 1])) !== m ? (
                <Text style={s.month}>{m}</Text>
              ) : null}
              <View style={s.entry}>
                <Pressable
                  accessibilityRole="button"
                  style={s.row}
                  onPress={() =>
                    nav.navigate('PayoutReceipt', { payoutId: p.payoutId })
                  }
                >
                  <View style={[s.circle, { backgroundColor: a.bg }]}>
                    <Icon name={a.icon} color={a.color} size={22} />
                  </View>
                  <View style={s.fill}>
                    <Text style={s.head}>{amount(p.amountPaise)}</Text>
                    <Text style={s.note}>
                      {day(p).replace(/\s+\d{4}$/, '')} · Bank {bank(p)}
                    </Text>
                    {a.group === 'Pending' ? (
                      <Text style={s.note}>{a.title}</Text>
                    ) : null}
                  </View>
                  <Pill p={p} />
                  <Icon name="chevron_right" size={19} color={ink} />
                </Pressable>
                {a.group === 'Failed' ? (
                  <View style={[s.issue, { backgroundColor: a.bg }]}>
                    <View style={s.fill}>
                      <Text style={s.bold}>{a.title}</Text>
                      <Text style={s.note}>{a.hint}</Text>
                    </View>
                    <Pressable
                      style={s.help}
                      accessibilityRole="button"
                      onPress={() => nav.navigate('Support')}
                    >
                      <Text style={s.link}>Get help</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Page>
  );
}
function Line({
  label,
  value,
  copy,
  strong,
}: {
  label: string;
  value: string;
  copy?: boolean;
  strong?: boolean;
}) {
  return (
    <View style={[s.row, s.line, strong && s.top]}>
      <Text style={strong ? s.bold : s.body}>{label}</Text>
      <Text selectable style={[s.fill, s.right, strong ? s.bold : s.value]}>
        {value}
      </Text>
      {copy ? (
        <Pressable
          accessibilityLabel={'Copy ' + label}
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            Clipboard.setString(value);
            ToastAndroid.show(label + ' copied', ToastAndroid.SHORT);
          }}
        >
          <Icon name="content_copy" color={muted} size={17} />
        </Pressable>
      ) : null}
    </View>
  );
}
async function download(p: P) {
  if (p.status !== 'PROCESSED') return;
  const message = [
    'MultipleRide Partner · Payout receipt',
    p.sandbox ? 'TEST ONLY · No real transfer' : 'Paid',
    day(p),
    'Bank ' + bank(p),
    'Payout ID: ' + p.payoutId,
    'UTR: ' + (p.utr ?? 'Unavailable'),
    ...receiptLines(p).map(pair => pair.join(': ')),
  ].join('\n');
  try {
    if (
      Platform.OS === 'android' &&
      Platform.Version >= 29 &&
      NativeModules.PayoutReceipt?.save
    ) {
      await NativeModules.PayoutReceipt.save(message);
      ToastAndroid.show('Receipt saved in Downloads', ToastAndroid.LONG);
    } else await Share.share({ title: 'Payout receipt', message });
  } catch {
    Alert.alert('Unable to save receipt', 'Please try again.');
  }
}
export function ReceiptPage({
  navigation: nav,
  route,
}: EarningsScreenProps<'PayoutReceipt'>) {
  const state = useRows(),
    p = state.rows.find(v => v.payoutId === route.params.payoutId);
  const a = p && presentation(p),
    lines = p ? receiptLines(p) : [];
  return (
    <Page nav={nav} title="Payout details" state={state}>
      {p && a ? (
        <>
          <Hero p={p} />
          {p.sandbox ? (
            <Text style={s.note}>Test mode · No real transfers</Text>
          ) : null}
          <View style={s.row}>
            <View style={[s.circle, { backgroundColor: a.bg }]}>
              <Icon name={a.icon} size={23} color={a.color} />
            </View>
            <View style={s.fill}>
              <Text style={s.title}>{a.title}</Text>
              <Text style={s.body}>{a.hint}</Text>
            </View>
          </View>
          <View style={s.section}>
            <Text style={s.title}>Transfer details</Text>
            <Line label="Bank account" value={bank(p)} />
            <Line label="Payout ID" value={p.payoutId} copy />
            {p.utr || a.group !== 'Failed' ? (
              <Line
                label="UTR"
                value={p.utr || 'Not available yet'}
                copy={!!p.utr}
              />
            ) : null}
            {a.group === 'Failed' ? (
              <Line label="Reason" value={a.hint} />
            ) : null}
          </View>
          <View style={s.section}>
            <Text style={s.title}>
              Payout breakdown · {p.earningCount}{' '}
              {p.earningCount === 1 ? 'trip' : 'trips'}
            </Text>
            {lines.map(([label, value], i) => (
              <Line
                key={label}
                label={label}
                value={value}
                strong={i === lines.length - 1}
              />
            ))}
          </View>
          <View style={s.space} />
          {a.group === 'Paid' ? (
            <Action
              filled
              label="Download receipt"
              icon="file_download"
              onPress={() => download(p)}
            />
          ) : a.group === 'Pending' ? (
            <Action
              icon="refresh"
              label={state.busy ? 'Refreshing…' : 'Refresh status'}
              onPress={state.refresh}
            />
          ) : (
            <Action
              icon="headset_mic"
              label="Get help"
              onPress={() => nav.navigate('Support')}
            />
          )}
        </>
      ) : (
        <Text style={s.body}>
          Payout unavailable. Return to history and refresh.
        </Text>
      )}
    </Page>
  );
}
const border = '#E2E7EE';
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'white' },
  fill: { flex: 1 },
  space: { flexGrow: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    minHeight: 58,
    borderBottomColor: border,
    borderBottomWidth: 1,
  },
  content: { padding: 17, gap: 15, flexGrow: 1 },
  head: { fontSize: 18, fontWeight: '700', color: ink },
  title: { fontSize: 16, color: ink, fontWeight: '700' },
  month: { fontSize: 17, fontWeight: '700', color: ink, paddingVertical: 10 },
  amount: { fontSize: 29, fontWeight: '700', color: ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stack: { gap: 6, alignItems: 'flex-start' },
  hero: {
    flexDirection: 'row',
    borderRadius: 15,
    alignItems: 'center',
    padding: 16,
  },
  circle: {
    width: 38,
    height: 38,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { color: muted, fontSize: 14, lineHeight: 20 },
  note: { fontSize: 13, color: muted, lineHeight: 19 },
  bold: { color: ink, fontWeight: '600', fontSize: 14 },
  value: { color: ink, fontSize: 14 },
  right: { textAlign: 'right' },
  section: {
    borderTopWidth: 1,
    borderTopColor: border,
    paddingTop: 14,
    gap: 5,
  },
  line: { paddingVertical: 5, minHeight: 30 },
  top: { borderTopWidth: 1, borderTopColor: border, paddingTop: 10 },
  entry: {
    borderBottomWidth: 1,
    borderBottomColor: border,
    paddingVertical: 14,
    gap: 10,
  },
  link: { fontSize: 14, fontWeight: '600', color: green },
  button: {
    borderWidth: 1,
    borderColor: green,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    flexDirection: 'row',
  },
  help: { borderWidth: 1, borderColor: green, padding: 8, borderRadius: 8 },
  issue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 10,
  },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD3DD',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    borderRadius: 18,
  },
  filter: { fontSize: 13, color: ink, fontWeight: '500' },
  white: { color: 'white' },
  solid: { backgroundColor: green, borderColor: green },
  pill: {
    fontSize: 12,
    fontWeight: '600',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 6,
    overflow: 'hidden',
  },
});
