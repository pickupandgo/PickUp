import { env } from '../../config/env';
import {
  TripCard,
  TripHeader,
  selectedTrips,
  type Method,
  type Period,
} from './TripLedger';
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { green, PayoutArt, mint } from './PayoutArt';
import { PayoutHistory } from './PayoutHistory';
import { HomeBrandMark } from '../../components/molecules/HomeArtwork';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { colors } from '../../theme';
import { useI18n } from '../../i18n';
import { useDriverEarnings } from '../../hooks/useDriverEarnings';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import {
  type EarningDto,
  type EarningStatusDto,
} from '../../services/payments/earningsDto';
import type { EarningsScreenProps } from '../../types/navigation';
import {
  bankNotice,
  EARNING_STATUS_VIEW,
  SUMMARY_TILES,
} from './earningsPresentation';

export interface EarningsHistoryScreenProps {
  readonly navigation: EarningsScreenProps<'EarningsHistory'>['navigation'];
  readonly testID?: string;
}

const money = (paise: number) => formatRupees(paiseToRupees(paise));

/**
 * The driver's earnings as the payments backend records them: what is payable in the next
 * payout, what is still awaiting Razorpay's settlement, in payout, paid, on hold for
 * review, or kept as cash; each trip's breakdown; recent payouts and where they go. Nothing here
 * is computed on the phone, and the wallet balance is not earnings.
 */
export const EarningsHistoryScreen: React.FC<EarningsHistoryScreenProps> = ({
  testID,
  navigation,
}) => {
  const { t } = useI18n();
  const {
    available,
    summary,
    earnings,
    payouts,
    payoutsKnown,
    bankAccount,
    bankAccountKnown,
    filter,
    setFilter,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
  } = useDriverEarnings();
  const [trips, setTrips] = useState(false);
  const [method, choose] = useState<Method>('All'),
    [period, range] = useState<Period>('Today');
  // Both the ledger filter and header use the Indian business date.
  const now = Math.floor((Date.now() + 19800000) / 86400000) * 86400000;
  const rows = useMemo(() => trips ? selectedTrips(earnings, method, period, now) : [],
    [trips, earnings, method, period, now]);

  const handleRefresh = useCallback(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const handleEndReached = useCallback(() => {
    if (trips && hasMore) {
      loadMore().catch(() => undefined);
    }
  }, [trips, hasMore, loadMore]);

  const toggleFilter = useCallback(
    (status: EarningStatusDto | null) => {
      setTrips(true);
      choose('All');
      range('All dates');

      setFilter(status === filter ? null : status);
    },
    [filter, setFilter],
  );

  const notice = useMemo(() => bankNotice(bankAccount), [bankAccount]);
  const handleHelp = useCallback(
    () => navigation.navigate('Support'),
    [navigation],
  );
  const handleBank = useCallback(
    () =>
      navigation.navigate(
        'BankAccountLink',
        bankAccount ? { mode: 'change' } : undefined,
      ),
    [navigation, bankAccount],
  );

  const header = useMemo(
    () => (
      <View style={[styles.headerContent, trips && { paddingTop: 0, gap: 11 }]}>
        {error ? (
          <InlineErrorBanner
            message={error}
            onRetry={handleRefresh}
            retryLabel={t('wallet.retry')}
          />
        ) : null}
        {!trips ? (
          <>
            <View style={styles.heroCard}>
              <View style={styles.heroMain}>
                <View style={styles.grow}>
                  <Text style={styles.heroLabel}>Available for payout</Text>
                  {summary ? (
                    <Text style={styles.heroValue}>
                      {money(summary.payablePaise)}
                    </Text>
                  ) : isLoading ? (
                    <ActivityIndicator
                      style={styles.heroLoading}
                      color={green}
                      accessibilityLabel={t('earnings.payable')}
                    />
                  ) : (
                    <Text style={styles.heroValue}>—</Text>
                  )}
                  <View style={styles.heroTop}>
                    <Icon
                      name="calendar_today"
                      size={14}
                      color={colors.onSurfaceMuted}
                    />
                    <Text style={styles.heroHint}>Reviewed every 3 days</Text>
                  </View>
                  {env.PAYMENT_MODE === 'test' || bankAccount?.sandbox || payouts.some(p => p.sandbox) ? (
                    <Text style={styles.heroHint}>
                      Test mode · No real transfers
                    </Text>
                  ) : null}
                </View>
                <PayoutArt width={115} />
              </View>
              {bankAccountKnown ? (
                <View style={styles.bankArea}>
                  <Pressable
                    disabled={!bankAccount}
                    accessibilityRole={bankAccount ? 'button' : undefined}
                    onPress={() =>
                      navigation.navigate('BankAccountLink', { mode: 'status' })
                    }
                    style={styles.bankRow}
                  >
                    <Icon
                      name={notice.ok ? 'verified_user' : 'info_outline'}
                      size={19}
                      color={notice.ok ? green : '#BC6405'}
                    />
                    <Text style={styles.bankText}>
                      {bankAccount
                        ? t(
                            notice.key,
                            notice.vars ? { ...notice.vars } : undefined,
                          )
                        : 'Bank account not linked'}
                    </Text>
                    {bankAccount ? (
                      <Icon name="chevron_right" size={22} />
                    ) : null}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleBank}
                    style={bankAccount ? styles.helpLink : styles.addButton}
                  >
                    {!bankAccount ? (
                      <Icon name="add" color="white" size={21} />
                    ) : null}
                    <Text
                      style={bankAccount ? styles.helpLabel : styles.addLabel}
                    >
                      {bankAccount ? 'Change bank account' : 'Add bank account'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
            <View>
              <Text style={styles.historyTitle}>Payout breakdown</Text>
              <View style={styles.tiles}>
                {SUMMARY_TILES.filter(
                  tile => tile.status !== 'SETTLED_IN_CASH',
                ).map((tile, index) => {
                  const view = EARNING_STATUS_VIEW[tile.status];
                  const selected = filter === tile.status;
                  return (
                    <Pressable
                      key={tile.status}
                      onPress={() => toggleFilter(tile.status)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityHint={t(view.hintKey)}
                      style={[
                        styles.tile,
                        index % 2 === 0 && styles.tileLeft,
                        index < 2 && styles.tileTop,
                        selected && styles.tileSelected,
                      ]}
                    >
                      <Icon
                        name={
                          [
                            'access_time',
                            'swap_horiz',
                            'account_balance',
                            'pause_circle_outline',
                          ][index]
                        }
                        size={21}
                        color={green}
                      />
                      <View style={styles.grow}>
                        <Text style={styles.tileLabel}>
                          {tile.status === 'PAID'
                            ? t('earnings.paid')
                            : t(view.labelKey)}
                        </Text>
                        <Text style={styles.tileValue}>
                          {summary ? money(summary[tile.field]) : '\u2014'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Pressable
              style={styles.cashCard}
              onPress={() => toggleFilter('SETTLED_IN_CASH')}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === 'SETTLED_IN_CASH' }}
              accessibilityHint={t('earnings.cashKeptHint')}
            >
              <View style={styles.cashIcon}>
                <Icon
                  name="account_balance_wallet"
                  size={27}
                  color={colors.homeGreen}
                />
              </View>
              <View style={styles.cashContent}>
                <View style={styles.cashHeading}>
                  <Text style={styles.cashLabel}>Cash-only trips</Text>
                  <Text style={styles.cashAmount}>
                    {summary?.cashTrips ? money(summary.cashTrips.grossPaise) : '\u2014'}
                  </Text>
                </View>
                <Text style={styles.rowSub}>
                  For mixed payments, see Trip earnings.
                </Text>
                {summary?.cashTrips ? (
                  <Text style={styles.summaryLine}>
                    {t('earnings.summaryLine', {
                      count: summary.cashTrips.tripCount,
                      gross: money(summary.cashTrips.grossPaise),
                      fee: money(summary.cashTrips.platformFeePaise),
                    })}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          </>
        ) : null}
        <View style={[styles.tabs, trips && { gap: 0 }]}>
          {['Payout history', 'Trip earnings'].map((label, i) => {
            const active = trips === (i === 1);
            return (
              <Pressable
                key={label}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.tab,
                  trips && { flex: 1, alignItems: 'center' },
                  active && styles.activeTab,
                ]}
                onPress={() => {
                  if (i === 1 && !trips) {
                    if (filter) setFilter(null);
                    choose('All');
                    range('Today');
                  }
                  setTrips(i === 1);
                }}
              >
                <Text style={[styles.tabText, active && styles.activeText]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {!trips ? (
          <PayoutHistory
            onList={() => navigation.navigate('PayoutList')}
            onReceipt={payoutId =>
              navigation.navigate('PayoutReceipt', { payoutId })
            }
            payouts={payouts}
            known={payoutsKnown}
            loading={isLoading}
            onBank={handleBank}
            onSupport={handleHelp}
          />
        ) : (
          <>
            <TripHeader
              rows={rows}
              method={method}
              choose={choose}
              period={period}
              range={range}
              now={now}
              partial={hasMore}
              unavailable={!!error || isLoading}
            />
            {filter ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setFilter(null)}
              >
                <Text style={styles.activeText}>
                  {t(EARNING_STATUS_VIEW[filter].labelKey)} · Clear filter ×
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    ),
    [
      trips,
      rows,
      now,
      method,
      period,
      hasMore,
      setFilter,
      error,
      handleRefresh,
      handleHelp,
      navigation,
      handleBank,
      t,
      summary,
      isLoading,
      bankAccount,
      bankAccountKnown,
      notice,
      filter,
      toggleFilter,
      payouts,
      payoutsKnown,
    ],
  );

  const renderItem: ListRenderItem<EarningDto> = useCallback(
    ({ item }) => (
      <TripCard
        item={item}
        onPress={() =>
          navigation.navigate('TripEarningsDetail', { tripId: item.tripId })
        }
      />
    ),
    [navigation],
  );
  const footer = useMemo(
    () =>
      isLoadingMore ? (
        <ActivityIndicator
          style={styles.footerLoading}
          color={colors.primary}
        />
      ) : undefined,
    [isLoadingMore],
  );

  const empty = useMemo(
    () =>
      isLoading ? (
        <ActivityIndicator
          style={styles.footerLoading}
          color={colors.primary}
        />
      ) : (
        <Text style={[styles.emptyText, styles.emptyList]}>
          {t('earnings.emptyList')}
        </Text>
      ),
    [isLoading, t],
  );

  if (!available) {
    return (
      <SafeAreaView
        style={styles.safeArea}
        testID={testID}
        edges={['top', 'left', 'right']}
      >
        <EarningsHeader onHelp={handleHelp} />
        <View style={styles.headerContent}>
          <InlineErrorBanner message={t('earnings.unavailable')} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={styles.safeArea}
      testID={testID}
      edges={['top', 'left', 'right']}
    >
      <EarningsHeader onHelp={handleHelp} />
      <FlatList
        key={trips ? 'trips' : 'payouts'}
        data={rows}
        keyExtractor={item => item.earningId}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListFooterComponent={
          trips
            ? footer ??
              (hasMore ? (
                <Pressable
                  style={styles.footerLoading}
                  onPress={handleEndReached}
                >
                  <Text style={styles.activeText}>Load more trips</Text>
                </Pressable>
              ) : undefined)
            : undefined
        }
        ListEmptyComponent={trips ? empty : undefined}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={
          trips
            ? { paddingHorizontal: 13, paddingBottom: 22 }
            : styles.listContent
        }
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      />
    </SafeAreaView>
  );
};

const Separator: React.FC = () => <View style={styles.separator} />;

function EarningsHeader({ onHelp }: { onHelp: () => void }) {
  return (
    <View style={styles.screenHeader}>
      <HomeBrandMark />
      <View style={styles.brandDivider} />
      <Text style={styles.screenTitle}>Earnings</Text>
      <Pressable
        onPress={onHelp}
        accessibilityRole="button"
        accessibilityLabel="Earnings help"
        style={styles.headerButton}
      >
        <Icon name="help_outline" size={23} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.surfaceContainerLowest },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 20,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.homeBorder,
  },
  brandDivider: { width: 1, height: 24, backgroundColor: colors.homeBorder },
  screenTitle: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.primary,
  },
  headerButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: { paddingHorizontal: 20, paddingBottom: 28 },
  headerContent: { gap: 14, paddingTop: 14, paddingBottom: 12 },
  heroCard: {
    borderWidth: 1,
    borderColor: colors.homeBorder,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainerLowest,
  },
  heroMain: {
    backgroundColor: mint,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 4,
  },
  grow: { flex: 1, gap: 3 },
  bankArea: { paddingHorizontal: 10, paddingBottom: 9 },
  addButton: {
    minHeight: 44,
    backgroundColor: green,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addLabel: { fontWeight: '600', fontSize: 15, color: 'white' },
  tabs: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: 1,
    borderColor: colors.homeBorder,
  },
  tab: {
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  tabText: { fontSize: 15, fontWeight: '600', color: colors.onSurfaceMuted },
  activeTab: { borderColor: green },
  activeText: { color: green },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroLabel: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    color: colors.onSurfaceMuted,
  },
  heroValue: {
    fontSize: 26,
    lineHeight: 33,
    fontWeight: '600',
    color: colors.primary,
  },
  heroLoading: { alignSelf: 'flex-start', height: 33 },
  heroHint: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.onSurfaceMuted,
  },
  bankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 4,
    paddingRight: 4,
    paddingVertical: 3,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.homeBorder,
  },
  bankText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 18,
    color: colors.onSurfaceMuted,
  },
  helpLink: {
    minHeight: 44,
    minWidth: 60,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  helpLabel: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.homeGreen,
  },
  tiles: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap' },
  tile: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 9,
    minHeight: 57,
    gap: 6,
  },
  tileTop: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.homeBorder,
  },
  tileLeft: {
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.homeBorder,
  },
  tileSelected: { backgroundColor: colors.homeMint },
  tileLabel: { fontSize: 12, lineHeight: 18, color: colors.onSurfaceMuted },
  tileValue: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
    color: colors.primary,
  },
  cashCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerLow,
  },
  cashIcon: { paddingTop: 4 },
  cashContent: { flex: 1, minWidth: 0, gap: 4 },
  cashHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 10,
    rowGap: 4,
  },
  cashLabel: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: colors.primary,
  },
  cashAmount: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.primary,
  },
  summaryLine: { fontSize: 11, lineHeight: 17, color: colors.onSurfaceMuted },
  sectionTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.primary,
  },
  flexShrink: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 4 },
  rowTitle: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    color: colors.primary,
  },
  rowSub: { fontSize: 11, lineHeight: 17, color: colors.onSurfaceMuted },
  historyHeader: { gap: 16 },
  historyTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.primary,
  },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 8,
    minHeight: 28,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  chipUnselected: { borderWidth: 1, borderColor: colors.outlineVariant },
  chipText: { fontSize: 11, lineHeight: 16 },
  chipTextSelected: { color: colors.onPrimary },
  chipTextUnselected: { color: colors.onSurfaceVariant },
  earningRow: {
    paddingVertical: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.homeBorder,
  },
  earningMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  earningIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  earningAmount: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.primary,
    flexShrink: 1,
  },
  breakdown: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.homeBorder,
    paddingTop: 12,
    gap: 8,
  },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  breakLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.onSurfaceMuted,
  },
  breakValue: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.primary,
    flexShrink: 1,
  },
  breakLabelStrong: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: colors.primary,
  },
  breakValueStrong: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: colors.primary,
    flexShrink: 1,
  },
  separator: { height: 11 },
  emptyText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.onSurfaceMuted,
    paddingVertical: 20,
  },
  emptyList: { textAlign: 'center' },
  footerLoading: { paddingVertical: 20 },
});

export default EarningsHistoryScreen;
