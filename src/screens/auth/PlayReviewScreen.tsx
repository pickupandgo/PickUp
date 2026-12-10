import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { AppHeader } from '../../components/molecules/AppHeader';
import { isReviewPhone, requestReviewCode, signOutOfReview } from '../../services/auth/playReviewAuth';
import { borderRadius, colors, spacing, typography } from '../../theme';
import type { AuthScreenProps } from '../../types/navigation';

export function PlayReviewScreen({ navigation }: AuthScreenProps<'PlayReview'>) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [verify, setVerify] = useState<Awaited<ReturnType<typeof requestReviewCode>>>();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const authenticated = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (authenticated.current) signOutOfReview().catch(() => {});
    };
  }, []);

  const submit = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (verify) {
        await verify(code);
        if (mounted.current) {
          authenticated.current = true;
          setSignedIn(true);
        } else {
          await signOutOfReview();
        }
      } else {
        const nextVerify = await requestReviewCode(phone);
        if (mounted.current) setVerify(() => nextVerify);
      }
    } catch (cause) {
      const authCode = (cause as { code?: string })?.code;
      if (mounted.current) {
        const message = authCode === 'auth/invalid-verification-code'
          ? 'That code is incorrect. Check the Play Console instructions and try again.'
          : 'Could not complete reviewer sign-in. Check the Play Console details and try again.';
        const errorCode = authCode && /^auth\/[a-z-]+$/.test(authCode) ? ` (${authCode})` : '';
        setError(message + errorCode);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const exit = () => navigation.goBack();

  if (signedIn) return <PlayReviewExperience onSignOut={exit} />;

  return (
    <SafeAreaView style={styles.page}>
      <AppHeader title="Google Play review" onBackPress={busy ? undefined : exit} />
      <KeyboardAvoidingView style={styles.page} behavior="height">
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>{verify ? 'Verify phone number' : 'Reviewer sign-in'}</Text>
          <Text style={styles.body}>{verify ? 'Enter the six-digit review code from Play Console.' : 'Enter the reviewer phone number from Play Console.'}</Text>
          {verify ? (
            <TextInput
              accessibilityLabel="Reviewer verification code"
              autoComplete="off"
              keyboardType="number-pad"
              maxLength={6}
              placeholder="Six-digit code"
              placeholderTextColor={colors.onSurfaceMuted}
              editable={!busy}
              secureTextEntry
              value={code}
              onChangeText={value => setCode(value.replace(/\D/g, ''))}
              style={styles.field}
            />
          ) : (
            <TextInput
              accessibilityLabel="Reviewer phone number"
              autoComplete="tel"
              keyboardType="phone-pad"
              maxLength={18}
              placeholder="Phone number including +1"
              placeholderTextColor={colors.onSurfaceMuted}
              editable={!busy}
              onChangeText={value => {
                const digits = value.replace(/\D/g, '');
                setPhone(digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits);
              }}
              style={styles.field}
            />
          )}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <PrimaryButton label={verify ? 'Verify code' : 'Get OTP'} onPress={submit} loading={busy} disabled={verify ? code.length !== 6 : !isReviewPhone(phone)} />
          {verify && <SecondaryButton label="Change number or request a new code" disabled={busy} onPress={() => { setVerify(undefined); setCode(''); setError(''); }} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const tabs = ['Home', 'Trips', 'Earnings', 'Wallet', 'Account'] as const;
const steps = [
  { title: 'Ready for a trip', description: 'Go online in the demo to receive a sample offer.', action: 'Go online' },
  { title: 'Trip offer', description: 'Mini Truck · 5.2 km · ₹342.10 customer fare', action: 'Accept sample trip' },
  { title: 'Pickup in Chamu', description: 'Arrive at the pickup and confirm the sender handoff.', action: 'Confirm sample pickup' },
  { title: 'Drop-off in Panditon ka Bas', description: 'Collect the sample cash fare of ₹342.10 at delivery.', action: 'Confirm sample cash' },
  { title: 'Verify delivery', description: 'Confirm the receiver handoff and sample delivery proof.', action: 'Verify sample delivery' },
  { title: 'Delivery confirmed', description: 'Complete the sample trip to see its history and earnings.', action: 'Complete sample trip' },
] as const;

function PlayReviewExperience({ onSignOut }: { readonly onSignOut: () => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Home');
  const [step, setStep] = useState(0);
  const [recharged, setRecharged] = useState(false);
  const tripComplete = step === steps.length;
  const currentStep = steps[step];

  return (
    <SafeAreaView style={styles.page}>
      <AppHeader title={tab} showBackButton={false} />
      <Text style={styles.notice}>Google Play review · Sample data</Text>
      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'Home' && (
          <View style={styles.card}>
            <Text style={styles.title}>{currentStep?.title ?? 'Trip completed'}</Text>
            <Text style={styles.body}>{currentStep?.description ?? 'Open Trips or Earnings to review the completed sample.'}</Text>
            <PrimaryButton
              label={currentStep?.action ?? 'View trip history'}
              onPress={() => tripComplete ? setTab('Trips') : setStep(index => Math.min(index + 1, steps.length))}
            />
          </View>
        )}
        {tab === 'Trips' && (
          <View style={styles.card}>
            <Text style={styles.title}>Trip history</Text>
            <Text style={styles.body}>Chamu → Panditon ka Bas · Mini Truck</Text>
            <Text style={styles.body}>{tripComplete ? 'Completed · ₹342.10 collected in cash' : 'Complete the sample trip from Home to see its receipt here.'}</Text>
          </View>
        )}
        {tab === 'Earnings' && (
          <View style={styles.card}>
            <Text style={styles.title}>Sample earnings</Text>
            <Text style={styles.body}>Customer fare {tripComplete ? '₹342.10' : '₹0.00'}</Text>
            <Text style={styles.body}>Platform fee {tripComplete ? '₹34.21' : '₹0.00'}</Text>
            <Text style={styles.body}>Net earnings {tripComplete ? '₹307.89' : '₹0.00'}</Text>
          </View>
        )}
        {tab === 'Wallet' && (
          <View style={styles.card}>
            <Text style={styles.title}>Sample wallet</Text>
            <Text style={styles.body}>Available balance ₹{((50000 + (recharged ? 10000 : 0) - (tripComplete ? 3421 : 0)) / 100).toFixed(2)}</Text>
            <PrimaryButton label={recharged ? 'Sample recharge complete' : 'Recharge sample wallet ₹100'} disabled={recharged} onPress={() => setRecharged(true)} />
          </View>
        )}
        {tab === 'Account' && (
          <View style={styles.card}>
            <Text style={styles.title}>Reviewer account</Text>
            <Text style={styles.body}>Sample Mini Truck · Verified for this demo</Text>
            <SecondaryButton label="Sign out of review" onPress={onSignOut} />
          </View>
        )}
      </ScrollView>
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map(label => (
          <Pressable key={label} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: label === tab }} onPress={() => setTab(label)}>
            <Text style={label === tab ? styles.activeTab : styles.body}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.lg, gap: spacing.lg },
  title: { ...typography.headlineSm, color: colors.onSurface },
  body: { ...typography.bodyMd, color: colors.onSurfaceVariant },
  field: { padding: spacing.md, borderColor: colors.outlineVariant, borderWidth: 1, borderRadius: borderRadius.md, color: colors.onSurface },
  error: { ...typography.bodyMd, color: colors.error },
  notice: { ...typography.bodyMd, padding: spacing.md, textAlign: 'center', color: colors.homeGreen, backgroundColor: colors.homeMint },
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: borderRadius.lg, backgroundColor: colors.surfaceContainerLowest },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.outlineSubtle, backgroundColor: colors.surfaceContainerLowest },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md },
  activeTab: { ...typography.bodyMd, color: colors.homeGreen, fontWeight: '700' },
});
