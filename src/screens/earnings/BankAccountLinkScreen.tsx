import React, { useEffect, useRef, useState } from 'react';
import { getAuth, onAuthStateChanged } from '@react-native-firebase/auth';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/molecules/AppHeader';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { borderRadius, colors, spacing, typography } from '../../theme';
import type { EarningsScreenProps } from '../../types/navigation';
import { getBankAccountLinkApi, reauthenticateBankAccount, sendBankAccountOtp, validBankDetails, type BankDetails } from '../../services/payments/bankAccountLink';
import { describePaymentsError, PaymentsApiError } from '../../services/payments/paymentsErrors';

const empty: BankDetails = { accountHolderName: '', ifsc: '', accountNumber: '', confirmAccountNumber: '' };
const fields = [
  { key: 'accountHolderName', label: 'Account holder name', length: 120 },
  { key: 'ifsc', label: 'IFSC', length: 11 },
  { key: 'accountNumber', label: 'Account number', length: 18 },
  { key: 'confirmAccountNumber', label: 'Confirm account number', length: 18 },
] as const;

function bankError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/invalid-verification-code': return 'Incorrect code. Check your SMS and try again.';
    case 'auth/session-expired': return 'This code expired. Request another code.';
    case 'auth/too-many-requests': return 'Too many requests. Please wait and try again.';
    case 'BANK_PHONE_REQUIRED': return 'A verified mobile number is needed to link a bank account.';
    case 'PAYOUT_PROVIDER_NOT_CONFIGURED':
    case 'PAYOUT_PROVIDER_UNAVAILABLE': return 'Bank verification is currently unavailable. Please try again later.';
    case 'BANK_CHANGE_REQUEST_EXPIRED': return 'This request expired. Send another code.';
    case 'BANK_CHANGE_REQUEST_CLOSED': return 'This request is closed. Go back to check your bank account status.';
    case 'STEP_UP_REQUIRED': return 'Fresh phone verification is required. Request another code and try again.';
    case 'VALIDATION_FAILED': return 'Check the account holder name, account numbers and IFSC.';
    case 'TIMEOUT':
    case 'NETWORK_ERROR': return 'Connection interrupted. If you submitted the account, go back to check its status before retrying.';
    default: return error instanceof PaymentsApiError ? describePaymentsError(error) : 'Bank verification could not continue. Try again.';
  }
}

export function BankAccountLinkScreen({ navigation }: EarningsScreenProps<'BankAccountLink'>) {
  const [uid] = useState(() => getAuth().currentUser?.uid ?? null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [details, setDetails] = useState(empty);
  const [challenge, setChallenge] = useState<{ id: string; expiresAt: number; phoneHint: string; verificationId: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedLast4, setSubmittedLast4] = useState<string | null>(null);
  const mounted = useRef(false);
  const lock = useRef(false);
  const invalidSession = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = onAuthStateChanged(getAuth(), user => {
      if (user?.uid === uid) return;
      invalidSession.current = true;
      setSessionEnded(true);
      setDetails(empty);
      setChallenge(null);
      setCode('');
      setSubmittedLast4(null);
      setError(null);
    });
    return () => { mounted.current = false; unsubscribe(); };
  }, [uid]);

  function current() {
    return mounted.current && !invalidSession.current && uid !== null && getAuth().currentUser?.uid === uid;
  }

  async function run(action: (owner: string) => Promise<void>) {
    if (!uid || !current() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try { await action(uid); }
    catch (cause) { if (current()) setError(bankError(cause)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  const send = () => {
    if (!validBankDetails(details)) return;
    void run(async owner => {
      setChallenge(null);
      setCode('');
      if (!getAuth().currentUser?.phoneNumber) throw new PaymentsApiError('BANK_PHONE_REQUIRED', 'Registered phone missing', 400);
      const request = await getBankAccountLinkApi(owner).start();
      if (!current()) return;
      const verification = await sendBankAccountOtp(owner);
      if (!current()) return;
      setCode(verification.code.replace(/\D/g, '').slice(0, 6));
      setChallenge({ ...request, verificationId: verification.verificationId });
    });
  };

  const confirm = () => {
    if (!challenge || !/^\d{6}$/.test(code) || !validBankDetails(details)) return;
    void run(async owner => {
      if (Date.now() >= challenge.expiresAt) throw new PaymentsApiError('BANK_CHANGE_REQUEST_EXPIRED', 'Request expired', 409);
      await reauthenticateBankAccount(owner, challenge.verificationId, code);
      if (!current()) return;
      const account = await getBankAccountLinkApi(owner).confirm(challenge.id, details);
      if (!current()) return;
      setDetails(empty);
      setChallenge(null);
      setCode('');
      setSubmittedLast4(account.accountNumberLast4);
    });
  };

  return <SafeAreaView style={styles.page}>
    <AppHeader title="Payout bank account" onBackPress={() => navigation.goBack()} showBackButton />
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {sessionEnded || !uid ? <Text accessibilityRole="alert" style={styles.body}>Sign in again to manage your payout bank account.</Text>
          : submittedLast4 ? <>
            <Text style={styles.heading}>Submitted for verification</Text>
            <Text style={styles.body}>Bank account ending in {submittedLast4}. Payouts become available after verification and approval.</Text>
            <PrimaryButton label="Back to earnings" onPress={() => navigation.goBack()} />
          </> : <>
            <Text style={styles.heading}>Bank details</Text>
            <Text style={styles.body}>If you replace an existing bank account, payouts pause until your new account is approved.</Text>
            {fields.map(({ key, label, length }) => {
              const accountNumber = key === 'accountNumber' || key === 'confirmAccountNumber';
              return <React.Fragment key={key}>
                <Text style={styles.label}>{label}</Text>
                <TextInput style={styles.input} accessibilityLabel={label} editable={!busy} value={details[key]}
                  maxLength={length} autoCorrect={false} autoCapitalize={key === 'ifsc' ? 'characters' : 'none'}
                  keyboardType={accountNumber ? 'number-pad' : 'default'} secureTextEntry={accountNumber}
                  onChangeText={value => setDetails(previous => ({ ...previous,
                    [key]: accountNumber ? value.replace(/\D/g, '') : key === 'ifsc' ? value.toUpperCase() : value,
                  }))} />
              </React.Fragment>;
            })}
            {details.confirmAccountNumber && details.accountNumber !== details.confirmAccountNumber ?
              <Text style={styles.error}>The account numbers do not match.</Text> : null}
            {challenge ? <>
              <Text style={styles.label}>Code sent to {challenge.phoneHint}</Text>
              <TextInput style={styles.input} accessibilityLabel="6-digit verification code" editable={!busy} value={code}
                onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad"
                textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : undefined}
                autoComplete={Platform.OS === 'android' ? 'sms-otp' : undefined} />
            </> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <PrimaryButton label={challenge ? 'Verify and submit bank account' : 'Send verification code'}
              onPress={challenge ? confirm : send} loading={busy}
              disabled={!validBankDetails(details) || (challenge !== null && code.length !== 6)} />
            {challenge ? <SecondaryButton label="Request another code" onPress={send} disabled={busy || !validBankDetails(details)} /> : null}
          </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.containerPadding, gap: spacing.sm },
  heading: { ...typography.headlineMd, color: colors.onSurface },
  body: { ...typography.bodyMd, color: colors.onSurfaceVariant },
  label: { ...typography.bodyMd, color: colors.onSurface, marginTop: spacing.xs },
  input: { ...typography.bodyMd, color: colors.onSurface, minHeight: 48, paddingHorizontal: spacing.md,
    borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: borderRadius.md },
  error: { ...typography.bodyMd, color: colors.error },
});
