import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  Image,
  Keyboard,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import { Thumbnail } from './VehicleType';
import {
  vehicles,
  type VehicleOption,
} from '../../services/onboarding/vehicleOptions';
import {
  label,
  CATEGORY_LABELS,
} from '../../services/onboarding/onboardingPresentation';
import type { VehicleCategory } from '../../services/onboarding/DriverOnboardingService';
import { validPlate } from '../../services/onboarding/plate';
const green = '#007F49',
  ink = '#0A1330',
  muted = '#536583',
  line = '#BBC9DC';
const truck = require('../../../assets/vehicles/mini_truck.png');
function RC({ small = false }: { small?: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel="Sample RC. Look for Regn. No. below the heading."
      style={[s.rc, small && s.mini]}
    >
      <Text
        numberOfLines={1}
        style={{ fontSize: small ? 5 : 13, fontWeight: '800', color: ink }}
      >
        Certificate of Registration
      </Text>
      <Text style={{ fontSize: small ? 4 : 10, color: ink }}>Rajasthan</Text>
      <View style={[s.row, { marginVertical: small ? 2 : 7 }]}>
        <Text
          style={{
            fontSize: small ? 4 : 12,
            color: ink,
            fontWeight: '800',
            backgroundColor: '#FFF4C7',
            borderColor: '#F67A00',
            borderWidth: small ? 1 : 2,
            borderRadius: 4,
            paddingHorizontal: small ? 1 : 6,
            paddingVertical: small ? 0 : 3,
          }}
        >
          Regn. No. RJ19 AB 1234
        </Text>
        <Icon name="arrow_back" size={small ? 8 : 22} color="#F67A00" />
      </View>
      {[92, 76, 82, 60].map(w => (
        <View
          key={w}
          style={{
            width: (w + '%') as `${number}%`,
            height: small ? 1 : 4,
            borderRadius: 3,
            marginBottom: small ? 1 : 5,
            backgroundColor: '#A6BBCE',
          }}
        />
      ))}
      <Text
        style={{
          position: 'absolute',
          bottom: '12%',
          right: '12%',
          transform: [{ rotate: '-22deg' }],
          fontWeight: '900',
          fontSize: small ? 9 : 23,
          color: '#53658377',
        }}
      >
        SAMPLE
      </Text>
    </View>
  );
}
export function VehicleUpload({
  type,
  enabled,
  upload,
  index,
}: {
  type: string;
  enabled: boolean;
  upload: () => void;
  index: number;
}) {
  const rc = /^(RC|REGISTRATION_CERTIFICATE|VEHICLE_RC|RC_FRONT|RC_BACK)$/.test(
    type,
  );
  const photo =
    /^(VEHICLE_PHOTO|PHOTO|VEHICLE_FRONT|VEHICLE_FRONT_PHOTO)$/.test(type);
  const title = rc ? 'RC' : photo ? 'Vehicle photo' : label(type);
  const desc = rc
    ? type.endsWith('BACK')
      ? 'Back side'
      : type.endsWith('FRONT')
      ? 'Front side'
      : 'Registration certificate'
    : photo
    ? 'Show number plate'
    : 'Show all corners';
  return (
    <View style={[s.row, s.card]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Photo tips for ' + label(type)}
        onPress={() =>
          Alert.alert(
            title,
            photo
              ? 'Show your entire vehicle with the number plate in focus.'
              : 'Show all four corners. Use good lighting and avoid glare.',
          )
        }
        style={s.thumb}
      >
        {rc ? (
          <RC small />
        ) : photo ? (
          index >= 0 ? (
            <Thumbnail index={index} />
          ) : (
            <Image source={truck} resizeMode="contain" style={s.thumb} />
          )
        ) : (
          <Icon name="description" size={32} color={muted} />
        )}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={s.bold}>{title}</Text>
        <Text style={s.hint}>{desc}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Upload ' + label(type)}
        onPress={upload}
        disabled={!enabled}
        style={[s.row, s.upload, !enabled && s.dim]}
      >
        <Icon name="file_upload" size={16} color={green} />
        <Text style={[s.bold, { color: green, fontSize: 13 }]}>Upload</Text>
      </Pressable>
    </View>
  );
}
type Props = {
  category: VehicleCategory | null;
  option?: VehicleOption;
  registration: string;
  model: string;
  change: () => void;
  onReg: (v: string) => void;
  onModel: (v: string) => void;
  fieldsLocked?: boolean;
  editable: boolean;
  dirty: boolean;
  busy: boolean;
  saved: boolean;
  save: () => void;
  submit: () => void;
  canSubmit: boolean;
  documents: React.ReactNode;
  count: number;
  total: number;
  replacement: boolean;
  reason: string;
  setReason: (v: string) => void;
  scroll: React.RefObject<React.ElementRef<typeof ScrollView> | null>;
};
export function VehicleDetails(p: Props) {
  const guide = useRef(0),
    [attempted, attempt] = useState(false);
  const regOK = validPlate(p.registration),
    modelOK = p.model.trim().length >= 2;
  const valid =
    p.category &&
    regOK &&
    modelOK &&
    (!p.replacement || p.reason.trim().length >= 3);
  const showSave = p.editable && (!p.saved || p.dirty);
  const edit = p.editable && !p.busy && !p.fieldsLocked;
  return (
    <>
      <View style={s.banner}>
        <View style={[s.row, s.between]}>
          <Text style={[s.bold, { color: green }]}>Step 4 of 4</Text>
          <Text style={s.hint}>Final step</Text>
        </View>
        <View style={[s.row, { gap: 4, marginTop: 12 }]}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={s.track}>
              <View
                style={{
                  width: i < 3 || p.canSubmit ? '100%' : '50%',
                  backgroundColor: green,
                  height: 7,
                }}
              />
            </View>
          ))}
        </View>
      </View>
      <View style={[s.row, s.card, { marginTop: 24, minHeight: 103 }]}>
        {p.option ? (
          <Thumbnail index={vehicles.indexOf(p.option)} />
        ) : (
          <Icon name="local_shipping" size={42} color={muted} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.bold}>
            {p.option?.title ||
              (p.category ? CATEGORY_LABELS[p.category] : 'Select vehicle')}
          </Text>
          <Text style={s.hint}>{p.option?.detail || 'Vehicle type'}</Text>
        </View>
        {p.editable && !p.fieldsLocked && (
          <Pressable
            onPress={p.change}
            disabled={p.busy}
            accessibilityRole="button"
            style={{ paddingVertical: 13 }}
          >
            <Text style={s.link}>Change</Text>
          </Pressable>
        )}
      </View>
      <View style={[s.row, s.between, { marginTop: 35 }]}>
        <Text style={[s.heading, { flex: 1 }]}>Registration details</Text>
        {p.saved && !p.dirty && (
          <View style={[s.row, { gap: 4 }]}>
            <Icon name="check_circle" size={17} color={green} />
            <Text style={[s.bold, { color: green, fontSize: 13 }]}>Saved</Text>
          </View>
        )}
      </View>
      <Text style={s.label}>Make and model</Text>
      <TextInput
        style={s.input}
        accessibilityLabel="Manufacturer and model"
        placeholder="e.g. Tata Ace Gold"
        placeholderTextColor={muted}
        value={p.model}
        onChangeText={p.onModel}
        editable={edit}
        maxLength={100}
      />
      {attempted && !modelOK && (
        <Text style={s.error}>Enter the make and model shown on your RC.</Text>
      )}
      <Text style={s.label}>Registration number</Text>
      <TextInput
        style={s.input}
        accessibilityLabel="Registration number"
        placeholder="e.g. RJ19 AB 1234"
        autoCorrect={false}
        autoCapitalize="characters"
        placeholderTextColor={muted}
        value={p.registration}
        onChangeText={v => p.onReg(v.toUpperCase())}
        editable={edit}
        maxLength={30}
      />
      {attempted && !regOK && (
        <Text style={s.error}>
          Check the number on your RC, e.g. RJ19 AB 1234 or 24 BH 1234 AB.
        </Text>
      )}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Where is my RC number?"
        style={[s.row, { minHeight: 48 }]}
        onPress={() => {
          Keyboard.dismiss();
          p.scroll.current?.scrollTo({
            y: Math.max(0, guide.current - 12),
            animated: true,
          });
        }}
      >
        <Icon name="badge" color={green} size={19} />
        <Text style={s.link}>Where is my RC number?</Text>
      </Pressable>
      {p.replacement && (
        <>
          <Text style={s.label}>Reason for replacement</Text>
          <TextInput
            style={s.input}
            value={p.reason}
            onChangeText={p.setReason}
            editable={edit}
            maxLength={1000}
          />
          {attempted && p.reason.trim().length < 3 && (
            <Text style={s.error}>Enter a reason for changing vehicles.</Text>
          )}
        </>
      )}
      {p.dirty && (
        <Text style={s.hint}>
          Unsaved vehicle changes. Saving changes requires fresh documents.
        </Text>
      )}
      {showSave && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save vehicle details"
          disabled={p.busy}
          style={s.cta}
          onPress={() => {
            attempt(true);
            if (!valid) {
              if (!p.category) p.change();
              return;
            }
            if (p.dirty && p.total > 0)
              Alert.alert(
                'Update vehicle?',
                'You will need to upload fresh documents.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Save', onPress: p.save },
                ],
              );
            else p.save();
          }}
        >
          <Text style={s.white}>
            {p.busy
              ? 'Saving…'
              : p.replacement
              ? 'Request vehicle replacement'
              : 'Save vehicle details'}
          </Text>
        </Pressable>
      )}
      <View style={[s.row, s.between, { marginTop: 32 }]}>
        <Text style={s.heading}>Upload documents</Text>
        {p.total > 0 && (
          <Text style={s.hint}>
            {p.count} of {p.total}
          </Text>
        )}
      </View>
      <Text style={[s.hint, { marginTop: 6, marginBottom: 5 }]}>
        {showSave
          ? 'Save vehicle details to enable uploads.'
          : p.count === p.total
          ? 'Check the review status below.'
          : 'Tap a sample for photo tips.'}
      </Text>
      {p.documents}
      <View style={[s.row, { marginTop: 17 }]}>
        <Icon name="info_outline" size={17} color={muted} />
        <Text style={[s.hint, { flex: 1 }]}>
          Keep all four corners of the RC visible.
        </Text>
      </View>
      <View
        onLayout={e => {
          guide.current = e.nativeEvent.layout.y;
        }}
        style={s.guide}
      >
        <Text style={[s.heading, { marginBottom: 20 }]}>
          Where to find your RC number
        </Text>
        <RC />
        <Text style={[s.hint, { textAlign: 'center', marginTop: 12 }]}>
          Your number plate and RC must match.
        </Text>
      </View>
      {p.editable && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Submit for review"
          disabled={!p.canSubmit || p.busy}
          style={[
            s.cta,
            (!p.canSubmit || p.busy) && { backgroundColor: '#C5EADB' },
          ]}
          onPress={p.submit}
        >
          <Text
            style={[s.white, (!p.canSubmit || p.busy) && { color: '#13644A' }]}
          >
            Submit for review
          </Text>
        </Pressable>
      )}
    </>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { justifyContent: 'space-between' },
  bold: { color: ink, fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 13, color: muted, lineHeight: 19 },
  heading: { fontSize: 19, color: ink, fontWeight: '700' },
  label: {
    color: ink,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 24,
    marginBottom: 10,
  },
  banner: { backgroundColor: '#E9F8F1', borderRadius: 10, padding: 16 },
  track: {
    flex: 1,
    backgroundColor: '#BDE8D5',
    borderRadius: 4,
    overflow: 'hidden',
  },
  card: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: line,
    padding: 12,
    minHeight: 92,
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: '#A4B4CD',
    paddingHorizontal: 13,
    borderRadius: 7,
    minHeight: 48,
    color: ink,
    fontSize: 16,
  },
  link: {
    color: green,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  cta: {
    minHeight: 50,
    marginTop: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: green,
  },
  white: { color: 'white', fontWeight: '700', fontSize: 16 },
  error: { color: '#AD1E36', marginTop: 6 },
  rc: {
    width: '90%',
    maxWidth: 340,
    backgroundColor: '#DCEFFF',
    borderWidth: 1,
    borderColor: '#89B9E5',
    borderRadius: 10,
    padding: 14,
    alignSelf: 'center',
  },
  mini: { width: 78, height: 45, padding: 4, borderRadius: 5 },
  thumb: {
    width: 80,
    height: 55,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  guide: {
    marginTop: 22,
    paddingTop: 24,
    borderTopWidth: 1,
    borderColor: line,
  },
  upload: {
    borderColor: green,
    borderWidth: 1,
    borderRadius: 6,
    minHeight: 40,
    paddingHorizontal: 8,
    gap: 3,
  },
  dim: { opacity: 0.43 },
});
