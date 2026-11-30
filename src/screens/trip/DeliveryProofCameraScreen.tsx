import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { launchCamera } from 'react-native-image-picker';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { AppHeader } from '../../components/molecules/AppHeader';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { deliveryProofLabels } from '../../data/mockData';
import { useLiveTrip } from '../../hooks/useActiveTrip';
import { useI18n } from '../../i18n';
import { getCurrentDriverId } from '../../services/engine/dispatch';
import { canTakeDropProof } from '../../services/trip/tripLifecycle';
import { colors, spacing, typography } from '../../theme';
import type { HomeScreenProps } from '../../types/navigation';

export interface DeliveryProofCameraScreenProps {
  readonly navigation: HomeScreenProps<'DeliveryProofCamera'>['navigation'];
  readonly route: HomeScreenProps<'DeliveryProofCamera'>['route'];
  readonly testID?: string;
}

export function DeliveryProofCameraScreen({ navigation, route, testID }: DeliveryProofCameraScreenProps) {
  const { tripId, stopId } = route.params;
  const { t } = useI18n();
  const trip = useLiveTrip(tripId);
  const eligible = canTakeDropProof(trip, stopId);
  const stopScope = `${tripId}:${stopId}`;
  const currentStop = useRef({ eligible, stopScope });
  currentStop.current = { eligible, stopScope };
  const capturing = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const capture = async () => {
    const uid = getCurrentDriverId();
    if (!uid || !eligible || capturing.current) return;
    const isCurrent = () => mounted.current && navigation.isFocused?.() !== false &&
      getCurrentDriverId() === uid && currentStop.current.eligible && currentStop.current.stopScope === stopScope;
    capturing.current = true;
    setBusy(true);
    setError(null);
    setPermissionDenied(false);
    try {
      const result = await launchCamera({
        mediaType: 'photo', cameraType: 'back', quality: 0.7,
        maxWidth: 1920, maxHeight: 1920, saveToPhotos: false,
        includeExtra: false, assetRepresentationMode: 'compatible',
      });
      if (!isCurrent() || result.didCancel) return;
      if (result.errorCode === 'permission') {
        setPermissionDenied(Platform.OS === 'ios');
        setError(t('trip.cameraPermissionDenied'));
        return;
      }
      const photo = result.assets?.[0];
      if (result.errorCode || !photo?.uri || !/^(file|content):\/\//.test(photo.uri)) {
        setError(t('trip.cameraFailed'));
        return;
      }
      navigation.navigate('DeliveryProofPreview', {
        tripId, stopId, photoUri: photo.uri, photoType: photo.type,
      });
    } catch {
      if (isCurrent()) setError(t('trip.cameraFailed'));
    } finally {
      capturing.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} testID={testID}>
      <AppHeader title={deliveryProofLabels.cameraTitle} onBackPress={() => navigation.goBack()} />
      <View style={styles.content}>
        <Text style={styles.instructions}>
          {eligible ? deliveryProofLabels.cameraInstructions : t('trip.photoNeedsVerifiedStop')}
        </Text>
        {error && <InlineErrorBanner message={error} />}
        {eligible && <PrimaryButton label={t('trip.openCamera')} onPress={capture} loading={busy} />}
        {permissionDenied && <SecondaryButton label={t('trip.openCameraSettings')} onPress={() => {
          Linking.openSettings().catch(() => setError(t('trip.cameraPermissionDenied')));
        }} />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1, justifyContent: 'center', padding: spacing.containerPadding, gap: spacing.gutter },
  instructions: { ...typography.bodyMd, color: colors.onSurfaceVariant },
});

export default DeliveryProofCameraScreen;
