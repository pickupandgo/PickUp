import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeBrandMark } from '../../components/molecules/HomeArtwork';
import Icon from '../../components/atoms/Icon';
import { useTripFinancialRecord } from '../../hooks/useTripFinancialRecord';
import type { EarningsScreenProps } from '../../types/navigation';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import type { EarningDto } from '../../services/payments/earningsDto';
import { Truck } from './TripLedger';
import { EARNING_STATUS_VIEW } from './earningsPresentation';
import { useI18n } from '../../i18n';
import { green, ink, mint, muted } from './PayoutArt';

const money = (n: number) => formatRupees(paiseToRupees(n));
const debit = (n: number) => (n ? '−' : '') + money(n);
const orange = '#AE6B00',
  blue = '#1664D7',
  red = '#AD1424';
function Line({
  label,
  value,
  icon,
  tone = ink,
  strong = false,
  iconColor = muted,
}: {
  label: string;
  value: string;
  icon?: string;
  tone?: string;
  strong?: boolean;
  iconColor?: string;
}) {
  return (
    <View style={[s.row, strong && s.total]}>
      {icon ? <Icon name={icon} size={17} color={iconColor} /> : null}
      <Text style={[s.fill, strong ? s.heading : s.body]}>{label}</Text>
      <Text style={[s.value, strong && s.heading, { color: tone }]}>
        {value}
      </Text>
    </View>
  );
}
function TransferPanel({ r }: { r: EarningDto }) {
  const { t } = useI18n();
  const cash = r.settlement === 'CASH' && r.status === 'SETTLED_IN_CASH',
    mixed = r.settlement === 'MIXED',
    waiting = r.status === 'AWAITING_SETTLEMENT',
    paid = r.status === 'PAID';
  const view = EARNING_STATUS_VIEW[r.status],
    title = cash ? 'Cash collected' : paid && r.sandbox ? t('earnings.testPaid') : t(view.labelKey);
  const caption = cash
    ? 'You kept ' +
      money(r.grossAmountPaise) +
      ' in cash. ' +
      money(r.platformFeePaise) +
      ' was debited from your wallet.'
    : waiting && mixed
    ? 'You kept the cash. Only the online portion is awaiting settlement.'
    : waiting
    ? money(r.netAmountPaise) + ' will be eligible for payout after settlement.'
    : r.sandbox ? t('earnings.testTransferHint') : t(view.hintKey);
  return (
    <View style={[s.panel, { backgroundColor: cash ? '#FFF6E6' : '#EDF5FF' }]}>
      <View style={s.top}>
        <Icon
          name={
            cash ? 'account_balance_wallet' : waiting ? 'schedule' : view.icon
          }
          color={cash ? orange : blue}
          size={29}
        />
        <View style={s.fill}>
          <Text style={s.heading}>{title}</Text>
          <Text style={s.caption}>{caption}</Text>
        </View>
      </View>
      <View style={s.divider} />
      {cash ? (
        <>
          <Line
            icon="check_circle"
            iconColor={green}
            label="Cash received"
            value={money(r.grossAmountPaise)}
          />
          <Line
            icon="check_circle"
            iconColor={green}
            label="Wallet fee deducted"
            value={debit(r.platformFeePaise)}
            tone={red}
          />
        </>
      ) : (
        <>
          {mixed ? (
            <>
              {r.netCashPaise != null ? (
                <Line label="Net cash" value={money(r.netCashPaise)} />
              ) : null}
              {r.payoutAmountPaise != null ? (
                <Line label="Bank portion" value={money(r.payoutAmountPaise)} />
              ) : null}
            </>
          ) : r.settlement === 'ONLINE' ? (
            <Line
              icon="check_circle"
              iconColor={green}
              label="Online payment received"
              value={money(r.grossAmountPaise)}
            />
          ) : null}
          <Line
            icon={paid ? 'check_circle' : waiting ? 'schedule' : view.icon}
            iconColor={paid ? green : blue}
            label={waiting ? 'Settlement pending' : title}
            value={
              paid && r.paidAt
                ? new Date(r.paidAt).toLocaleDateString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                  })
                : r.status === 'PAYABLE' && r.payableAt
                ? new Date(r.payableAt).toLocaleDateString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                  })
                : ''
            }
          />
        </>
      )}
    </View>
  );
}
export function TripEarningsDetailScreen({
  navigation: nav,
  route,
  testID,
}: EarningsScreenProps<'TripEarningsDetail'> & { testID?: string }) {
  const state = useTripFinancialRecord(route.params.tripId);
  const r = state.earning,
    cash = r?.settlement === 'CASH',
    mixed = r?.settlement === 'MIXED';
  const dt = r ? new Date(r.createdAt) : null;
  const date = dt
    ? dt.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      }) +
      ', ' +
      dt.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      })
    : '';
  return (
    <SafeAreaView
      style={s.page}
      edges={['top', 'left', 'right']}
      testID={testID}
    >
      <View style={s.header}>
        <HomeBrandMark />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={9}
          onPress={() => nav.goBack()}
        >
          <Icon name="arrow_back" size={21} color={ink} />
        </Pressable>
        <Text style={[s.fill, s.headerText]}>Trip earnings</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          hitSlop={10}
          onPress={() => nav.navigate('Support')}
        >
          <Icon name="help_outline" size={23} color={ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        {state.loading ? (
          <ActivityIndicator
            accessibilityLabel="Loading trip earnings"
            color={green}
          />
        ) : state.error || !r ? (
          <>
            <Text style={s.body} accessibilityRole="alert">
              {state.error || 'Earnings for this trip are not available yet.'}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={s.action}
              onPress={state.refresh}
            >
              <Text style={s.link}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={s.hero}>
              <View style={s.fill}>
                <Text style={s.body}>Your earnings</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit style={s.amount}>
                  {money(r.netAmountPaise)}
                </Text>
                <Text selectable style={s.body}>
                  Trip #{r.tripId.slice(0, 8)}
                </Text>
              </View>
              <Truck />
            </View>
            <View style={s.section}>
              <Text style={s.heading}>Trip details</Text>
              <Line label="Date & time" icon="calendar_today" value={date} />
              <View style={s.row}>
                <Icon
                  name={cash ? 'account_balance_wallet' : 'credit_card'}
                  size={17}
                  color={muted}
                />
                <Text style={[s.body, s.fill]}>Payment method</Text>
                <View
                  style={[
                    s.badge,
                    { backgroundColor: cash ? '#FFF6E6' : '#EDF5FF' },
                  ]}
                >
                  <Icon
                    name={cash ? 'payments' : 'credit_card'}
                    color={cash ? orange : blue}
                    size={16}
                  />
                  <Text style={s.value}>
                    {cash ? 'Cash' : mixed ? 'Mixed' : 'Online'}
                  </Text>
                </View>
              </View>
            </View>
            <View style={s.divider} />
            <View style={s.section}>
              <Text style={s.heading}>Earnings breakdown</Text>
              <Line label="Customer fare" value={money(r.grossAmountPaise)} />
              <Line
                label={
                  r.grossAmountPaise
                    ? 'Commission (' +
                      Number(
                        (
                          (100 * r.platformFeePaise) /
                          r.grossAmountPaise
                        ).toFixed(2),
                      ) +
                      '%)'
                    : 'Commission'
                }
                value={debit(r.platformFeePaise)}
                tone={red}
              />
              {r.tdsAmountPaise > 0 ? (
                <Line label="TDS" value={debit(r.tdsAmountPaise)} tone={red} />
              ) : null}
              {r.otherDeductionsPaise > 0 ? (
                <Line
                  label="Other deductions"
                  value={debit(r.otherDeductionsPaise)}
                  tone={red}
                />
              ) : null}
              <Line
                label="Your earnings"
                value={money(r.netAmountPaise)}
                strong
                tone={green}
              />
            </View>
            <TransferPanel r={r} />
            <View style={s.actions}>
              {cash || mixed ? (
                <Pressable
                  accessibilityRole="button"
                  style={s.action}
                  onPress={() =>
                    nav.navigate('WalletTab', {
                      screen: 'TransactionHistory',
                      initial: false,
                    })
                  }
                >
                  <Icon name="account_balance_wallet" size={20} color={green} />
                  <Text style={s.link}>View wallet history</Text>
                </Pressable>
              ) : null}
              {!cash ? (
                <Pressable
                  accessibilityRole="button"
                  style={s.action}
                  onPress={() => nav.navigate('PayoutList')}
                >
                  <Icon name="account_balance" size={20} color={green} />
                  <Text style={s.link}>View payout history</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const edge = '#DDE4ED';
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'white' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
  },
  headerText: { fontSize: 18, fontWeight: '700', color: ink },
  content: { padding: 15, paddingTop: 9, flexGrow: 1, gap: 14 },
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  top: { flexDirection: 'row', gap: 10 },
  section: { gap: 10, paddingHorizontal: 2 },
  heading: { fontSize: 16, fontWeight: '700', color: ink },
  body: { color: muted, fontSize: 14, lineHeight: 19 },
  value: {
    fontSize: 14,
    fontWeight: '500',
    color: ink,
    flexShrink: 1,
    textAlign: 'right',
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    backgroundColor: mint,
    borderRadius: 13,
  },
  amount: { fontSize: 28, fontWeight: '700', color: ink, marginVertical: 4 },
  badge: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 18,
  },
  divider: { backgroundColor: edge, height: 1 },
  total: { paddingTop: 10, borderTopWidth: 1, borderTopColor: edge },
  panel: { padding: 13, gap: 10, borderRadius: 13 },
  caption: { color: muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
  actions: { gap: 10, flexGrow: 1, justifyContent: 'flex-end' },
  action: {
    flexDirection: 'row',
    gap: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: green,
    minHeight: 45,
    borderRadius: 10,
  },
  link: { fontSize: 15, color: green, fontWeight: '600' },
});
export default TripEarningsDetailScreen;
