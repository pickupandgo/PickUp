import React from 'react';
import { Polyline } from 'react-native-maps';
import { colors } from '../theme';
import type { Coordinate } from './types';

export interface RoutePolylineProps {
  coordinates: Coordinate[];
  color?: string;
  width?: number;
  outlined?: boolean;
  outlineWidth?: number;
}

export const RoutePolyline: React.FC<RoutePolylineProps> = ({
  coordinates,
  color = colors.primary,
  width = 4,
  outlined = false,
  outlineWidth = 8,
}) => {
  if (coordinates.length < 2) return null;

  return (
    <>
      {outlined && (
        <Polyline
          coordinates={coordinates}
          strokeColor={colors.surface}
          strokeWidth={outlineWidth}
          lineCap="round"
          lineJoin="round"
          zIndex={1}
        />
      )}
      <Polyline
        coordinates={coordinates}
        strokeColor={color}
        strokeWidth={width}
        lineCap="round"
        lineJoin="round"
        zIndex={outlined ? 2 : undefined}
      />
    </>
  );
};
