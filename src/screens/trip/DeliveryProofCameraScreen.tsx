import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { useLiveTrip } from '../../hooks/useActiveTrip';
import {
  canTakeDeliveryPhoto,
  useDeliveryPhotoCapture,
} from '../../hooks/useDeliveryPhotoCapture';
import { useI18n } from '../../i18n';
import { openDeviceSettings } from '../../services/supportContact';
import { colors, spacing, typography } from '../../theme';
import type { HomeScreenProps } from '../../types/navigation';

export interface DeliveryProofCameraScreenProps {
  readonly navigation: HomeScreenProps<'DeliveryProofCamera'>['navigation'];
  readonly route: HomeScreenProps<'DeliveryProofCamera'>['route'];
  readonly testID?: string;
}

export function DeliveryProofCameraScreen({
  navigation,
  route,
  testID,
}: DeliveryProofCameraScreenProps) {
  const { tripId, stopId } = route.params;
  const { t } = useI18n();
  const trip = useLiveTrip(tripId);
  const ready = canTakeDeliveryPhoto(trip, tripId, stopId);
  const dismiss = () => navigation.goBack();
  const photo = useDeliveryPhotoCapture({
    scope: `${tripId}:${stopId}`,
    enabled: ready,
    isFocused: navigation.isFocused,
    onPhoto: ({ uri, type }) =>
      navigation.replace('DeliveryProofPreview', {
        tripId,
        stopId,
        photoUri: uri,
        photoType: type,
      }),
  });

  return (
    <View style={styles.overlay} testID={testID}>
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={styles.sheet}
        accessibilityViewIsModal
      >
        <View style={styles.handle} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.body}
          bounces={false}
        >
          <View style={styles.statusRow}>
            {ready && (
              <>
                <View style={styles.statusIcon}>
                  <Icon name="check" size={18} color={colors.homeGreen} />
                </View>
                <Text style={styles.status}>{t('trip.otpVerifiedStatus')}</Text>
              </>
            )}
            <Pressable
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              disabled={photo.capturing}
              onPress={dismiss}
            >
              <Icon name="close" size={21} color={colors.primary} />
            </Pressable>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {t('trip.takePhotoTitle')}
          </Text>
          <Text style={styles.subtitle}>
            {ready
              ? t('trip.takePhotoHint')
              : t(
                  trip ? 'trip.photoStopUnavailable' : 'trip.photoCheckingStop',
                )}
          </Text>
          {photo.error && (
            <InlineErrorBanner
              message={t(
                photo.error === 'permission'
                  ? 'trip.photoCameraPermission'
                  : 'trip.cameraFailed',
              )}
            />
          )}
          {photo.error === 'permission' && (
            <SecondaryButton
              label={t('trip.photoOpenSettings')}
              onPress={() => void openDeviceSettings()}
            />
          )}
          <PrimaryButton
            compact
            iconName="photo_camera"
            label={t('trip.photoCapture')}
            disabled={!ready}
            loading={photo.capturing}
            style={ready ? styles.capture : undefined}
            onPress={() => void photo.capture()}
          />
          <Pressable
            style={styles.notNow}
            accessibilityRole="button"
            accessibilityLabel={t('common.notNow')}
            disabled={photo.capturing}
            onPress={dismiss}
          >
            <Text style={styles.status}>{t('common.notNow')}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(3, 7, 29, 0.32)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: colors.outlineVariant,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: spacing.containerPadding, gap: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  close: {
    marginLeft: 'auto',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notNow: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  statusIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.homeMint,
  },
  status: { ...typography.bodyMd, fontWeight: '600', color: colors.primary },
  title: { ...typography.headlineMd, color: colors.primary },
  subtitle: { ...typography.bodyMd, color: colors.onSurfaceVariant },
  capture: { backgroundColor: '#087A51' },
});

export default DeliveryProofCameraScreen;
