import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { HomeBrandMark } from '../../components/molecules/HomeArtwork';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { useWallet } from '../../hooks/useWallet';
import { useI18n } from '../../i18n';
import { formatRupees } from '../../services/payments/money';
import { TRANSACTION_ICON } from './transactionIcons';
import type { WalletScreenProps } from '../../types/navigation';
import type { Transaction } from '../../types/wallet';
import { Art, s, red, pink } from './WalletReceipt';
import { ledger, fee, money, recharge, signed } from './WalletLedger';
import { green, ink, muted, mint } from '../earnings/PayoutArt';

export interface DriverWalletScreenProps {
  readonly navigation: WalletScreenProps<'DriverWallet'>['navigation'];
  readonly testID?: string;
}
export const DriverWalletScreen: React.FC<DriverWalletScreenProps> = ({
  navigation,
  testID,
}) => {
  const {
    balance,
    transactions,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    error,
    mode,
    refresh,
    loadMore,
  } = useWallet();
  const { t } = useI18n();
  const focused = useIsFocused();
  const now = Date.now();
  const today = ledger(transactions, 'Today', now, hasMore);
  const recent = transactions.slice(0, 4);
  const yesterday = ledger(recent, 'Yesterday', now, false).filtered;
  const blocked = balance?.status === 'BLOCKED';
  const disabled = blocked || mode !== 'backend' || !balance;
  const ready = !!balance && !today.incomplete && !error;
  // Fetch only until today's last entry is known. Never show a partial sum.
  useEffect(() => {
    if (
      focused &&
      today.incomplete &&
      !isLoading &&
      !isLoadingMore &&
      !error &&
      transactions.length
    ) {
      loadMore().catch(() => undefined);
    }
  }, [
    focused,
    today.incomplete,
    isLoading,
    isLoadingMore,
    error,
    transactions.length,
    loadMore,
  ]);
  function group(row: Transaction) {
    return today.filtered.includes(row)
      ? t('earnings.today')
      : yesterday.includes(row)
      ? t('wallet.yesterday')
      : row.date;
  }
  return (
    <SafeAreaView
      style={s.page}
      testID={testID}
      edges={['top', 'left', 'right']}
    >
      <View style={s.head}>
        <HomeBrandMark />
        <View style={w.bar} />
        <Text style={s.heading}>{t('wallet.title')}</Text>
        <Pressable
          style={s.hit}
          accessibilityRole="button"
          accessibilityLabel={t('wallet.help')}
          onPress={() => navigation.navigate('Support')}
        >
          <Icon name="help_outline" size={22} color={ink} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => refresh()}
            colors={[green]}
          />
        }
      >
        {mode === 'mock' ? (
          <Text style={s.small}>{t('wallet.sampleData')}</Text>
        ) : null}
        {error ? (
          <InlineErrorBanner
            message={error}
            onRetry={() => refresh()}
            retryLabel={t('wallet.retry')}
          />
        ) : null}
        <View style={w.card}>
          <View style={s.flex}>
            <View style={s.grow}>
              <Text style={s.small}>{t('wallet.availableBalance')}</Text>
              {!balance && isLoading ? (
                <ActivityIndicator color={green} />
              ) : (
                <Text adjustsFontSizeToFit numberOfLines={1} style={s.amount}>
                  {balance
                    ? formatRupees(balance.balance, balance.currency)
                    : '—'}
                </Text>
              )}
            </View>
            <Art kind="balance" />
          </View>
          {balance?.minimumBalance != null ? (
            <Text style={s.small}>
              {t('wallet.minRequired', {
                amount: formatRupees(balance.minimumBalance),
              })}
            </Text>
          ) : null}
          {blocked ? (
            <Text style={w.warning}>{t('wallet.blocked')}</Text>
          ) : null}
          <Pressable
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            onPress={() => navigation.navigate('Recharge')}
            style={[s.action, w.recharge, disabled && w.dim]}
          >
            <Icon name="add_circle_outline" size={21} color="white" />
            <Text style={s.white}>{t('wallet.rechargeWallet')}</Text>
          </Pressable>
        </View>
        <View style={w.stats}>
          {(['credit', 'debit'] as const).map(k => {
            const credit = k === 'credit';
            return (
              <View key={k} style={[w.stat, !credit && w.split]}>
                <Icon
                  name={credit ? 'south_west' : 'north_east'}
                  size={20}
                  color={credit ? green : red}
                />
                <View style={s.grow}>
                  <Text style={s.small}>
                    {credit ? t('wallet.added') : t('wallet.debited')}
                  </Text>
                  <Text style={w.sum}>
                    {ready ? money(today.totals[k]) : '—'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        <View style={w.section}>
          <Text style={s.heading}>{t('wallet.recent')}</Text>
          <Pressable
            style={w.all}
            accessibilityRole="button"
            onPress={() => navigation.navigate('TransactionHistory')}
          >
            <Text style={w.link}>{t('wallet.viewAll')}</Text>
            <Icon name="chevron_right" color={green} size={18} />
          </Pressable>
        </View>
        {!recent.length && !isLoading && !error ? (
          <Text style={w.empty}>{t('wallet.noTxns')}</Text>
        ) : null}
        {recent.map((row, i) => {
          const credit = row.type === 'credit',
            color = credit ? green : red;
          const title = fee(row)
            ? t('wallet.commission')
            : recharge(row)
            ? t('wallet.credit')
            : row.title;
          const hint = fee(row)
            ? t('wallet.cashTrip') + (row.tripId ? ' #' + row.tripId : '')
            : recharge(row)
            ? row.paymentMethod
            : undefined;
          return (
            <React.Fragment key={row.id}>
              {i === 0 || group(row) !== group(recent[i - 1]) ? (
                <Text style={[w.day, i > 0 && w.space]}>{group(row)}</Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate('WalletReceipt', { transaction: row })
                }
                style={w.row}
              >
                <View
                  style={[w.tile, { backgroundColor: credit ? mint : pink }]}
                >
                  <Icon
                    name={TRANSACTION_ICON[row.category] ?? 'receipt_long'}
                    color={color}
                    size={22}
                  />
                  {recharge(row) ? (
                    <View style={w.plus}>
                      <Icon name="add_circle" size={14} color={green} />
                    </View>
                  ) : null}
                </View>
                <View style={s.grow}>
                  <Text style={s.title}>{title}</Text>
                  <Text style={w.detail} numberOfLines={2}>
                    {[hint, row.time].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={[w.amount, { color }]}>{signed(row)}</Text>
                <Icon name="chevron_right" color={ink} size={18} />
              </Pressable>
            </React.Fragment>
          );
        })}
        <View style={w.note}>
          <Icon name="info_outline" size={17} color={muted} />
          <Text style={[w.text, s.grow]}>{t('wallet.note')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};
const border = '#DFE5ED';
const w = StyleSheet.create({
  bar: { width: 1, height: 22, backgroundColor: border, marginHorizontal: 12 },
  card: { padding: 13, borderRadius: 16, backgroundColor: mint },
  recharge: { marginTop: 9, minHeight: 43 },
  dim: { opacity: 0.5 },
  warning: { fontSize: 13, color: red },
  stats: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: border,
  },
  stat: { flexDirection: 'row', gap: 9, paddingLeft: 7, flex: 1 },
  split: { borderLeftWidth: 1, borderColor: border, paddingLeft: 19 },
  sum: { fontSize: 17, fontWeight: '700', marginTop: 3, color: ink },
  section: { flexDirection: 'row', alignItems: 'center', marginTop: 5, gap: 5 },
  all: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  link: { fontSize: 14, fontWeight: '600', color: green },
  day: {
    fontSize: 13,
    fontWeight: '600',
    color: muted,
    marginTop: 3,
    marginBottom: 4,
  },
  space: { marginTop: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 57,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: border,
  },
  tile: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  plus: {
    position: 'absolute',
    bottom: 5,
    right: 3,
    borderRadius: 8,
    backgroundColor: 'white',
  },
  amount: { fontSize: 15, fontWeight: '700', maxWidth: '36%' },
  detail: { fontSize: 12, color: muted, marginTop: 3 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 18 },
  text: { fontSize: 12, lineHeight: 17, color: muted },
  empty: { color: muted, textAlign: 'center', paddingVertical: 28 },
});
export default DriverWalletScreen;
