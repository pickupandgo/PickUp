import { savedOption } from '../../services/onboarding/vehicleOptions';
import React from 'react';
import { Pressable, View, Text, StyleSheet, ScrollView } from 'react-native';
import Icon from '../../components/atoms/Icon';
import type { DriverOnboardingSummary } from '../../services/onboarding/DriverOnboardingService';
import { checklist } from '../../services/onboarding/checklist';

const green = '#00814A',
  ink = '#080F28',
  muted = '#65718A';
const rows = [
  ['Mobile number', 'Verified'],
  ['Personal details', 'Profile, address and vehicle type'],
  ['Identity documents', 'ID proof and driving licence'],
  ['Vehicle details', 'Registration, photos and documents'],
];

export function VerificationChecklist({
  summary,
  back,
  help,
  advance,
  editType,
  error,
}: {
  summary: DriverOnboardingSummary;
  back: () => void;
  help: () => void;
  advance: () => void;
  editType: () => void;
  error: string | null;
}) {
  const {
    progress,
    next,
    number,
    reason,
    complete,
    reviewing,
    identityFix,
    vehicleFix,
    action,
    vehicle,
  } = checklist(summary);
  const tags = [
    'Verified',
    'Complete',
    summary.kyc?.status === 'VERIFIED' ? 'Verified' : 'Under review',
    vehicle?.status === 'VERIFIED' ? 'Verified' : 'Under review',
  ];
  return (
    <>
      <View style={[s.row, { paddingHorizontal: 6, minHeight: 56 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Home"
          onPress={back}
          style={s.icon}
        >
          <Icon name="arrow_back" color={ink} />
        </Pressable>
        <Text accessibilityRole="header" style={[s.heading, { flex: 1 }]}>
          Verification checklist
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          onPress={help}
          style={s.icon}
        >
          <Icon name="help_outline" color={ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <View style={[s.row, s.hero]}>
          <View style={{ flex: 1, gap: 7 }}>
            <Text style={s.sub}>Verification progress</Text>
            <Text style={s.heading}>{progress + ' of 4 steps complete'}</Text>
            <View style={[s.row, { gap: 3, marginTop: 5 }]}>
              {complete.map((_, i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: i < progress ? green : '#CDECDC',
                  }}
                />
              ))}
            </View>
          </View>
          <View style={{ marginHorizontal: 9 }}>
            <Icon name="contact_mail" size={65} color="#59BC90" />
            <View style={s.shield}>
              <Icon name="verified_user" color={green} size={34} />
            </View>
          </View>
        </View>
        <View style={{ gap: 5, marginTop: 5 }}>
          <Text style={[s.heading, { fontSize: 21 }]}>
            {reviewing ? 'Submitted for review' : 'Complete your KYC'}
          </Text>
          <Text style={s.sub}>
            {reviewing
              ? 'Your details have been submitted.'
              : 'Finish these steps to start accepting trips.'}
          </Text>
        </View>
        {error ? <Text style={s.danger}>{error}</Text> : null}
        {rows.map(([title, detail], i) => {
          const active = next !== 'STATUS' && i + 1 === number;
          const correction =
            (i === 2 && identityFix) || (i === 3 && vehicleFix);
          const done = complete[i];
          const option =
            i === 1 && done && !vehicle && !complete[2]
              ? savedOption(summary)
              : undefined;
          const color = active || done ? green : muted;
          return (
            <Pressable
              key={title}
              disabled={!active && !option}
              accessibilityRole={active || option ? 'button' : 'text'}
              accessibilityLabel={option ? 'Change vehicle type' : undefined}
              onPress={option ? editType : active ? advance : undefined}
              style={[
                s.row,
                s.item,
                done && { borderColor: 'transparent' },
                active && s.current,
              ]}
            >
              {i < 3 ? (
                <View
                  style={[
                    s.line,
                    { backgroundColor: done ? '#BCE9D5' : '#E4E9F0' },
                  ]}
                />
              ) : null}
              <View
                style={[
                  s.circle,
                  {
                    borderColor: color,
                    backgroundColor: active || done ? color : 'white',
                  },
                ]}
              >
                {done ? (
                  <Icon name="check" color="white" size={19} />
                ) : (
                  <Text style={[s.title, { color: active ? 'white' : muted }]}>
                    {i + 1}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.title}>{title}</Text>
                <Text
                  style={[
                    s.sub,
                    done && { color: green },
                    correction && s.danger,
                  ]}
                >
                  {option
                    ? option.title + ' - ' + option.detail
                    : done
                    ? tags[i]
                    : correction
                    ? 'Correction required'
                    : detail}
                </Text>
              </View>
              {option ? <Icon name="edit" size={18} color={green} /> : null}
              {!done ? (
                <Icon
                  name={active ? 'chevron_right' : 'lock_outline'}
                  size={active ? 23 : 18}
                  color={color}
                />
              ) : null}
            </Pressable>
          );
        })}
        {reason ? <Text style={s.danger}>{reason}</Text> : null}
        <View style={s.row}>
          <Icon name="info_outline" size={18} color={muted} />
          <Text style={[s.sub, { flex: 1 }]}>
            You can go online after admin approval.
          </Text>
        </View>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={action}
        onPress={advance}
        style={[s.row, s.cta]}
      >
        <Text style={[s.title, { color: 'white' }]}>{action}</Text>
        <Icon
          name="arrow_forward"
          color="white"
          size={21}
          style={{ position: 'absolute', right: 14 }}
        />
      </Pressable>
    </>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 16, gap: 16 },
  hero: {
    backgroundColor: '#EBF9F2',
    borderRadius: 14,
    padding: 17,
    minHeight: 112,
  },
  shield: {
    position: 'absolute',
    bottom: -2,
    right: -10,
    backgroundColor: '#EBF9F2',
    borderRadius: 18,
  },
  heading: { fontSize: 18, color: ink, fontWeight: '700' },
  sub: { fontSize: 13, color: muted, lineHeight: 18 },
  item: {
    minHeight: 68,
    borderRadius: 12,
    borderColor: '#DAE1EC',
    borderWidth: 1,
    padding: 13,
    gap: 14,
  },
  current: { backgroundColor: '#EFFBF5', borderColor: green },
  circle: {
    height: 27,
    width: 27,
    borderRadius: 14,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  line: {
    position: 'absolute',
    left: 25,
    top: '50%',
    width: 2,
    height: '100%',
    transform: [{ translateY: 14 }],
  },
  title: { fontSize: 15, fontWeight: '700', color: ink },
  danger: { fontSize: 13, color: '#AE361D' },
  cta: {
    backgroundColor: green,
    borderRadius: 10,
    minHeight: 46,
    margin: 16,
    justifyContent: 'center',
  },
});
