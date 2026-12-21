import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Rect, Circle, G } from 'react-native-svg';
import { Thumbnail } from './VehicleType';
import Icon from '../../components/atoms/Icon';
import { vehicles } from '../../services/onboarding/vehicleOptions';
import { checklist } from '../../services/onboarding/checklist';
import type { DriverOnboardingSummary } from '../../services/onboarding/DriverOnboardingService';
import {
  latestDocument,
  label,
} from '../../services/onboarding/onboardingPresentation';

const ink = '#0b1532',
  green = '#007c49',
  muted = '#485c7b',
  amber = '#af5800',
  red = '#b0222d';
function Art({ mode }: { mode: string }) {
  const ok = mode === 'approved',
    fix = mode === 'fix',
    bad = mode === 'blocked';
  return (
    <Svg width="35%" height={112} viewBox="0 0 130 112">
      <G
        stroke={green}
        strokeWidth={2.5}
        fill="white"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {ok ? (
          <>
            <Path d="M4 99h120M44 86V29h75v57zM44 43H24L7 68v18h37M7 76h10" />
            <Path fill="#b3e2c6" d="M37 49H26L16 66h21Z" />
            {[32, 101].map(x => (
              <Circle key={x} cx={x} cy={88} r={10} strokeWidth={5} />
            ))}
            <Path
              fill={green}
              stroke="white"
              d="M92 5l26 10v16q0 19-26 33Q66 50 66 31V15Z"
            />
            <Path
              stroke="white"
              strokeWidth={5}
              fill="none"
              d="M81 32l8 8 14-16"
            />
          </>
        ) : bad ? (
          <>
            <Path d="M26 9h60l20 20v70H26zM86 9v20h20M39 36h33M39 50h53M39 64h37M39 78h22" />
            <Circle cx={98} cy={85} r={23} fill={red} stroke="white" />
            <Path stroke="white" strokeWidth={5} d="M90 77l16 16m0-16L90 93" />
          </>
        ) : (
          <>
            {!fix && (
              <Rect
                x={39}
                y={10}
                width={75}
                height={63}
                rx={7}
                transform="rotate(12 76 41)"
              />
            )}
            <Rect x={7} y={24} width={fix ? 108 : 86} height={73} rx={7} />
            {fix ? (
              <Path d="M17 58v-8l5-11h19l5 11v8zM18 49h27M23 59v3m17-3v3" />
            ) : (
              <>
                <Circle cx={30} cy={44} r={7} />
                <Path d="M18 64q12-25 24 0z" />{' '}
              </>
            )}
            <Path d="M55 42h29M55 53h26M19 74h50M19 84h39" />
            <G stroke="#de8800">
              {fix ? (
                <Path d="M70 107l4-15 40-40q7-5 12 6l-41 43zM75 92l10 9m19-40 11 10" />
              ) : (
                <>
                  <Circle
                    cx={100}
                    cy={83}
                    r={24}
                    strokeWidth={3}
                    fill="#fff5df"
                  />
                  <Path d="M100 70v14h12" strokeWidth={3} />
                </>
              )}
            </G>
          </>
        )}
      </G>
    </Svg>
  );
}
const names: Record<string, string> = {
  RC: 'Registration certificate',
  VEHICLE_PHOTO: 'Vehicle photo',
  DRIVING_LICENCE_FRONT: 'Driving licence (front)',
  DRIVING_LICENCE_BACK: 'Driving licence (back)',
  PROFILE_PHOTO: 'Profile photo',
};
function Row({
  icon,
  title,
  status,
}: {
  icon: string;
  title: string;
  status: string;
}) {
  const good = ['Verified', 'Saved'].includes(status);
  return (
    <View
      style={[
        s.row,
        status === 'Verified' && { minHeight: 49, paddingVertical: 7 },
      ]}
    >
      <Icon name={icon} size={23} color={ink} />
      <Text style={s.title}>{title}</Text>
      <View style={[s.pill, { backgroundColor: good ? '#dcfae9' : '#fff1d8' }]}>
        <Icon
          name={good ? 'check' : 'schedule'}
          size={16}
          color={good ? green : amber}
        />
        <Text style={{ fontWeight: '700', color: good ? green : amber }}>
          {status}
        </Text>
      </View>
    </View>
  );
}
type Props = {
  summary: DriverOnboardingSummary;
  home: () => void;
  help: () => void;
  refresh: () => void;
  signOut: () => void;
  edit: (step: 'KYC' | 'VEHICLE' | 'CHECKLIST', type?: string) => void;
  error: string | null;
  busy: boolean;
};
export function VerificationStatus({
  summary: m,
  home,
  help,
  refresh,
  signOut,
  edit,
  error,
  busy,
}: Props) {
  const r = checklist(m),
    v = r.vehicle,
    k = m.kyc,
    suspended = m.approvalStatus === 'SUSPENDED',
    blocked = suspended || m.approvalStatus === 'REJECTED',
    approved = m.eligible && m.approvalStatus === 'APPROVED';
  const expired =
    k?.status === 'EXPIRED' ||
    (k?.expiresAt && Date.parse(k.expiresAt) <= Date.now());
  const restart = k?.status === 'REJECTED' || expired;
  const unavailable =
    k?.status === 'PROVIDER_UNAVAILABLE' ||
    m.capabilities?.manualKycEnabled === false;
  const fix = r.correction || restart;
  const mode = blocked
    ? 'blocked'
    : approved
    ? 'approved'
    : fix
    ? 'fix'
    : 'review';
  const docs = [...new Set((k?.documents ?? []).map(d => d.documentType))]
    .map(t => latestDocument(k!.documents, t)!)
    .concat(
      [...new Set((v?.documents ?? []).map(d => d.documentType))].map(
        t => latestDocument(v!.documents, t)!,
      ),
    );
  const requested = docs.filter(
    d =>
      d.status === 'REJECTED' &&
      (r.identityFix ? k?.documents : v?.documents)?.includes(d),
  );
  const single = requested.length === 1 ? requested[0] : undefined;
  const rc = single?.documentType === 'RC';
  const reason =
    m.latestDecision?.action === 'DRIVER_' + m.approvalStatus
      ? m.latestDecision.reason
      : null;
  const waiting = r.reviewing && !unavailable;
  const changed = !!(r.identityFix ? k : v)?.documents.some(d => {
    const at = (r.identityFix ? k : v)?.reviewedAt;
    return !!at && Date.parse(d.createdAt) > Date.parse(at);
  });
  const heading = blocked
    ? suspended
      ? 'Account suspended'
      : 'Application rejected'
    : approved
    ? 'You’re approved!'
    : expired
    ? 'Verification expired'
    : fix
    ? 'Correction needed'
    : unavailable
    ? 'Review unavailable'
    : waiting
    ? 'Under review'
    : 'Finish verification';
  const sub = blocked
    ? suspended
      ? 'Your account is on hold.'
      : 'Your driver account wasn’t approved.'
    : approved
    ? 'You can now go online and receive trip requests.'
    : fix
    ? rc
      ? 'Please replace your RC photo.'
      : restart
      ? 'Submit your identity again.'
      : changed
      ? 'Check the replacement and submit it for review.'
      : 'Check the details below.'
    : unavailable
    ? 'Contact support for help.'
    : waiting
    ? 'No action is needed. Check back here for updates.'
    : 'Complete the remaining steps.';
  const action =
    blocked || (!approved && unavailable)
      ? help
      : approved
      ? home
      : fix
      ? () =>
          edit(
            restart || r.identityFix ? 'KYC' : 'VEHICLE',
            single?.documentType,
          )
      : waiting
      ? refresh
      : () => edit('CHECKLIST');
  const button = blocked
    ? 'Contact support'
    : approved
    ? 'Go to Home'
    : unavailable
    ? 'Contact support'
    : fix
    ? rc
      ? 'Replace RC photo'
      : single
      ? 'Replace photo'
      : restart
      ? 'Restart identity verification'
      : 'Review corrections'
    : waiting
    ? 'Refresh status'
    : 'Continue verification';
  const idx = vehicles.findIndex(x => x.id === v?.variant);
  const others = docs.filter(d => d.status === 'VERIFIED');
  const both =
    others.filter(d => d.documentType.startsWith('DRIVING_LICENCE_')).length ===
    2;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}>
      <View style={s.header}>
        <Pressable
          accessibilityLabel={blocked ? 'Contact support' : 'Back to Home'}
          hitSlop={10}
          onPress={blocked ? help : home}
        >
          <Icon
            name={blocked ? 'headset_mic' : 'arrow_back'}
            color={ink}
            size={24}
          />
        </Pressable>
        <Text style={[s.section, { flex: 1 }]}>Verification status</Text>
        <Pressable accessibilityLabel="Help" hitSlop={12} onPress={help}>
          <Icon name="help_outline" size={24} color={ink} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 17,
          gap: fix ? 13 : 19,
          paddingTop: 24,
        }}
      >
        <View
          style={[
            s.hero,
            {
              backgroundColor: blocked
                ? '#ffe7e8'
                : approved
                ? '#e5f8ef'
                : fix
                ? '#fff3dc'
                : '#e5f8ef',
            },
          ]}
        >
          <View style={{ flex: 1, gap: 10 }}>
            <Text
              accessibilityRole="header"
              style={{ color: ink, fontSize: 23, fontWeight: '800' }}
            >
              {heading}
            </Text>
            <Text style={s.body}>{sub}</Text>
          </View>
          <Art mode={mode} />
        </View>
        {blocked ? (
          <>
            <Text style={s.section}>
              {suspended ? 'Reason for suspension' : 'Reason for rejection'}
            </Text>
            <View style={[s.box, s.line]}>
              <Icon name="info_outline" color={red} size={28} />
              <Text style={[s.body, { flex: 1 }]}>
                {reason ||
                  'Contact support for more information about this decision.'}
              </Text>
            </View>
            <Text style={s.section}>What you can do</Text>
            <View style={s.line}>
              <Icon name="headset_mic" size={36} color={ink} />
              <Text style={[s.body, { flex: 1, color: ink }]}>
                Contact support if you think this was a mistake.
              </Text>
            </View>
            <Text style={s.body}>You can’t submit changes or go online.</Text>
          </>
        ) : fix && !approved ? (
          <>
            <Text style={s.section}>What to fix</Text>
            <View style={s.box}>
              {requested.map(d => (
                <View key={d.id}>
                  <View style={s.line}>
                    {d.documentType === 'RC' ? (
                      <View style={s.rc}>
                        <Text style={{ color: ink, fontWeight: '800' }}>
                          RC
                        </Text>
                        <Icon name="directions_car" color="#346ca2" size={21} />
                      </View>
                    ) : (
                      <Icon name="badge" size={32} color={green} />
                    )}
                    <View style={{ flex: 1, gap: 7 }}>
                      <Text
                        style={{ color: ink, fontWeight: '700', fontSize: 17 }}
                      >
                        {names[d.documentType] || label(d.documentType)}
                      </Text>
                      <Text
                        style={{
                          color: amber,
                          fontWeight: '700',
                          backgroundColor: '#fff1d8',
                          paddingVertical: 4,
                          paddingHorizontal: 10,
                          borderRadius: 14,
                          alignSelf: 'flex-start',
                        }}
                      >
                        Replace photo
                      </Text>
                    </View>
                  </View>
                  <Text style={[s.body, { paddingVertical: 12 }]}>
                    {d.rejectionReason ||
                      r.reason ||
                      'Upload a clear photo showing all four corners.'}
                  </Text>
                </View>
              ))}
              {!requested.length && (
                <Text style={[s.body, { paddingVertical: 16 }]}>
                  {restart
                    ? k?.rejectionReason ||
                      'Your identity needs to be verified again.'
                    : changed
                    ? 'Check your updated documents and submit for review.'
                    : r.reason ||
                      'Review your details and submit the correction.'}
                </Text>
              )}
            </View>
            {!!others.length && (
              <>
                <Text style={s.section}>Other documents</Text>
                <View style={s.box}>
                  {others
                    .filter(
                      d => !both || d.documentType !== 'DRIVING_LICENCE_BACK',
                    )
                    .map(d => (
                      <Row
                        key={d.id}
                        title={
                          both && d.documentType === 'DRIVING_LICENCE_FRONT'
                            ? 'Driving licence'
                            : names[d.documentType] || label(d.documentType)
                        }
                        icon={
                          d.documentType === 'VEHICLE_PHOTO'
                            ? 'directions_car'
                            : 'badge'
                        }
                        status="Verified"
                      />
                    ))}
                </View>
              </>
            )}
            {!!requested.length && (
              <Text style={s.body}>
                Only replace the requested {single ? 'photo' : 'photos'}.
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={s.section}>Verification progress</Text>
            <View style={s.box}>
              <Row title="Mobile number" icon="smartphone" status="Verified" />
              <Row
                title="Personal details"
                icon="person_outline"
                status={
                  approved
                    ? 'Verified'
                    : m.profileComplete
                    ? 'Saved'
                    : 'Incomplete'
                }
              />
              <Row
                title="Identity documents"
                icon="badge"
                status={
                  k?.status === 'VERIFIED'
                    ? 'Verified'
                    : k?.status === 'IN_REVIEW'
                    ? 'In review'
                    : 'Incomplete'
                }
              />
              <Row
                title="Vehicle details"
                icon="local_shipping"
                status={
                  v?.status === 'VERIFIED'
                    ? 'Verified'
                    : r.complete[3]
                    ? 'In review'
                    : 'Incomplete'
                }
              />
            </View>
            {approved && v ? (
              <View style={[s.box, s.line]}>
                {idx >= 0 ? (
                  <Thumbnail index={idx} />
                ) : (
                  <Icon name="local_shipping" size={36} color={green} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: ink }}>
                    {v.makeModel}
                  </Text>
                  <Text style={s.body}>{v.registrationNumber}</Text>
                </View>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: 9 }}>
                <Icon name="lock_outline" size={21} color={muted} />
                <Text style={[s.body, { flex: 1 }]}>
                  You can go online after final approval.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: 17, paddingVertical: 10 }}>
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: red }}>
            {error}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={button}
          disabled={busy}
          style={[s.button, { opacity: busy ? 0.65 : 1 }]}
          onPress={action}
        >
          {!approved && (
            <Icon
              name={
                blocked || unavailable
                  ? 'headset_mic'
                  : fix
                  ? 'file_upload'
                  : 'refresh'
              }
              size={23}
              color="white"
            />
          )}
          <Text style={{ color: 'white', fontSize: 18, fontWeight: '700' }}>
            {busy ? 'Please wait…' : button}
          </Text>
        </Pressable>
        {approved ? (
          <Text style={[s.body, { textAlign: 'center', paddingVertical: 14 }]}>
            You’ll stay offline until you go online.
          </Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={blocked ? 'Sign out' : 'Back to Home'}
            disabled={busy}
            onPress={blocked ? signOut : home}
          >
            <Text
              style={{
                textAlign: 'center',
                paddingVertical: 15,
                color: green,
                fontSize: 17,
                fontWeight: '700',
              }}
            >
              {blocked ? 'Sign out' : 'Back to Home'}
            </Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  header: {
    paddingHorizontal: 17,
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderBottomWidth: 1,
    borderColor: '#dee5ee',
  },
  hero: {
    borderRadius: 13,
    padding: 16,
    minHeight: 151,
    flexDirection: 'row',
    alignItems: 'center',
  },
  body: { fontSize: 16, lineHeight: 22, color: muted },
  section: { fontSize: 20, fontWeight: '800', color: ink },
  box: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#adbed6',
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  row: {
    minHeight: 59,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#d0dbea',
  },
  title: { fontSize: 16, color: ink, fontWeight: '500', flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 16,
  },
  rc: {
    borderRadius: 6,
    borderColor: '#5e9be5',
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 5,
    backgroundColor: '#dbedff',
  },
  button: {
    minHeight: 53,
    backgroundColor: green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    gap: 9,
  },
});
