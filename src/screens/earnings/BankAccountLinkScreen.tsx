import { env } from '../../config/env';
import React, { useEffect, useRef, useState } from 'react';
import { getAuth, onAuthStateChanged } from '@react-native-firebase/auth';
import {
  Alert,
  BackHandler,
  Keyboard,
  Pressable,
  View,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '../../components/atoms/Icon';
import { green, ink, mint, muted, PayoutArt } from './PayoutArt';
import type { BankAccountDto } from '../../services/payments/earningsDto';
import { getPaymentsApi } from '../../services/payments';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';

import type { EarningsScreenProps } from '../../types/navigation';
import {
  getBankAccountLinkApi,
  reauthenticateBankAccount,
  sendBankAccountOtp,
  validBankDetails,
  type BankDetails,
} from '../../services/payments/bankAccountLink';
import {
  describePaymentsError,
  PaymentsApiError,
} from '../../services/payments/paymentsErrors';

const empty: BankDetails = {
  accountHolderName: '',
  ifsc: '',
  accountNumber: '',
  confirmAccountNumber: '',
};
const fields = [
  { key: 'accountHolderName', label: 'Account holder name', length: 120 },

  { key: 'accountNumber', label: 'Account number', length: 18 },
  { key: 'confirmAccountNumber', label: 'Confirm account number', length: 18 },
  { key: 'ifsc', label: 'IFSC', length: 11 },
] as const;

function bankError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/invalid-verification-code':
      return 'Incorrect code. Check your SMS and try again.';
    case 'auth/session-expired':
      return 'This code expired. Request another code.';
    case 'auth/too-many-requests':
      return 'Too many requests. Please wait and try again.';
    case 'BANK_PHONE_REQUIRED':
      return 'A verified mobile number is needed to link a bank account.';
    case 'PAYOUT_PROVIDER_NOT_CONFIGURED':
    case 'PAYOUT_PROVIDER_UNAVAILABLE':
      return 'Bank verification is currently unavailable. Please try again later.';
    case 'BANK_CHANGE_REQUEST_EXPIRED':
      return 'This request expired. Send another code.';
    case 'BANK_CHANGE_REQUEST_CLOSED':
      return 'This request is closed. Go back to check your bank account status.';
    case 'STEP_UP_REQUIRED':
      return 'Fresh phone verification is required. Request another code and try again.';
    case 'VALIDATION_FAILED':
      return 'Check the account holder name, account numbers and IFSC.';
    case 'TIMEOUT':
    case 'NETWORK_ERROR':
      return 'Connection interrupted. If you submitted the account, go back to check its status before retrying.';
    default:
      return error instanceof PaymentsApiError
        ? describePaymentsError(error)
        : 'Bank verification could not continue. Try again.';
  }
}

export function BankAccountLinkScreen({
  navigation,
  route,
}: EarningsScreenProps<'BankAccountLink'>) {
  const [uid] = useState(() => getAuth().currentUser?.uid ?? null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [details, setDetails] = useState(empty);
  const [challenge, setChallenge] = useState<{
    id: string;
    expiresAt: number;
    phoneHint: string;
    verificationId: string;
  } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<BankAccountDto | null>(null);
  const statusOnly = route.params?.mode === 'status';
  const change = route.params?.mode === 'change';
  const [visible, setVisible] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const resendAt = useRef(0);
  const counting = remaining > 0;
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (!counting) return;
    const update = () =>
      setRemaining(
        Math.max(0, Math.ceil((resendAt.current - Date.now()) / 1000)),
      );
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [counting]);
  useEffect(() => {
    if (!challenge) return;
    const kb = Keyboard.addListener('keyboardDidShow', () =>
      scroll.current?.scrollToEnd({ animated: true }),
    );
    return () => {
      kb.remove();
    };
  }, [challenge]);
  useEffect(() => {
    if (!challenge) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!lock.current) {
        setChallenge(null);
        setCode('');
        setError(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [challenge]);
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
      setAccount(null);
      setError(null);
    });
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, [uid]);

  function current() {
    return (
      mounted.current &&
      !invalidSession.current &&
      uid !== null &&
      getAuth().currentUser?.uid === uid
    );
  }

  async function run(action: (owner: string) => Promise<void>) {
    if (!uid || !current() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await action(uid);
    } catch (cause) {
      if (current()) setError(bankError(cause));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const refreshStatus = React.useCallback(async () => {
    if (!uid || getAuth().currentUser?.uid !== uid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const latest = await getPaymentsApi()?.getBankAccount();
      if (
        mounted.current &&
        !invalidSession.current &&
        getAuth().currentUser?.uid === uid
      ) {
        if (latest) setAccount(latest);
        else
          setError('Bank details unavailable. Return to Earnings and refresh.');
      }
    } catch {
      if (mounted.current && !invalidSession.current)
        setError('Could not refresh bank details. Please try again.');
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [uid]);
  useEffect(() => {
    if (statusOnly) void refreshStatus();
  }, [statusOnly, refreshStatus]);
  const send = () => {
    if (Date.now() < resendAt.current) return;
    Keyboard.dismiss();
    if (!validBankDetails(details)) return;
    void run(async owner => {
      setChallenge(null);
      setCode('');
      if (!getAuth().currentUser?.phoneNumber)
        throw new PaymentsApiError(
          'BANK_PHONE_REQUIRED',
          'Registered phone missing',
          400,
        );
      const request = await getBankAccountLinkApi(owner).start();
      if (!current()) return;
      const verification = await sendBankAccountOtp(owner);
      if (!current()) return;
      setVisible(false);
      resendAt.current = Date.now() + 30000;
      setRemaining(30);
      setCode(verification.code.replace(/\D/g, '').slice(0, 6));
      setChallenge({ ...request, verificationId: verification.verificationId });
    });
  };

  const confirm = () => {
    if (!challenge || !/^\d{6}$/.test(code) || !validBankDetails(details))
      return;
    void run(async owner => {
      if (Date.now() >= challenge.expiresAt)
        throw new PaymentsApiError(
          'BANK_CHANGE_REQUEST_EXPIRED',
          'Request expired',
          409,
        );
      await reauthenticateBankAccount(owner, challenge.verificationId, code);
      if (!current()) return;
      const result = await getBankAccountLinkApi(owner).confirm(
        challenge.id,
        details,
      );
      if (!current()) return;
      setDetails(empty);
      setChallenge(null);
      setCode('');
      Keyboard.dismiss();
      setAccount(result);
    });
  };

  function back() {
    if (challenge) {
      if (!busy) {
        setChallenge(null);
        setCode('');
        setError(null);
      }
      return;
    }
    navigation.goBack();
  }
  const status = statusOnly || !!account;
  const title = status
    ? 'Bank verification'
    : challenge
    ? 'Verify mobile number'
    : change
    ? 'Change bank account'
    : 'Add bank account';
  const valid = validBankDetails(details);
  const disabled = busy || (challenge ? code.length !== 6 : !valid || counting);
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          style={styles.target}
          onPress={back}
        >
          <Icon name="arrow_back" color={ink} size={22} />
        </Pressable>
        <View style={styles.line} />
        <Text style={[styles.heading, styles.flex]}>{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          style={styles.target}
          onPress={() => navigation.navigate('Support')}
        >
          <Icon name="help_outline" size={23} color={ink} />
        </Pressable>
      </View>
      <KeyboardAvoidingView
        style={styles.page}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scroll}
          key={title}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={false}
        >
          {sessionEnded || !uid ? (
            <Text accessibilityRole="alert" style={styles.body}>
              Sign in again to manage your payout bank account.
            </Text>
          ) : status ? (
            <>
              {account ? <Verification account={account} /> : null}
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
              {!account ||
              account.status === 'PENDING_VERIFICATION' ||
              (account.status === 'VERIFIED' && !account.payoutsEnabled) ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={refreshStatus}
                  style={styles.center}
                >
                  <Text style={styles.link}>
                    {busy ? 'Checking status…' : 'Refresh status'}
                  </Text>
                </Pressable>
              ) : null}
              <View style={styles.spacer} />
              <Notice
                icon="notifications_none"
                text="Check your payout status in Earnings."
              />
              <PrimaryButton
                label="Back to earnings"
                compact
                style={styles.cta}
                onPress={back}
              />
            </>
          ) : (
            <>
              {challenge ? (
                <>
                  <Banner
                    title="Bank account verification"
                    text="Confirm it’s you before we update your bank details."
                    kind="phone"
                  />
                  <View style={styles.group}>
                    <Text style={styles.heading}>Enter 6-digit code</Text>
                    <Text style={styles.body}>
                      Sent to {challenge.phoneHint}
                    </Text>
                  </View>
                  <View style={styles.otpRow}>
                    {Array.from({ length: 6 }, (_, i) => (
                      <View
                        key={i}
                        accessible={false}
                        style={[
                          styles.digit,
                          i === code.length && styles.focus,
                        ]}
                      >
                        <Text style={styles.heading}>{code[i] ?? ''}</Text>
                      </View>
                    ))}
                    <TextInput
                      style={styles.overlay}
                      autoFocus
                      caretHidden
                      accessibilityLabel="6-digit verification code"
                      editable={!busy}
                      value={code}
                      maxLength={6}
                      selection={{ start: code.length, end: code.length }}
                      onChangeText={value => {
                        setCode(value.replace(/\D/g, '').slice(0, 6));
                        setError(null);
                      }}
                      keyboardType="number-pad"
                      textContentType={
                        Platform.OS === 'ios' ? 'oneTimeCode' : undefined
                      }
                      autoComplete={
                        Platform.OS === 'android' ? 'sms-otp' : undefined
                      }
                    />
                  </View>
                  <Pressable
                    style={styles.center}
                    accessibilityRole="button"
                    disabled={busy || remaining > 0}
                    onPress={send}
                  >
                    <Icon name="schedule" size={18} color={muted} />
                    <Text style={remaining ? styles.body : styles.link}>
                      {remaining
                        ? 'Resend code in 00:' +
                          String(remaining).padStart(2, '0')
                        : 'Resend code'}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Banner
                    title="Payout account"
                    text={
                      env.PAYMENT_MODE === 'test'
                        ? 'Test mode · Use dummy bank details only. No real transfers.'
                        : change
                        ? 'Payouts pause until your new bank account is approved.'
                        : 'Use a bank account in your name to receive your earnings.'
                    }
                    kind="bank"
                  />
                  {fields.map(({ key, label, length }) => {
                    const numeric =
                      key === 'accountNumber' || key === 'confirmAccountNumber';
                    const first = key === 'accountNumber';
                    return (
                      <View key={key} style={styles.group}>
                        <View style={styles.row}>
                          <Text style={[styles.label, styles.flex]}>
                            {key === 'ifsc' ? 'IFSC code' : label}
                          </Text>
                          {key === 'ifsc' ? (
                            <Pressable
                              hitSlop={10}
                              accessibilityRole="button"
                              onPress={() =>
                                Alert.alert(
                                  'Find IFSC',
                                  'Look for the 11-character IFSC on your cheque, passbook or bank app under account details. Use the code for your branch.',
                                )
                              }
                            >
                              <Text style={styles.link}>Find IFSC</Text>
                            </Pressable>
                          ) : null}
                        </View>
                        <View style={styles.inputBox}>
                          <TextInput
                            style={styles.input}
                            accessibilityLabel={label}
                            editable={!busy}
                            value={details[key]}
                            placeholder={
                              first
                                ? 'Enter account number'
                                : numeric
                                ? 'Re-enter account number'
                                : key === 'ifsc'
                                ? 'Enter 11-character IFSC'
                                : 'Name as per bank records'
                            }
                            placeholderTextColor={muted}
                            maxLength={length}
                            autoCorrect={false}
                            autoCapitalize={
                              key === 'ifsc' ? 'characters' : 'none'
                            }
                            keyboardType={numeric ? 'number-pad' : 'default'}
                            secureTextEntry={numeric && (!first || !visible)}
                            onChangeText={value => {
                              setError(null);
                              setDetails(previous => ({
                                ...previous,
                                [key]: numeric
                                  ? value.replace(/\D/g, '')
                                  : key === 'ifsc'
                                  ? value.toUpperCase()
                                  : value,
                              }));
                            }}
                          />
                          {first ? (
                            <Pressable
                              style={styles.target}
                              accessibilityRole="button"
                              accessibilityLabel={
                                visible
                                  ? 'Hide account number'
                                  : 'Show account number'
                              }
                              onPress={() => setVisible(v => !v)}
                            >
                              <Icon
                                name={visible ? 'visibility' : 'visibility_off'}
                                size={19}
                                color={muted}
                              />
                            </Pressable>
                          ) : null}
                        </View>
                        {key === 'confirmAccountNumber' &&
                        details[key] &&
                        details.accountNumber !== details[key] ? (
                          <Text style={styles.error}>
                            The account numbers do not match.
                          </Text>
                        ) : null}
                        {key === 'ifsc' &&
                        details.ifsc.length === 11 &&
                        !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(details.ifsc) ? (
                          <Text style={styles.error}>
                            Check the IFSC. The fifth character must be zero.
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                  <Notice
                    icon="verified_user"
                    text="We’ll send a verification code to your registered mobile number."
                  />
                </>
              )}
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
              {!challenge ? <View style={styles.spacer} /> : null}
              {challenge ? (
                <Notice
                  icon="lock_outline"
                  text="Never share your OTP with anyone."
                />
              ) : null}
              <PrimaryButton
                compact
                label={
                  challenge
                    ? 'Verify & continue  →'
                    : counting
                    ? 'Send again in ' + remaining + 's'
                    : 'Send verification code  →'
                }
                onPress={challenge ? confirm : send}
                loading={busy}
                disabled={disabled}
                style={disabled ? styles.disabled : styles.cta}
              />
              {!challenge ? (
                <Text style={styles.caption}>
                  Payouts begin after account approval.
                </Text>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type Art = React.ComponentProps<typeof PayoutArt>['kind'];
function Banner({
  title,
  text,
  kind,
  badge,
}: {
  title: string;
  text: string;
  kind: Art;
  badge?: string;
}) {
  return (
    <View style={styles.banner}>
      <View style={[styles.flex, styles.group]}>
        {badge ? (
          <Text style={[styles.badge, kind === 'approved' && styles.success]}>
            {badge}
          </Text>
        ) : null}
        <Text style={styles.section}>{title}</Text>
        <Text style={styles.body}>{text}</Text>
      </View>
      <PayoutArt width={100} kind={kind} />
    </View>
  );
}
function Notice({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={styles.center}>
      <Icon name={icon} size={19} color={green} />
      <Text style={styles.note}>{text}</Text>
    </View>
  );
}
function Verification({ account }: { account: BankAccountDto }) {
  const approved = account.status === 'VERIFIED';
  const enabled = approved && account.payoutsEnabled && !account.sandbox;
  const pending =
    account.status === 'PENDING_VERIFICATION' &&
    account.validationStatus !== 'FAILED';
  const issue = !approved && !pending;
  const steps = [
    'Mobile number verified',
    approved
      ? 'Bank account approved'
      : pending
      ? 'Bank review in progress'
      : 'Bank details need attention',
    enabled
      ? 'Payouts enabled'
      : account.sandbox
      ? 'Test mode only'
      : 'Payouts paused',
  ];
  return (
    <>
      <Banner
        kind={approved ? 'approved' : 'pending'}
        badge={
          approved
            ? '✓  Approved'
            : pending
            ? 'Pending approval'
            : 'Action needed'
        }
        title={
          enabled
            ? 'Payouts enabled'
            : approved
            ? 'Bank account approved'
            : pending
            ? 'Bank details submitted'
            : 'Check bank details'
        }
        text={
          enabled
            ? 'Eligible earnings will be sent to your verified bank account.'
            : approved
            ? account.sandbox
              ? 'Test mode. No real transfers.'
              : 'Payouts are currently paused.'
            : pending
            ? 'We’ll review your bank details before enabling payouts.'
            : 'Return to Earnings to check your details or contact support.'
        }
      />
      <Text style={styles.heading}>Bank account</Text>
      <View style={styles.bank}>
        <Icon name="account_balance" color={green} size={26} />
        <View style={styles.flex}>
          <Text style={styles.label}>{account.accountHolderName}</Text>
          <Text style={styles.body}>
            •••• •••• {account.accountNumberLast4}
          </Text>
          <Text style={styles.note}>IFSC {account.ifsc}</Text>
        </View>
        {approved ? (
          <Icon name="verified_user" color={green} size={24} />
        ) : null}
      </View>
      <Text style={styles.heading}>Verification progress</Text>
      <View>
        {steps.map((step, i) => {
          const done = i === 0 || (i === 1 && approved) || (i === 2 && enabled);
          return (
            <View key={step} style={styles.step}>
              <View style={styles.track}>
                <Icon
                  name={
                    done
                      ? 'check_circle'
                      : i === 1
                      ? issue
                        ? 'error_outline'
                        : 'schedule'
                      : 'radio_button_unchecked'
                  }
                  size={28}
                  color={done ? green : i === 1 ? '#B56A00' : '#9099A9'}
                />
                {i < 2 ? (
                  <View
                    style={[styles.connector, approved && styles.connected]}
                  />
                ) : null}
              </View>
              <View style={styles.stepCopy}>
                <Text style={i === 2 && !enabled ? styles.body : styles.label}>
                  {step}
                </Text>
                {i === 1 && pending ? (
                  <Text style={styles.note}>No action needed from you.</Text>
                ) : i === 2 && enabled ? (
                  <Text style={styles.note}>
                    Eligible earnings are reviewed every 3 days.
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'white' },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 56,
    gap: 10,
  },
  line: { height: 22, width: 1, backgroundColor: '#DEE4EC' },
  target: {
    height: 44,
    width: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: { padding: 17, paddingTop: 10, gap: 16, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  group: { gap: 7 },
  banner: {
    backgroundColor: mint,
    borderRadius: 13,
    padding: 14,
    gap: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  heading: { color: ink, fontSize: 19, fontWeight: '700' },
  section: { color: ink, fontSize: 17, fontWeight: '700' },
  body: { color: muted, fontSize: 14, lineHeight: 20 },
  note: { fontSize: 13, lineHeight: 18, color: muted, flexShrink: 1 },
  label: { fontSize: 15, fontWeight: '600', color: ink },
  link: { fontSize: 14, color: green, fontWeight: '600' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BAC3D1',
    borderRadius: 9,
  },
  input: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    color: ink,
    fontSize: 15,
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 36,
  },
  spacer: { flexGrow: 1 },
  caption: { textAlign: 'center', fontSize: 13, color: muted },
  cta: { backgroundColor: green, borderRadius: 10, minHeight: 48 },
  disabled: { borderRadius: 10, minHeight: 48 },
  error: { color: '#AC2336', fontSize: 13 },
  otpRow: { flexDirection: 'row', gap: 8 },
  digit: {
    flex: 1,
    height: 50,
    borderWidth: 1,
    borderColor: '#B8C3D0',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focus: { borderWidth: 2, borderColor: green },
  overlay: {
    ...StyleSheet.absoluteFill,
    opacity: 0.01,
    color: 'transparent',
    backgroundColor: 'transparent',
  },
  badge: {
    backgroundColor: '#FFF2D5',
    color: '#8F5104',
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontWeight: '600',
    borderRadius: 16,
    alignSelf: 'flex-start',
    fontSize: 13,
  },
  success: { color: green, backgroundColor: '#D3F5E3' },
  bank: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    borderColor: '#DCE2EC',
    borderRadius: 12,
    gap: 14,
  },
  step: { flexDirection: 'row', gap: 14, minHeight: 59 },
  track: { alignItems: 'center' },
  connector: {
    width: 2,
    flex: 1,
    backgroundColor: '#DCE2EC',
    marginVertical: 2,
  },
  connected: { backgroundColor: green },
  stepCopy: { flex: 1, paddingTop: 4, paddingBottom: 12, gap: 4 },
});
