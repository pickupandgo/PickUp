import { TestCancellationButton } from '../../components/molecules/TestCancellationButton';
import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { AppHeader } from '../../components/molecules/AppHeader';
import { InlineErrorBanner } from '../../components/molecules/InlineErrorBanner';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { useLiveTrip } from '../../hooks/useActiveTrip';
import {
  canTakeDeliveryPhoto,
  useDeliveryPhotoCapture,
} from '../../hooks/useDeliveryPhotoCapture';
import { openDeviceSettings } from '../../services/supportContact';
import { useI18n } from '../../i18n';
import { TripController } from '../../services/trip/TripController';
import {
  uploadDeliveryProof,
  type ProofUpload,
  type ProofPhase,
} from '../../services/trip/DeliveryProofService';
import { getCurrentDriverId } from '../../services/engine/dispatch';
import { env } from '../../config/env';
import {
  describeTripError,
  engineStatusOf,
} from '../../services/trip/tripErrors';
import type { HomeScreenProps } from '../../types/navigation';

/**
 * DeliveryProofPreviewScreen
 * Preview the delivery photo, then confirm the delivery with the engine (backend first: an
 * unpaid drop is never delivered). A failure stays on this drop, shows why and re-reads the
 * trip; it is never shown as a success. The last delivery never completes the trip by itself:
 * the driver completes it explicitly.
 */
export interface DeliveryProofPreviewScreenProps {
  readonly navigation: HomeScreenProps<'DeliveryProofPreview'>['navigation'];
  readonly route: HomeScreenProps<'DeliveryProofPreview'>['route'];
  readonly testID?: string;
}

export const DeliveryProofPreviewScreen: React.FC<
  DeliveryProofPreviewScreenProps
> = ({ navigation, route, testID }) => {
  const { tripId, stopId, photoUri, photoType } = route.params;
  const { t } = useI18n();
  const { height } = useWindowDimensions();
  const trip = useLiveTrip(tripId);
  const [busy, setBusy] = useState<'deliver' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadPhase, setUploadPhase] = useState<ProofPhase | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const proof = useRef<ProofUpload | undefined>(undefined);
  const locked = useRef<string | null>(null);
  const mounted = useRef(true);
  const scope = `${tripId}:${stopId}:${photoUri}`;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    proof.current = undefined;
    locked.current = null;
    setPhotoFailed(false);
    setBusy(null);
    setError(null);
    setUploadPhase(null);
  }, [tripId, stopId, photoUri]);

  // Delivered according to the engine (this request, or found so after a timeout and a re-read).
  const stop = trip?.stops.find(s => s.id === stopId);
  const delivered = stop?.engineStatus === 'DELIVERED';
  const allDone = trip ? engineStatusOf(trip) === 'DELIVERED' : false;
  const canRetake = canTakeDeliveryPhoto(trip, tripId, stopId);
  const retake = useDeliveryPhotoCapture({
    scope,
    enabled: canRetake && busy === null,
    isFocused: navigation.isFocused,
    onPhoto: ({ uri, type }) =>
      navigation.replace('DeliveryProofPreview', {
        tripId,
        stopId,
        photoUri: uri,
        photoType: type,
      }),
  });

  const handleConfirm = useCallback(async () => {
    if (locked.current || photoFailed || retake.capturing) return;
    locked.current = scope;
    const uid = getCurrentDriverId();
    const current = () =>
      mounted.current &&
      currentScope.current === scope &&
      getCurrentDriverId() === uid;
    setBusy('deliver');
    setError(null);
    try {
      const reference = env.IS_MOCK_MODE
        ? photoUri
        : await uploadDeliveryProof({
            tripId,
            stopId,
            uri: photoUri,
            contentType: photoType,
            previous: proof.current,
            isCurrent: current,
            onPrepared: value => {
              if (current()) proof.current = value;
            },
            onPhase: value => {
              if (current()) setUploadPhase(value);
            },
          });
      if (!current()) return;
      setUploadPhase(null);
      await TripController.getInstance().confirmDropDelivery(
        tripId,
        stopId,
        reference,
      );
    } catch (e) {
      if (current())
        setError(
          e instanceof Error && !(e as { code?: string }).code
            ? e.message
            : describeTripError(e, t),
        );
    } finally {
      if (locked.current === scope) locked.current = null;
      if (current()) {
        setBusy(null);
        setUploadPhase(null);
      }
    }
  }, [
    tripId,
    stopId,
    photoUri,
    photoType,
    photoFailed,
    scope,
    t,
    retake.capturing,
  ]);

  const backToTrip = () => navigation.popTo('ActiveTrip', { tripId });

  const handleRetake = () => {
    if (!locked.current) void retake.capture();
  };
  const retakeButton = (
    <SecondaryButton
      label={
        retake.capturing ? t('trip.photoStartingCamera') : t('trip.photoRetake')
      }
      onPress={handleRetake}
      disabled={busy !== null || retake.capturing || !canRetake}
      style={styles.secondaryAction}
    />
  );

  if (delivered) {
    return (
      <SafeAreaView style={styles.safeArea} testID={testID}>
        <View style={styles.feedbackContainer}>
          <View style={styles.successIcon}>
            <Icon name="cloud_done" style={styles.successIconText} />
          </View>
          <Text style={styles.feedbackTitle}>{t('trip.delivered')}</Text>
          <Text style={styles.feedbackSubtitle}>
            {allDone
              ? t('trip.allDropsDone')
              : 'Delivery confirmed by the backend. Continue to the next drop.'}
          </Text>
          <View style={styles.feedbackActions}>
            <PrimaryButton
              label={allDone ? t('trip.backToTrip') : t('trip.nextDrop')}
              onPress={backToTrip}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <AppHeader
        title={t('trip.photoReviewTitle')}
        titleAlign="left"
        style={styles.header}
        onBackPress={retake.capturing ? undefined : () => navigation.goBack()}
        showBackButton
      />
      <ScrollView style={styles.body} contentContainerStyle={styles.container}>
        <View style={styles.previewContainer}>
          {photoUri && photoUri.startsWith('mock://') ? (
            <View style={styles.previewPlaceholder}>
              <Icon name="image" style={styles.previewIcon} />
              <Text style={styles.previewText}>Photo Preview</Text>
            </View>
          ) : (
            <Image
              key={photoUri}
              source={{ uri: photoUri }}
              style={[
                styles.previewImage,
                { height: Math.max(140, Math.min(height * 0.45, 410)) },
              ]}
              resizeMode="contain"
              onError={() => {
                setPhotoFailed(true);
                setError(
                  'This photo is no longer available. Retake it before confirming.',
                );
              }}
            />
          )}
          <View style={styles.reviewHint}>
            <Icon name="photo_camera" size={17} color={colors.success} />
            <Text style={styles.hintText}>{t('trip.photoReviewHint')}</Text>
          </View>
        </View>

        {error ? (
          <View style={styles.errorBlock}>
            <InlineErrorBanner message={error} />
            <Text style={styles.feedbackSubtitle}>
              {t('trip.deliveryNotConfirmed')}
            </Text>
          </View>
        ) : null}

        {retake.error && (
          <InlineErrorBanner
            message={t(
              retake.error === 'permission'
                ? 'trip.photoCameraPermission'
                : 'trip.cameraFailed',
            )}
          />
        )}
        {retake.error === 'permission' && (
          <SecondaryButton
            label={t('trip.photoOpenSettings')}
            onPress={() => void openDeviceSettings()}
          />
        )}
      </ScrollView>
      <View style={styles.actions}>
        <PrimaryButton
          label={
            uploadPhase === 'preparing'
              ? 'Preparing photo…'
              : uploadPhase === 'uploading'
              ? 'Uploading photo…'
              : uploadPhase === 'scan-pending'
              ? 'Checking photo safety…'
              : uploadPhase === 'verifying'
              ? 'Verifying photo…'
              : error
              ? t('trip.tryAgain')
              : t('trip.photoConfirmUpload')
          }
          onPress={handleConfirm}
          loading={busy === 'deliver'}
          disabled={busy !== null || retake.capturing || !trip || photoFailed}
          compact
          iconName="cloud_upload"
          style={
            busy !== null || retake.capturing || !trip || photoFailed
              ? undefined
              : styles.confirmButton
          }
        />
        {error ? (
          <>
            {retakeButton}
            <SecondaryButton
              label={t('trip.backToDrop')}
              onPress={backToTrip}
              disabled={busy !== null || retake.capturing}
              style={styles.secondaryAction}
            />
          </>
        ) : (
          retakeButton
        )}
        <TestCancellationButton
          disabled={busy !== null || retake.capturing || !trip}
          onPress={() =>
            navigation.navigate('CancellationReason', {
              tripId,
              testOnly: true,
            })
          }
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  header: {
    backgroundColor: colors.surfaceContainerLowest,
  },
  body: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLow,
  },
  container: {
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: spacing.gutter,
    gap: spacing.gutter,
  },
  previewContainer: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceContainerHigh,
    padding: spacing.xs,
  },
  previewPlaceholder: {
    minHeight: 180,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  previewImage: {
    width: '100%',
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerLow,
  },
  reviewHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.gutter,
  },
  hintText: {
    ...typography.bodyMd,
    flex: 1,
    color: colors.onSurfaceVariant,
  },
  previewIcon: {
    fontSize: 64,
    color: colors.outline,
  },
  previewText: {
    ...typography.headlineSm,
    color: colors.onSurfaceVariant,
  },
  errorBlock: {
    gap: spacing.xs,
    marginBottom: spacing.gutter,
  },
  actions: {
    backgroundColor: colors.surfaceContainerLowest,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.outlineVariant,
    paddingHorizontal: spacing.containerPadding,
    paddingVertical: spacing.gutter,
    gap: spacing.xs,
  },
  confirmButton: {
    backgroundColor: '#087748',
  },
  secondaryAction: {
    minHeight: 44,
    paddingVertical: spacing.xs,
  },
  feedbackContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.containerPadding,
    paddingHorizontal: spacing.lg,
  },
  feedbackActions: {
    alignSelf: 'stretch',
    gap: spacing.gutter,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#e8f5e9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successIconText: {
    fontSize: 40,
    color: '#2e7d32',
  },
  feedbackTitle: {
    ...typography.headlineMd,
    color: colors.onSurface,
    textAlign: 'center',
  },
  feedbackSubtitle: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
});

export default DeliveryProofPreviewScreen;
