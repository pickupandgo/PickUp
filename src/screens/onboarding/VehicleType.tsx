import React, { useState } from 'react';
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import {
  vehicles,
  availableOptions,
  savedOption,
  type VehicleOption,
} from '../../services/onboarding/vehicleOptions';
import type { DriverOnboardingSummary } from '../../services/onboarding/DriverOnboardingService';
const ink = '#080F28',
  green = '#00814A',
  muted = '#566279';
const art = require('../../../assets/vehicles/kyc_fleet.png');
export function Thumbnail({ index }: { index: number }) {
  const row = Math.floor(index / 2);
  const [y, h] = [
    [26, 407],
    [441, 368],
    [811, 382],
    [1203, 328],
  ][row];
  const right = index % 2 === 1;
  const width = row === 3 ? (right ? 538 : 482) : 512;
  const scale = Math.min(53 / h, 86 / width);
  return (
    <View style={s.image}>
      <View
        style={{ overflow: 'hidden', width: width * scale, height: h * scale }}
      >
        <Image
          source={art}
          accessible={false}
          resizeMode="stretch"
          style={{
            position: 'absolute',
            left: right ? (width - 1024) * scale : 0,
            top: -y * scale,
            width: 1024 * scale,
            height: 1536 * scale,
          }}
        />
      </View>
    </View>
  );
}
type Props = {
  summary: DriverOnboardingSummary;
  error: string | null;
  busy: boolean;
  back: () => void;
  help: () => void;
  save: (v: VehicleOption) => void;
  retry: () => void;
  initialVariant?: string;
  toVehicle: boolean;
};
export function VehicleType({
  summary,
  error,
  busy,
  back,
  help,
  save,
  retry,
  initialVariant,
  toVehicle,
}: Props) {
  const options = availableOptions(summary);
  const [choice, setChoice] = useState<string>();
  const selected = options.find(
    v => v.id === (choice ?? initialVariant ?? savedOption(summary)?.id),
  );
  const [failedAt, setFailedAt] = useState<string>();
  return (
    <>
      <View style={[s.row, { minHeight: 52, paddingHorizontal: 6 }]}>
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Back to checklist"
          style={s.icon}
          onPress={back}
        >
          <Icon name="arrow_back" color={ink} />
        </Pressable>
        <Text accessibilityRole="header" style={[s.heading, { flex: 1 }]}>
          Vehicle type
        </Text>
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Help"
          style={s.icon}
          onPress={help}
        >
          <Icon name="help_outline" color={ink} />
        </Pressable>
      </View>
      <View style={s.hero}>
        <View style={s.row}>
          <Text
            style={{ color: green, fontSize: 16, fontWeight: '700', flex: 1 }}
          >
            Step 2 of 4
          </Text>
          <Text style={{ color: ink, fontSize: 12 }}>
            {toVehicle ? 'Next: Vehicle details' : 'Next: Identity documents'}
          </Text>
        </View>
        <View style={[s.row, { gap: 4 }]}>
          {[1, 0.75, 0, 0].map((p, i) => (
            <View style={s.bar} key={i}>
              <View style={{ backgroundColor: green, flex: p }} />
            </View>
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        {['Passenger rides', 'Goods loading'].map((group, g) => {
          const list = options.filter(v =>
            v.id.startsWith(g ? 'GOODS_' : 'PASSENGER_'),
          );
          if (!list.length) return null;
          return (
            <View key={group} style={{ gap: 6 }}>
              <Text style={s.heading}>{group}</Text>
              {list.map(v => {
                const active = selected === v;
                return (
                  <Pressable
                    accessibilityLabel={
                      group + ', ' + v.title + ', ' + v.detail
                    }
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: active,
                      selected: active,
                      disabled: busy,
                    }}
                    key={v.id}
                    disabled={busy}
                    style={[s.row, s.card, active && s.selected]}
                    onPress={() => setChoice(v.id)}
                  >
                    <Thumbnail index={vehicles.indexOf(v)} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={s.name}>{v.title}</Text>
                      <Text style={s.detail}>{v.detail}</Text>
                    </View>
                    <Icon
                      name={active ? 'check_circle' : 'radio_button_unchecked'}
                      color={active ? green : muted}
                      size={24}
                    />
                  </Pressable>
                );
              })}
            </View>
          );
        })}
        {!options.length ? (
          <View style={{ gap: 14 }}>
            <Text style={s.detail}>
              Vehicle types are unavailable. Refresh to try again.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh vehicle types"
              disabled={busy}
              onPress={retry}
            >
              <Text style={{ color: green, fontWeight: '700' }}>
                Refresh vehicle types
              </Text>
            </Pressable>
          </View>
        ) : null}
        <View style={s.row}>
          <Icon name="info_outline" size={17} color={muted} />
          <Text style={[s.detail, { flex: 1 }]}>
            You will add registration details in step 4.
          </Text>
        </View>
      </ScrollView>
      {error && (!failedAt || failedAt === choice) ? (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Save and continue"
        disabled={busy || !selected}
        style={[s.cta, (busy || !selected) && { opacity: 0.5 }]}
        onPress={() => {
          if (selected) {
            setFailedAt(choice);
            save(selected);
          }
        }}
      >
        <Text style={[s.name, { color: 'white' }]}>
          {busy ? 'Please wait...' : 'Save and continue'}
        </Text>
        <Icon
          name="arrow_forward"
          size={21}
          color="white"
          style={{ position: 'absolute', right: 14 }}
        />
      </Pressable>
    </>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  icon: {
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { fontSize: 17, fontWeight: '700', color: ink },
  hero: {
    backgroundColor: '#E8F8F0',
    padding: 12,
    borderRadius: 10,
    gap: 10,
    marginHorizontal: 16,
    marginTop: 5,
  },
  bar: {
    flex: 1,
    backgroundColor: '#CBEBD9',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  body: { paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  card: {
    borderColor: '#AAB6CD',
    borderRadius: 9,
    borderWidth: 1,
    minHeight: 61,
    paddingLeft: 7,
    paddingRight: 13,
    paddingVertical: 3,
  },
  selected: { borderColor: green, backgroundColor: '#EEFBF4' },
  image: {
    width: 88,
    height: 53,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '700', color: ink },
  detail: { color: muted, fontSize: 13 },
  error: { fontSize: 13, color: '#A61A16', paddingHorizontal: 16 },
  cta: {
    backgroundColor: green,
    borderRadius: 10,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 10,
  },
});
