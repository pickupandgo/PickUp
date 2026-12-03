import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Marker, type MapStyleElement } from 'react-native-maps';
import { colors } from '../theme';
import type { RouteStop } from './types';

const pickupGreen = '#2D6A4F';

// Match the Customer trip map palette and keep the road ahead readable.
export const tripMapStyle: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: colors.surfaceContainerLow }] },
  { elementType: 'labels.text.fill', stylers: [{ color: colors.secondary }] },
  {
    elementType: 'labels.text.stroke',
    stylers: [{ color: colors.surface }, { weight: 3 }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: colors.surface }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: colors.surface }],
  },
  {
    featureType: 'road',
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi',
    elementType: 'geometry',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels',
    stylers: [{ visibility: 'simplified' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#D4F5E0' }],
  },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: colors.secondaryContainer }],
  },
];

export const navigationMapStyle: MapStyleElement[] = [
  ...tripMapStyle,
  {
    featureType: 'landscape',
    elementType: 'geometry',
    stylers: [{ color: '#E7EDF3' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.fill',
    stylers: [{ color: colors.surface }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#BFCBD8' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.fill',
    stylers: [{ color: '#F9FAFC' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.fill',
    stylers: [{ color: '#D4E1F2' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#9DADC3' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#35445B' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'administrative',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
];

export function TripStopMarker({ stop }: { stop: RouteStop }) {
  const pickup = stop.type === 'pickup';
  const label = pickup ? 'P' : stop.label ?? 'D';
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    setTracking(true);
    const timer = setTimeout(() => setTracking(false), 1_200);
    return () => clearTimeout(timer);
  }, [label]);

  return (
    <Marker
      coordinate={stop.coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      title={pickup ? 'Pickup' : `Drop ${label}`}
      tracksViewChanges={tracking}
      zIndex={10}
    >
      <View collapsable={false} style={[styles.pin, pickup && styles.pickup]}>
        <Text style={styles.label}>{label}</Text>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  pin: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: colors.surface,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickup: { backgroundColor: pickupGreen },
  label: { color: colors.surface, fontSize: 12, fontWeight: '700' },
});
