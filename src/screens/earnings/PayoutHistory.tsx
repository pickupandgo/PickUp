import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { PayoutArt, ink, muted } from './PayoutArt';
import { StatusPill } from '../../components/atoms/StatusPill';
import { colors } from '../../theme';
import { useI18n } from '../../i18n';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import type { PayoutDto } from '../../services/payments/earningsDto';
import { PAYOUT_STATUS_VIEW, shortDate } from './earningsPresentation';

const money = (value: number) => formatRupees(paiseToRupees(value));
type Props = {
  onList?: () => void;
  onReceipt?: (id: string) => void;
  payouts: readonly PayoutDto[];
  known: boolean;
  loading: boolean;
  onBank: () => void;
  onSupport: () => void;
};

export function PayoutHistory({
  onList,
  onReceipt,
  payouts,
  known,
  loading,
  onBank,
  onSupport,
}: Props) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <View style={s.section}>
      {onList ? (
        <Pressable
          accessibilityRole="button"
          style={{ alignSelf: 'flex-end', paddingVertical: 8 }}
          onPress={onList}
        >
          <Text style={s.link}>View payout history →</Text>
        </Pressable>
      ) : null}
      {!known && loading ? (
        <ActivityIndicator />
      ) : known && !payouts.length ? (
        <View style={s.empty}>
          <PayoutArt kind="receipt" width={86} />
          <Text style={s.emptyTitle}>{t('earnings.noPayouts')}</Text>
          <Text style={s.emptySub}>Your transfers will appear here.</Text>
        </View>
      ) : !known ? (
        <Text style={s.meta}>{t('earnings.noStatus')}</Text>
      ) : null}
      {known &&
        payouts.slice(0, all ? payouts.length : 3).map(p => {
          const view = PAYOUT_STATUS_VIEW[p.status];
          const open = expanded === p.payoutId;
          const failed = p.status === 'FAILED' || p.status === 'REVERSED';
          const rejected = p.status === 'FAILED' && p.issue === 'NOT_SENT';
          const hint =
            p.status === 'REVERSED'
              ? 'earnings.returnHint'
              : rejected
              ? 'earnings.reviewHint'
              : failed
              ? p.issue === 'BANK_UNAVAILABLE'
                ? 'earnings.bankHint'
                : 'earnings.failedHint'
              : p.status === 'PREPARED'
              ? 'earnings.preparedHint'
              : p.status === 'PROCESSED'
              ? null
              : 'earnings.pendingHint';
          return (
            <View style={s.entry} key={p.payoutId}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={onReceipt ? undefined : { expanded: open }}
                onPress={
                  onReceipt
                    ? () => onReceipt(p.payoutId)
                    : () => setExpanded(open ? null : p.payoutId)
                }
                style={s.row}
              >
                <View style={s.left}>
                  <Text style={s.amount}>{money(p.amountPaise)}</Text>
                  {p.sandbox ? (
                    <Text style={s.meta}>{t('earnings.testLabel')}</Text>
                  ) : null}
                  <Text style={s.meta}>
                    {shortDate(
                      p.reversedAt ??
                        p.failedAt ??
                        p.processedAt ??
                        p.createdAt,
                    )}{' '}
                    · {t('earnings.payoutTo', { last4: p.bankAccountLast4 })}
                  </Text>
                </View>
                <StatusPill
                  label={t(rejected ? 'earnings.notSent' : view.labelKey)}
                  variant={view.variant}
                />
                <Text style={s.meta}>{onReceipt ? '›' : open ? '−' : '+'}</Text>
              </Pressable>
              {hint ? (
                <Text style={[s.meta, failed && s.warning]}>{t(hint)}</Text>
              ) : null}
              {open ? (
                <View style={s.details}>
                  <Text selectable style={s.meta}>
                    {t('earnings.ref')} · {p.payoutId}
                  </Text>
                  {p.utr ? (
                    <Text selectable style={s.meta}>
                      {t('earnings.utr', { utr: p.utr })}
                    </Text>
                  ) : null}
                  <Text style={s.meta}>
                    {t('earnings.included', { count: p.earningCount })}
                  </Text>
                  <Text style={s.meta}>
                    {t('earnings.gross')} · {money(p.grossAmountPaise)}
                  </Text>
                  {p.tdsAmountPaise > 0 ? (
                    <Text style={s.meta}>
                      {t('earnings.tds')} · −{money(p.tdsAmountPaise)}
                    </Text>
                  ) : null}
                  {p.otherDeductionsPaise > 0 ? (
                    <Text style={s.meta}>
                      {t('earnings.otherDeductions')} · −
                      {money(p.otherDeductionsPaise)}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {failed ? (
                <View style={s.row}>
                  {!rejected ? (
                    <Pressable accessibilityRole="button" onPress={onBank}>
                      <Text style={s.link}>{t('earnings.bankDetails')}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable accessibilityRole="button" onPress={onSupport}>
                    <Text style={s.link}>{t('earnings.support')}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      {!onList && known && payouts.length > 3 ? (
        <Pressable accessibilityRole="button" onPress={() => setAll(!all)}>
          <Text style={s.link}>
            {t(all ? 'earnings.showLess' : 'earnings.showMore')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
const s = StyleSheet.create({
  section: { gap: 10 },
  empty: { alignItems: 'center', gap: 5, paddingVertical: 6 },
  emptyTitle: { fontWeight: '600', fontSize: 16, color: ink },
  emptySub: { fontSize: 13, color: muted },
  title: { fontSize: 16, fontWeight: '600', color: colors.onSurface },
  entry: {
    paddingVertical: 6,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.homeBorder,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  left: { flex: 1, minWidth: 130, gap: 4 },
  amount: { fontSize: 15, fontWeight: '600', color: colors.onSurface },
  meta: { fontSize: 12, lineHeight: 18, color: colors.onSurfaceMuted },
  warning: { color: colors.onSurface },
  details: { gap: 4, paddingVertical: 6 },
  link: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.homeGreen,
    paddingVertical: 12,
  },
});
