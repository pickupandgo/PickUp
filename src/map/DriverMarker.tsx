import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  type ImageRequireSource,
} from 'react-native';
import { Marker } from 'react-native-maps';
import { colors } from '../theme';
import type { Coordinate } from './types';
import { categoryArtwork } from '../components/atoms/VehicleAvatar';
import { historicalVehicle } from '../services/trip/historicalVehicle';

export interface DriverMarkerProps {
  coordinate: Coordinate;
  heading?: number;
}

export const DriverMarker: React.FC<DriverMarkerProps> = ({
  coordinate,
  heading = 0,
}) => {
  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={Platform.OS === 'android' ? heading : undefined}
      // Provide heading logic for iOS or custom styling if required
      style={
        Platform.OS === 'ios'
          ? { transform: [{ rotate: `${heading}deg` }] }
          : undefined
      }
    >
      <View style={styles.container}>
        <View style={styles.driverDot} />
      </View>
    </Marker>
  );
};

const markerArtwork: Partial<
  Record<
    (typeof categoryArtwork)[keyof typeof categoryArtwork],
    ImageRequireSource
  >
> = {
  bike: require('../../assets/navigation-markers/bike.png'),
  threeWheeler: require('../../assets/navigation-markers/three-wheeler.png'),
  miniTruck: require('../../assets/navigation-markers/mini-truck.png'),
  pickup: require('../../assets/navigation-markers/pickup.png'),
};

/** Supply the image to the native marker directly. Fabric's custom view snapshot can drop its Image child. */
export function NavigationVehicleMarker({
  coordinate,
  vehicleCategory,
}: {
  coordinate: Coordinate;
  vehicleCategory?: string;
}) {
  const { artworkCategory } = historicalVehicle({
    vehicleCategory: vehicleCategory ?? null,
  });
  const image = artworkCategory
    ? markerArtwork[categoryArtwork[artworkCategory]]
    : undefined;

  if (!image) return <DriverMarker coordinate={coordinate} />;

  return <MovingVehicleMarker coordinate={coordinate} image={image} />;
}

function MovingVehicleMarker({
  coordinate,
  image,
}: {
  coordinate: Coordinate;
  image: ImageRequireSource;
}) {
  const marker = useRef<React.ElementRef<typeof Marker>>(null);
  const initial = useRef(coordinate);
  const previous = useRef(coordinate);
  useEffect(() => {
    if (
      coordinate.latitude === previous.current.latitude &&
      coordinate.longitude === previous.current.longitude
    )
      return;
    previous.current = coordinate;
    if (Platform.OS === 'android') {
      marker.current?.animateMarkerToCoordinate(coordinate, 400);
    } else {
      marker.current?.setCoordinates(coordinate);
    }
  }, [coordinate]);

  return (
    <Marker
      ref={marker}
      coordinate={initial.current}
      anchor={{ x: 0.5, y: 0.5 }}
      image={image}
      tracksViewChanges={false}
      zIndex={20}
      accessibilityLabel="Your vehicle"
    />
  );
}

const styles = StyleSheet.create({
  container: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(26, 115, 232, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
});
