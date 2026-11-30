import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';
import { colors } from '../theme';
import { categoryArtwork, VehicleAvatar } from '../components/atoms/VehicleAvatar';
import type { Coordinate } from './types';

export interface DriverMarkerProps {
  coordinate: Coordinate;
  heading?: number;
  vehicleCategory?: string;
}

export const DriverMarker: React.FC<DriverMarkerProps> = ({ coordinate, heading = 0, vehicleCategory }) => {
  const vehicle = vehicleCategory && Object.prototype.hasOwnProperty.call(categoryArtwork, vehicleCategory)
    ? vehicleCategory as keyof typeof categoryArtwork
    : null;
  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={heading}
    >
      {vehicle ? <VehicleAvatar vehicle={vehicle} size={38} /> : (
        <View style={styles.container}>
          <View style={styles.driverDot} />
        </View>
      )}
    </Marker>
  );
};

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
