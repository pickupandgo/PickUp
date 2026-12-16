import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  NativeModules,
  Share,
  Platform,
  ToastAndroid,
  Alert,
  Clipboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import Icon from '../../components/atoms/Icon';
import { HomeBrandMark } from '../../components/molecules/HomeArtwork';
import { green, mint, ink, muted } from '../earnings/PayoutArt';
import type { WalletScreenProps } from '../../types/navigation';
import { details, recharge, fee, label, signed } from './WalletLedger';
export const red = '#BC1826',
  pink = '#FDEEEF';
export function Head({
  title,
  back,
  help,
}: {
  title: string;
  back: () => void;
  help: () => void;
}) {
  return (
    <View style={s.head}>
      <HomeBrandMark />
      <Pressable
        accessibilityLabel="Back"
        accessibilityRole="button"
        style={s.hit}
        onPress={back}
      >
        <Icon name="arrow_back" size={20} color={ink} />
      </Pressable>
      <Text style={s.heading}>{title}</Text>
      <Pressable
        accessibilityLabel="Wallet help"
        accessibilityRole="button"
        style={s.hit}
        onPress={help}
      >
        <Icon name="help_outline" size={22} color={ink} />
      </Pressable>
    </View>
  );
}
export function Art({
  kind,
}: {
  kind:
    | 'balance'
    | 'debit'
    | 'credit'
    | 'success'
    | 'pending'
    | 'failed'
    | 'cancelled';
}) {
  const c =
    kind === 'pending'
      ? '#CA7900'
      : kind === 'cancelled'
      ? muted
      : kind === 'debit' || kind === 'failed'
      ? red
      : green;
  const status = ['success', 'failed', 'pending', 'cancelled'].includes(kind);
  return (
    <Svg
      width={status ? 154 : 116}
      height={status ? 87 : 65}
      viewBox="0 0 128 72"
      fill="none"
      stroke={c}
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M11 39C23 61 34 22 48 38" strokeDasharray="2 4" />
      <Path d="M11 38Q0 27 8 23Q15 20 17 27Q18 30 11 38Z" fill={c} />
      <Circle cx={11} cy={28} r={2} fill="white" stroke="none" />
      <Path d="M48 23L97 13Q100 13 100 17V24M105 12L108 5M111 16L117 11M114 21L122 20" />
      <Rect x={48} y={22} width={60} height={34} rx={5} fill="white" />
      <Rect x={89} y={33} width={21} height={11} rx={4} />
      <Circle cx={95} cy={38} r={1.5} fill={c} />
      <Circle cx={108} cy={54} r={13} fill={status ? c : 'white'} />
      {status ? (
        <Path
          stroke="white"
          strokeWidth={2.4}
          d={
            kind === 'success'
              ? 'M101 54L106 59L115 49'
              : kind === 'pending'
              ? 'M108 46V54L113 58'
              : 'M103 49L113 59M103 59L113 49'
          }
        />
      ) : kind === 'balance' ? (
        <Path d="M103 47H113M103 51H113M104 47C113 47 113 55 104 55L111 61" />
      ) : kind === 'credit' ? (
        <Path d="M102 54H114M108 48V60" />
      ) : (
        <>
          <Path d="M103 60L113 48" />
          <Circle cx={104} cy={50} r={2} />
          <Circle cx={112} cy={58} r={2} />
        </>
      )}
    </Svg>
  );
}
async function save(message: string) {
  try {
    if (
      Platform.OS === 'android' &&
      Platform.Version >= 29 &&
      NativeModules.PayoutReceipt?.save
    ) {
      await NativeModules.PayoutReceipt.save(message);
      ToastAndroid.show('Receipt saved in Downloads', ToastAndroid.SHORT);
    } else await Share.share({ title: 'Wallet receipt', message });
  } catch {
    Alert.alert('Unable to save receipt', 'Please try again.');
  }
}
export function WalletReceipt({
  route,
  navigation: nav,
}: WalletScreenProps<'WalletReceipt'>) {
  const t = route.params.transaction;
  const top = recharge(t),
    cash = fee(t),
    credit = t.type === 'credit',
    color = credit ? green : red;
  const { rows, balances, note } = details(t);
  const date = [t.date, t.time].filter(Boolean).join(', ');
  const message = [
    'MultipleRide Partner · Wallet receipt',
    label(t),
    date,
    ...[...rows, ...balances].map(r => r.join(': ')),
    note,
  ]
    .filter(Boolean)
    .join('\n');
  const render = ([key, value]: [string, string]) => {
    const copy = key.endsWith(' ID'),
      trip = key === 'Cash trip',
      bold = key.startsWith('After '),
      change = value === signed(t);
    return (
      <Pressable
        key={key}
        disabled={!copy && !trip}
        accessibilityRole={copy || trip ? 'button' : undefined}
        onPress={() => {
          if (trip && t.tripId)
            nav.navigate('EarningsTab', {
              screen: 'TripEarningsDetail',
              params: { tripId: t.tripId },
              initial: false,
            });
          if (copy) {
            Clipboard.setString(value);
            if (Platform.OS === 'android')
              ToastAndroid.show(key + ' copied', ToastAndroid.SHORT);
          }
        }}
        style={[s.line, bold && s.final]}
      >
        <Text style={[s.left, bold && s.strong]}>{key}</Text>
        <Text style={[s.value, bold && s.strong, change && { color }]}>
          {value}
        </Text>
        {copy || trip ? (
          <Icon
            name={copy ? 'content_copy' : 'chevron_right'}
            size={17}
            color={muted}
          />
        ) : null}
      </Pressable>
    );
  };
  return (
    <SafeAreaView edges={['top']} style={s.page}>
      <Head
        title="Transaction details"
        back={() => nav.goBack()}
        help={() => nav.navigate('Support')}
      />
      <ScrollView contentContainerStyle={s.content}>
        <View style={[s.hero, { backgroundColor: credit ? mint : pink }]}>
          <View style={s.grow}>
            <View style={s.flex}>
              <Icon
                name={
                  cash
                    ? 'percent'
                    : credit
                    ? 'check_circle'
                    : 'remove_circle_outline'
                }
                color={color}
                size={21}
              />
              <Text style={s.title}>
                {top ? 'Recharge successful' : label(t)}
              </Text>
            </View>
            <Text style={[s.amount, { color }]}>{signed(t)}</Text>
            <Text style={s.small}>{date}</Text>
          </View>
          <Art kind={t.type} />
        </View>
        <Text style={s.section}>
          {top ? 'Recharge' : cash ? 'Commission' : 'Transaction'} details
        </Text>
        {rows.map(render)}
        <Text style={[s.section, s.divider]}>Wallet balance</Text>
        {balances.map(render)}
        {note ? (
          <View
            style={[s.note, { backgroundColor: credit ? mint : '#FFF5E2' }]}
          >
            <Icon
              name={credit ? 'check_circle_outline' : 'account_balance_wallet'}
              color={credit ? green : '#9C5800'}
              size={19}
            />
            <Text style={s.noteText}>{note}</Text>
          </View>
        ) : null}
        <View style={s.grow} />
        <Pressable
          accessibilityRole="button"
          style={s.action}
          onPress={() => save(message)}
        >
          <Icon name="file_download" color="white" size={21} />
          <Text style={s.white}>Download receipt</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'white' },
  content: { paddingHorizontal: 15, paddingBottom: 12, flexGrow: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 6,
    minHeight: 54,
  },
  hit: {
    width: 42,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { flex: 1, fontSize: 17, color: ink, fontWeight: '700' },
  hero: {
    padding: 16,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: mint,
  },
  grow: { flex: 1 },
  flex: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 14, fontWeight: '700', color: ink, flexShrink: 1 },
  amount: { fontSize: 29, fontWeight: '700', marginVertical: 6, color: ink },
  small: { fontSize: 13, color: muted },
  section: {
    fontSize: 16,
    fontWeight: '700',
    color: ink,
    paddingTop: 17,
    paddingBottom: 6,
  },
  divider: { marginTop: 10, borderTopWidth: 1, borderColor: '#DFE5EC' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 39,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#DDE3EA',
  },
  left: { fontSize: 14, color: muted, flex: 1 },
  value: {
    fontSize: 14,
    color: ink,
    fontWeight: '600',
    maxWidth: '57%',
    textAlign: 'right',
  },
  final: { minHeight: 48, borderBottomWidth: 0 },
  strong: { fontWeight: '700', fontSize: 16, color: ink },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 13,
    borderRadius: 11,
    marginTop: 9,
  },
  noteText: { fontSize: 13, color: ink, flex: 1, lineHeight: 19 },
  action: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    backgroundColor: green,
    borderRadius: 11,
    marginTop: 14,
  },
  white: { fontWeight: '600', color: 'white', fontSize: 15 },
});
