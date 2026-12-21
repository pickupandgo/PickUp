import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  BackHandler,
  Pressable,
  ScrollView,
  Clipboard,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from '../../components/atoms/Icon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Head, Art, s, pink } from './WalletReceipt';
import { useWallet } from '../../hooks/useWallet';
import { green, ink, muted, mint } from '../earnings/PayoutArt';
import { getPaymentsApi } from '../../services/payments';
import { formatRupees, paiseToRupees } from '../../services/payments/money';
import {
  describePaymentsError,
  PaymentsApiError,
} from '../../services/payments/paymentsErrors';
import type { WalletScreenProps } from '../../types/navigation';

export interface RechargeResultScreenProps {
  readonly navigation: WalletScreenProps<'RechargeResult'>['navigation'];
  readonly route: WalletScreenProps<'RechargeResult'>['route'];
  readonly testID?: string;
}

export const RechargeResultScreen: React.FC<RechargeResultScreenProps> = ({
  navigation,
  route,
  testID,
}) => {
  const {
    outcome,
    amountPaise,
    paymentId,
    balancePaise,
    message,
    requestId,
    paymentAttempted,
  } = route.params;
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const amount = formatRupees(paiseToRupees(amountPaise));

  const success = outcome === 'success',
    pending = outcome === 'pending',
    failed = outcome === 'failed';
  const { startedAt, providerPaymentId, orderId } = route.params;
  const wallet = useWallet({ includeTransactions: success });
  const receipt =
    success && providerPaymentId
      ? wallet.transactions.find(
          t =>
            t.category === 'recharge' &&
            t.type === 'credit' &&
            t.referenceId === providerPaymentId &&
            Math.round(t.amount * 100) === amountPaise,
        )
      : undefined;
  const ref = receipt?.id || orderId || paymentId;
  const refLabel = receipt
    ? 'Transaction ID'
    : orderId
    ? 'Order ID'
    : 'Payment ID';
  const date = receipt
    ? [receipt.date, receipt.time].filter(Boolean).join(', ')
    : startedAt
    ? new Date(startedAt).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  const current = balancePaise ?? receipt?.balanceAfterPaise;
  const display =
    current !== undefined
      ? formatRupees(paiseToRupees(current))
      : wallet.balance && !wallet.error
      ? formatRupees(wallet.balance.balance)
      : '—';
  const title = success
    ? 'Recharge successful'
    : pending
    ? 'Recharge pending'
    : failed
    ? 'Recharge failed'
    : 'Recharge cancelled';
  const info = success
    ? amount + ' has been added to your wallet.'
    : pending
    ? 'We’re waiting for payment confirmation. Please don’t pay again.'
    : failed
    ? message || 'Payment didn’t go through.'
    : 'Checkout was closed before confirmation.';
  const caution = paymentAttempted || outcome === 'cancelled';
  const goToWallet = useCallback(() => {
    navigation.popTo('DriverWallet');
  }, [navigation]);

  const tryAgain = useCallback(() => {
    navigation.popTo('Recharge');
  }, [navigation]);

  // Android back leaves the finished flow for the wallet instead of reopening earlier steps.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          goToWallet();
          return true;
        },
      );
      return () => subscription.remove();
    }, [goToWallet]),
  );

  const checkStatus = useCallback(async () => {
    const api = getPaymentsApi();
    if (!api || !paymentId || checking) {
      return;
    }
    setChecking(true);
    setStatusNote(null);
    try {
      const topUp = await api.getTopUp(paymentId);
      if (!mounted.current) {
        return;
      }
      if (topUp.paymentId !== paymentId || topUp.amountPaise !== amountPaise) {
        setStatusNote('Unable to confirm this payment. Check again later.');
        return;
      }
      if (topUp.status === 'PAID') {
        wallet.refresh().catch(() => undefined);
        navigation.setParams({ outcome: 'success' });
      } else if (topUp.status === 'FAILED') {
        navigation.setParams({
          outcome: 'failed',
          message: describePaymentsError(
            new PaymentsApiError(
              'PAYMENT_NOT_COMPLETED',
              'Payment not completed',
              0,
            ),
          ),
          paymentAttempted: true,
        });
      } else {
        setStatusNote(
          'Still waiting for your bank. Please check again in a minute.',
        );
      }
    } catch (error: unknown) {
      if (mounted.current) {
        setStatusNote(describePaymentsError(error));
      }
    } finally {
      if (mounted.current) {
        setChecking(false);
      }
    }
  }, [checking, navigation, paymentId, amountPaise, wallet]);

  const action = () => {
    if (success) {
      if (receipt)
        navigation.navigate('WalletReceipt', { transaction: receipt });
      else navigation.navigate('TransactionHistory');
    } else if (pending) {
      if (!paymentId || !getPaymentsApi())
        setStatusNote(
          'Status is unavailable. Check wallet history before paying again.',
        );
      else checkStatus();
    } else tryAgain();
  };
  return (
    <SafeAreaView edges={['top']} style={s.page} testID={testID}>
      <Head
        title="Recharge wallet"
        back={goToWallet}
        help={() => navigation.navigate('Support')}
      />
      <ScrollView contentContainerStyle={s.content}>
        <View
          style={[
            w.panel,
            {
              backgroundColor: success
                ? mint
                : pending
                ? '#FFF6E3'
                : failed
                ? pink
                : '#F2F5FA',
            },
          ]}
        >
          <Art kind={outcome} />
          <Text accessibilityRole="header" style={w.title}>
            {title}
          </Text>
          <Text style={w.amount}>{amount}</Text>
          {date ? <Text style={s.small}>{date}</Text> : null}
        </View>
        <Text style={w.info}>{info}</Text>
        <View style={w.card}>
          {receipt?.paymentMethod ? (
            <View style={s.line}>
              <Text style={s.left}>Payment method</Text>
              <Text style={s.value}>{receipt.paymentMethod}</Text>
            </View>
          ) : (
            <View style={s.line}>
              <Text style={s.left}>Payment gateway</Text>
              <Text style={s.value}>Razorpay</Text>
            </View>
          )}
          {ref ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Copy ' + refLabel + ' ' + ref}
              style={s.line}
              onPress={() => {
                Clipboard.setString(ref);
                Alert.alert(refLabel + ' copied');
              }}
            >
              <Text style={s.left}>{refLabel}</Text>
              <Text style={s.value}>{ref}</Text>
              <Icon name="content_copy" size={16} color={muted} />
            </Pressable>
          ) : null}
          <View style={[s.line, s.final]}>
            <Text style={s.left}>
              {success ? 'Updated balance' : 'Current balance'}
            </Text>
            <Text style={[s.value, success && w.positive]}>{display}</Text>
          </View>
        </View>
        {requestId ? (
          <Text selectable style={s.small}>
            Support reference: {requestId}
          </Text>
        ) : null}
        {caution && !success && !pending ? (
          <View style={w.note}>
            <Icon name="info_outline" color={muted} size={17} />
            <Text style={[s.small, s.grow]}>
              If money was debited, check with your bank before retrying.
            </Text>
          </View>
        ) : null}
        {statusNote && pending ? (
          <Text style={w.info} accessibilityLiveRegion="polite">
            {statusNote}
          </Text>
        ) : null}
        <View style={s.grow} />
        <Pressable
          style={s.action}
          accessibilityRole="button"
          disabled={checking}
          onPress={action}
        >
          <Icon
            name={success ? 'receipt_long' : 'refresh'}
            color="white"
            size={20}
          />
          <Text style={s.white}>
            {success
              ? receipt
                ? 'View receipt'
                : 'View wallet history'
              : pending
              ? checking
                ? 'Checking…'
                : 'Check status'
              : 'Try again'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={w.back}
          onPress={goToWallet}
        >
          <Text style={w.backText}>Back to wallet</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};
const w = StyleSheet.create({
  panel: { alignItems: 'center', padding: 17, borderRadius: 17 },
  title: { fontWeight: '700', fontSize: 19, color: ink, marginTop: 7 },
  amount: { fontSize: 28, fontWeight: '700', color: ink, marginBottom: 6 },
  info: {
    fontSize: 15,
    lineHeight: 21,
    marginVertical: 17,
    color: ink,
    minHeight: 43,
  },
  card: {
    borderColor: '#DFE5ED',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingTop: 4,
    marginBottom: 10,
  },
  positive: { color: green },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 7,
  },
  back: { alignItems: 'center', justifyContent: 'center', minHeight: 47 },
  backText: { fontSize: 15, color: green, fontWeight: '600' },
});
export default RechargeResultScreen;
