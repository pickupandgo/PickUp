import { useState, useEffect, useCallback } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { LocationService } from './LocationService';
import { isFreshFix, newestFix } from './fixPolicy';
import type { 
  LocationResult, 
  LocationError, 
  PermissionState, 
  TrackingState,
  LocationConfig 
} from './types';

export function useDriverLocation(observe = true) {
  // Permission-only consumers must not request a fix or subscribe to GPS.
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const observing = observe && foreground;
  const [currentLocation, setCurrentLocation] = useState<LocationResult | null>(null);
  const [permissionState, setPermissionState] = useState<PermissionState>('not_determined');
  const [trackingState, setTrackingState] = useState<TrackingState>('idle');
  const [providerEnabled, setProviderEnabled] = useState<boolean>(false);
  const [error, setError] = useState<LocationError | null>(null);

  const checkStatus = useCallback(async () => {
    try {
      const pState = await LocationService.getPermissionStatus();
      setPermissionState(pState);
      
      const enabled = await LocationService.isProviderEnabled();
      setProviderEnabled(enabled);

      const isTrack = await LocationService.isTracking();
      // Only override trackingState to idle if it wasn't already stopped or background.
      // The native layer returns a boolean, so we map true to tracking, false to stopped.
      setTrackingState(isTrack ? 'tracking' : 'stopped');
      return pState;
    } catch (e: unknown) {
      setError({ code: 'UNKNOWN', message: e instanceof Error ? e.message : 'Failed to check status' });
      return 'not_determined' as const;
    }
  }, []);

  useEffect(() => {
    if (!observe) return;
    const update = (state: string | null | undefined) => {
      const active = state !== 'background' && state !== 'inactive';
      setForeground(active);
      if (active) void checkStatus();
    };
    const subscription = AppState.addEventListener('change', update);
    update(AppState.currentState);
    return () => subscription.remove();
  }, [checkStatus, observe]);

  useEffect(() => {
    if (!observing) {
      setCurrentLocation(null);
      return;
    }
    const locSub = LocationService.subscribeToLocationUpdates((location) => {
      if (!isFreshFix(location)) return;
      setCurrentLocation(current => newestFix(current, location));
      setError(null);
    });

    const errSub = LocationService.subscribeToLocationErrors((err) => {
      setError({ code: 'UNKNOWN_ERROR', message: err instanceof Error ? err.message : 'Unknown error' } as any);
    });

    const trackSub = LocationService.subscribeToTrackingState((state) => {
      setTrackingState(state);
    });

    return () => {
      locSub.remove();
      errSub.remove();
      trackSub.remove();
    };
  }, [observing]);

  useEffect(() => {
    if (!observing || !currentLocation) return;
    const timer = setTimeout(() => {
      setCurrentLocation(current => isFreshFix(current) ? current : null);
    }, Math.max(1, currentLocation.timestamp + 30001 - Date.now()));
    return () => clearTimeout(timer);
  }, [observing, currentLocation]);

  // Seed one immediate fix once permission is granted so maps can center on the
  // driver (and trip routing can compute) even before continuous tracking runs.
  useEffect(() => {
    let alive = true;
    if (observing && permissionState === 'granted' && !currentLocation) {
      LocationService.getCurrentLocation()
        .then((loc) => {
          if (!alive) return;
          if (isFreshFix(loc)) setCurrentLocation(current => newestFix(current, loc));
          setError(null);
        })
        .catch(() => {
          /* provider off / no fix yet — surfaced via error/toast elsewhere */
        });
    }
    return () => { alive = false; };
  }, [observing, permissionState, currentLocation]);

  const requestPermission = useCallback(async (): Promise<PermissionState> => {
    let blocked = false;
    if (Platform.OS === 'android') {
      try {
        const grants = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);
        const precise = grants[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
        blocked = precise === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
        if (precise === PermissionsAndroid.RESULTS.GRANTED && Number(Platform.Version) >= 33) {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        }
      } catch (err) {
        console.warn('Failed to request permissions:', err);
      }
    }
    const status = await checkStatus();
    if (blocked && status === 'denied') {
      setPermissionState('permanently_denied');
      return 'permanently_denied';
    }
    return status;
  }, [checkStatus]);

  const getCurrentLocation = useCallback(async () => {
    setError(null);
    try {
      const loc = await LocationService.getCurrentLocation();
      if (!isFreshFix(loc)) throw new Error('A fresh GPS fix is unavailable');
      setCurrentLocation(current => newestFix(current, loc));
      return loc;
    } catch (err: unknown) {
      setError({ code: 'UNKNOWN_ERROR', message: err instanceof Error ? err.message : 'Unknown error' } as any);
      throw err;
    }
  }, []);

  const startTracking = useCallback(async (config?: LocationConfig) => {
    setError(null);
    try {
      await LocationService.startTracking(config);
    } catch (err: unknown) {
      setError({ code: 'UNKNOWN_ERROR', message: err instanceof Error ? err.message : 'Unknown error' } as any);
      throw err;
    }
  }, []);

  const stopTracking = useCallback(async () => {
    try {
      await LocationService.stopTracking();
    } catch (err: unknown) {
      setError({ code: 'UNKNOWN_ERROR', message: err instanceof Error ? err.message : 'Unknown error' } as any);
      throw err;
    }
  }, []);

  return {
    currentLocation,
    permissionState,
    trackingState,
    providerEnabled,
    error,
    requestPermission,
    getCurrentLocation,
    startTracking,
    stopTracking,
    checkStatus
  };
}

