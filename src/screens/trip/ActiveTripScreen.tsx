import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import Icon from '../../components/atoms/Icon';
import { CollectPaymentBanner } from '../../components/molecules/CollectPaymentBanner';
import { TestCancellationButton } from '../../components/molecules/TestCancellationButton';
import { TripLoadNotice } from '../../components/molecules/TripLoadNotice';
import { ChatUnreadBadge } from '../../components/notifications/ChatUnreadBadge';
import { MultiStopTimeline } from '../../components/organisms/MultiStopTimeline';
import { TripMapSheet } from '../../components/organisms/TripMapSheet';
import { useLiveTrip } from '../../hooks/useActiveTrip';
import { useCollectableTrips } from '../../hooks/useCollectableTrips';
import { useTripMapLayout } from '../../hooks/useTripMapLayout';
import { useTripRoute } from '../../hooks/useTripRoute';
import { useI18n } from '../../i18n';
import { useDriverLocation } from '../../location';
import { isFreshFix } from '../../location/fixPolicy';
import { DriverMap, type RouteData } from '../../map';
import { validCoordinate } from '../../map/mapViewport';
import { TrackingService } from '../../services/tracking/TrackingService';
import { TripController } from '../../services/trip/TripController';
import {
  describeTripError,
  engineStatusOf,
} from '../../services/trip/tripErrors';
import { historyVehicle } from '../../services/trip/tripHistoryPresentation';
import { colors, shadows, typography } from '../../theme';
import type { HomeScreenProps } from '../../types/navigation';
import type { TripStop } from '../../types/trip';
import { DropOTPContent } from './DropOTPScreen';
import { PickupOTPContent } from './PickupOTPScreen';

export interface ActiveTripScreenProps {
  readonly navigation: HomeScreenProps<'ActiveTrip'>['navigation'];
  readonly route: HomeScreenProps<'ActiveTrip'>['route'];
  readonly testID?: string;
}

type Panel = { type: 'stops' | 'pickup' | 'drop'; stopId?: string };
type TripAction = { label: string; onPress: () => void; disabled?: boolean };

function stopLabel(stop?: TripStop, index = 0) {
  if (!stop) return 'Stop';
  return stop.type === 'pickup' ? 'Pickup' : `Drop ${stop.sequence ?? index}`;
}

function DetailSheet({
  title,
  onClose,
  children,
  scroll = true,
  keyboardAware = false,
  compact = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  scroll?: boolean;
  keyboardAware?: boolean;
  compact?: boolean;
}) {
  // Keep Android text input in the activity window, which emits keyboard insets.
  // A separate edge-to-edge Dialog can leave the sheet behind the IME.
  const inline = keyboardAware && Platform.OS === 'android';
  useEffect(() => {
    if (!inline) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (Keyboard.isVisible()) Keyboard.dismiss();
      else onClose();
      return true;
    });
    return () => back.remove();
  }, [inline, onClose]);

  const content = (
    <KeyboardAvoidingView
      style={styles.modal}
      behavior={inline || Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Pressable
        style={[
          StyleSheet.absoluteFill,
          styles.scrim,
          compact && styles.detailLightScrim,
        ]}
        onPress={onClose}
        accessible={false}
      />
      <SafeAreaView
        edges={['bottom']}
        style={[styles.detailSheet, keyboardAware && styles.keyboardSheet]}
        accessibilityViewIsModal
      >
        {compact && <View style={styles.detailHandle} />}
        <View
          style={[styles.detailHeader, compact && styles.compactDetailHeader]}
        >
          <Text
            style={compact ? styles.detailTitle : styles.address}
            accessibilityRole="header"
          >
            {title}
          </Text>
          <Pressable
            style={styles.iconButton}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close details"
          >
            <Icon name="close" size={21} color={colors.navigationIcon} />
          </Pressable>
        </View>
        {scroll ? (
          <ScrollView
            style={styles.detailScroll}
            contentContainerStyle={styles.detailBody}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.detailScroll, styles.detailBody]}>
            {children}
          </View>
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );

  if (inline) return <View style={styles.inlineSheet}>{content}</View>;

  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {content}
    </Modal>
  );
}

export function ActiveTripScreen(props: ActiveTripScreenProps) {
  return <ActiveTrip key={props.route.params.tripId} {...props} />;
}

function ActiveTrip({ navigation, route, testID }: ActiveTripScreenProps) {
  const { tripId } = route.params;
  const { t } = useI18n();
  const focused = useIsFocused();
  const mapLayout = useTripMapLayout();
  const location = useDriverLocation();
  const trip = useLiveTrip(tripId);
  const road = useTripRoute({ tripId, currentStopOnly: true });
  const collectable = useCollectableTrips();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [completionPending, setCompletionPending] = useState(false);
  const [navigationStopId, setNavigationStopId] = useState<string | null>(null);
  const running = useRef(false);

  const status = trip ? engineStatusOf(trip) : null;
  const index = trip?.currentStopIndex ?? 0;
  const stop = trip?.stops[index];
  const onDelivery = status === 'IN_TRANSIT' || status === 'DROP_PROGRESS';
  const moving =
    status === 'DRIVER_ASSIGNED' ||
    (onDelivery && stop?.engineStatus === 'IN_TRANSIT');
  const navigating = moving && !!stop && navigationStopId === stop.id;
  const freshFix = isFreshFix(location.currentLocation)
    ? location.currentLocation
    : undefined;
  const mapLocation = navigating
    ? freshFix
    : location.currentLocation ?? undefined;
  const visibleRoute = navigating && !freshFix ? null : road.route;
  useEffect(() => {
    if (!navigating) {
      if (status && navigationStopId) setNavigationStopId(null);
      return;
    }
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      setNavigationStopId(null);
      return true;
    });
    return () => back.remove();
  }, [navigating, navigation, navigationStopId, status]);

  const routeData = useMemo<RouteData | undefined>(
    () =>
      trip
        ? {
            polylinePoints: visibleRoute?.polylinePoints ?? [],
            bounds: visibleRoute?.bounds,
            stops: trip.stops.map((point, i) => ({
              id: point.id,
              type: point.type === 'pickup' ? 'pickup' : 'drop',
              coordinate: {
                latitude: point.latitude,
                longitude: point.longitude,
              },
              isCurrent: i === index,
              completed: point.status === 'completed',
              label:
                point.type === 'pickup'
                  ? undefined
                  : String(point.sequence ?? i),
            })),
          }
        : undefined,
    [trip, visibleRoute, index],
  );

  const closePanel = () => {
    Keyboard.dismiss();
    setPanel(null);
  };

  if (!trip)
    return (
      <TripLoadNotice tripId={tripId} onHome={() => navigation.popToTop()} />
    );

  const controller = TripController.getInstance();
  const cancelled = status === 'CANCELLED';
  const completed = status === 'COMPLETED';
  const delivered = status === 'DELIVERED';
  const showSummary = () => navigation.navigate('TripCompleted', { tripId });

  const run = async (work: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError(describeTripError(reason, t));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const collect = (backendTripId: string) => {
    closePanel();
    navigation.navigate('CollectPayment', { tripId: backendTripId });
  };
  const collectForDrop = (backendTripId: string) => {
    Keyboard.dismiss();
    // Keep the selected drop. Its panel remounts on focus and reloads the payment gate.
    navigation.navigate('CollectPayment', { tripId: backendTripId });
  };
  const chat = () =>
    navigation.navigate('ActiveTripChat', {
      tripId,
      paymentTripId: trip.paymentTripId ?? undefined,
    });
  const openDrop = () => setPanel({ type: 'drop', stopId: stop?.id });
  const passenger = trip.vehicleCategory === 'PASSENGER_BIKE' || trip.vehicleCategory === 'PASSENGER_AUTO';
  const takePhoto = () => {
    if (!stop) return;
    if (passenger) void run(() => controller.confirmDropDelivery(tripId, stop.id));
    else navigation.navigate('DeliveryProofCamera', { tripId, stopId: stop.id });
  };
  const refresh = () => run(() => controller.refreshTrip(tripId));

  if (cancelled || completed) {
    return (
      <SafeAreaView style={styles.terminal} testID={testID}>
        <Text style={styles.address}>
          {cancelled ? t('trip.cancelled') : 'Trip completed'}
        </Text>
        <Pressable
          style={styles.mainButton}
          accessibilityRole="button"
          onPress={cancelled ? () => navigation.popToTop() : showSummary}
        >
          <Text style={styles.mainText}>
            {cancelled ? t('trip.backHome') : t('trip.viewSummary')}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const pickupArrived = status === 'DRIVER_ARRIVED';
  const dropArrived =
    onDelivery && stop?.type !== 'pickup' && stop?.engineStatus === 'ARRIVED';
  const verifyingDrop = dropArrived && !stop?.otpVerified;
  const failed = onDelivery && stop?.engineStatus === 'DELIVERY_FAILED';
  const failedOrPending = failed || completionPending;
  let action: TripAction = { label: t('trip.refresh'), onPress: refresh };
  if (status === 'DRIVER_ASSIGNED') {
    action = {
      label: 'I’ve arrived',
      onPress: () => run(() => controller.arriveAtPickup(tripId)),
      disabled: stop?.type !== 'pickup',
    };
  } else if (pickupArrived) {
    action = {
      label: 'Verify pickup OTP',
      onPress: () => setPanel({ type: 'pickup' }),
    };
  } else if (status === 'PICKUP_VERIFIED') {
    action = {
      label: t('trip.startTrip'),
      onPress: () => run(() => controller.startTrip(tripId)),
    };
  } else if (delivered) {
    action = {
      label: t('trip.completeTrip'),
      onPress: () =>
        run(async () => {
          const result = await controller.completeTrip(tripId);
          const confirmed =
            result.completion !== 'PENDING' &&
            engineStatusOf(result.trip) === 'COMPLETED';
          setCompletionPending(!confirmed);
          if (confirmed && navigation.isFocused()) showSummary();
        }),
    };
  } else if (stop && stop.type !== 'pickup' && (moving || failed)) {
    action = {
      label: failed ? t('trip.retryDelivery') : 'I’ve arrived',
      onPress: () => run(() => controller.arriveAtDrop(tripId, stop.id)),
    };
  } else if (dropArrived) {
    action = stop?.otpVerified
      ? { label: passenger ? 'Confirm destination' : t('trip.takePhoto'), onPress: takePhoto }
      : { label: passenger ? 'Verify destination' : 'Verify delivery', onPress: openDrop };
  }

  const retryRoute = async () => {
    if (!freshFix || road.error?.code === 'GPS_UNAVAILABLE') {
      try {
        if (location.permissionState !== 'granted')
          await location.requestPermission();
        await TrackingService.getInstance().recover();
        await location.getCurrentLocation();
      } catch {
        /* Location hook reports the latest fix and permission state. */
      }
    }
    road.retry();
  };
  const startNavigation = () => {
    if (!validCoordinate(stop)) return;
    setNavigationStopId(stop.id);
    if (!freshFix || road.error) void retryRoute();
  };

  const address = stop?.address?.trim() || 'Address unavailable';
  const comma = address.indexOf(',');
  const addressTitle = comma < 0 ? address : address.slice(0, comma).trim();
  const addressLine = comma < 0 ? '' : address.slice(comma + 1).trim();
  const label = passenger && stop?.type === 'drop' ? 'Destination' : stopLabel(stop, index);
  const routeStatus = visibleRoute
    ? `${Math.ceil(visibleRoute.totalDurationSeconds / 60)} min · ${(
        visibleRoute.totalDistanceMeters / 1000
      ).toFixed(1)} km`
    : navigating && !freshFix
    ? 'Waiting for GPS…'
    : road.isLoading
    ? 'Finding road route…'
    : 'Route unavailable';
  const routeRetry = (
    <Pressable
      style={styles.linkButton}
      accessibilityRole="button"
      onPress={retryRoute}
    >
      <Text style={styles.link}>
        {location.permissionState !== 'granted'
          ? 'Enable location'
          : 'Retry route'}
      </Text>
    </Pressable>
  );
  const caption = delivered
    ? 'All stops finished'
    : moving
    ? `Next stop · ${label}`
    : failed
    ? 'Delivery issue'
    : pickupArrived
    ? 'At pickup'
    : status === 'PICKUP_VERIFIED'
    ? 'Pickup verified'
    : `Current stop · ${label}`;
  const tripCollections = collectable.filter(
    value => value.tripId === trip.paymentTripId,
  );
  const activePanel =
    !focused || (panel?.type === 'pickup' && !pickupArrived)
      ? null
      : panel?.type === 'drop' && (!dropArrived || panel.stopId !== stop?.id)
      ? null
      : panel;

  return (
    <View style={styles.screen} testID={testID}>
      <DriverMap
        currentLocation={mapLocation}
        routeData={routeData}
        cameraScopeKey={`${tripId}:${stop?.id ?? ''}`}
        heading={
          navigating && !(freshFix && freshFix.speed >= 1.5)
            ? undefined
            : mapLocation?.bearing
        }
        viewportPadding={mapLayout.viewportPadding}
        activeTripStyle
        showControls
        showOverview={navigating}
        navigationMode={navigating}
        vehicleCategory={trip.vehicleCategory}
        fitCurrentStop
        followDriver
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={styles.top}
        pointerEvents="box-none"
        onLayout={mapLayout.onTopLayout}
      >
        <View style={styles.topRow} pointerEvents="box-none">
          <Pressable
            style={styles.back}
            onPress={
              navigating
                ? () => setNavigationStopId(null)
                : () => navigation.popTo('DriverHome')
            }
            accessibilityRole="button"
            accessibilityLabel={navigating ? 'Exit navigation' : 'Back to Home'}
          >
            <Icon name="arrow_back" size={20} color={colors.primary} />
          </Pressable>
          <View style={styles.status}>
            <View style={styles.dot} />
            <Text style={styles.statusText}>
              {navigating ? 'Navigating' : 'On trip'}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <TripMapSheet
        onHeightChange={mapLayout.onSheetHeight}
        footerOnly={navigating}
        footer={
          <>
            {navigating && (
              <View style={[styles.line, styles.navigationSummary]}>
                <View style={styles.fill}>
                  <Text style={styles.address} numberOfLines={1}>
                    {label} · {addressTitle}
                  </Text>
                  <Text style={styles.caption}>{routeStatus}</Text>
                </View>
                {(!freshFix || road.error) && routeRetry}
              </View>
            )}
            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            <View style={[styles.footer, dropArrived && styles.dropFooter]}>
              {!delivered && (
                <>
                  <Pressable
                    style={[
                      styles.iconButton,
                      dropArrived && styles.contactButton,
                      styles.inactive,
                    ]}
                    disabled
                    accessibilityRole="button"
                    accessibilityLabel="Calling unavailable"
                    accessibilityState={{ disabled: true }}
                  >
                    <Icon name="call" size={21} color={colors.navigationIcon} />
                  </Pressable>
                  <Pressable
                    style={[
                      styles.iconButton,
                      dropArrived && styles.contactButton,
                    ]}
                    onPress={chat}
                    accessibilityRole="button"
                    accessibilityLabel="Chat with customer"
                  >
                    <Icon
                      name="chat_bubble_outline"
                      size={21}
                      color={colors.navigationIcon}
                    />
                    <ChatUnreadBadge backendTripId={trip.paymentTripId} />
                  </Pressable>
                </>
              )}
              <Pressable
                style={[
                  styles.mainButton,
                  styles.fill,
                  verifyingDrop && styles.verifyButton,
                  (busy || action.disabled) && styles.inactive,
                ]}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                accessibilityState={{
                  busy,
                  disabled: busy || !!action.disabled,
                }}
                onPress={action.onPress}
                disabled={busy || action.disabled}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} size="small" />
                ) : (
                  <>
                    {verifyingDrop && (
                      <Icon
                        name="verified"
                        size={19}
                        color={colors.onPrimary}
                      />
                    )}
                    <Text
                      style={[
                        styles.mainText,
                        verifyingDrop && styles.verifyText,
                      ]}
                    >
                      {action.label}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </>
        }
      >
        <View style={styles.line}>
          {dropArrived ? (
            <View style={[styles.dropHeading, styles.fill]}>
              <View style={styles.dropPin}>
                <Icon name="place" size={17} color={colors.homeGreen} />
              </View>
              <Text style={styles.dropLabel}>{label}</Text>
            </View>
          ) : (
            <Text style={[styles.caption, styles.fill]}>{caption}</Text>
          )}
          <Pressable
            style={[styles.linkButton, dropArrived && styles.stopsChip]}
            onPress={() => setPanel({ type: 'stops' })}
            accessibilityRole="button"
            accessibilityLabel="All stops"
          >
            <Text style={dropArrived ? styles.stopsChipText : styles.caption}>
              {trip.stops.length} stops
            </Text>
            <Icon
              name="chevron_right"
              size={15}
              color={colors.onSurfaceMuted}
            />
          </Pressable>
        </View>
        {!delivered && (
          <>
            <Text
              style={[styles.address, dropArrived && styles.dropAddress]}
              numberOfLines={2}
            >
              {addressTitle}
            </Text>
            {addressLine ? (
              <Text style={styles.caption} numberOfLines={2}>
                {addressLine}
              </Text>
            ) : null}
            {moving && (
              <View style={styles.line}>
                <View style={styles.fill}>
                  <Text style={styles.caption}>{routeStatus}</Text>
                  {road.error ? routeRetry : null}
                </View>
                <Pressable
                  style={({ pressed }) => [
                    styles.navigateButton,
                    pressed && styles.navigatePressed,
                    !validCoordinate(stop) && styles.inactive,
                  ]}
                  onPress={startNavigation}
                  disabled={!validCoordinate(stop)}
                  accessibilityRole="button"
                  accessibilityLabel="Navigate"
                  accessibilityHint="Follow your route on this map"
                >
                  <Icon name="navigation" size={18} color={colors.onPrimary} />
                  <Text style={styles.navigateText}>Navigate</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
        {dropArrived && stop?.otpVerified && (
          <Pressable
            style={styles.linkButton}
            onPress={openDrop}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Delivery issue</Text>
          </Pressable>
        )}
        {failed ? (
          <Text style={styles.caption}>
            {t('trip.failedTitle', { reason: stop?.failureReason ?? '' })}
          </Text>
        ) : null}
        {completionPending ? (
          <Text style={styles.caption}>{t('trip.completionPending')}</Text>
        ) : null}
        {failedOrPending ? (
          <Pressable
            style={styles.linkButton}
            onPress={refresh}
            disabled={busy}
            accessibilityRole="button"
          >
            <Text style={styles.link}>{t('trip.refresh')}</Text>
          </Pressable>
        ) : null}
        {delivered && (
          <CollectPaymentBanner
            trips={tripCollections}
            onPress={value => collect(value.tripId)}
          />
        )}
      </TripMapSheet>

      {activePanel?.type === 'stops' && (
        <DetailSheet title="Trip stops" onClose={closePanel} compact>
          <MultiStopTimeline
            stops={trip.stops}
            currentStopIndex={delivered ? trip.stops.length : index}
            compact
          />
          <View style={styles.goodsRow}>
            <Icon
              name="local_shipping"
              size={18}
              color={colors.onSurfaceMuted}
            />
            <Text style={[styles.caption, styles.fill]}>
              {historyVehicle(trip.vehicleCategory ?? null).label}
              {!passenger && trip.weightKg !== undefined ? ` · ${trip.weightKg} kg` : ''}
            </Text>
          </View>
          {!passenger && trip.goodsType &&
          trip.goodsType !== 'Goods description not supplied' ? (
            <Text style={styles.caption}>{trip.goodsType}</Text>
          ) : null}
          <Pressable
            style={styles.linkButton}
            onPress={() => {
              closePanel();
              refresh();
            }}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('trip.refresh')}
          >
            <Text style={styles.link}>{t('trip.refresh')}</Text>
          </Pressable>
          {!delivered && (
            <TestCancellationButton
              disabled={busy}
              onPress={() => {
                closePanel();
                navigation.navigate('CancellationReason', {
                  tripId,
                  testOnly: true,
                });
              }}
            />
          )}
        </DetailSheet>
      )}
      {activePanel?.type === 'pickup' && (
        <DetailSheet
          title="Pickup verification"
          onClose={closePanel}
          scroll={false}
          keyboardAware
        >
          <PickupOTPContent
            trip={trip}
            onContinue={closePanel}
            onCollect={collect}
          />
        </DetailSheet>
      )}
      {activePanel?.type === 'drop' && stop && (
        <DetailSheet
          title={`${label} verification`}
          onClose={closePanel}
          keyboardAware
          compact
        >
          <DropOTPContent
            key={stop.id}
            trip={trip}
            tripId={tripId}
            stopId={stop.id}
            navigation={navigation}
            onLeave={closePanel}
            onCollect={collectForDrop}
          />
        </DetailSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surfaceContainerLow },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  topRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.onPrimary,
    ...shadows.sm,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: colors.onPrimary,
    ...shadows.sm,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.homeGreen,
  },
  statusText: { ...typography.labelSm, color: colors.onSurface },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  fill: { flex: 1, minWidth: 0 },
  caption: {
    ...typography.bodyMd,
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceMuted,
  },
  address: {
    ...typography.headlineSm,
    fontSize: 16,
    lineHeight: 22,
    color: colors.primary,
  },
  linkButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  link: { ...typography.labelSm, color: colors.homeGreen },
  navigateButton: {
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  navigateText: {
    ...typography.labelSm,
    fontSize: 14,
    color: colors.onPrimary,
  },
  navigatePressed: { backgroundColor: colors.primaryContainer },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dropFooter: { gap: 8 },
  dropHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dropPin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.homeMint,
  },
  dropLabel: { ...typography.headlineSm, color: colors.primary, flexShrink: 1 },
  dropAddress: { marginTop: 5, fontSize: 15 },
  stopsChip: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.homeBorder,
  },
  stopsChipText: { ...typography.labelSm, color: colors.primary },
  goodsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.homeBorder,
  },
  navigationSummary: { marginBottom: 12 },
  iconButton: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactButton: {
    borderWidth: 1,
    borderRadius: 11,
    borderColor: colors.homeBorder,
    backgroundColor: colors.surfaceContainerLow,
  },
  mainButton: {
    minHeight: 46,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.homeGreen,
  },
  mainText: {
    ...typography.labelSm,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onPrimary,
    textAlign: 'center',
  },
  verifyButton: { flexDirection: 'row', gap: 8 },
  verifyText: { flexShrink: 1, fontWeight: '600' },
  inactive: { opacity: 0.45 },
  error: { ...typography.bodyMd, color: colors.error, marginBottom: 8 },
  terminal: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    padding: 20,
    backgroundColor: colors.surface,
  },
  modal: { flex: 1, justifyContent: 'flex-end' },
  inlineSheet: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 30,
  },
  scrim: { backgroundColor: colors.primary, opacity: 0.28 },
  detailLightScrim: { opacity: 0.14 },
  detailSheet: {
    backgroundColor: colors.onPrimary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '78%',
  },
  keyboardSheet: { maxHeight: '92%' },
  detailHeader: {
    paddingHorizontal: 16,
    paddingTop: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.homeBorder,
  },
  detailHandle: {
    width: 34,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: colors.outlineVariant,
  },
  compactDetailHeader: { borderBottomWidth: 0 },
  detailTitle: {
    ...typography.headlineSm,
    color: colors.primary,
    flexShrink: 1,
  },
  detailScroll: { flexShrink: 1 },
  detailBody: { padding: 16, gap: 10 },
});

export default ActiveTripScreen;
