import React, { useState, useCallback, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing } from '../../theme';
import { authData } from '../../data/mockData';
import { usePhoneCooldown } from '../../services/auth/AuthService';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { AppHeader } from '../../components/molecules/AppHeader';
import type { AuthScreenProps } from '../../types/navigation';

export interface OTPVerificationScreenProps {
  readonly navigation: AuthScreenProps<'OTPVerification'>['navigation'];
  readonly route: AuthScreenProps<'OTPVerification'>['route'];
  readonly onVerifyOtp: (otp: string) => Promise<boolean>;
  readonly onResendOtp: () => Promise<void>;
  readonly isLoading?: boolean;
  readonly error?: string | null;
  readonly testID?: string;
}

export const OTPVerificationScreen: React.FC<OTPVerificationScreenProps> = ({
  navigation,
  route,
  onVerifyOtp,
  onResendOtp,
  isLoading = false,
  error = null,
  testID,
}) => {
  const { phone, authMode = 'login' } = route.params;
  const isSignUp = authMode === 'signup';
  const { cooldownRemaining, isCoolingDown } = usePhoneCooldown(phone);

  const [otp, setOtp] = useState('');
  const [hasError, setHasError] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const isResendingRef = useRef(false);
  const isVerifyingRef = useRef(false);

  const handleOtpComplete = useCallback(async (value: string) => {
    if (isResendingRef.current || isVerifyingRef.current || isVerifying || isLoading || !/^\d{6}$/.test(value)) return;
    
    isVerifyingRef.current = true;
    setHasError(false);
    setLocalError(null);
    setSuccessMessage(null);
    setIsVerifying(true);
    
    try {
      const success = await onVerifyOtp(value);
      if (!success) {
        setHasError(true);
      }
    } catch (e: any) {
      setHasError(true);
      setLocalError(e?.message || 'Invalid OTP. Please try again.');
    } finally {
      isVerifyingRef.current = false;
      setIsVerifying(false);
    }
  }, [onVerifyOtp, isVerifying, isLoading]);

  const handleVerify = useCallback(async () => {
    if (otp.length < 6 || isVerifying || isLoading) return;
    await handleOtpComplete(otp);
  }, [otp, handleOtpComplete, isVerifying, isLoading]);

  const handleResend = useCallback(async () => {
    console.log('[AUTH] Resend pressed');
    if (isLoading || isVerifyingRef.current || cooldownRemaining > 0 || isCoolingDown || isResending || isResendingRef.current) {
      console.log('[AUTH] Resend blocked by cooldown');
      return;
    }

    isResendingRef.current = true;
    setIsResending(true);
    setHasError(false);
    setLocalError(null);
    setSuccessMessage(null);

    try {
      await onResendOtp();
      setOtp('');
      setSuccessMessage('A new verification code was requested.');
    } catch (e: any) {
      setHasError(true);
      setLocalError(e?.message || 'Failed to resend OTP. Please try again.');
    } finally {
      isResendingRef.current = false;
      setIsResending(false);
    }
  }, [isLoading, onResendOtp, cooldownRemaining, isCoolingDown, isResending]);

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <AppHeader
        title=""
        onBackPress={() => navigation.goBack()}
        showBackButton
        showDivider={false}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Text style={styles.title}>
            {isSignUp ? 'Driver Sign Up Verification' : 'Driver Log In Verification'}
          </Text>
          <Text style={styles.subtitle}>
            {isSignUp
              ? `Enter the 6-digit code sent to ${phone} to complete your registration.`
              : `Enter the 6-digit code sent to ${phone} to access your account.`}
          </Text>
          <Pressable onPress={() => navigation.goBack()}>
            <Text style={styles.changeNumber}>Change Number</Text>
          </Pressable>

          <View style={styles.otpInput}>
            {Array.from({ length: 6 }, (_, i) => (
              <Text key={i} accessible={false} style={[
                styles.digit, i === otp.length && styles.activeDigit,
                hasError && styles.invalidDigit,
              ]}>{otp[i] ?? ''}</Text>
            ))}
            <TextInput
              testID="login-sms-code"
              accessibilityLabel="6-digit verification code"
              autoFocus
              value={otp}
              style={styles.nativeInput}
              caretHidden
              selectTextOnFocus={false}
              keyboardType="number-pad"
              autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
              importantForAutofill="yes"
              autoCorrect={false}
              editable={!isVerifying && !isResending && !isLoading}
              onChangeText={text => {
                if (isVerifyingRef.current || isResendingRef.current) return;
                const digits = text.replace(/[^0-9]/g, '');
                if (digits.length > 6) return;
                setOtp(digits);
                setHasError(false);
                setLocalError(null);
                if (digits.length === 6 && digits !== otp) void handleOtpComplete(digits);
              }}
            />
          </View>
          <Text style={styles.hint}>
            {"Didn't get the SMS? Check Spam & blocked in your Messages app."}
          </Text>

          {successMessage && !hasError && !error && !localError ? (
            <Text style={styles.successText}>{successMessage}</Text>
          ) : null}

          {hasError || error || localError ? (
            <Text style={styles.errorText}>{localError || error || 'Invalid OTP. Please try again.'}</Text>
          ) : null}

          {/* Resend */}
          <View style={styles.resendContainer}>
            {isResending ? (
              <Text style={styles.resendTimer}>Requesting new code...</Text>
            ) : cooldownRemaining > 0 ? (
              <Text style={styles.resendTimer}>
                {authData.resendText} in {cooldownRemaining}s
              </Text>
            ) : (
              <Pressable
                onPress={handleResend}
                disabled={isLoading || isVerifying || isResending}
                accessibilityRole="button"
                accessibilityLabel={authData.resendText}
              >
                <Text style={styles.resendLink}>{authData.resendText}</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>

        <PrimaryButton
          label="VERIFY"
          onPress={handleVerify}
          disabled={otp.length !== 6 || isResending || isVerifying || isLoading}
          loading={isLoading || isVerifying}
          style={styles.verifyButton}
        />
      </KeyboardAvoidingView>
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
    paddingHorizontal: spacing.containerPadding,
  },
  content: {
    flexGrow: 1,
    paddingBottom: spacing.md,
    gap: spacing.xs,
    paddingTop: spacing.lg,
  },
  title: {
    ...typography.headlineMd,
    color: colors.primary,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    lineHeight: 22,
  },
  changeNumber: {
    ...typography.bodyMd,
    color: colors.primary,
    fontWeight: '700',
    marginTop: spacing.unit,
  },
  otpInput: {
    marginTop: spacing.md,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  digit: {
    ...typography.headlineMd, flex: 1, maxWidth: 48, height: 54,
    textAlign: 'center', lineHeight: 50, color: colors.onSurface,
    borderWidth: 1, borderRadius: 10, borderColor: colors.outline,
  },
  activeDigit: { borderColor: colors.primary, borderWidth: 2 },
  invalidDigit: { borderColor: colors.error },
  nativeInput: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, color: 'transparent',
    backgroundColor: 'transparent', textAlign: 'center',
    // Some Android keyboards draw composing digits over the six display cells.
    opacity: 0,
  },
  hint: {
    ...typography.bodyMd, textAlign: 'center',
    marginTop: spacing.sm, color: colors.onSurfaceVariant,
  },
  errorText: {
    ...typography.bodyMd,
    color: colors.error,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  successText: {
    ...typography.bodyMd,
    color: colors.success || '#10B981',
    textAlign: 'center',
    marginTop: spacing.md,
  },
  resendContainer: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
  resendTimer: {
    ...typography.bodyMd,
    color: colors.outline,
  },
  resendLink: {
    ...typography.bodyMd,
    color: colors.primary,
    fontWeight: '600',
  },
  verifyButton: {
    marginBottom: spacing.lg,
  },
});

export default OTPVerificationScreen;
