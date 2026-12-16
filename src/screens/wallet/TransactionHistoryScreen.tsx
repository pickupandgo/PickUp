import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Alert,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { useWallet } from '../../hooks/useWallet';
import type { WalletScreenProps } from '../../types/navigation';
import { formatRupees } from '../../services/payments/money';
import { green, ink, muted, mint } from '../earnings/PayoutArt';
import { Head, Art, s, red, pink } from './WalletReceipt';
import {
  signed,
  ledger,
  fee,
  recharge,
  label,
  money,
  periods,
  type Period,
} from './WalletLedger';
const tabs = ['All', 'Credits', 'Debits'] as const;
export interface TransactionHistoryScreenProps {
  readonly navigation: WalletScreenProps<'TransactionHistory'>['navigation'];
  readonly testID?: string;
}
export function TransactionHistoryScreen({
  navigation: nav,
  testID,
}: TransactionHistoryScreenProps) {
  const [tab, choose] = useState<(typeof tabs)[number]>('All');
  const [period, range] = useState<Period>('Today');
  const {
    balance,
    transactions,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
  } = useWallet();
  const { filtered, incomplete, opening, totals } = ledger(
    transactions,
    period,
    Date.now(),
    hasMore,
  );
  const data = filtered.filter(
    t => tab === 'All' || t.type === (tab === 'Credits' ? 'credit' : 'debit'),
  );
  const more = () => {
    if (incomplete && !isLoadingMore && !isLoading && !error)
      loadMore().catch(() => undefined);
  };
  const suffix = period === 'All dates' ? '' : ' ' + period.toLowerCase();
  return (
    <SafeAreaView edges={['top']} style={s.page} testID={testID}>
      <Head
        title="Wallet history"
        back={() => nav.goBack()}
        help={() => nav.navigate('Support')}
      />
      <FlatList
        contentContainerStyle={w.list}
        data={data}
        keyExtractor={t => t.id}
        refreshing={isRefreshing}
        onRefresh={() => refresh()}
        onEndReached={more}
        onEndReachedThreshold={0.25}
        ListHeaderComponent={
          <>
            <View style={w.summary}>
              <View style={s.flex}>
                <View style={s.grow}>
                  <Text style={s.small}>Wallet balance</Text>
                  <Text style={s.amount}>
                    {balance ? formatRupees(balance.balance) : '—'}
                  </Text>
                </View>
                <Art kind="balance" />
              </View>
              <View style={w.stats}>
                {(['credit', 'debit'] as const).map(k => (
                  <View key={k} style={[s.grow, k === 'debit' && w.split]}>
                    <Text style={s.small}>
                      {k === 'credit' ? 'Credits' : 'Debits'}
                      {suffix}
                    </Text>
                    <Text
                      style={[w.sum, { color: k === 'credit' ? green : red }]}
                    >
                      {incomplete || !balance
                        ? '—'
                        : (k === 'credit' ? '+' : '−') + money(totals[k])}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={w.filters}>
              {tabs.map(x => (
                <Pressable
                  key={x}
                  style={[w.pill, tab === x && w.active]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: tab === x }}
                  onPress={() => choose(x)}
                >
                  <Text style={[w.choice, tab === x && w.chosen]}>{x}</Text>
                </Pressable>
              ))}
              <Pressable
                style={[w.pill, w.date]}
                accessibilityRole="button"
                onPress={() =>
                  Alert.alert(
                    'Wallet date',
                    'India time',
                    periods.map(x => ({ text: x, onPress: () => range(x) })),
                    { cancelable: true },
                  )
                }
              >
                <Icon name="calendar_today" size={15} color={ink} />
                <Text style={w.choice}>{period}</Text>
                <Icon name="expand_more" size={16} color={ink} />
              </Pressable>
            </View>
            {error ? (
              <InlineErrorBanner message={error} onRetry={() => refresh()} />
            ) : null}
          </>
        }
        renderItem={({ item: t, index }) => {
          const credit = t.type === 'credit',
            color = credit ? green : red,
            bg = credit ? mint : pink;
          const subtitle = fee(t)
            ? 'Cash trip' + (t.tripId ? ' · #' + t.tripId : '')
            : recharge(t)
            ? t.paymentMethod
              ? 'Paid via ' + t.paymentMethod
              : 'Wallet top-up'
            : t.description || label(t);
          return (
            <>
              {(!index || data[index - 1].date !== t.date) && (
                <Text style={w.day}>{t.date || 'Date unavailable'}</Text>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  nav.navigate('WalletReceipt', { transaction: t })
                }
                style={w.card}
              >
                <View style={s.flex}>
                  <View style={[w.icon, { backgroundColor: bg }]}>
                    <Icon
                      name={
                        fee(t)
                          ? 'percent'
                          : credit
                          ? 'account_balance_wallet'
                          : 'receipt_long'
                      }
                      size={23}
                      color={color}
                    />
                  </View>
                  <View style={s.grow}>
                    <Text style={s.title}>{label(t)}</Text>
                    <Text style={s.small}>{t.time}</Text>
                  </View>
                  <Text style={[w.sum, { color }]}>{signed(t)}</Text>
                  <Icon name="chevron_right" size={19} color={ink} />
                </View>
                <View style={w.row}>
                  <Text style={[s.small, s.grow]} numberOfLines={2}>
                    {subtitle}
                  </Text>
                  <Text style={[w.badge, { color, backgroundColor: bg }]}>
                    {credit ? 'Credit' : 'Debit'}
                  </Text>
                </View>
                {t.balanceAfterPaise !== undefined && (
                  <View style={w.bottom}>
                    <Text style={s.small}>
                      Balance after {recharge(t) ? 'recharge' : t.type}
                    </Text>
                    <Text style={s.title}>{money(t.balanceAfterPaise)}</Text>
                  </View>
                )}
              </Pressable>
            </>
          );
        }}
        ListEmptyComponent={
          !error && !incomplete && !isLoading ? (
            <Text style={w.empty}>No transactions for this filter</Text>
          ) : undefined
        }
        ListFooterComponent={
          <>
            {isLoadingMore || isLoading ? (
              <ActivityIndicator color={green} />
            ) : incomplete && !error ? (
              <Pressable onPress={more}>
                <Text style={w.empty}>Load more transactions</Text>
              </Pressable>
            ) : opening !== undefined && tab === 'All' ? (
              <View style={w.bottom}>
                <Text style={s.small}>Opening balance</Text>
                <Text style={s.title}>{money(opening)}</Text>
              </View>
            ) : null}
          </>
        }
      />
      {balance && balance.status !== 'BLOCKED' ? (
        <View style={w.footer}>
          <Pressable
            accessibilityRole="button"
            onPress={() => nav.navigate('Recharge')}
            style={s.action}
          >
            <Icon name="add_circle_outline" color="white" size={20} />
            <Text style={s.white}>Recharge wallet</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
const w = StyleSheet.create({
  list: { paddingHorizontal: 15, paddingBottom: 8 },
  summary: { backgroundColor: mint, padding: 15, borderRadius: 16 },
  stats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderColor: '#CCE6DA',
    paddingTop: 9,
    marginTop: 6,
  },
  split: { borderLeftWidth: 1, borderColor: '#CCE6DA', paddingLeft: 18 },
  sum: { fontWeight: '700', fontSize: 16, marginTop: 2 },
  filters: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    marginVertical: 15,
    flexWrap: 'wrap',
  },
  pill: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#D7DFEA',
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    minWidth: 57,
  },
  active: { backgroundColor: green, borderColor: green },
  choice: { fontSize: 13, color: ink, fontWeight: '500' },
  chosen: { color: 'white' },
  date: { marginLeft: 'auto', paddingHorizontal: 9 },
  day: {
    color: ink,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 6,
    marginBottom: 12,
  },
  card: {
    borderColor: '#DFE5ED',
    borderWidth: 1,
    padding: 13,
    borderRadius: 16,
    marginBottom: 11,
  },
  icon: {
    width: 39,
    height: 39,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 9,
    marginTop: 10,
  },
  bottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: '#E6EBF1',
  },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 12,
    paddingVertical: 2,
    borderRadius: 20,
  },
  empty: { color: muted, textAlign: 'center', padding: 22 },
  footer: { paddingHorizontal: 15, paddingBottom: 12 },
});
export default TransactionHistoryScreen;
