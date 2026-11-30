import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDriverLocation } from '../../location';
import { incomingOffers } from '../../services/trip/incomingOfferRuntime';
import type { RootStackParamList } from '../../types/navigation';
import { TripOfferSheet } from '../organisms/TripOfferSheet';
import { floatingPanel } from '../../services/tracking/FloatingPanel';
import { TripController } from '../../services/trip/TripController';

export function IncomingTripOffer({ onHeight }: { onHeight: (height: number) => void }) {
  const state = useSyncExternalStore(incomingOffers.subscribe, incomingOffers.getSnapshot);
  const [now, setNow] = useState(Date.now);
  const responding = useRef(false);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const available = Math.max(0, height - insets.top - insets.bottom - 112);
  const { currentLocation } = useDriverLocation();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const publish = () => floatingPanel.update(incomingOffers.getSnapshot().offer, TripController.getInstance().getTrip());
    publish();
    const offers = incomingOffers.subscribe(publish);
    const trips = TripController.getInstance().subscribe(publish);
    return () => { offers(); trips(); };
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const check = async () => {
      if (AppState.currentState !== 'active' || !incomingOffers.getSnapshot().offer) return;
      const action = await floatingPanel.takeAction();
      const offer = incomingOffers.getSnapshot().offer;
      if (!action || !offer || action.offerId !== offer.id) return;
      if (responding.current) return;
      responding.current = true;
      try {
        const trip = await incomingOffers.respond(action.action === 'accept', offer);
        if (trip && AppState.currentState === 'active') navigation.navigate('Main', { screen: 'HomeTab', params: { screen: 'ActiveTrip', params: { tripId: trip.id } } });
      } finally { responding.current = false; }
    };
    check().catch(() => {});
    const app = AppState.addEventListener('change', next => { if (next === 'active') check().catch(() => {}); });
    return () => app.remove();
  }, [state.offer, navigation]);
  useEffect(() => {
    if (!state.offer) { onHeight(0); return; }
    setNow(Date.now());
    const timer = setInterval(() => { setNow(Date.now()); incomingOffers.expire(); }, 500);
    return () => clearInterval(timer);
  }, [state.offer, onHeight]);
  const offer = state.offer;
  if (!offer) return null;
  const respond = async (accept: boolean) => {
    if (responding.current) return;
    responding.current = true;
    try {
      const trip = await incomingOffers.respond(accept, offer);
      if (trip && AppState.currentState === 'active') navigation.navigate('Main', { screen: 'HomeTab', params: { screen: 'ActiveTrip', params: { tripId: trip.id } } });
    } finally { responding.current = false; }
  };
  return <View pointerEvents="box-none" style={[styles.host, { bottom: 56 + insets.bottom, maxHeight: Math.min(available, Math.max(available * 0.65, 180 * fontScale)) }]}
    onLayout={event => onHeight(event.nativeEvent.layout.height)}>
    <TripOfferSheet style={styles.sheet} key={`${offer.id}:${offer.offerId ?? offer.expiresAt}`} offer={offer} now={now} currentLocation={currentLocation}
      collapsed={state.collapsed} onCollapse={incomingOffers.collapse} busy={state.busy} error={state.error}
      onAccept={() => { respond(true); }} onDecline={() => { respond(false); }} testID="incoming-trip-offer" />
  </View>;
}
const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 12, alignItems: 'center', elevation: 6, zIndex: 6 },
  sheet: { width: '100%', maxWidth: 560 },
});
