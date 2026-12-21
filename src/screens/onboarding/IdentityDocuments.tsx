import React, { useState, useRef, useEffect } from 'react';
import {
  Image,
  Keyboard,
  Modal,
  NativeModules,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
  AppState,
  Alert,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import type {
  DriverOnboardingSummary,
  ProfileInput,
} from '../../services/onboarding/DriverOnboardingService';
import {
  documentsReady,
  label,
} from '../../services/onboarding/onboardingPresentation';

const sample = require('../../../assets/kyc/dl-sample.png');
const ink = '#0B142E',
  green = '#00804B',
  muted = '#576883';
const options = [
  'MCWOG',
  'MCWG',
  'LMV',
  'LMV-NT',
  'LMV-TR',
  'TRANS',
  'HGMV',
  'HPMV',
  'MGV',
  'MPV',
  'HMV',
  'HTV',
];
export function licenceErrors(number: string, date: string) {
  const dl = number.trim();
  if (
    dl &&
    (!/^[A-Z0-9 -]{5,50}$/i.test(dl) ||
      !/^([A-Z]{2})\d{10,13}$/i.test(dl.replace(/[ -]/g, '')))
  )
    return 'Check your DL number, including the state code and digits.';
  if (date) {
    const [d, m, y] = date.split('/');
    const iso = [y, m, d].join('-');
    const t = Date.parse(iso + 'T00:00:00Z');
    if (
      !/^\d{2}\/\d{2}\/\d{4}$/.test(date) ||
      !Number.isFinite(t) ||
      new Date(t).toISOString().slice(0, 10) !== iso
    )
      return 'Enter a valid expiry date in DD/MM/YYYY format.';
    if (t <= Date.now())
      return 'Your licence expiry date must be in the future.';
  }
  return '';
}
export function EmptyDocument({
  type,
  upload,
  enabled,
}: {
  type: string;
  upload: () => void;
  enabled: boolean;
}) {
  const front = /^(DL|DRIVING_LICEN[CS]E|LICEN[CS]E)_FRONT$/.test(type),
    back = /^(DL|DRIVING_LICEN[CS]E|LICEN[CS]E)_BACK$/.test(type),
    portrait = /^(PROFILE_PHOTO|SELFIE|PORTRAIT|PROFILE_PICTURE)$/.test(type);
  const title =
    front || back
      ? 'Driving licence'
      : portrait
      ? 'Profile photo'
      : label(type);
  const detail = front
    ? 'Front side'
    : back
    ? 'Back side'
    : portrait
    ? 'Face clearly visible'
    : 'Not uploaded';
  return (
    <View style={[s.row, s.card]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Photo tips for ' + label(type)}
        onPress={() =>
          Alert.alert(
            title,
            portrait
              ? 'Face the camera in good light. Keep your face fully visible.'
              : 'Photograph the ' +
                  (front
                    ? 'front of your licence'
                    : back
                    ? 'back of your licence'
                    : 'document') +
                  ' in good light. Show all four corners without blur or glare.',
          )
        }
        style={s.thumb}
      >
        {front ? (
          <Image
            source={sample}
            resizeMode="contain"
            style={{ width: 78, height: 48 }}
          />
        ) : back ? (
          <View style={{ width: '100%' }}>
            <View style={{ height: 7, backgroundColor: muted }} />
            {[60, 42, 50].map(width => (
              <View
                key={width}
                style={{
                  marginTop: 4,
                  marginLeft: 5,
                  width,
                  height: 2,
                  backgroundColor: '#93AABE',
                }}
              />
            ))}
            <Text style={{ fontSize: 10, marginLeft: 5 }}>▌▏▎▌▎▎▌▏</Text>
          </View>
        ) : (
          <Icon
            name={portrait ? 'account_circle' : 'description'}
            color="#386192"
            size={40}
          />
        )}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={s.bold}>{title}</Text>
        <Text style={s.note}>{detail}</Text>
      </View>
      <Pressable
        accessibilityLabel={'Upload ' + label(type)}
        accessibilityRole="button"
        disabled={!enabled}
        onPress={upload}
        style={[s.row, s.outline, !enabled && s.dim]}
      >
        <Icon name="file_upload" color={green} size={17} />
        <Text style={[s.bold, { color: green }]}>Upload</Text>
      </Pressable>
    </View>
  );
}
type Props = {
  summary: DriverOnboardingSummary;
  busy: boolean;
  editable: boolean;
  enabled: boolean;
  ready: boolean;
  documents: React.ReactNode;
  scroll: React.RefObject<React.ElementRef<typeof ScrollView> | null>;
  submit: (fields: Partial<ProfileInput>) => void;
};
export function IdentityDocuments({
  summary,
  busy,
  editable,
  enabled,
  ready,
  documents,
  scroll,
  submit,
}: Props) {
  const saved = summary.profile;
  const [number, num] = useState(''),
    [visible, show] = useState(false),
    [picker, open] = useState(false);
  const [date, setDate] = useState(
    saved?.licenceExpiresOn?.split('-').reverse().join('/') || '',
  );
  const [classes, choose] = useState<readonly string[]>(
    saved?.licenceVehicleClasses || [],
  );
  const offset = useRef(0),
    dateInput = useRef<React.ElementRef<typeof TextInput>>(null);
  const fields = !!summary.capabilities?.licenceNumberEnabled && editable;
  useEffect(() => {
    const a = AppState.addEventListener('change', state => {
      if (state !== 'active') show(false);
    });
    return () => a.remove();
  }, []);
  useEffect(() => {
    if (!fields) {
      num('');
      show(false);
      open(false);
    }
  }, [fields]);
  const required = summary.requiredDocuments.kyc;
  const count = required.filter(t =>
    documentsReady(summary.kyc?.documents || [], [t]),
  ).length;
  const error = fields ? licenceErrors(number, date) : '';
  const disabled = busy || !ready || !enabled || !!error;
  const save = () => {
    if (disabled) return;
    const values: Partial<ProfileInput> = fields
      ? {
          ...(number.trim()
            ? { drivingLicenseNumber: number.trim().toUpperCase() }
            : {}),
          ...(date
            ? { licenceExpiresOn: date.split('/').reverse().join('-') }
            : {}),
          licenceVehicleClasses: classes,
        }
      : {};
    submit(values);
  };
  const calendar = async () => {
    Keyboard.dismiss();
    if (!NativeModules.PersonalDetails?.pickExpiryDate) {
      dateInput.current?.focus();
      return;
    }
    const [d, m, y] = date.split('/').map(Number);
    try {
      const value = await NativeModules.PersonalDetails.pickExpiryDate(
        y || new Date().getFullYear() + 1,
        m || 1,
        d || 1,
      );
      if (value) setDate(value);
    } catch {
      dateInput.current?.focus();
    }
  };
  return (
    <>
      <View style={s.progress}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.bold, { color: green, fontSize: 15 }]}>
            Step 3 of 4
          </Text>
          <Text style={{ color: ink, fontSize: 12 }}>
            Next: Vehicle details
          </Text>
        </View>
        <View style={[s.row, { gap: 4, marginTop: 9 }]}>
          {[100, 100, ready ? 100 : 50, 0].map((n, i) => (
            <View key={i} style={s.track}>
              <View
                style={{
                  height: 7,
                  backgroundColor: green,
                  width: (n + '%') as `${number}%`,
                }}
              />
            </View>
          ))}
        </View>
      </View>
      {fields ? (
        <>
          <Text style={s.h}>Driving licence</Text>
          <Text style={s.label}>Driving licence (DL) number</Text>
          <View style={s.field}>
            <TextInput
              style={s.input}
              editable={!busy}
              accessibilityLabel="Driving licence number"
              placeholderTextColor={muted}
              placeholder={
                saved?.licenceLast4
                  ? 'Saved •••• ' + saved.licenceLast4
                  : 'Enter your DL number'
              }
              secureTextEntry={!visible}
              autoCorrect={false}
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={50}
              value={number}
              onChangeText={v => num(v.toUpperCase())}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={visible ? 'Hide DL number' : 'Show DL number'}
              onPress={() => show(!visible)}
              hitSlop={8}
            >
              <Icon
                name={visible ? 'visibility' : 'visibility_off'}
                color={muted}
                size={19}
              />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              Keyboard.dismiss();
              scroll.current?.scrollTo({
                y: Math.max(0, offset.current - 10),
                animated: true,
              });
            }}
            style={[s.row, { minHeight: 43 }]}
          >
            <Icon name="badge" size={18} color={green} />
            <Text
              style={[
                s.bold,
                { color: green, textDecorationLine: 'underline' },
              ]}
            >
              Where is my DL number?
            </Text>
          </Pressable>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Expiry date</Text>
              <View style={s.field}>
                <TextInput
                  ref={dateInput}
                  accessibilityLabel="Expiry date"
                  style={s.input}
                  editable={!busy}
                  value={date}
                  onChangeText={v =>
                    setDate(
                      v
                        .replace(/\D/g, '')
                        .slice(0, 8)
                        .replace(/^(\d{2})(\d)/, '$1/$2')
                        .replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2'),
                    )
                  }
                  keyboardType="number-pad"
                  placeholder="DD/MM/YYYY"
                  placeholderTextColor={muted}
                />
                <Pressable
                  disabled={busy}
                  accessibilityLabel="Choose expiry date"
                  onPress={calendar}
                  hitSlop={8}
                >
                  <Icon name="calendar_today" color={muted} size={16} />
                </Pressable>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Vehicle class</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select vehicle class"
                disabled={busy}
                onPress={() => {
                  Keyboard.dismiss();
                  open(true);
                }}
                style={s.field}
              >
                <Text style={s.input} numberOfLines={1}>
                  {classes.join(', ') || 'Select'}
                </Text>
                <Icon name="expand_more" size={20} color={muted} />
              </Pressable>
            </View>
          </View>
          <Text
            accessibilityLiveRegion="polite"
            style={[s.note, { marginTop: 6 }, !!error && { color: '#B82235' }]}
          >
            {error || 'Licence details are optional.'}
          </Text>
          <Modal
            transparent
            visible={picker}
            animationType="slide"
            onRequestClose={() => open(false)}
          >
            <View
              style={{
                flex: 1,
                backgroundColor: '#09142B66',
                justifyContent: 'flex-end',
              }}
            >
              <View
                style={{
                  backgroundColor: 'white',
                  padding: 20,
                  maxHeight: '75%',
                  borderRadius: 18,
                }}
              >
                <Text style={s.h}>Vehicle class</Text>
                <ScrollView>
                  {Array.from(new Set([...options, ...classes])).map(item => (
                    <Pressable
                      key={item}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: classes.includes(item) }}
                      style={[s.row, { minHeight: 44 }]}
                      onPress={() =>
                        choose(prev =>
                          prev.includes(item)
                            ? prev.filter(c => c !== item)
                            : [...prev, item],
                        )
                      }
                    >
                      <Icon
                        name={
                          classes.includes(item)
                            ? 'check_box'
                            : 'check_box_outline_blank'
                        }
                        color={green}
                      />
                      <Text style={s.bold}>{item}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Pressable style={s.cta} onPress={() => open(false)}>
                  <Text style={s.white}>Done</Text>
                </Pressable>
              </View>
            </View>
          </Modal>
        </>
      ) : null}
      <View style={[s.row, { justifyContent: 'space-between', marginTop: 23 }]}>
        <Text style={[s.h, { marginBottom: 0 }]}>Upload documents</Text>
        <Text style={s.note}>
          {count} of {required.length}
        </Text>
      </View>
      <Text style={[s.note, { marginTop: 5, marginBottom: 6 }]}>
        Tap a sample to see how to take the photo.
      </Text>
      {documents}
      <View style={[s.row, { marginTop: 10 }]}>
        <Icon name="info_outline" size={17} color={muted} />
        <Text style={[s.note, { flex: 1 }]}>
          Show all four corners. Avoid blur and glare.
        </Text>
      </View>
      {fields ? (
        <View
          onLayout={e => {
            offset.current = e.nativeEvent.layout.y;
          }}
          style={s.guide}
        >
          <Text style={[s.bold, { fontSize: 16 }]}>
            Where to find your DL number
          </Text>
          <Image
            source={sample}
            accessibilityLabel="Sample licence. The DL number is highlighted below the issuing state and above the dates."
            style={{
              width: '90%',
              alignSelf: 'center',
              aspectRatio: 216 / 132,
              height: undefined,
              marginTop: 12,
            }}
            resizeMode="contain"
          />
        </View>
      ) : null}
      {editable && required.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save and submit for review"
          disabled={disabled}
          onPress={save}
          style={[s.cta, disabled && s.dim]}
        >
          <Text style={s.white}>Save and submit for review</Text>
        </Pressable>
      ) : null}
    </>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progress: {
    backgroundColor: '#E8F7EF',
    borderRadius: 10,
    padding: 13,
    marginBottom: 18,
  },
  track: {
    flex: 1,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: '#C7EDDA',
  },
  h: { color: ink, fontSize: 18, fontWeight: '700', marginBottom: 12 },
  bold: { fontSize: 13, color: ink, fontWeight: '700' },
  label: { color: ink, fontWeight: '600', fontSize: 12, marginBottom: 6 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A8B4CA',
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  input: { flex: 1, padding: 0, fontSize: 14, color: ink },
  note: { color: muted, fontSize: 12, lineHeight: 17 },
  card: {
    borderWidth: 1,
    borderColor: '#BDC8DA',
    padding: 8,
    minHeight: 78,
    borderRadius: 8,
    marginTop: 10,
  },
  thumb: {
    width: 78,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: '#D5EBFF',
  },
  outline: {
    gap: 3,
    borderRadius: 6,
    paddingHorizontal: 8,
    minHeight: 36,
    borderColor: green,
    borderWidth: 1,
  },
  guide: {
    marginTop: 21,
    borderTopWidth: 1,
    borderColor: '#DCE3EF',
    paddingTop: 18,
  },
  cta: {
    backgroundColor: green,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginVertical: 18,
  },
  white: { color: 'white', fontSize: 14, fontWeight: '700' },
  dim: { opacity: 0.38 },
});
