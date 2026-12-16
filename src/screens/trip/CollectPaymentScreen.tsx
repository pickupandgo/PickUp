import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  Share,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { StatusPill } from '../../components/atoms/StatusPill';
import { AppHeader } from '../../components/molecules/AppHeader';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { PaymentQrCode } from '../../components/molecules/PaymentQrCode';
import { colors, typography, spacing } from '../../theme';
import { useI18n } from '../../i18n';
import { env } from '../../config/env';
import { getPaymentsApi } from '../../services/payments';
import {
  cashShortfallPaise,
  collectAvailability,
  type Obligation,
  requiredFeePaise,
  shouldReuseKey,
  watchCollection,
} from '../../services/payments/collectionFlow';
import type {
  CollectionDto,
  CollectionMethodDto,
  DriverTripDto,
} from '../../services/payments/collectionsDto';
import { newIdempotencyKey } from '../../services/payments/idempotency';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import {
  describePaymentsError,
  PaymentsApiError,
} from '../../services/payments/paymentsErrors';
import type { HomeScreenProps } from '../../types/navigation';

export interface CollectPaymentScreenProps {
  readonly navigation: HomeScreenProps<'CollectPayment'>['navigation'];
  readonly route: HomeScreenProps<'CollectPayment'>['route'];
  readonly testID?: string;
}

type ScreenState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'load_failed'; readonly message: string }
  | { readonly kind: 'trip'; readonly trip: DriverTripDto }
  | {
      readonly kind: 'paid';
      readonly trip: DriverTripDto;
      readonly collection: CollectionDto;
    };

interface ShownQr {
  readonly trip: DriverTripDto;
  readonly collection: CollectionDto;
}

interface ActionError {
  readonly message: string;
  /** Set when the wallet can't cover a cash trip's platform fee. */
  readonly requiredFeePaise: number | null;
}

interface CashConfirmation {
  readonly tripId: string;
  readonly obligation: Obligation;
}

/** Server answers after which the trip itself must be re-read (paid elsewhere, closed, ...). */
const STALE_TRIP_CODES: ReadonlySet<string> = new Set([
  'BOOKING_ALREADY_PAID',
  'BOOKING_CLOSED',
  'COLLECTION_NOT_ALLOWED',
  'COLLECTION_AMOUNT_MISMATCH',
  'COLLECTION_IN_PROGRESS',
  'STOP_REQUIRED',
  'STOP_NOT_FOUND',
]);

/** Phase 8 codes with an EN/HI message of their own. */
const CODE_MESSAGE_KEYS: Readonly<Record<string, string>> = {
  STOP_REQUIRED: 'collect.errStopRequired',
  STOP_NOT_FOUND: 'collect.errStopNotFound',
};

const money = (paise: number) => formatRupees(paiseToRupees(paise));

/** What is owed now, when the gate says something can be collected. */
const obligationOf = (trip: DriverTripDto): Obligation | null => {
  const availability = collectAvailability(trip);
  return availability.kind === 'open' || availability.kind === 'processing'
    ? availability
    : null;
};

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });

function PaymentAction({
  label,
  icon,
  onPress,
  disabled,
  loading,
  primary = false,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  disabled: boolean;
  loading: boolean;
  primary?: boolean;
}) {
  const color = primary ? colors.onPrimary : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      style={({ pressed }) => [
        styles.action,
        primary && styles.actionPrimary,
        (pressed || (disabled && !loading)) && styles.actionMuted,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Icon name={icon} size={19} color={color} />
      ) : null}
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Collect a pay-at-pickup or pay-at-delivery fare: record cash (the platform fee is debited
 * from the wallet) or show the customer a booking-linked Razorpay QR and wait for the server
 * to confirm it was paid. The fare, fee and paid state always come from the server.
 */
export const CollectPaymentScreen: React.FC<CollectPaymentScreenProps> = ({
  navigation,
  route,
  testID,
}) => {
  const { tripId } = route.params;
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const [screen, setScreen] = useState<ScreenState>({ kind: 'loading' });
  const [qr, setQr] = useState<ShownQr | null>(null);
  const [busy, setBusy] = useState<CollectionMethodDto | null>(null);
  const [qrDisabled, setQrDisabled] = useState(env.QR_COLLECTION_ENABLED === false);
  const [cashConfirmation, setCashConfirmation] =
    useState<CashConfirmation | null>(null);
  const collecting = useRef(false);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  /** Wallet balance, to show a cash-fee shortfall before the driver takes cash. */
  const [balancePaise, setBalancePaise] = useState<number | null>(null);
  const mounted = useRef(false);
  // The pending QR already shown (or being fetched) for the gate's collectionId.
  const resumedCollection = useRef<string | null>(null);

  const messageOf = useCallback(
    (error: unknown) => {
      const key =
        error instanceof PaymentsApiError
          ? CODE_MESSAGE_KEYS[error.code]
          : undefined;
      return key ? t(key) : describePaymentsError(error);
    },
    [t],
  );
  // One idempotency key per attempt and method, reused only while the outcome is unknown.
  const keys = useRef<Partial<Record<CollectionMethodDto, string>>>({});
  // Bumped to stop the QR watcher (new QR, cash instead, screen closed).
  const watchGeneration = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      watchGeneration.current += 1;
    };
  }, []);

  const loadTrip = useCallback(async () => {
    const api = getPaymentsApi();
    if (!api) {
      setScreen({ kind: 'unavailable' });
      return;
    }
    // The wallet balance only informs the driver; the server checks the fee itself.
    api
      .getWallet()
      .then(wallet => {
        if (mounted.current) {
          setBalancePaise(wallet.balancePaise);
        }
      })
      .catch(() => undefined);
    try {
      const trip = await api.getTrip(tripId);
      if (mounted.current) {
        setScreen(previous =>
          previous.kind === 'paid' ? previous : { kind: 'trip', trip },
        );
      }
    } catch (error) {
      if (mounted.current) {
        const message = describePaymentsError(error);
        setScreen(previous =>
          previous.kind === 'loading' || previous.kind === 'load_failed'
            ? { kind: 'load_failed', message }
            : previous,
        );
      }
    }
  }, [tripId]);

  // Fresh server state whenever the screen is shown (e.g. back from a wallet recharge).
  useFocusEffect(
    useCallback(() => {
      if (!qr) {
        loadTrip().catch(() => undefined);
      }
    }, [loadTrip, qr]),
  );

  const collect = useCallback(
    async (trip: DriverTripDto, method: CollectionMethodDto) => {
      if (collecting.current) return;
      const api = getPaymentsApi();
      if (!api) {
        setScreen({ kind: 'unavailable' });
        return;
      }
      // What is owed comes from the payment gate: the booking's amount, or this drop's.
      const owed = obligationOf(trip);
      if (!owed) {
        loadTrip().catch(() => undefined);
        return;
      }
      if (method === 'CASH') {
        watchGeneration.current += 1;
      }
      const key = keys.current[method] ?? newIdempotencyKey();
      keys.current[method] = key;
      collecting.current = true;
      setBusy(method);
      setActionError(null);
      try {
        const collection = await api.startCollection(
          trip.tripId,
          {
            method,
            amountPaise: owed.amountPaise,
            stopSequence: owed.stopSequence,
          },
          key,
        );
        keys.current[method] = undefined;
        if (!mounted.current) {
          return;
        }
        if (collection.status === 'COMPLETED') {
          setQr(null);
          setScreen({ kind: 'paid', trip, collection });
        } else if (collection.status === 'PENDING' && method === 'ONLINE_QR') {
          setQr({ trip, collection });
        } else {
          setQr(null);
          setActionError({
            message: t('collect.qrExpired'),
            requiredFeePaise: null,
          });
          loadTrip().catch(() => undefined);
        }
      } catch (error) {
        if (!shouldReuseKey(error)) {
          keys.current[method] = undefined;
        }
        if (!mounted.current) {
          return;
        }
        if (method === 'ONLINE_QR' && error instanceof PaymentsApiError &&
          ['PAYMENT_PROVIDER_DISABLED', 'COLLECTION_PROVIDER_NOT_CONFIGURED'].includes(error.code)) {
          setQrDisabled(true);
        }
        setActionError({
          message: messageOf(error),
          requiredFeePaise: requiredFeePaise(error),
        });
        if (
          error instanceof PaymentsApiError &&
          STALE_TRIP_CODES.has(error.code)
        ) {
          setQr(null);
          loadTrip().catch(() => undefined);
        }
      } finally {
        collecting.current = false;
        if (mounted.current) {
          setBusy(null);
        }
      }
    },
    [loadTrip, messageOf, t],
  );

  // The gate says a QR is already open for this obligation (e.g. the screen was closed while
  // the customer was paying): show that QR again instead of creating a new one.
  useEffect(() => {
    const api = getPaymentsApi();
    if (!api || qr || screen.kind !== 'trip') {
      return;
    }
    const availability = collectAvailability(screen.trip);
    if (
      availability.kind !== 'processing' ||
      !availability.collectionId ||
      resumedCollection.current === availability.collectionId
    ) {
      return;
    }
    const collectionId = availability.collectionId;
    const trip = screen.trip;
    resumedCollection.current = collectionId;
    api
      .getCollection(trip.tripId, collectionId)
      .then(collection => {
        if (!mounted.current) {
          return;
        }
        if (collection.status === 'PENDING' && collection.qr?.url) {
          setQr({ trip, collection });
        } else if (collection.status === 'COMPLETED') {
          setScreen({ kind: 'paid', trip, collection });
        } else {
          loadTrip().catch(() => undefined);
        }
      })
      .catch(() => {
        resumedCollection.current = null;
      });
  }, [screen, qr, loadTrip]);

  // While a QR is shown, ask the server until it is paid, expires or is cancelled.
  useEffect(() => {
    const api = getPaymentsApi();
    if (!qr || !api) {
      return undefined;
    }
    watchGeneration.current += 1;
    const generation = watchGeneration.current;
    const stopped = () =>
      !mounted.current || generation !== watchGeneration.current;
    watchCollection(qr.collection, { api, isAbandoned: stopped })
      .then(result => {
        if (stopped()) {
          return;
        }
        if (result.kind === 'paid') {
          setQr(null);
          setScreen({
            kind: 'paid',
            trip: qr.trip,
            collection: result.collection,
          });
          return;
        }
        if (result.kind === 'failed' || result.kind === 'reversed') {
          setQr(null);
          setActionError({
            message: t('collect.qrExpired'),
            requiredFeePaise: null,
          });
          loadTrip().catch(() => undefined);
        }
      })
      .catch(error => {
        if (!stopped()) {
          setActionError({
            message: describePaymentsError(error),
            requiredFeePaise: null,
          });
        }
      });
    return () => {
      watchGeneration.current += 1;
    };
  }, [qr, loadTrip, t]);

  usePreventRemove(busy !== null, () => {
    Alert.alert(t('collect.pleaseWait'), t('collect.pleaseWaitMsg'));
  });

  const confirmCash = useCallback(
    (trip: DriverTripDto) => {
      if (collecting.current) return;
      const owed = obligationOf(trip);
      if (!owed) {
        loadTrip().catch(() => undefined);
        return;
      }
      setCashConfirmation({ tripId: trip.tripId, obligation: owed });
    },
    [loadTrip],
  );

  const cashTrip = screen.kind === 'trip' ? qr?.trip ?? screen.trip : null;
  const liveObligation =
    cashConfirmation && cashTrip ? obligationOf(cashTrip) : null;
  const quotedObligation = cashConfirmation?.obligation;
  const cashDue =
    cashTrip &&
    cashConfirmation?.tripId === cashTrip.tripId &&
    liveObligation &&
    quotedObligation &&
    liveObligation.stage === quotedObligation.stage &&
    liveObligation.stopSequence === quotedObligation.stopSequence &&
    liveObligation.amountPaise === quotedObligation.amountPaise &&
    liveObligation.cashFeePaise === quotedObligation.cashFeePaise
      ? quotedObligation
      : null;
  useEffect(() => {
    if (cashConfirmation && !cashDue) setCashConfirmation(null);
  }, [cashConfirmation, cashDue]);
  const cashFeeShortfall =
    cashDue && cashShortfallPaise(cashDue.cashFeePaise, balancePaise);
  const closeCashConfirmation = () => setCashConfirmation(null);

  const shareLink = useCallback(
    (shown: ShownQr) => {
      const url = shown.collection.qr?.url;
      if (!url) {
        return;
      }
      Share.share({
        message: t('collect.shareMessage', {
          amount: money(shown.collection.amountPaise),
          ref: shown.trip.externalRef,
          url,
        }),
      }).catch(() => undefined);
    },
    [t],
  );

  const goToRecharge = useCallback(() => {
    navigation
      .getParent()
      ?.navigate('WalletTab', { screen: 'Recharge', initial: false });
  }, [navigation]);

  const qrSize = Math.min(
    width - spacing.containerPadding * 2 - spacing.xl * 2,
    300,
  );
  const qrImageSize = useMemo(
    () => ({ width: qrSize, height: qrSize }),
    [qrSize],
  );

  const renderBody = () => {
    if (screen.kind === 'loading') {
      return (
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
            accessibilityLabel={t('collect.title')}
          />
        </View>
      );
    }
    if (screen.kind === 'unavailable') {
      return <InlineErrorBanner message={t('collect.unavailable')} />;
    }
    if (screen.kind === 'load_failed') {
      return (
        <InlineErrorBanner
          message={screen.message}
          onRetry={() => {
            setScreen({ kind: 'loading' });
            loadTrip().catch(() => undefined);
          }}
          retryLabel={t('wallet.retry')}
        />
      );
    }
    if (screen.kind === 'paid') {
      const { collection } = screen;
      const cash = collection.method === 'CASH';
      const cashFee = cash ? collection.platformFeePaise ?? 0 : 0;
      return (
        <>
          <View style={styles.card}>
            <View style={styles.paidHeader}>
              <View style={styles.paidIcon}>
                <Icon name="check" size={24} color={colors.homeGreen} />
              </View>
              <View style={styles.paidCopy}>
                <Text style={styles.paidTitle} accessibilityLiveRegion="polite">
                  {t('collect.paidTitle')}
                </Text>
                <Text style={styles.walletNote}>
                  {t(cash ? 'collect.paidCash' : 'collect.paidOnline')}
                </Text>
              </View>
            </View>
            <Text style={styles.amountLarge}>
              {money(collection.amountPaise)}
            </Text>
            {cashFee > 0 && (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.confirmRowLabel}>
                    {t('collect.platformFee')}
                  </Text>
                  <Text style={styles.rowValue}>{money(cashFee)}</Text>
                </View>
                <Text style={styles.walletNote}>
                  {t('collect.walletFeeDeducted')}
                </Text>
              </>
            )}
          </View>
          <PaymentAction
            primary
            label={t('collect.done')}
            disabled={false}
            loading={false}
            onPress={() => navigation.goBack()}
          />
        </>
      );
    }

    const { trip } = screen;
    // Everything below comes from the payment gate: what is owed now, for which drop.
    const availability = collectAvailability(trip);
    const owed = obligationOf(trip);
    const perDrop = owed !== null && owed.stopSequence !== null;
    const stageLabel =
      trip.payment.collectionStage === 'PICKUP'
        ? t('collect.stagePickup')
        : t('collect.stageDelivery');
    const cashFee = owed ? owed.cashFeePaise ?? 0 : 0;
    const shortfall = owed
      ? cashShortfallPaise(owed.cashFeePaise, balancePaise)
      : null;

    return (
      <>
        {/* What to collect: all from the server */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.label}>
              {perDrop
                ? t('collect.dropFare', { n: owed.stopSequence ?? '' })
                : t('collect.fare')}
            </Text>
            {trip.payment.collectionStage ? (
              <StatusPill
                label={stageLabel}
                variant="success"
                style={styles.stage}
              />
            ) : null}
          </View>
          <Text style={styles.amountLarge}>
            {money(owed ? owed.amountPaise : trip.payment.farePaise)}
          </Text>
          <Text
            style={styles.reference}
            numberOfLines={1}
            ellipsizeMode="tail"
            selectable
          >
            {t('collect.booking', { ref: trip.externalRef })}
          </Text>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('collect.platformFee')}</Text>
            <Text style={styles.rowValue}>
              {money(
                owed && owed.cashFeePaise !== null
                  ? owed.cashFeePaise
                  : trip.payment.platformFeePaise,
              )}
            </Text>
          </View>
          {perDrop ? null : (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>{t('collect.yourShare')}</Text>
              <Text style={styles.rowValueStrong}>
                {money(trip.payment.driverSharePaise)}
              </Text>
            </View>
          )}
        </View>

        {availability.kind === 'open' && availability.lastFailure ? (
          <Text style={styles.note}>
            {t('collect.lastFailure', { reason: availability.lastFailure })}
          </Text>
        ) : null}

        {actionError ? (
          <View style={styles.errorBlock}>
            <InlineErrorBanner message={actionError.message} />
            {actionError.requiredFeePaise !== null ? (
              <>
                <Text style={styles.note}>
                  {t('collect.lowBalance', {
                    fee: money(actionError.requiredFeePaise),
                  })}
                </Text>
                <SecondaryButton
                  label={t('collect.recharge')}
                  onPress={goToRecharge}
                />
                {!qr && owed ? (
                  <SecondaryButton
                    label={t('collect.useQrInstead')}
                    onPress={() => {
                      collect(trip, 'ONLINE_QR').catch(() => undefined);
                    }}
                    disabled={busy !== null}
                  />
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}

        {qr ? (
          <View style={styles.card}>
            <Text style={styles.qrTitle}>
              {t('collect.scanToPay', {
                amount: money(qr.collection.amountPaise),
              })}
            </Text>
            {qr.collection.qr?.url ? (
              qr.collection.qr.product === 'QR_CODE' ? (
                <Image
                  source={{ uri: qr.collection.qr.url }}
                  style={[styles.qrImage, qrImageSize]}
                  resizeMode="contain"
                  accessibilityLabel={t('collect.qrA11y', {
                    amount: money(qr.collection.amountPaise),
                  })}
                />
              ) : (
                <PaymentQrCode
                  value={qr.collection.qr.url}
                  size={qrSize}
                  accessibilityLabel={t('collect.qrA11y', {
                    amount: money(qr.collection.amountPaise),
                  })}
                />
              )
            ) : null}
            <View style={styles.waitingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.waitingText} accessibilityLiveRegion="polite">
                {t('collect.waiting')}
              </Text>
            </View>
            {qr.collection.qr?.expiresAt ? (
              <Text style={styles.noteCenter}>
                {t('collect.expiresAt', {
                  time: timeOf(qr.collection.qr.expiresAt),
                })}
              </Text>
            ) : null}
            {qr.collection.qr?.product === 'PAYMENT_LINK' ? (
              <SecondaryButton
                label={t('collect.shareLink')}
                onPress={() => shareLink(qr)}
              />
            ) : null}
            <SecondaryButton
              label={t('collect.switchToCash')}
              onPress={() => confirmCash(qr.trip)}
              disabled={busy !== null}
            />
          </View>
        ) : availability.kind === 'open' ||
          availability.kind === 'processing' ? (
          <View style={styles.actions}>
            {availability.kind === 'processing' ? (
              <View style={styles.waitingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.waitingText}>{t('collect.waiting')}</Text>
              </View>
            ) : qrDisabled ? (
              <Text style={styles.walletNote}>{describePaymentsError(
                new PaymentsApiError('PAYMENT_PROVIDER_DISABLED', '', 503),
              )}</Text>
            ) : (
              <PaymentAction
                label={t('collect.qr')}
                icon="qr_code"
                onPress={() => {
                  collect(trip, 'ONLINE_QR').catch(() => undefined);
                }}
                loading={busy === 'ONLINE_QR'}
                disabled={busy !== null}
                primary
              />
            )}
            <PaymentAction
              label={
                availability.kind === 'processing'
                  ? t('collect.switchToCash')
                  : t('collect.cash')
              }
              onPress={() => confirmCash(trip)}
              icon="payments"
              disabled={busy !== null}
              loading={busy === 'CASH'}
            />
            {cashFee > 0 ? (
              <View style={styles.walletNotice}>
                <Text style={styles.walletNote}>
                  {t('collect.cashFeeNote', { fee: money(cashFee) })}
                </Text>
                {balancePaise !== null ? (
                  <Text style={[styles.walletNote, styles.walletBalance]}>
                    {t('collect.walletBalance', {
                      balance: money(balancePaise),
                    })}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {shortfall !== null && balancePaise !== null ? (
              <>
                <Text style={styles.note}>
                  {t('collect.walletShort', {
                    balance: money(balancePaise),
                    fee: money(cashFee),
                  })}
                </Text>
                <SecondaryButton
                  label={t('collect.recharge')}
                  onPress={goToRecharge}
                />
              </>
            ) : null}
          </View>
        ) : availability.kind === 'paid' ? (
          <View style={styles.card}>
            <Text style={styles.note}>
              {availability.prepaid
                ? t('collect.prepaid')
                : t('collect.alreadyPaid')}
            </Text>
            <PrimaryButton
              label={t('collect.done')}
              onPress={() => navigation.goBack()}
            />
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.note}>
              {availability.kind === 'awaiting_customer'
                ? t('collect.awaitingCustomer')
                : availability.kind === 'nothing_due'
                ? t('collect.nothingDue')
                : availability.stage === 'PICKUP'
                ? t('collect.notYetPickup')
                : trip.payment.stops.length > 0
                ? t('collect.notYetDrop')
                : t('collect.notYetDelivery')}
            </Text>
            <SecondaryButton
              label={t('collect.refresh')}
              onPress={() => {
                loadTrip().catch(() => undefined);
              }}
            />
          </View>
        )}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <AppHeader
        title={t('collect.title')}
        onBackPress={() => navigation.goBack()}
        showDivider
        titleAlign="left"
      />
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {renderBody()}
      </ScrollView>
      {cashDue && cashTrip && (
        <Modal
          transparent
          animationType="fade"
          onRequestClose={closeCashConfirmation}
        >
          <SafeAreaView style={styles.confirmOverlay}>
            <View accessibilityViewIsModal style={styles.confirmDialog}>
              <ScrollView
                bounces={false}
                style={styles.confirmScroll}
                contentContainerStyle={styles.confirmContent}
              >
                <View style={styles.confirmHeader}>
                  <View style={styles.confirmIcon}>
                    <Icon name="payments" size={20} color={colors.homeGreen} />
                  </View>
                  <Text style={styles.confirmTitle} accessibilityRole="header">
                    {t('collect.confirmCashTitle')}
                  </Text>
                </View>
                <View style={styles.confirmSummary}>
                  <View style={styles.row}>
                    <Text style={styles.confirmRowLabel}>
                      {t('collect.cash')}
                    </Text>
                    <Text style={styles.confirmAmount}>
                      {money(cashDue.amountPaise)}
                    </Text>
                  </View>
                  {cashDue.cashFeePaise !== null &&
                    cashDue.cashFeePaise > 0 && (
                      <>
                        <View style={styles.divider} />
                        <View style={styles.row}>
                          <Text style={styles.confirmRowLabel}>
                            {t('collect.walletDeduction')}
                          </Text>
                          <Text style={styles.rowValue}>
                            {money(cashDue.cashFeePaise)}
                          </Text>
                        </View>
                      </>
                    )}
                </View>
                {cashDue.cashFeePaise !== null && cashDue.cashFeePaise > 0 && (
                  <Text style={styles.walletNote}>
                    {t('collect.confirmWalletFee')}
                  </Text>
                )}
                {cashFeeShortfall !== null &&
                  balancePaise !== null &&
                  cashDue.cashFeePaise !== null && (
                    <Text style={styles.note}>
                      {t('collect.walletShort', {
                        balance: money(balancePaise),
                        fee: money(cashDue.cashFeePaise),
                      })}
                    </Text>
                  )}
                <View style={styles.confirmActions}>
                  <View style={styles.confirmCancel}>
                    <PaymentAction
                      label={t('common.cancel')}
                      onPress={closeCashConfirmation}
                      disabled={busy !== null}
                      loading={false}
                    />
                  </View>
                  <View style={styles.confirmSubmit}>
                    <PaymentAction
                      label={t('collect.confirmCash')}
                      onPress={() => {
                        closeCashConfirmation();
                        collect(cashTrip, 'CASH').catch(() => undefined);
                      }}
                      disabled={busy !== null}
                      loading={false}
                      primary
                    />
                  </View>
                </View>
              </ScrollView>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  body: { backgroundColor: colors.background },
  content: {
    padding: spacing.containerPadding,
    paddingBottom: spacing.xxl,
    gap: 14,
  },
  center: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.homeBorder,
    borderRadius: 14,
    padding: spacing.containerPadding,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  stage: { backgroundColor: colors.homeMint },
  label: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
  },
  amountLarge: {
    ...typography.displaySm,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '600',
    color: colors.primary,
  },
  reference: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.homeBorder,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
  },
  rowValue: {
    ...typography.dataMono,
    color: colors.onSurface,
  },
  rowValueStrong: {
    ...typography.headlineSm,
    color: colors.primary,
  },
  actions: {
    gap: spacing.gutter,
  },
  action: {
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  actionPrimary: { backgroundColor: '#087A51', borderColor: '#087A51' },
  actionMuted: { opacity: 0.58 },
  actionLabel: {
    ...typography.bodyMd,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
  walletNotice: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 10,
    padding: spacing.gutter,
    gap: 4,
  },
  walletNote: { ...typography.labelSm, color: colors.onSurfaceVariant },
  walletBalance: { fontWeight: '600' },
  confirmOverlay: {
    flex: 1,
    padding: 22,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(3, 7, 29, 0.42)',
  },
  confirmDialog: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '100%',
    flexShrink: 1,
    borderRadius: 18,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  confirmContent: { padding: 18, gap: 14 },
  confirmScroll: { flexGrow: 0, flexShrink: 1 },
  confirmHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  confirmIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.homeMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    ...typography.headlineSm,
    color: colors.primary,
    flexShrink: 1,
  },
  confirmSummary: {
    padding: 12,
    gap: 10,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.homeBorder,
    borderRadius: 12,
  },
  confirmRowLabel: {
    ...typography.bodyMd,
    color: colors.primary,
    flexShrink: 1,
    marginRight: 8,
  },
  confirmAmount: { ...typography.headlineSm, color: colors.primary },
  confirmActions: { flexDirection: 'row', gap: 10 },
  confirmCancel: { flex: 2 },
  confirmSubmit: { flex: 3 },
  errorBlock: {
    gap: spacing.xs,
  },
  note: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
  },
  noteCenter: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  qrTitle: {
    ...typography.headlineSm,
    color: colors.onSurface,
    textAlign: 'center',
  },
  qrImage: {
    alignSelf: 'center',
  },
  waitingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  waitingText: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
  },
  paidHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  paidCopy: { flex: 1, minWidth: 0, gap: 4 },
  paidIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.homeMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paidTitle: {
    ...typography.headlineSm,
    color: colors.primary,
  },
});

export default CollectPaymentScreen;
