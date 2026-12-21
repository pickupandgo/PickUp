import React, { useState, useCallback, useRef, useEffect, useSyncExternalStore } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing } from '../../theme';
import { EarningsCard } from '../../components/molecules/EarningsCard';
import { WalletCard } from '../../components/molecules/WalletCard';
import Icon from '../../components/atoms/Icon';
import { openDeviceSettings } from '../../services/supportContact';
import { GoLiveSheet } from '../../components/organisms/GoLiveSheet';
import { GoOfflineSheet } from '../../components/organisms/GoOfflineSheet';
import { incomingOffers } from '../../services/trip/incomingOfferRuntime';
import { useConnectionHealth } from '../../hooks/useConnectionHealth';
import { useDriverLocation } from '../../location';
import { TrackingService } from '../../services/tracking/TrackingService';
import type { HomeScreenProps } from '../../types/navigation';
import type { ActiveTrip, TripStop } from '../../types/trip';
import { useIncomingDriverDispatch as useDriverDispatch } from '../../hooks/useIncomingDriverDispatch';
import { useHomeDashboard } from '../../hooks/useHomeDashboard';
import { HomeBrandMark, HomeDeliveryArtwork } from '../../components/molecules/HomeArtwork';
import { CurrentVehicleCard } from '../../components/molecules/CurrentVehicleCard';
import { useTripResource } from '../../hooks/useActiveTrip';
import { TripController } from '../../services/trip/TripController';
import { useCollectableTrips } from '../../hooks/useCollectableTrips';
import { CollectPaymentBanner } from '../../components/molecules/CollectPaymentBanner';
import type { DriverTripDto } from '../../services/payments/collectionsDto';
import { useI18n } from '../../i18n';
import { notificationInbox } from '../../services/notifications/NotificationInbox';
import { getCurrentDriverId } from '../../services/engine/dispatch';
import { EngineApiError } from '../../services/engine/engineClient';
import { describeTripError } from '../../services/trip/tripErrors';
import { LocationService } from '../../location/LocationService';
import { fareText } from '../../services/payments/money';

export type DriverMode = 'offline' | 'searching' | 'active_trip';

export interface DriverHomeScreenProps {
  readonly navigation: HomeScreenProps<'DriverHome'>['navigation'];
  readonly testID?: string;
}

interface TimelineRowProps {
  readonly stop: TripStop;
  readonly dropNumber: number;
  readonly isLast: boolean;
}

const TimelineRow: React.FC<TimelineRowProps> = ({
  stop,
  dropNumber,
  isLast,
}) => {
  const { t } = useI18n();
  const isCompleted = stop.status === 'completed';
  const isCurrent = stop.status === 'current';
  const failureLabel =
    stop.engineStatus === 'CANCELLED'
      ? 'common.cancelled'
      : stop.engineStatus === 'UNDELIVERED'
      ? 'trip.undeliveredStatus'
      : stop.engineStatus === 'DELIVERY_FAILED'
      ? 'trip.deliveryFailureStatus'
      : null;
  const markerColor = failureLabel
    ? colors.error
    : isCompleted
    ? colors.homeGreen
    : isCurrent
    ? colors.onPrimary
    : colors.onSurfaceVariant;

  return (
    <View style={styles.tlRow}>
      <View style={styles.tlDotCol}>
        <View
          style={[
            styles.tlMarker,
            isCurrent && styles.tlMarkerCurrent,
            isCompleted && styles.tlMarkerDone,
            failureLabel && styles.tlMarkerFailed,
          ]}
        >
          {failureLabel || isCompleted || stop.type === 'pickup' ? (
            <Icon
              name={
                failureLabel ? 'outlined_flag' : isCompleted ? 'check' : 'place'
              }
              color={markerColor}
              size={16}
            />
          ) : (
            <Text
              style={[styles.tlNumber, isCurrent && styles.tlNumberCurrent]}
            >
              {dropNumber}
            </Text>
          )}
        </View>
        {!isLast && <View style={styles.timelineLine} />}
      </View>
      <View style={[styles.tlTextCol, !isLast && styles.tlRowSpacing]}>
        <Text
          style={[styles.tlName, isCurrent && styles.tlNameCurrent]}
          numberOfLines={2}
        >
          {stop.label}
        </Text>
        {failureLabel && (
          <Text style={styles.tlFailure}>{t(failureLabel)}</Text>
        )}
      </View>
    </View>
  );
};

const ActiveTripHero: React.FC<{ trip: ActiveTrip; onOpen: () => void }> = ({
  trip,
  onOpen,
}) => {
  const { t } = useI18n();
  const stops = trip.stops;
  const currentStop =
    stops[trip.currentStopIndex] ??
    stops.find(s => s.status === 'current') ??
    stops[0];
  const pickup = stops.find(stop => stop.type === 'pickup');
  const drops = stops.filter(stop => stop.type !== 'pickup');
  const drop =
    currentStop && currentStop.type !== 'pickup' ? currentStop : drops[0];
  const preview = [pickup, drop].filter((stop): stop is TripStop => !!stop);

  const distanceKm = currentStop?.distanceKm ?? trip.totalDistanceKm;
  const etaMinutes = currentStop?.etaMinutes;
  const title =
    trip.engineStatus === 'DELIVERED'
      ? t('home.allStopsFinished')
      : currentStop?.label ?? t('trip.currentStopStatus');

  return (
    <View style={styles.heroCard}>
      <View style={styles.heroHeader}>
        <View style={styles.availabilityStatus}>
          <View style={[styles.statusDot, styles.statusDotOnline]} />
          <Text style={styles.statusLabel}>{t('home.onTrip')}</Text>
        </View>
        {distanceKm != null || etaMinutes != null ? (
          <Text style={styles.heroDistance}>
            {distanceKm != null ? `${distanceKm} km` : ''}
            {etaMinutes != null
              ? `${distanceKm != null ? ' · ' : ''}${etaMinutes} min away`
              : ''}
          </Text>
        ) : null}
      </View>
      <Text style={styles.heroTitle} numberOfLines={2}>
        {title}
      </Text>
      {preview.length > 0 && (
        <View>
          {preview.map((stop, index) => (
            <TimelineRow
              key={stop.id}
              stop={stop}
              dropNumber={stop.sequence ?? drops.indexOf(stop) + 1}
              isLast={index === preview.length - 1}
            />
          ))}
        </View>
      )}
      <View style={styles.fareRow}>
        <Text style={styles.earningLabel}>{t('home.customerFare')}</Text>
        <Text style={styles.earningAmount}>{fareText(trip.payablePaise)}</Text>
      </View>
      <Pressable
        style={({ pressed }) => [
          styles.openTripBtn,
          pressed && styles.buttonPressed,
        ]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t('home.openTrip')}
      >
        <Text style={styles.openTripText}>{t('home.openTrip')}</Text>
        <Icon name="arrow_forward" size={16} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
};

// ─── Screen ────────────────────────────────────────────────────────

export const DriverHomeScreen: React.FC<DriverHomeScreenProps> = ({ navigation, testID }) => {
  const { requestPermission } = useDriverLocation(false);
  const { t } = useI18n();
  const recovery = useTripResource(undefined, false);
  const activeTrip = recovery.trip;
  const dashboard = useHomeDashboard(`${activeTrip?.id ?? ''}:${activeTrip?.status ?? ''}`);
  const collectable = useCollectableTrips();
  const otherCollections = activeTrip
    ? collectable.filter(payment =>
      payment.tripId !== activeTrip.paymentTripId &&
      (!activeTrip.externalRef || payment.externalRef !== activeTrip.externalRef),
    )
    : collectable;
  const tracking = TrackingService.getInstance();
  const online = useSyncExternalStore(tracking.subscribeOnline, tracking.getOnline);
  const unconfirmed = useSyncExternalStore(tracking.subscribeOnline, tracking.getUnconfirmed ?? (() => false));
  const offlinePending = useSyncExternalStore(tracking.subscribeOnline, tracking.getOfflinePending ?? (() => false));
  const connectionHealth = useConnectionHealth((online && !offlinePending) || !!activeTrip);
  const offerState = useSyncExternalStore(incomingOffers.subscribe, incomingOffers.getSnapshot);
  const [sheetMode, setSheetMode] = useState<'none' | 'go_live' | 'go_offline'>('none');
  const [availabilityConfirmed, setAvailabilityConfirmed] = useState(true);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [openLocationSettings, setOpenLocationSettings] = useState(false);
  const availabilityLock = useRef(false);
  const availabilityTarget = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);


  const handleToggleLive = useCallback((value: boolean) => {
    setSheetMode(value ? 'go_live' : 'go_offline');
  }, []);

  const updateAvailability = useCallback(async (value: boolean) => {
    if (availabilityLock.current) return;
    const uid = getCurrentDriverId();
    if (!uid) { setAvailabilityError('Please sign in again.'); return; }
    const current = () => mounted.current && getCurrentDriverId() === uid;
    availabilityLock.current = true; availabilityTarget.current = value;
    setAvailabilityBusy(true); setAvailabilityError(null); setOpenLocationSettings(false);
    let attemptedServer = false, acknowledged = false;
    try {
      if (value) {
        const permission = await requestPermission();
        if (!current()) return;
        if (permission === 'permanently_denied') {
          setOpenLocationSettings(true);
          throw new Error('Enable precise location in Permissions → Location.');
        }
        if (permission !== 'granted')
          throw new Error('Precise location permission is required to go live.');
        if (!await LocationService.isProviderEnabled())
          throw new Error('Turn on location services before going live.');
        if (!current()) return;
      }
      if (!current()) return;
      attemptedServer = true;
      await TrackingService.getInstance().setOnline(value);
      acknowledged = true;
      if (!current()) return;
      setAvailabilityConfirmed(true);
    } catch (cause) {
      if (!current()) return;
      if (!value && tracking.getOfflinePending?.()) {
        setAvailabilityConfirmed(true);
        return;
      }
      if (cause instanceof EngineApiError && cause.code === 'DRIVER_BUSY') {
        setAvailabilityConfirmed(true);
        TripController.getInstance().loadInitialTrip().catch(() => {});
      } else if (attemptedServer && !acknowledged && (!(cause instanceof EngineApiError) || cause.status === 0 || cause.status >= 500)) {
        setAvailabilityConfirmed(false); // An unanswered write is neither confirmed Online nor Offline.
      }
      setAvailabilityError(cause instanceof EngineApiError ? describeTripError(cause, t) :
        cause instanceof Error ? cause.message : 'Availability could not be confirmed. Please retry.');
    } finally {
      availabilityLock.current = false;
      if (current()) setAvailabilityBusy(false);
    }
  }, [requestPermission, t, tracking]);

  const confirmToggleLive = useCallback((value: boolean) => {
    setSheetMode('none'); void updateAvailability(value);
  }, [updateAvailability]);

  const handleNotifications = useCallback(() => {
    navigation.navigate('Notifications');
  }, [navigation]);

  const handleRecharge = useCallback(() => {
    // initial: false keeps the wallet screen underneath, so back and "Back to wallet" land there.
    navigation.getParent()?.navigate('WalletTab', { screen: 'Recharge', initial: false });
  }, [navigation]);

  const handleDetails = useCallback(() => {
    navigation.getParent()?.navigate('EarningsTab', { screen: 'EarningsHistory' });
  }, [navigation]);

  const handleCollect = useCallback(
    (trip: DriverTripDto) => navigation.navigate('CollectPayment', { tripId: trip.tripId }),
    [navigation],
  );

  const handleOpenTrip = useCallback(() => {
    if (activeTrip) {
      navigation.navigate('ActiveTrip', { tripId: activeTrip.id });
    }
  }, [navigation, activeTrip]);

  const isLive = online;
  // Recovering a trip does not require opting in to new offers / Go Live.
  const mode: DriverMode = activeTrip ? 'active_trip' : isLive && !unconfirmed && availabilityConfirmed && !availabilityBusy && recovery.status === 'ready' ? 'searching' : 'offline';

  // Advertise availability + poll for offers only while live and not already on a trip.
  useDriverDispatch({ enabled: mode === 'searching' });
  const dispatchError = offerState.error;
  // Only animate the native refresh indicator for a deliberate pull.
  // Focus, reconnect and trip changes already update the individual cards.
  const [pulling, setPulling] = useState(false);
  const refreshHome = () => {
    const refresh = dashboard.refresh().catch(() => {});
    if (recovery.status === 'error') {
      void TripController.getInstance().loadInitialTrip().catch(() => {});
    }
    return refresh;
  };
  const onPull = () => {
    setPulling(true);
    void refreshHome().finally(() => setPulling(false));
  };
  const resumeDispatch = () => { void incomingOffers.refresh(); };

  const statusLabel = availabilityBusy ? 'Updating...' : offlinePending ? 'Offline pending' : unconfirmed || !availabilityConfirmed ? 'Unconfirmed' :
    isLive ? "You're online" : "You're offline";
  const canToggle = (isLive || recovery.status === 'ready') && !availabilityBusy;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']} testID={testID}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <HomeBrandMark />
          <View>
            <Text style={styles.headerTitle}>Multiple Ride</Text>
            <Text style={styles.headerSubtitle}>Partner</Text>
          </View>
        </View>
        <Pressable onPress={handleNotifications} style={styles.headerBell} accessibilityRole="button" accessibilityLabel="Notifications">
          <Icon name="notifications_none" size={23} color={colors.primary} />
          <UnreadNotificationDot />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}>
        <View style={styles.content}>
          {((isLive && !offlinePending) || activeTrip) && connectionHealth !== 'CONNECTED' ? <Text style={styles.heroSubtitle} accessibilityLiveRegion="polite">{connectionHealth === 'STALE' ? 'Location connection stale' : connectionHealth === 'RECONNECTING' ? 'Reconnecting' : 'Waiting for location connection'}</Text> : null}
          <CollectPaymentBanner trips={otherCollections} onPress={handleCollect} />

          {availabilityError || dispatchError ? (
            <Pressable accessibilityRole="button" disabled={availabilityBusy} onPress={() => {
              if (openLocationSettings) {
                setAvailabilityError(null);
                setOpenLocationSettings(false);
                void openDeviceSettings();
              } else if (availabilityError) void updateAvailability(availabilityTarget.current);
              else resumeDispatch();
            }}>
              <Text style={{ ...typography.bodyMd, color: colors.error }} accessibilityRole="alert">
                {availabilityError ?? dispatchError} {openLocationSettings ? 'Open settings' : 'Tap to retry.'}
              </Text>
            </Pressable>
          ) : null}

          {recovery.status === 'error' && !offlinePending ? (
            <Pressable accessibilityRole="button" onPress={refreshHome}>
              <Text style={{ ...typography.bodyMd, color: colors.error }} accessibilityRole="alert">
                Could not refresh trip status. Tap to retry.
              </Text>
            </Pressable>
          ) : null}

          {activeTrip ? (
            <View>
              <ActiveTripHero trip={activeTrip} onOpen={handleOpenTrip} />
              {offlinePending ? (
                <Text style={styles.afterTripAction}>Offline pending. Tracking continues for this trip.</Text>
              ) : isLive ? (
                <Pressable accessibilityRole="button" disabled={availabilityBusy}
                  onPress={() => handleToggleLive(false)} style={styles.afterTripAction}>
                  <Text style={styles.afterTripLabel}>Go offline after this trip</Text>
                </Pressable>
              ) : (
                <Text style={styles.afterTripAction}>Offline after this trip</Text>
              )}
            </View>
          ) : (
            <View>
              <View style={styles.availabilityRow}>
                <View style={styles.availabilityStatus}>
                  <View style={[styles.statusDot, isLive && !unconfirmed && availabilityConfirmed && styles.statusDotOnline]} />
                  <Text style={styles.statusLabel} accessibilityLiveRegion="polite">{statusLabel}</Text>
                </View>
                <View style={styles.availabilityDivider} />
                <Pressable testID="home-availability-toggle" accessibilityRole="button"
                  accessibilityLabel={isLive ? 'Go offline' : 'Go online'}
                  accessibilityState={{ disabled: !canToggle, busy: availabilityBusy }}
                  onPress={canToggle ? () => handleToggleLive(!isLive) : undefined}
                  disabled={!canToggle}
                  style={({ pressed }) => [styles.onlineButton, !canToggle && styles.buttonDisabled, pressed && styles.buttonPressed]}>
                  <Icon name="power_settings_new" size={17} color={colors.onPrimary} />
                  <Text style={styles.onlineButtonText}>{availabilityBusy ? 'Updating...' : isLive ? 'Go offline' : 'Go online'}</Text>
                </Pressable>
              </View>
              <Text style={styles.availabilityCaption}>
                {offlinePending ? 'Location paused. Retrying Offline when connected.' : mode === 'searching' ? t('home.availableNearby') : unconfirmed ? 'Checking availability with the server.' : isLive ? 'Waiting for trip status.' : 'Go online to receive trip requests.'}
              </Text>
            </View>
          )}
          {!activeTrip && <HomeDeliveryArtwork />}

          {/* Vehicle */}
          <CurrentVehicleCard compact resource={dashboard.vehicle}
            onRetry={refreshHome}
            onManage={() => navigation.getParent()?.navigate('AccountTab', { screen: 'VehicleStatus' })} />

          {/* Earnings + Wallet */}
          <View style={styles.dashboardRow}>
            <EarningsCard compact
              label="Today's earnings"
              amount={dashboard.today.data ? dashboard.today.data.netAmountPaise / 100 : null}
              currency="₹"
              tripCount={dashboard.today.data?.completedTripCount}
              loading={dashboard.today.loading}
              error={dashboard.today.error}
              onDetailsPress={handleDetails}
            />
            <WalletCard compact
              label="Wallet balance"
              rechargeLabel={activeTrip ? 'Recharge' : 'Recharge +'}
              balance={dashboard.wallet.data?.balance ?? null}
              currency={dashboard.wallet.data?.currency ?? '₹'}
              minimumBalance={dashboard.wallet.data?.minimumBalance ?? null}
              loading={dashboard.wallet.loading}
              error={dashboard.wallet.error}
              onRechargePress={handleRecharge}
            />
          </View>

          <Pressable onPress={() => navigation.navigate('Support')} accessibilityRole="button"
            accessibilityLabel="Help & support" style={({ pressed }) => [styles.supportRow, pressed && styles.buttonPressed]}>
            <Icon name="headset_mic" size={20} color={colors.primary} />
            <Text style={styles.supportLabel}>Help & support</Text>
            <Icon name="chevron_right" size={20} color={colors.onSurfaceMuted} />
          </Pressable>
        </View>
      </ScrollView>

      {sheetMode !== 'none' && (
        <Modal transparent visible animationType="slide" presentationStyle="overFullScreen"
          statusBarTranslucent navigationBarTranslucent onRequestClose={() => setSheetMode('none')}>
          <View style={styles.modalContent}>
          <Pressable style={styles.backdrop} onPress={() => setSheetMode('none')}
            accessibilityRole="button" accessibilityLabel="Dismiss availability confirmation" />
            {sheetMode === 'go_live' && (
              <GoLiveSheet
                onContinue={() => confirmToggleLive(true)}
                onCancel={() => setSheetMode('none')}
              />
            )}
            {sheetMode === 'go_offline' && (
              <GoOfflineSheet
                activeTrip={!!activeTrip}
                onGoOffline={() => confirmToggleLive(false)}
                onStayLive={() => setSheetMode('none')}
              />
            )}
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.surfaceContainerLowest },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 60, backgroundColor: colors.surfaceContainerLowest },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: colors.primary },
  headerSubtitle: { fontSize: 11, lineHeight: 15, color: colors.homeMuted },
  headerBell: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  redDot: { position: 'absolute', top: 9, right: 10, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.homeGreen, borderWidth: 1, borderColor: colors.surfaceContainerLowest },
  scrollContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24 },
  content: { gap: 16 },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 6, minHeight: 50, borderWidth: 1, borderColor: colors.homeBorder, borderRadius: 11 },
  availabilityStatus: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.homeOffline },
  statusDotOnline: { backgroundColor: colors.homeGreen },
  statusLabel: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.primary },
  availabilityDivider: { width: 1, height: 22, backgroundColor: colors.homeBorder },
  onlineButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.homeGreen, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, maxWidth: '48%' },
  onlineButtonText: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: colors.onPrimary, flexShrink: 1 },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.75 },
  availabilityCaption: { fontSize: 11, lineHeight: 16, color: colors.homeMuted, marginTop: 5 },
  afterTripAction: { ...typography.bodyMd, color: colors.onSurfaceVariant, paddingVertical: 10, textAlign: 'center' },
  afterTripLabel: { ...typography.bodyMd, color: colors.homeGreen, textAlign: 'center' },
  dashboardRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  supportRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.homeBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  supportLabel: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.primary },
  heroCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: 14,
    padding: spacing.containerPadding,
    gap: spacing.gutter,
    borderWidth: 1,
    borderColor: colors.homeBorder,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingBottom: spacing.gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.homeBorder,
  },
  heroTitle: {
    ...typography.headlineMd,
    color: colors.primary,
  },
  heroSubtitle: {
    ...typography.bodyLg,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  heroDistance: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: spacing.gutter,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.homeBorder,
  },
  earningAmount: {
    ...typography.headlineSm,
    color: colors.primary,
  },
  earningLabel: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
  },
  timelineLine: {
    flex: 1,
    width: 1,
    marginVertical: 3,
    backgroundColor: colors.outlineVariant,
  },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.gutter,
  },
  tlRowSpacing: { paddingBottom: spacing.xs },
  tlDotCol: {
    width: 24,
    alignItems: 'center',
  },
  tlMarker: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlMarkerCurrent: { backgroundColor: colors.primary },
  tlMarkerDone: { backgroundColor: colors.homeMint },
  tlMarkerFailed: { backgroundColor: colors.historyCancelledSurface },
  tlNumber: { ...typography.labelSm, color: colors.onSurfaceVariant },
  tlNumberCurrent: { color: colors.onPrimary },
  tlTextCol: { flex: 1, paddingTop: 2 },
  tlName: { ...typography.bodyMd, color: colors.primary },
  tlNameCurrent: { fontWeight: '600' },
  tlFailure: { ...typography.labelSm, color: colors.error },
  openTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    backgroundColor: '#087A51',
    borderRadius: 10,
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.xs,
  },
  openTripText: {
    ...typography.bodyMd,
    color: colors.onPrimary,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.primary, opacity: 0.4 },
  modalContent: { flex: 1, justifyContent: 'flex-end' },
});

function UnreadNotificationDot() {
  const { unreadCount,items } = useSyncExternalStore(notificationInbox.subscribe, notificationInbox.getSnapshot);
  const hasUnread=unreadCount!==null?unreadCount>0:items.some(item=>item.readAt===null);
  return hasUnread ? <View style={styles.redDot} accessibilityLabel={unreadCount===null?'Unread notifications':`${unreadCount} unread notifications`} /> : null;
}

export default DriverHomeScreen;
