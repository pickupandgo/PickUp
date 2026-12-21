import React, { useRef, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps';
import { DriverMarker, NavigationVehicleMarker } from './DriverMarker';
import { PickupMarker } from './PickupMarker';
import { DropMarker } from './DropMarker';
import {
  TripStopMarker,
  navigationMapStyle,
  tripMapStyle,
} from './TripMapStyle';
import { RoutePolyline } from './RoutePolyline';
import { MapControls } from './MapControls';
import { colors } from '../theme';
import { nearbyRouteBearing } from '../services/routing/geometry';
import type { Coordinate, RouteData, MapRegion } from './types';
import {
  validCoordinate,
  routeCameraPoints,
  geometryKey,
  navigationViewportInsets,
  viewportInsets,
  type MapInsets,
} from './mapViewport';
export interface DriverMapProps {
  currentLocation?: Coordinate;
  heading?: number;
  routeData?: RouteData;
  /** Allow the explicit Follow driver control; route overview remains the initial mode. */
  followDriver?: boolean;
  /** Start in follow mode and use the driver's reported bearing for the camera. */
  navigationMode?: boolean;
  activeTripStyle?: boolean;
  vehicleCategory?: string;
  showControls?: boolean;
  showOverview?: boolean;
  fitCurrentStop?: boolean;
  cameraScopeKey?: string;
  viewportPadding?: Partial<MapInsets>;
  onMapReady?: () => void;
  onRegionChangeComplete?: (region: MapRegion) => void;
  style?: object;
  testID?: string;
}
type CameraMode = 'overview' | 'follow' | 'center' | 'free';
const NAVIGATION_ZOOM = 17.5;
const clampZoom = (zoom: number) => Math.min(21, Math.max(3, zoom));
export const DriverMap: React.FC<DriverMapProps> = ({
  currentLocation,
  heading,
  routeData,
  followDriver = false,
  navigationMode = false,
  activeTripStyle = false,
  vehicleCategory,
  showControls = true,
  showOverview = true,
  fitCurrentStop = false,
  cameraScopeKey,
  viewportPadding,
  onMapReady,
  onRegionChangeComplete,
  style,
  testID,
}) => {
  const mapRef = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [mode, setMode] = useState<CameraMode>(
    navigationMode ? 'follow' : 'overview',
  );
  const [intent, setIntent] = useState(0);
  const [followZoom, setFollowZoom] = useState(NAVIGATION_ZOOM);
  const zoomCommand = useRef(0);
  const manualZoom = useRef<number | undefined>(undefined);
  const driver = validCoordinate(currentLocation) ? currentLocation : undefined;
  const points = useMemo(() => {
    if (!routeData || !fitCurrentStop) return routeCameraPoints(routeData);
    return routeCameraPoints({
      ...routeData,
      stops: routeData.stops.filter(stop => stop.isCurrent),
    });
  }, [routeData, fitCurrentStop]);
  const geometry = geometryKey(points);
  const navigationFollowing = navigationMode && mode === 'follow';
  const navigationStyle =
    activeTripStyle && navigationMode && mode !== 'overview';
  const customStyle = activeTripStyle ? tripMapStyle : mapStyle;
  const navigationPitch = navigationStyle ? 24 : 38;
  const padding = useMemo(() => {
    const insets = viewportInsets(layout.width, layout.height, viewportPadding);
    return navigationFollowing
      ? navigationViewportInsets(insets, layout.height)
      : insets;
  }, [layout.width, layout.height, viewportPadding, navigationFollowing]);
  const initialRegion = useRef({
    ...(driver ?? points[0] ?? { latitude: 26.2389, longitude: 73.0243 }),
    latitudeDelta: 0.02,
    longitudeDelta: 0.02,
  }).current;
  const last = useRef('');
  const scope = useRef({ cameraScopeKey, navigationMode });
  // Android may drop the first animation while applying new map padding.
  // Repeat once per layout or camera command, never per GPS sample or after a pan.
  const [cameraPass, setCameraPass] = useState(0);
  const overviewGeometry = mode === 'overview' ? geometry : null;
  useEffect(() => {
    if (!ready || !activeTripStyle || mode === 'free' || !layout.width || !layout.height) return;
    const timer = setTimeout(() => setCameraPass(value => value + 1), 550);
    return () => clearTimeout(timer);
  }, [ready, activeTripStyle, mode, intent, navigationMode, cameraScopeKey,
    layout.width, layout.height, padding.left, padding.right, padding.top, padding.bottom,
    overviewGeometry]);
  const canFollow = followDriver || navigationMode;
  const navigationHeading = useMemo(() => {
    if (!navigationFollowing || !driver) return 0;
    const bearing =
      heading !== undefined && Number.isFinite(heading) && heading >= 0
        ? heading
        : nearbyRouteBearing(driver, routeData?.polylinePoints ?? []) ?? 0;
    return (Math.round(bearing / 5) * 5) % 360;
  }, [navigationFollowing, driver, heading, routeData?.polylinePoints]);
  useEffect(() => {
    if (
      scope.current.cameraScopeKey !== cameraScopeKey ||
      scope.current.navigationMode !== navigationMode
    ) {
      scope.current = { cameraScopeKey, navigationMode };
      last.current = '';
      zoomCommand.current += 1;
      manualZoom.current = undefined;
      const nextMode = navigationMode ? 'follow' : 'overview';
      if (mode !== nextMode) {
        setMode(nextMode);
        return;
      }
    }
    if (
      !ready ||
      !layout.width ||
      !layout.height ||
      !mapRef.current ||
      mode === 'free'
    )
      return;
    const following = mode === 'follow' && canFollow;
    const key = JSON.stringify([
      cameraScopeKey,
      mode,
      intent,
      cameraPass,
      mode === 'overview' ? geometry : null,
      padding,
      layout,
      !!driver,
      following
        ? [driver?.latitude, driver?.longitude, navigationHeading, followZoom]
        : null,
    ]);
    if (last.current === key) return;
    last.current = key;
    // Exactly one camera owner. Native mapPadding already reserves measured overlays;
    // fit's edgePadding adds only a small margin (Android combines the two).
    if (mode === 'overview') {
      const visible = [
        ...new Map(
          [...points, ...(driver ? [driver] : [])].map(point => [
            `${point.latitude}:${point.longitude}`,
            point,
          ]),
        ).values(),
      ];
      const margin = activeTripStyle ? Math.min(48, Math.floor(layout.width / 6)) : 24;
      if (visible.length > 1)
        mapRef.current.fitToCoordinates(visible, {
          edgePadding: { top: 24, right: margin, bottom: 24, left: margin },
          animated: true,
        });
      else if (visible[0])
        mapRef.current.animateCamera(
          { center: visible[0], heading: 0, pitch: 0, zoom: 16 },
          { duration: 400 },
        );
    } else if (driver) {
      mapRef.current.animateCamera(
        {
          center: driver,
          heading: following ? navigationHeading : 0,
          pitch: navigationFollowing ? navigationPitch : 0,
          zoom: navigationFollowing ? followZoom : 16,
        },
        { duration: 400 },
      );
    }
  }, [
    ready,
    activeTripStyle,
    driver,
    layout,
    mode,
    intent,
    cameraPass,
    geometry,
    padding,
    cameraScopeKey,
    driver?.latitude,
    driver?.longitude,
    canFollow,
    navigationMode,
    navigationFollowing,
    navigationPitch,
    navigationHeading,
    followZoom,
    points,
  ]);
  const resetZoom = () => {
    zoomCommand.current += 1;
    manualZoom.current = undefined;
  };
  const pause = () => {
    resetZoom();
    setMode('free');
  };
  const zoomBy = async (step: number) => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (navigationFollowing && driver) {
      setFollowZoom(value => clampZoom(value + step));
      return;
    }
    const command = ++zoomCommand.current;
    try {
      const camera = await map.getCamera();
      if (mapRef.current !== map || command !== zoomCommand.current) return;
      const currentZoom = manualZoom.current ?? camera.zoom;
      if (currentZoom === undefined) return;
      const zoom = clampZoom(currentZoom + step);
      manualZoom.current = zoom;
      setMode('free');
      map.animateCamera({ ...camera, zoom }, { duration: 200 });
    } catch {
      // The native map can be detached while a camera query is pending.
    }
  };
  return (
    <View
      style={[styles.container, style]}
      testID={testID}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setLayout(old =>
          old.width === width && old.height === height
            ? old
            : { width, height },
        );
      }}
    >
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        // Fabric's Android padding setter dereferences GoogleMap before onMapReady.
        // Omit the prop until native initialization is complete, including layout updates.
        {...(ready ? { mapPadding: padding } : {})}
        onMapReady={() => {
          setReady(true);
          onMapReady?.();
        }}
        onPanDrag={pause}
        onTouchStart={activeTripStyle ? undefined : pause}
        onRegionChangeComplete={(region, details) => {
          if (details?.isGesture) pause();
          onRegionChangeComplete?.(region);
        }}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        {...(activeTripStyle
          ? {
              zoomControlEnabled: false,
              toolbarEnabled: false,
              showsBuildings: false,
            }
          : {})}
        mapType="standard"
        userInterfaceStyle="light"
        customMapStyle={navigationStyle ? navigationMapStyle : customStyle}
      >
        {/* Route Polyline */}
        {routeData?.polylinePoints && (
          <RoutePolyline
            coordinates={routeData.polylinePoints.filter(validCoordinate)}
            outlined={activeTripStyle}
            width={navigationStyle ? 7 : activeTripStyle ? 5 : 4}
            outlineWidth={navigationStyle ? 12 : 8}
          />
        )}

        {/* Stops */}
        {routeData?.stops
          .filter(
            stop =>
              validCoordinate(stop.coordinate) &&
              (!navigationStyle || stop.isCurrent),
          )
          .map(stop => {
            if (activeTripStyle)
              return <TripStopMarker key={stop.id} stop={stop} />;
            if (stop.type === 'pickup') {
              return (
                <PickupMarker
                  key={stop.id}
                  coordinate={stop.coordinate}
                  label={stop.label}
                  isCurrent={stop.isCurrent}
                />
              );
            } else {
              return (
                <DropMarker
                  key={stop.id}
                  coordinate={stop.coordinate}
                  label={stop.label}
                  isCurrent={stop.isCurrent}
                />
              );
            }
          })}

        {/* Driver location */}
        {driver &&
          (navigationMode || activeTripStyle ? (
            <NavigationVehicleMarker
              key={vehicleCategory ?? 'unknown'}
              coordinate={driver}
              vehicleCategory={vehicleCategory}
            />
          ) : (
            <DriverMarker coordinate={driver} heading={heading} />
          ))}
      </MapView>
      {showControls ? (
        <MapControls
          onOverview={
            showOverview && points.length
              ? () => {
                  resetZoom();
                  last.current = '';
                  setMode('overview');
                  setIntent(value => value + 1);
                }
              : undefined
          }
          onRecenter={
            driver
              ? () => {
                  resetZoom();
                  last.current = '';
                  setMode(canFollow ? 'follow' : 'center');
                  setIntent(value => value + 1);
                }
              : undefined
          }
          recenterLabel={canFollow ? 'Follow driver' : 'Recenter map'}
          overviewIcon={activeTripStyle ? 'center_focus_strong' : undefined}
          onZoomIn={activeTripStyle && ready ? () => void zoomBy(1) : undefined}
          onZoomOut={
            activeTripStyle && ready ? () => void zoomBy(-1) : undefined
          }
          style={{ bottom: padding.bottom + 16 }}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLow,
  },
});

// Optional: Minimal custom map style to hide POIs, match brand, etc.
const mapStyle = [
  {
    featureType: 'poi',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit',
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },
];
