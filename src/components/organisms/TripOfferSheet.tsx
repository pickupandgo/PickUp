import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, type ViewStyle } from 'react-native';
import { colors, typography } from '../../theme';
import Icon from '../atoms/Icon';
import { HistoricalVehicleImage } from '../trips/HistoricalVehicleImage';
import { HomeBrandMark } from '../molecules/HomeArtwork';
import { DriverMap, type RouteData } from '../../map';
import { isFreshFix } from '../../location/fixPolicy';
import { historyVehicle } from '../../services/trip/tripHistoryPresentation';
import { fareText, formatRupees } from '../../services/payments/money';
import type { TripOffer } from '../../types/trip';
import type { LocationResult } from '../../location/types';
import { useOfferRoadRoutes } from '../../hooks/useOfferRoadRoutes';
import { offerDistances } from '../../services/trip/offerDistances';
import { isPassengerCategory } from '../../utils/rideCategory';

export interface TripOfferSheetProps {
  readonly offer: TripOffer;
  readonly onAccept: () => void;
  readonly onDecline: () => void;
  readonly onExpired?: () => void;
  readonly style?: ViewStyle;
  readonly testID?: string;
  readonly currentLocation?: LocationResult | null;
  readonly now?: number;
  readonly busy?: boolean;
  readonly error?: string | null;
  readonly collapsed?: boolean;
  readonly onCollapse?: () => void;
  /** Available space after safe area/tabs; short screens prioritize decisions. */
  readonly mapHeight?: number;
}

/** The host keeps tabs accessible. Actions stay outside the bounded detail scroll. */
export const TripOfferSheet: React.FC<TripOfferSheetProps> = ({
  offer, onAccept, onDecline, style, testID, currentLocation = null, now = Date.now(),
  busy = false, error, collapsed = false, onCollapse, mapHeight = 0,
}) => {
  const [details, setDetails] = useState(false);
  const deadlineKey = `${offer.id}:${offer.dispatchOfferId ?? ''}:${offer.expiresAt}`;
  const [baseline, setBaseline] = useState({ key: deadlineKey, remaining: Math.max(1, offer.expiresAt - now) });
  // Polls must not reset the countdown. A new deadline/offer starts a new baseline.
  if (baseline.key !== deadlineKey) setBaseline({ key: deadlineKey, remaining: Math.max(1, offer.expiresAt - now) });
  const road = useOfferRoadRoutes(offer, currentLocation, now);
  const { pickupKm, deliveryKm } = offerDistances(offer, currentLocation, now, road);
  const valid = Number.isFinite(offer.expiresAt) && offer.expiresAt > now;
  const seconds = valid ? Math.ceil((offer.expiresAt - now) / 1000) : 0;
  const countdown = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const fraction = valid ? Math.min(1, Math.max(0, (offer.expiresAt - now) / baseline.remaining)) : 0;
  const partnerAmount = offer.partnerAmount;
  const hasPartnerAmount = partnerAmount !== undefined && Number.isFinite(partnerAmount) && partnerAmount >= 0;
  const hasCustomerFare = offer.customerFarePaise !== undefined && Number.isSafeInteger(offer.customerFarePaise) && offer.customerFarePaise >= 0;
  const amount = hasCustomerFare ? fareText(offer.customerFarePaise)
    : hasPartnerAmount ? formatRupees(partnerAmount) : 'Not supplied';
  const passenger = isPassengerCategory(offer.vehicleType);
  const cargo = offer.loadType ? offer.loadType.replace(/_/g, ' ').replace(/^./, text => text.toUpperCase()) : 'Not supplied';
  const drops = details ? offer.dropStops : offer.dropStops.slice(-1);
  const routeData = useMemo<RouteData>(() => ({
    // Current offer contract supplies metrics, not geometry. Never fake a road.
    polylinePoints: [],
    stops: [offer.pickupStop, ...offer.dropStops].map((stop, index) => ({
      id: stop.id, type: index === 0 ? 'pickup' : 'drop',
      coordinate: { latitude: stop.latitude, longitude: stop.longitude }, label: index === 0 ? 'P' : String(index),
    })),
  }), [offer.pickupStop, offer.dropStops]);
  const freshLocation = isFreshFix(currentLocation, now) ? currentLocation ?? undefined : undefined;

  return <View style={[styles.card, style]} testID={testID}>
    {!collapsed && mapHeight > 0 && <>
      <View style={styles.brandHeader}>
        <HomeBrandMark /><View style={styles.grow}><Text style={styles.brand}>Multiple Ride</Text><Text style={styles.caption}>Partner</Text></View>
        <View style={styles.offerTag}><View style={styles.greenDot} /><Text style={styles.offerTagText}>Trip offer</Text></View>
      </View>
      <View style={{ height: mapHeight, flexShrink: 1 }}>
        <DriverMap currentLocation={freshLocation} heading={freshLocation?.bearing} routeData={routeData}
          cameraScopeKey={deadlineKey} viewportPadding={{ top: 12, bottom: 36, left: 12, right: 12 }} />
        <View style={styles.mapNote} pointerEvents="none"><Text style={styles.caption}>{passenger ? 'Pickup & destination' : 'Pickup & drops'} · Road preview unavailable</Text></View>
      </View>
    </>}
    <View style={[styles.sheet, !collapsed && styles.expandedSheet]}>
      {!collapsed && <View style={styles.handle} />}
      <Pressable style={styles.header} onPress={onCollapse} disabled={!onCollapse}
        accessibilityRole="button" accessibilityLabel={collapsed ? 'Expand incoming trip request' : 'Collapse incoming trip request'}
        accessibilityState={{ expanded: !collapsed }}>
        <View style={styles.grow}><Text style={styles.heading}>New trip</Text>
          {collapsed && <Text style={styles.caption}>{historyVehicle(offer.vehicleType ?? null).label} · {amount}</Text>}
        </View>
        <View style={styles.timer} accessibilityLabel={valid ? `${seconds}s remaining` : 'Request expired'}>
          <Icon name="schedule" size={16} color={valid ? colors.homeGreen : colors.error} />
          <Text style={[styles.timerText, !valid && styles.expired]}>{valid ? countdown : 'Expired'}</Text>
        </View>
        {onCollapse && <Icon name={collapsed ? 'expand_less' : 'expand_more'} size={20} color={colors.onSurfaceMuted} />}
      </Pressable>
      {!collapsed && <>
        <View style={styles.timerTrack} accessible accessibilityRole="progressbar" accessibilityLabel="Offer time remaining"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}>
          <View style={[styles.timerFill, { width: `${fraction * 100}%` }]} />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} nestedScrollEnabled>
          <View style={styles.vehicleRow}>
            <HistoricalVehicleImage trip={{ vehicleCategory: offer.vehicleType ?? null }} />
            <View style={styles.grow}><Text style={styles.vehicleTitle}>{historyVehicle(offer.vehicleType ?? null).label}</Text>
              <Text style={styles.caption}>{passenger ? 'Passenger ride' : offer.weightKg === undefined ? 'Weight unavailable' : `${offer.weightKg.toLocaleString('en-IN')} kg load`}</Text>
            </View>
            <View style={styles.fare}><Text style={styles.caption}>{hasCustomerFare ? 'Customer fare' : 'Partner offer amount'}</Text><Text style={styles.amount}>{amount}</Text></View>
          </View>
          {hasCustomerFare && hasPartnerAmount && <Text style={styles.caption}>Partner offer amount: {formatRupees(partnerAmount)}</Text>}
          <View style={styles.divider} />
          <View style={styles.timeline}>
            <View style={styles.timelineLine} />
            <View style={styles.location}>
              <View style={styles.dotColumn}><View style={styles.pickupDot} /></View>
              <View style={styles.grow}><Text style={styles.eyebrow}>PICKUP</Text>
                <Text style={styles.address} numberOfLines={details ? undefined : 2}>{offer.pickupStop.address}</Text>
                <Text style={styles.caption}>{pickupKm === null ? 'Pickup road distance unavailable' : `${pickupKm.toFixed(1)} km away · ${Math.ceil(road!.toPickup.durationSeconds / 60)} min`}</Text>
              </View>
            </View>
            {drops.map((drop, index) => <View key={drop.id} style={styles.location}>
              <View style={styles.dotColumn}><Icon name="location_on" size={19} color={colors.primary} /></View>
              <View style={styles.grow}>
                <Text style={styles.eyebrow}>{passenger ? 'DESTINATION' : details ? `DROP ${index + 1} OF ${offer.dropStops.length}` : offer.dropStops.length > 1 ? `FINAL DROP · ${offer.dropStops.length} DROPS` : 'DROP'}</Text>
                <Text style={styles.address} numberOfLines={details ? undefined : 2}>{drop.address}</Text>
              </View>
            </View>)}
          </View>
          <Pressable onPress={() => setDetails(value => !value)} style={styles.detailButton} accessibilityRole="button"
            accessibilityLabel={details ? 'Show less route detail' : 'Addresses and stops'} accessibilityState={{ expanded: details }}>
            <Text style={styles.link}>{details ? 'Less detail' : 'View route'}</Text><Icon name={details ? 'expand_less' : 'chevron_right'} size={18} color={colors.homeGreen} />
          </Pressable>
          <View style={styles.metadata}>
            <View style={styles.metric}><Icon name="route" size={18} color={colors.homeGreen} /><View style={styles.grow}>
              <Text style={styles.caption}>{passenger ? 'Ride distance' : 'Delivery road distance'}</Text><Text style={styles.metricValue}>{deliveryKm === null ? 'Unavailable' : `${deliveryKm.toFixed(1)} km · ${Math.ceil(road!.delivery.durationSeconds / 60)} min`}</Text>
            </View></View>
            {!passenger && <View style={[styles.metric, styles.loadMetric]}><Icon name="inventory_2" size={18} color={colors.homeGreen} /><View style={styles.grow}>
              <Text style={styles.caption}>Load type</Text><Text style={styles.metricValue}>{cargo}</Text>
            </View></View>}
          </View>
          <Text style={styles.caption}>{offer.goodsDescription || 'Goods description not supplied'}</Text>
          {pickupKm === null && <Text style={styles.caption}>Pickup ETA unavailable</Text>}
        </ScrollView>
        {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
        <View style={styles.actions}>
          <Pressable style={[styles.button, styles.decline, (busy || !valid) && styles.disabled]} onPress={onDecline} disabled={busy || !valid}
            accessibilityRole="button" accessibilityState={{ disabled: busy || !valid }}><Text style={styles.declineText}>Decline</Text></Pressable>
          <Pressable style={[styles.button, styles.accept, (busy || !valid) && styles.disabled]} onPress={onAccept} disabled={busy || !valid}
            accessibilityRole="button" accessibilityLabel="Accept" accessibilityState={{ disabled: busy || !valid, busy }}>
            <Text style={styles.acceptText}>{busy ? 'Please wait…' : 'Accept trip'}</Text>{!busy && <Icon name="arrow_forward" size={19} color={colors.onPrimary} />}
          </Pressable>
        </View>
      </>}
    </View>
  </View>;
};
const styles = StyleSheet.create({
  card: { backgroundColor: colors.surfaceContainerLowest, overflow: 'hidden', flexShrink: 1 },
  brandHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  brand: { ...typography.headlineSm, fontSize: 15, lineHeight: 20, color: colors.primary },
  offerTag: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.homeMint, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  offerTagText: { ...typography.labelSm, color: colors.homeGreen, fontSize: 11 },
  greenDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.homeGreen },
  mapNote: { position: 'absolute', left: 12, bottom: 10, backgroundColor: colors.surfaceContainerLowest, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  sheet: { flexShrink: 1, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.surfaceContainerLowest, overflow: 'hidden' },
  expandedSheet: { flex: 1 },
  handle: { width: 34, height: 4, borderRadius: 2, backgroundColor: colors.outlineVariant, alignSelf: 'center', marginTop: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 12, minHeight: 56 },
  grow: { flex: 1, minWidth: 0 },
  heading: { ...typography.headlineMd, fontSize: 20, lineHeight: 26, color: colors.primary },
  caption: { ...typography.bodyMd, fontSize: 11, lineHeight: 16, color: colors.onSurfaceMuted },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: colors.homeMint },
  timerText: { ...typography.labelSm, fontVariant: ['tabular-nums'], color: colors.homeGreen },
  expired: { color: colors.error },
  timerTrack: { height: 3, marginHorizontal: 20, borderRadius: 2, backgroundColor: colors.homeMint, overflow: 'hidden' },
  timerFill: { height: 3, backgroundColor: colors.homeGreen },
  scroll: { flexShrink: 1 },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8, gap: 8 },
  vehicleRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 2 },
  vehicleTitle: { ...typography.headlineSm, fontSize: 14, lineHeight: 20, color: colors.primary },
  fare: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '44%' },
  amount: { ...typography.headlineMd, fontSize: 22, lineHeight: 28, color: colors.homeGreen },
  divider: { height: 1, backgroundColor: colors.homeBorder, marginVertical: 3 },
  timeline: { gap: 14 },
  timelineLine: { position: 'absolute', left: 8, top: 15, bottom: 16, width: 1, backgroundColor: colors.homeBorder },
  location: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dotColumn: { width: 18, paddingTop: 2, alignItems: 'center', backgroundColor: colors.surfaceContainerLowest },
  pickupDot: { width: 9, height: 9, borderRadius: 5, marginTop: 3, backgroundColor: colors.homeGreen },
  eyebrow: { ...typography.labelCaps, fontSize: 9, lineHeight: 14, letterSpacing: 0.5, color: colors.onSurfaceMuted },
  address: { ...typography.bodyMd, fontSize: 13, lineHeight: 19, color: colors.onSurface },
  detailButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', minHeight: 44, paddingLeft: 12 },
  link: { ...typography.labelSm, color: colors.homeGreen },
  metadata: { flexDirection: 'row', backgroundColor: colors.homeLandscape, borderRadius: 10, paddingVertical: 10 },
  metric: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  loadMetric: { borderLeftWidth: 1, borderLeftColor: colors.homeBorder },
  metricValue: { ...typography.labelSm, color: colors.onSurface },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.homeBorder },
  button: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  decline: { flex: 1, borderWidth: 1, borderColor: colors.outlineVariant },
  declineText: { ...typography.labelSm, fontSize: 14, color: colors.primary },
  accept: { flex: 1.8, flexDirection: 'row', gap: 12, backgroundColor: colors.homeGreen },
  acceptText: { ...typography.headlineSm, fontSize: 14, lineHeight: 20, color: colors.onPrimary },
  disabled: { opacity: 0.5 },
  error: { ...typography.bodyMd, fontSize: 12, color: colors.error, paddingHorizontal: 20, paddingVertical: 4 },
});

export default TripOfferSheet;
