import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import type { LocationResult, PermissionState, LocationConfig, GeofenceRequest } from './types';

const LINKING_ERROR =
  `The package 'PickUpLocationModule' doesn't seem to be linked. Make sure: \n\n` +
  Platform.select({ ios: "- You have run 'pod install'\n", default: '' }) +
  '- You rebuilt the app after installing the package\n' +
  '- You are not using Expo Go\n';

const nativeLocation = NativeModules.PickUpLocationModule;
const iosWithoutTracking = Platform.OS === 'ios' && !nativeLocation;
const iosUnavailable = async () => {
  throw new Error('Live driver location is unavailable in this iPhone build.');
};
const iosInactive = async () => false;
const iosFallback = {
  getConnectionHealth: async () => 'DISCONNECTED',
  getOnlinePreference: iosInactive,
  setOnlinePreference: (online: boolean) => online ? iosUnavailable() : iosInactive(),
  setPublishing: (enabled: boolean) => enabled ? iosUnavailable() : iosInactive(),
  getPermissionStatus: iosUnavailable,
  requestLocationPermission: iosUnavailable,
  hasBackgroundPermission: iosInactive,
  isProviderEnabled: iosInactive,
  getCurrentLocation: iosUnavailable,
  startTracking: iosUnavailable,
  stopTracking: iosInactive,
  isTracking: iosInactive,
  startForegroundService: iosUnavailable,
  stopForegroundService: iosInactive,
  isForegroundServiceRunning: iosInactive,
  addGeofence: iosUnavailable,
  removeGeofence: iosUnavailable,
};
const PickUpLocationModule = nativeLocation ?? (iosWithoutTracking ? iosFallback : new Proxy({}, {
  get() {
    throw new Error(LINKING_ERROR);
  },
}));

export const LocationEventEmitter: Pick<NativeEventEmitter, 'addListener'> = iosWithoutTracking
  ? { addListener: () => ({ remove() {} }) }
  : new NativeEventEmitter(PickUpLocationModule);

export const LOCATION_EVENTS = {
  LOCATION_UPDATE: 'onLocationUpdate',
  LOCATION_ERROR: 'onLocationError',
  TRACKING_STATE_CHANGED: 'onTrackingStateChanged',
  GEOFENCE_EVENT: 'onGeofenceEvent',
  GEOFENCE_ERROR: 'onGeofenceError',
} as const;

export const NativeLocationModule = {
  getConnectionHealth(): Promise<'CONNECTED' | 'RECONNECTING' | 'STALE' | 'DISCONNECTED'> { return PickUpLocationModule.getConnectionHealth(); },
  getOnlinePreference(): Promise<boolean> { return PickUpLocationModule.getOnlinePreference(); },
  setOnlinePreference(online: boolean): Promise<boolean> { return PickUpLocationModule.setOnlinePreference(online); },
  setPublishing(enabled: boolean, tripId: string | null, engineBaseURL?: string): Promise<boolean> {
    if (Platform.OS === 'ios' && nativeLocation) {
      return nativeLocation.configurePublishing(enabled, tripId, engineBaseURL ?? null);
    }
    return PickUpLocationModule.setPublishing(enabled, tripId);
  },
  requestLocationPermission(): Promise<PermissionState> {
    return PickUpLocationModule.requestLocationPermission();
  },
  getPermissionStatus(): Promise<PermissionState> {
    return PickUpLocationModule.getPermissionStatus();
  },

  hasBackgroundPermission(): Promise<boolean> {
    return PickUpLocationModule.hasBackgroundPermission();
  },

  isProviderEnabled(): Promise<boolean> {
    return PickUpLocationModule.isProviderEnabled();
  },

  getCurrentLocation(): Promise<LocationResult> {
    return PickUpLocationModule.getCurrentLocation();
  },

  startTracking(config?: LocationConfig): Promise<boolean> {
    return PickUpLocationModule.startTracking(config || null);
  },

  stopTracking(): Promise<boolean> {
    return PickUpLocationModule.stopTracking();
  },

  isTracking(): Promise<boolean> {
    return PickUpLocationModule.isTracking();
  },

  startForegroundService(): Promise<boolean> {
    return PickUpLocationModule.startForegroundService();
  },

  stopForegroundService(): Promise<boolean> {
    return PickUpLocationModule.stopForegroundService();
  },

  isForegroundServiceRunning(): Promise<boolean> {
    return PickUpLocationModule.isForegroundServiceRunning();
  },

  addGeofence(params: GeofenceRequest): Promise<boolean> {
    return PickUpLocationModule.addGeofence(params);
  },

  removeGeofence(geofenceId: string): Promise<boolean> {
    return PickUpLocationModule.removeGeofence(geofenceId);
  },
};
