import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  Keyboard,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing } from '../../theme';
import { otpVerificationLabels } from '../../data/mockData';
import { AppHeader } from '../../components/molecules/AppHeader';
import { PaymentGateNotice } from '../../components/molecules/PaymentGateNotice';
import { EngineApiError } from '../../services/engine/engineClient';
import { OTPInput } from '../../components/atoms/OTPInput';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { TripLoadNotice } from '../../components/molecules/TripLoadNotice';
import { useLiveTrip } from '../../hooks/useActiveTrip';
import { usePaymentGate } from '../../hooks/usePaymentGate';
import { useI18n } from '../../i18n';
import { pickupHandoverAllowed } from '../../services/payments/collectionFlow';
import { TripController } from '../../services/trip/TripController';
import {
  describeTripError,
  engineStatusOf,
} from '../../services/trip/tripErrors';
import type { HomeScreenProps } from '../../types/navigation';
import type { ActiveTrip } from '../../types/trip';

/** Engine ride OTP length. */
const OTP_LENGTH = 4;

/** Statuses at or after a verified pickup. */
const VERIFIED: ReadonlySet<string> = new Set([
  'PICKUP_VERIFIED',
  'IN_TRANSIT',
  'DROP_PROGRESS',
  'DELIVERED',
  'COMPLETED',
]);

/**
 * PickupOTPScreen
 * Sender OTP verification before goods pickup. The OTP can be entered only once the payment
 * backend allows the pickup handover (the engine checks the same gate before the OTP). It only
 * verifies the pickup: the trip is started separately on the pickup screen.
 */
export interface PickupOTPScreenProps {
  readonly navigation: HomeScreenProps<'PickupOTP'>['navigation'];
  readonly route: HomeScreenProps<'PickupOTP'>['route'];
  readonly testID?: string;
}

export const PickupOTPScreen: React.FC<PickupOTPScreenProps> = ({
  navigation,
  route,
  testID,
}) => {
  const { tripId, stopId } = route.params;
  const trip = useLiveTrip(tripId);
  if (!trip)
    return (
      <TripLoadNotice tripId={tripId} onHome={() => navigation.popToTop()} />
    );

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <AppHeader
        title={otpVerificationLabels.pickupOtpTitle}
        onBackPress={() => navigation.goBack()}
        showBackButton
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <PickupOTPContent
          trip={trip}
          onContinue={() => {
            if (engineStatusOf(trip) === 'PICKUP_VERIFIED')
              navigation.popTo('ArrivedAtPickup', { tripId, stopId });
            else navigation.popTo('ActiveTrip', { tripId });
          }}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export function PickupOTPContent({
  trip,
  onContinue,
  onCollect,
}: {
  trip: ActiveTrip;
  onContinue: () => void;
  onCollect?: (backendTripId: string) => void;
}) {
  const { t } = useI18n();
  const tripId = trip.id;
  const gate = usePaymentGate(trip);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const submitting = useRef(false);

  // Verified (by this screen, or found so after a timeout and a re-read): back to the pickup
  // screen, where the driver starts the trip.
  const verified = VERIFIED.has(engineStatusOf(trip));
  const allowed = gate.view.kind === 'mock' || pickupHandoverAllowed(gate.gate);

  const handleVerify = useCallback(async () => {
    if (submitting.current || !allowed || otp.length !== OTP_LENGTH) return;
    submitting.current = true;
    setIsLoading(true);
    setError(null);
    try {
      await TripController.getInstance().verifyPickupOTP(tripId, otp);
      Keyboard.dismiss();
    } catch (e) {
      if (e instanceof EngineApiError && e.status === 400) setOtp('');
      setError(describeTripError(e, t));
      gate.refresh();
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  }, [otp, tripId, t, gate, allowed]);

  const handleComplete = useCallback(async (value: string) => {
    setOtp(value);
  }, []);

  if (verified) {
    return (
      <View style={styles.feedbackContainer}>
        <View style={styles.successIcon}>
          <Icon name="check_circle" style={styles.successIconText} />
        </View>
        <Text style={styles.feedbackTitle}>
          {otpVerificationLabels.successTitle}
        </Text>
        <PrimaryButton label="Continue" onPress={onContinue} />
      </View>
    );
  }

  const paymentNotice = onCollect ? (
    <PaymentGateNotice
      view={gate.view}
      error={gate.error}
      paidWith={gate.paidWith}
      stage="PICKUP"
      onCollect={onCollect}
    />
  ) : null;

  return (
    <View style={[styles.form, !onCollect && styles.fullForm]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {!allowed && paymentNotice}
        <Text style={styles.subtitle}>
          {otpVerificationLabels.pickupOtpSubtitle}
        </Text>
        {!allowed ? (
          <Text style={styles.lockedText} accessibilityLiveRegion="polite">
            {gate.view.kind === 'loading'
              ? t('trip.gateChecking')
              : t('trip.otpLocked')}
          </Text>
        ) : null}
        <OTPInput
          singleField
          length={OTP_LENGTH}
          value={otp}
          onChange={value => { setOtp(value); setError(null); }}
          onComplete={handleComplete}
          disabled={isLoading || !allowed}
          hasError={error !== null}
        />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {allowed && paymentNotice}
      </ScrollView>
      <PrimaryButton
        label={otpVerificationLabels.verifyLabel}
        onPress={handleVerify}
        disabled={otp.length < OTP_LENGTH || !allowed || isLoading}
        loading={isLoading}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  container: {
    flex: 1,
    paddingHorizontal: spacing.containerPadding,
  },
  content: {
    paddingBottom: spacing.containerPadding,
    gap: spacing.md,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  form: { flexShrink: 1, paddingBottom: spacing.md },
  fullForm: {
    flex: 1,
    paddingTop: spacing.lg,
    justifyContent: 'space-between',
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    lineHeight: 22,
  },
  lockedText: {
    ...typography.bodyMd,
    color: colors.error,
  },
  errorText: {
    ...typography.bodyMd,
    color: colors.error,
    textAlign: 'center',
  },
  feedbackContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.containerPadding,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.homeMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successIconText: {
    fontSize: 40,
    color: colors.homeGreen,
  },
  feedbackTitle: {
    ...typography.headlineMd,
    color: colors.onSurface,
  },
});

export default PickupOTPScreen;
