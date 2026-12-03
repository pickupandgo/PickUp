import { useEffect, useRef, useState } from 'react';
import { NativeModules, Platform } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { env } from '../config/env';
import { useI18n } from '../i18n';
import { requestCameraPermission } from '../services/cameraPermission';
import { getCurrentDriverId } from '../services/engine/dispatch';
import { engineStatusOf } from '../services/trip/tripErrors';
import type { ActiveTrip } from '../types/trip';

export interface DeliveryPhoto {
  uri: string;
  type?: string;
}

interface AndroidDeliveryCamera {
  capture(
    title: string,
    hint: string,
    shutterLabel: string,
    closeLabel: string,
    loading: string,
    failure: string,
  ): Promise<DeliveryPhoto | null>;
}

export function canTakeDeliveryPhoto(
  trip: ActiveTrip | null,
  tripId: string,
  stopId: string,
): boolean {
  if (trip?.id !== tripId) return false;
  const status = engineStatusOf(trip);
  const stop = trip.stops[trip.currentStopIndex];
  return (
    (status === 'IN_TRANSIT' || status === 'DROP_PROGRESS') &&
    stop?.id === stopId &&
    stop.type !== 'pickup' &&
    stop.engineStatus === 'ARRIVED' &&
    stop.otpVerified === true
  );
}

export function useDeliveryPhotoCapture({
  scope,
  enabled,
  isFocused,
  onPhoto,
}: {
  scope: string;
  enabled: boolean;
  isFocused: () => boolean;
  onPhoto: (photo: DeliveryPhoto) => void;
}) {
  const { t } = useI18n();
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<'permission' | 'camera' | null>(null);
  const mounted = useRef(false);
  const running = useRef(false);
  const current = useRef({ scope, enabled });
  current.current = { scope, enabled };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const capture = async () => {
    if (running.current || !enabled || !isFocused()) return;
    const uid = getCurrentDriverId();
    if (!env.IS_MOCK_MODE && !uid) return;
    running.current = true;
    setCapturing(true);
    setError(null);
    const stillCurrent = () =>
      mounted.current &&
      current.current.scope === scope &&
      current.current.enabled &&
      isFocused() &&
      (env.IS_MOCK_MODE || getCurrentDriverId() === uid);
    try {
      if (Platform.OS === 'android') {
        const permitted = await requestCameraPermission();
        if (!stillCurrent()) return;
        if (!permitted) {
          setError('permission');
          return;
        }
        const camera: AndroidDeliveryCamera = NativeModules.DeliveryCamera;
        const photo = await camera.capture(
          t('trip.photoCameraTitle'),
          t('trip.photoFrameHint'),
          t('trip.photoCapture'),
          t('common.close'),
          t('trip.photoStartingCamera'),
          t('trip.photoCaptureError'),
        );
        if (photo?.uri && stillCurrent()) onPhoto(photo);
        return;
      }
      const result = await launchCamera({
        mediaType: 'photo',
        quality: 0.7,
        saveToPhotos: false,
        cameraType: 'back',
        maxWidth: 1920,
        maxHeight: 1920,
      });
      if (!stillCurrent() || result.didCancel) return;
      const asset = result.assets?.[0];
      if (!result.errorCode && asset?.uri)
        onPhoto({ uri: asset.uri, type: asset.type });
      else if (env.IS_MOCK_MODE)
        onPhoto({ uri: 'mock://delivery-proof-photo.jpg' });
      else
        setError(result.errorCode === 'permission' ? 'permission' : 'camera');
    } catch {
      if (!stillCurrent()) return;
      if (env.IS_MOCK_MODE) onPhoto({ uri: 'mock://delivery-proof-photo.jpg' });
      else setError('camera');
    } finally {
      running.current = false;
      if (mounted.current) setCapturing(false);
    }
  };

  return { capture, capturing, error };
}
