import { env } from '../../config/env';
import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from '../../components/atoms/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { green, ink, muted } from '../earnings/PayoutArt';
import { Art, Head, s } from './WalletReceipt';
import { rechargePresets } from '../../data/mockData';

import { useWallet } from '../../hooks/useWallet';
import { WalletService } from '../../services/wallet/WalletService';
import { newIdempotencyKey } from '../../services/payments/idempotency';
import { formatRupees, rupeesToPaise } from '../../services/payments/money';
import {
  describePaymentsError,
  PaymentsApiError,
} from '../../services/payments/paymentsErrors';
import type { WalletScreenProps } from '../../types/navigation';

export interface RechargeScreenProps {
  readonly navigation: WalletScreenProps<'Recharge'>['navigation'];
  readonly testID?: string;
}

/** Shown when this build has no payments backend configured. */
const notConfiguredMessage = __DEV__
  ? 'Recharge is off in this build. Set PAYMENTS_API_BASE_URL in .env and rebuild the app.'
  : describePaymentsError(
      new PaymentsApiError('NOT_CONFIGURED', 'Not configured', 0),
    );

export const RechargeScreen: React.FC<RechargeScreenProps> = ({
  navigation,
  testID,
}) => {
  const [selectedAmount, setSelectedAmount] = useState<number>(
    rechargePresets[0],
  );
  const [customAmount, setCustomAmount] = useState('');
  const [editing, setEditing] = useState(false);
  const wallet = useWallet({ includeTransactions: false });
  // Blocks a double tap from starting two payments; reset whenever this screen is shown again.
  const submitting = useRef(false);

  useFocusEffect(
    useCallback(() => {
      submitting.current = false;
    }, []),
  );

  const paymentsEnabled = WalletService.getMode() === 'backend';
  // Preserve out-of-range input instead of truncating it into a different payment.
  const invalidInput = !!customAmount && !/^\d{1,9}$/.test(customAmount);
  const activeAmount = invalidInput ? 0 : customAmount ? Number(customAmount) : selectedAmount;
  const minimum = Math.ceil((wallet.balance?.topUpMinPaise ?? 100) / 100);
  const maximum = Math.floor((wallet.balance?.topUpMaxPaise ?? 99999900) / 100);
  const inRange = (value: number) => value >= minimum && value <= maximum && value > 0;
  const blocked = wallet.balance?.status === 'BLOCKED';
  const isValid =
    paymentsEnabled &&
    !blocked &&
    !!wallet.balance &&
    !wallet.error &&
    inRange(activeAmount);

  const handlePresetSelect = useCallback((amount: number) => {
    setSelectedAmount(amount);
    setCustomAmount('');
    Keyboard.dismiss();
  }, []);

  const handleCustomChange = useCallback((text: string) => {
    setCustomAmount(text);
    setSelectedAmount(0);
  }, []);

  const handleContinue = useCallback(() => {
    if (!isValid || submitting.current) {
      return;
    }
    submitting.current = true;
    navigation.push('RechargeProcessing', {
      amountPaise: rupeesToPaise(activeAmount),
      // A new attempt gets a new key; retries inside the attempt reuse it.
      idempotencyKey: newIdempotencyKey(),
    });
  }, [navigation, isValid, activeAmount]);

  const inputValue = editing || invalidInput || (!!customAmount && !activeAmount)
    ? customAmount || (selectedAmount ? String(selectedAmount) : '')
    : activeAmount
    ? activeAmount.toLocaleString('en-IN')
    : '';

  const amount = activeAmount ? formatRupees(activeAmount) : '—';
  const next =
    wallet.balance && isValid
      ? formatRupees(
          (Math.round(wallet.balance.balance * 100) + activeAmount * 100) / 100,
        )
      : '—';
  return (
    <SafeAreaView testID={testID} edges={['top']} style={s.page}>
      <Head
        title="Recharge wallet"
        back={() => navigation.goBack()}
        help={() => navigation.navigate('Support')}
      />
      <KeyboardAvoidingView
        style={s.grow}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={s.hero}>
            <View style={s.grow}>
              <Text style={s.small}>Current wallet balance</Text>
              {wallet.isLoading && !wallet.balance ? (
                <ActivityIndicator color={green} />
              ) : (
                <Text style={s.amount}>
                  {wallet.balance ? formatRupees(wallet.balance.balance) : '—'}
                </Text>
              )}
            </View>
            <Art kind="credit" />
          </View>
          {!paymentsEnabled || blocked ? (
            <Text style={w.error} accessibilityRole="alert">
              {blocked
                ? 'Recharge is unavailable while your wallet is blocked.'
                : notConfiguredMessage}
            </Text>
          ) : wallet.error ? (
            <Pressable onPress={() => wallet.refresh()}>
              <Text style={w.error}>
                Could not refresh balance. Tap to retry.
              </Text>
            </Pressable>
          ) : null}
          <Text style={w.label}>Recharge amount</Text>
          <View style={w.field}>
            <Text style={w.input}>₹</Text>
            <TextInput
              style={[w.input, s.grow]}
              value={inputValue}
              placeholder="0"
              placeholderTextColor={muted}
              onChangeText={handleCustomChange}
              onFocus={() => setEditing(true)}
              onBlur={() => setEditing(false)}
              keyboardType="number-pad"
              accessibilityLabel="Recharge amount in rupees"
              selectionColor={green}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear amount"
              style={s.hit}
              onPress={() => handleCustomChange('')}
            >
              <Icon name="cancel" size={21} color="#9BA3AD" />
            </Pressable>
          </View>
          {wallet.balance && !blocked && !wallet.error && (
            <Text style={invalidInput || (!!customAmount && !isValid) ? w.error : s.small}>
              {minimum > maximum ? 'No whole-rupee recharge is available.' :
                'Enter whole rupees from ' + formatRupees(minimum) + ' to ' + formatRupees(maximum) + '.'}
            </Text>
          )}
          <View style={w.presets}>
            {rechargePresets.filter(inRange).map(n => (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityState={{ selected: n === activeAmount }}
                style={[w.chip, n === activeAmount && w.selected]}
                onPress={() => handlePresetSelect(n)}
              >
                <Text style={[w.choice, n === activeAmount && w.white]}>
                  {formatRupees(n)}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={w.box}>
            <View style={s.line}>
              <Text style={s.left}>Amount to add</Text>
              <Text style={[s.value, w.positive]}>
                {activeAmount ? '+' + amount : '—'}
              </Text>
            </View>
            <View style={[s.line, s.final]}>
              <Text style={s.left}>Balance after recharge</Text>
              <Text style={s.value}>{next}</Text>
            </View>
          </View>
          <View style={w.hint}>
            <Icon name="verified_user" color={muted} size={18} />
            <Text style={[s.small, s.grow]}>
              {env.PAYMENT_MODE === 'test' ? 'Razorpay Test · No real money will be charged.' : 'Choose UPI, card or netbanking on Razorpay.'}
            </Text>
          </View>
          <View style={s.grow} />
          <View style={w.secure}>
            <Icon name="lock_outline" color={muted} size={16} />
            <Text style={s.small}>Secured by Razorpay</Text>
          </View>
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              handleContinue();
            }}
            disabled={!isValid}
            accessibilityRole="button"
            accessibilityState={{ disabled: !isValid }}
            style={[s.action, !isValid && w.disabled]}
          >
            <Text style={s.white}>
              {activeAmount ? 'Proceed to pay ' + amount : 'Enter an amount'}
            </Text>
            <Icon name="arrow_forward" size={20} color="white" />
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
const w = StyleSheet.create({
  label: {
    fontSize: 16,
    fontWeight: '700',
    color: ink,
    marginTop: 23,
    marginBottom: 13,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderColor: green,
    borderWidth: 1.4,
    minHeight: 55,
    paddingLeft: 14,
    paddingRight: 4,
    borderRadius: 12,
  },
  input: { color: ink, fontWeight: '600', fontSize: 24, paddingHorizontal: 0 },
  presets: {
    flexDirection: 'row',
    gap: 7,
    marginVertical: 19,
    flexWrap: 'wrap',
  },
  chip: {
    flexGrow: 1,
    minWidth: 67,
    minHeight: 39,
    borderWidth: 1,
    borderColor: '#D6DFE9',
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  selected: { borderColor: green, backgroundColor: green },
  choice: { fontWeight: '600', fontSize: 14, color: ink },
  white: { color: 'white' },
  positive: { color: green },
  box: {
    borderColor: '#DEE6EF',
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingTop: 5,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 17 },
  secure: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 24,
  },
  disabled: { opacity: 0.45 },
  error: { color: '#AC2633', marginTop: 12, fontSize: 14 },
});
export default RechargeScreen;
