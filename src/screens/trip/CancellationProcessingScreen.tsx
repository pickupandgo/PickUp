import React, { useEffect, useRef } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing } from '../../theme';
import { TripController } from '../../services/trip/TripController';
import { getCurrentDriverId } from '../../services/engine/dispatch';
import { describeTripError } from '../../services/trip/tripErrors';
import { useI18n } from '../../i18n';
import type { TripActionResult } from '../../services/trip/TripService';
import { cancellationLabels } from '../../data/mockData';
import type { HomeScreenProps } from '../../types/navigation';

/**
 * CancellationProcessingScreen
 * Loading screen shown while cancellation is being processed.
 */
export interface CancellationProcessingScreenProps {
  readonly navigation: HomeScreenProps<'CancellationProcessing'>['navigation'];
  readonly route: HomeScreenProps<'CancellationProcessing'>['route'];
  readonly testID?: string;
}

export const CancellationProcessingScreen: React.FC<CancellationProcessingScreenProps> = ({
  navigation,
  route,
  testID,
}) => {
  const { tripId, reason, testOnly = false } = route.params;
  const { t } = useI18n();
  const job = useRef<{ key: string; work: Promise<TripActionResult> } | null>(null);

  useEffect(() => {
    let disposed = false;
    const owner = getCurrentDriverId();
    const key = JSON.stringify([owner, tripId, reason, testOnly]);
    if (job.current?.key !== key) job.current = {
      key,
      work: Promise.resolve().then(() => TripController.getInstance().cancelTrip(tripId, reason, testOnly)),
    };
    const current = () => !disposed && owner === getCurrentDriverId();
    job.current.work.then(result => {
      if (!current()) return;
      const cancelled = result.trip.id === tripId && result.trip.engineStatus === 'CANCELLED';
      const pending = result.paymentSync === 'PENDING' || result.paymentSync === 'REFUSED';
      navigation.replace('CancellationResult', {
        tripId, success: cancelled, syncPending: cancelled && pending,
        message: result.paymentSync === 'REFUSED' ? 'Engine cancelled this trip, but backend confirmation was refused. Contact support.' :
          pending ? 'Engine cancelled this trip. Backend confirmation is pending; the server will retry.' :
          cancelled ? undefined : 'The server has not confirmed cancellation. The trip was not cleared.',
      });
    }).catch(error => {
      if (!current()) return;
      navigation.replace('CancellationResult', {
        tripId, success: false,
        message: (error as { code?: string })?.code === 'TEST_CANCELLATION_DISABLED' ?
          'Test cancellation is not enabled on Engine for this customer and driver pair.' : describeTripError(error, t),
      });
    });
    return () => { disposed = true; };
  }, [navigation, tripId, reason, testOnly, t]);

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <View style={styles.container}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.title}>{cancellationLabels.processingTitle}</Text>
        <Text style={styles.subtitle}>{cancellationLabels.processingSubtitle}</Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.containerPadding,
    paddingHorizontal: spacing.lg,
  },
  title: {
    ...typography.headlineMd,
    color: colors.onSurface,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
});

export default CancellationProcessingScreen;
