import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Icon from '../../components/atoms/Icon';
import type {
  DriverOnboardingSummary,
  ProfileInput,
} from '../../services/onboarding/DriverOnboardingService';
import {
  displayDate,
  fields,
  formatBirth,
  postal,
  validateForm,
  type Form,
} from '../../services/onboarding/personalDetails';

const native = NativeModules.PersonalDetails;
const ink = '#080F28',
  green = '#00814A',
  muted = '#65718A';
const genders: Record<string, string> = {
  FEMALE: 'Female',
  MALE: 'Male',
  OTHER: 'Other',
  PREFER_NOT_TO_SAY: 'Prefer not to say',
};
type Props = {
  summary: DriverOnboardingSummary;
  profile: ProfileInput;
  locked: boolean;
  busy: boolean;
  error: string | null;
  back: () => void;
  help: () => void;
  submit: (data: Form) => void;
};
export const clearDraft = (id: string) =>
  native?.saveDraft(id, null)?.catch(() => false);
export function PersonalDetails({
  summary,
  profile,
  locked,
  busy,
  error,
  back,
  help,
  submit,
}: Props) {
  const id = summary.driverId;
  const [form, setForm] = useState<Form>(() => ({
    name: profile.name,
    dateOfBirth: displayDate(profile.dateOfBirth),
    email: profile.email,
    gender: profile.gender,
    residentialAddress: profile.residentialAddress,
    city: profile.city,
    pinCode: profile.pinCode,
    state:
      postal.states.find(
        s => s.toLowerCase() === profile.state.trim().toLowerCase(),
      ) ?? profile.state,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState<'gender' | 'state' | null>(null);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(!native);
  const [suggested, setSuggested] = useState(false);
  const dirty = useRef(false);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const addressY = useRef(0);
  const draftable =
    !!summary.profile && !summary.profile.detailsComplete && !locked;
  const disabled = locked || busy || !ready || !summary.profile;
  useEffect(() => {
    let alive = true;
    if (!draftable || !native) {
      setReady(true);
      if (locked || summary.profile?.detailsComplete) void clearDraft(id);
      return;
    }
    native
      .readDraft(id)
      .then((raw: string | null) => {
        if (!alive || !raw) return;
        const data = JSON.parse(raw);
        if (!Number.isFinite(data.expires) || data.expires < Date.now()) {
          void clearDraft(id);
          return;
        }
        const draft: Partial<Record<keyof Form, string>> = {};
        for (const key of fields)
          if (typeof data.form[key] === 'string') draft[key] = data.form[key];
        setForm(prev => ({ ...prev, ...draft }));
        setSuggested(!!data.suggested);
        setNotice('Draft restored on this device.');
      })
      .catch(() => {
        if (alive) setNotice('Could not restore your draft.');
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [id, draftable, locked, summary.profile?.detailsComplete]);
  useEffect(() => {
    if (!dirty.current || !draftable || !native) return;
    const write = () =>
      native
        .saveDraft(
          id,
          JSON.stringify({ form, suggested, expires: Date.now() + 86400000 }),
        )
        .catch(() => false);

    const timer = setTimeout(() => {
      dirty.current = false;
      write().then((ok: boolean) => {
        if (!ok) setNotice('Draft unavailable. Save before leaving.');
      });
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [form, id, draftable, suggested]);
  const snapshot = useRef({ form, suggested });
  snapshot.current = { form, suggested };
  useEffect(
    () => () => {
      if (dirty.current && draftable)
        void native
          ?.saveDraft(
            id,
            JSON.stringify({
              ...snapshot.current,
              expires: Date.now() + 86400000,
            }),
          )
          .catch(() => false);
    },
    [draftable, id],
  );
  const change = (key: keyof Form, value: string) => {
    if (disabled) return;
    setNotice('');
    dirty.current = true;
    const patch: Partial<Record<keyof Form, string>> = { [key]: value };
    if (key === 'pinCode') {
      const match = postal.pins[value];
      if (match) {
        patch.state = postal.states[match[0]];
        if (!form.city || suggested) patch.city = match[1];
        setSuggested(!!patch.city);
      } else if (suggested) {
        patch.city = '';
        patch.state = '';
        setSuggested(false);
      }
    }
    if (key === 'city' || key === 'state') setSuggested(false);
    setErrors(prev => {
      const next = { ...prev };
      Object.keys(patch).forEach(k => delete next[k]);
      return next;
    });
    setForm(prev => ({ ...prev, ...patch }));
  };
  const save = () => {
    Keyboard.dismiss();
    const result = validateForm(form, summary.profile?.minimumAge);
    setErrors(result.errors);
    if (Object.keys(result.errors).length) {
      scroll.current?.scrollTo({
        y:
          result.errors.name || result.errors.email || result.errors.dateOfBirth
            ? 0
            : addressY.current,
      });
      return;
    }
    if (dirty.current && draftable)
      void native
        ?.saveDraft(
          id,
          JSON.stringify({ form, suggested, expires: Date.now() + 86400000 }),
        )
        .catch(() => false);
    dirty.current = false;
    submit(result.input);
  };
  const openCalendar = async () => {
    Keyboard.dismiss();
    const [day, month, year] = form.dateOfBirth.split('/').map(Number);
    const valid = !validateForm(form).errors.dateOfBirth;
    const date = await native?.pickBirthDate(
      valid
        ? year
        : new Date().getFullYear() - (summary.profile?.minimumAge || 18),
      valid ? month : 1,
      valid ? day : 1,
    );
    if (date) change('dateOfBirth', date);
  };
  const field = (
    key: keyof Form,
    title: string,
    placeholder: string,
    maxLength = 100,
  ) => {
    const choice = key === 'state' || key === 'gender';
    const dob = key === 'dateOfBirth';
    const value = key === 'gender' ? genders[form.gender ?? ''] : form[key];
    return (
      <View
        style={{
          flex: ['gender', 'dateOfBirth', 'pinCode', 'city'].includes(key)
            ? 1
            : undefined,
          gap: 5,
        }}
      >
        <Text style={s.label}>{title}</Text>
        <View style={[s.input, !!errors[key] && { borderColor: '#B3261E' }]}>
          {choice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={title}
              disabled={disabled}
              style={[
                s.row,
                { flex: 1, minHeight: 38, alignItems: 'center', gap: 2 },
              ]}
              onPress={() => {
                Keyboard.dismiss();
                setQuery('');
                setPicker(key);
              }}
            >
              <Text style={[s.text, { color: value ? ink : muted }]}>
                {value || placeholder}
              </Text>
              <Icon name="expand_more" color={muted} size={19} />
            </Pressable>
          ) : (
            <TextInput
              accessibilityLabel={title}
              value={value}
              placeholder={placeholder}
              placeholderTextColor={muted}
              editable={!disabled}
              autoCorrect={false}
              maxLength={maxLength}
              style={[s.text, { padding: 0, minHeight: 38 }]}
              autoCapitalize={key === 'email' ? 'none' : 'words'}
              multiline={key === 'residentialAddress'}
              keyboardType={
                key === 'pinCode' || dob
                  ? 'number-pad'
                  : key === 'email'
                  ? 'email-address'
                  : 'default'
              }
              onChangeText={t =>
                change(
                  key,
                  dob
                    ? formatBirth(t)
                    : key === 'pinCode'
                    ? t.replace(/\D/g, '')
                    : t,
                )
              }
            />
          )}
          {dob ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose date of birth"
              disabled={disabled}
              hitSlop={6}
              onPress={openCalendar}
            >
              <Icon name="calendar_today" size={17} color={muted} />
            </Pressable>
          ) : null}
        </View>
        {errors[key] ? <Text style={s.error}>{errors[key]}</Text> : null}
      </View>
    );
  };
  const phone = summary.profile?.phone?.replace(/\D/g, '') ?? '';
  return (
    <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
      <View style={[s.row, { paddingHorizontal: 5, minHeight: 52 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to checklist"
          disabled={busy}
          onPress={back}
          style={s.icon}
        >
          <Icon name="arrow_back" color={ink} />
        </Pressable>
        <Text accessibilityRole="header" style={s.heading}>
          Personal details
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          disabled={busy}
          onPress={help}
          style={s.icon}
        >
          <Icon name="help_outline" color={ink} />
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.body}
      >
        <View style={s.hero}>
          <View style={s.row}>
            <Text
              style={{ flex: 1, color: green, fontSize: 16, fontWeight: '700' }}
            >
              Step 2 of 4
            </Text>
            <Text style={{ color: ink, fontSize: 12 }}>Next: Vehicle type</Text>
          </View>
          <View style={[s.row, { gap: 4 }]}>
            {[100, 50, 0, 0].map((w, i) => (
              <View key={i} style={s.bar}>
                <View
                  style={{
                    width: w === 100 ? '100%' : w === 50 ? '50%' : '0%',
                    height: 8,
                    backgroundColor: green,
                  }}
                />
              </View>
            ))}
          </View>
        </View>
        <View style={[s.input, { minHeight: 42, gap: 8 }]}>
          <Icon name="phone_android" size={18} color={muted} />
          <Text style={[s.label, { flex: 1, fontSize: 14 }]}>
            {phone.length >= 10
              ? '+91 \u2022\u2022\u2022\u2022\u2022\u2022 ' + phone.slice(-4)
              : 'Mobile number'}
          </Text>
          <Icon name="check_circle" color={green} size={19} />
          <Text style={[s.label, { color: green }]}>Verified</Text>
        </View>
        {locked ? (
          <Text style={s.note}>
            Profile locked during or after review. Contact support for
            corrections.
          </Text>
        ) : null}
        {!summary.profile ? (
          <Text style={s.error}>Account service update required</Text>
        ) : null}
        {notice ? <Text style={s.note}>{notice}</Text> : null}
        <Text style={s.section}>Personal information</Text>
        {field('name', 'Full name', 'As shown on your ID', 120)}
        <View style={s.row}>
          {field('dateOfBirth', 'Date of birth', 'DD/MM/YYYY', 10)}
          {field('gender', 'Gender (optional)', 'Select')}
        </View>
        {field('email', 'Email address', 'Enter email address', 255)}
        <Text
          style={s.section}
          onLayout={e => {
            addressY.current = e.nativeEvent.layout.y;
          }}
        >
          Residential address
        </Text>
        {field(
          'residentialAddress',
          'House no. and street',
          'House, street and locality',
          500,
        )}
        <View style={s.row}>
          {field('pinCode', 'PIN code', '6 digits', 6)}
          {field('city', 'City', 'Enter city')}
        </View>
        {field('state', 'State / UT', 'Select state or union territory')}
        {suggested ? (
          <Text style={s.note}>
            Suggested from PIN district. Check city and state before saving.
          </Text>
        ) : null}
        {error ? (
          <Text accessibilityLiveRegion="polite" style={s.error}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save and continue"
          disabled={disabled}
          style={[s.cta, disabled && { opacity: 0.55 }]}
          onPress={save}
        >
          <Text style={{ color: 'white', fontSize: 15, fontWeight: '700' }}>
            {busy ? 'Saving...' : 'Save and continue'}
          </Text>
          <Icon
            name="arrow_forward"
            size={20}
            color="white"
            style={{ position: 'absolute', right: 14 }}
          />
        </Pressable>
      </ScrollView>
      {picker ? (
        <Modal
          transparent
          visible
          onRequestClose={() => setPicker(null)}
          animationType="slide"
        >
          <KeyboardAvoidingView
            behavior="padding"
            style={[
              s.overlay,
              picker === 'state' && {
                justifyContent: 'flex-start',
                paddingTop: 54,
              },
            ]}
          >
            <View
              style={[
                s.sheet,
                picker === 'state' && {
                  height: '75%',
                  borderRadius: 18,
                  marginHorizontal: 12,
                },
              ]}
            >
              <View style={s.row}>
                <Text style={s.heading}>
                  {picker === 'state' ? 'State / UT' : 'Gender (optional)'}
                </Text>
                <Pressable
                  style={s.icon}
                  accessibilityLabel="Close"
                  onPress={() => setPicker(null)}
                >
                  <Icon name="close" color={ink} />
                </Pressable>
              </View>
              {picker === 'state' ? (
                <TextInput
                  style={s.input}
                  placeholder="Search state or UT"
                  accessibilityLabel="Search state or UT"
                  placeholderTextColor={muted}
                  value={query}
                  onChangeText={setQuery}
                />
              ) : null}
              <ScrollView keyboardShouldPersistTaps="always">
                {picker === 'state' &&
                !postal.states.some(v =>
                  v.toLowerCase().includes(query.trim().toLowerCase()),
                ) ? (
                  <Text style={s.note}>
                    No matching state or union territory.
                  </Text>
                ) : null}
                {(picker === 'state' ? postal.states : Object.keys(genders))
                  .filter(v =>
                    v.toLowerCase().includes(query.trim().toLowerCase()),
                  )
                  .map(v => (
                    <Pressable
                      key={v}
                      accessibilityLabel={picker === 'state' ? v : genders[v]}
                      accessibilityRole="button"
                      style={[s.row, { minHeight: 48 }]}
                      onPress={() => {
                        change(picker, v);
                        setPicker(null);
                      }}
                    >
                      <Text style={s.text}>
                        {picker === 'state' ? v : genders[v]}
                      </Text>
                      {v === form[picker] ? (
                        <Icon name="check" color={green} />
                      ) : null}
                    </Pressable>
                  ))}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  body: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
    gap: 12,
  },
  hero: { backgroundColor: '#E8F8F0', borderRadius: 10, padding: 12, gap: 10 },
  bar: {
    height: 8,
    flex: 1,
    borderRadius: 5,
    backgroundColor: '#CBEBD9',
    overflow: 'hidden',
  },
  icon: {
    height: 44,
    width: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heading: {
    fontSize: 17,
    fontWeight: '700',
    color: ink,
    flex: 1,
    alignSelf: 'center',
  },
  section: { fontSize: 17, fontWeight: '700', color: ink, marginTop: 6 },
  label: { fontSize: 12, color: ink, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: '#9DAAC0',
    borderRadius: 6,
    paddingHorizontal: 11,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    color: ink,
  },
  text: { fontSize: 14, color: ink, flex: 1, alignSelf: 'center' },
  error: { color: '#B3261E', fontSize: 12 },
  note: { color: muted, fontSize: 12 },
  cta: {
    minHeight: 46,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: green,
    marginTop: 'auto',
  },
  overlay: {
    flex: 1,
    backgroundColor: '#08112B55',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '80%',
    backgroundColor: 'white',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
    gap: 10,
  },
});
