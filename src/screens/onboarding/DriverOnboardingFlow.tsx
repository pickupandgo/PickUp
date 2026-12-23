import {IdentityDocuments,EmptyDocument} from './IdentityDocuments';
import { SupportContactPanel } from '../../components/account/SupportContactPanel';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { requestCameraPermission } from '../../services/cameraPermission';
import Icon from '../../components/atoms/Icon';
import {VehicleType} from './VehicleType';
import {VehicleDetails,VehicleUpload} from './VehicleDetails';
import {canonicalPlate,validPlate} from '../../services/onboarding/plate';
import {savedOption,vehicles} from '../../services/onboarding/vehicleOptions';
import {
  DriverOnboardingService,
  type DriverOnboardingSummary,
  type OnboardingDocument,
  type ProfileInput,
  type UploadProgress,
  type VehicleCategory,
} from '../../services/onboarding/DriverOnboardingService';
import {
  CATEGORY_LABELS,
  documentsReady,
  editableVehicle,
  label,
  latestDocument,
} from '../../services/onboarding/onboardingPresentation';
import {
  Action,
  Badge,
  DocumentCard,

  Notice,
  palette,
} from './OnboardingControls';

import { LimitedDriverHome } from './LimitedDriverHome';

import { VerificationChecklist } from './VerificationChecklist';
import { checklist } from '../../services/onboarding/checklist';

import {PersonalDetails,clearDraft} from './PersonalDetails';
import { VerificationAlerts } from './VerificationAlerts';
import {VerificationStatus} from './VerificationStatus';
interface Props {
  readonly onApprovedHome?:()=>void;
  readonly walletBalancePaise?: number;
  readonly startAtHome?: boolean;
  readonly summary: DriverOnboardingSummary;
  readonly onRefresh: () => Promise<void>;
  readonly onSignOut: () => Promise<void>;
}
type Step =
  | 'CHECKLIST'
  | 'PROFILE'
  | 'CATEGORY'
  | 'KYC'
  | 'VEHICLE'
  | 'REVIEW'
  | 'STATUS'
  | 'HOME'
  | 'HELP';
const TITLES: Record<Step, string> = {
  CHECKLIST: 'VERIFICATION CHECKLIST',
  PROFILE: 'PERSONAL INFORMATION',
  CATEGORY: 'VEHICLE TYPE',
  KYC: 'Identity documents',
  VEHICLE: 'Vehicle details',
  REVIEW: 'REVIEW & SUBMIT',
  STATUS: 'VERIFICATION STATUS',
  HOME: 'MULTIPLERIDE',
  HELP: 'HELP & SUPPORT',
};
const initialStep = (summary: DriverOnboardingSummary): Step => {
  if (['REJECTED', 'SUSPENDED'].includes(summary.approvalStatus)) return 'HOME';
  if (!(summary.profile?.detailsComplete ?? summary.profileComplete))
    return 'PROFILE';
  if (
    !(summary.availableVehicleVariants ? savedOption(summary) : summary.selectedVehicleCategory) &&
    !summary.vehicles.length &&
    summary.availableVehicleCategories
  )
    return 'CATEGORY';
  return summary.next === 'VEHICLE'
    ? 'VEHICLE'
    : summary.next === 'KYC'
    ? 'KYC'
    : 'STATUS';
};
const profileForm = (summary: DriverOnboardingSummary): ProfileInput => ({
  profileVersion: 2,
  name: summary.profile?.name ?? summary.profileName ?? '',
  dateOfBirth: summary.profile?.dateOfBirth ?? '',
  email: summary.profile?.email ?? '',
  residentialAddress: summary.profile?.residentialAddress ?? '',
  city: summary.profile?.city ?? '',
  state: summary.profile?.state ?? '',
  pinCode: summary.profile?.pinCode ?? '',
  ...(summary.profile?.licenceExpiresOn
    ? { licenceExpiresOn: summary.profile.licenceExpiresOn }
    : {}),
  licenceVehicleClasses: summary.profile?.licenceVehicleClasses ?? [],
  ...(summary.profile?.gender ? { gender: summary.profile.gender } : {}),
});
export const DriverOnboardingScreen: React.FC<Props> = ({
  summary,
  startAtHome = false,
  walletBalancePaise,
  onRefresh,
  onSignOut,onApprovedHome,
}) => {
  const api = DriverOnboardingService.getInstance();
  const [step, setStep] = useState<Step>(() =>
    startAtHome ? 'HOME' : initialStep(summary),
  );
  const [section, setSection] = useState('Home');
  const limited = startAtHome && (step === 'HOME' || step === 'CHECKLIST');
  const route = checklist(summary);
  const backStep = step==='HELP'&&(summary.eligible||['SUSPENDED','REJECTED'].includes(summary.approvalStatus))?'STATUS':startAtHome && step!=='STATUS' && step !== 'CHECKLIST' && step !== 'HOME'
    ? 'CHECKLIST' : 'HOME';
  const [profile, setProfile] = useState<ProfileInput>(() =>
    profileForm(summary),
  );

  const identityScroll = useRef<React.ElementRef<typeof ScrollView>>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const operation = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(()=>{ if((step==="KYC"||step==="VEHICLE") && error) identityScroll.current?.scrollTo({y:0, animated:true}); },[error,step]);
  const [preview, setPreview] = useState<string | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [progress, setProgress] = useState<Record<string, UploadProgress>>({});
  const vehicle = editableVehicle(summary.vehicles);
  const syncedVehicleId = useRef(vehicle?.id);
  const [category, setCategory] = useState<VehicleCategory | null>(
    vehicle?.category ?? summary.selectedVehicleCategory ?? null,
  );
  const [variant,setVariant]=useState<string|undefined>(vehicle?.variant??(!vehicle?savedOption(summary)?.id:undefined));
  const option=vehicles.find(item=>item.id===variant&&item.category===category);
  const [registration, setRegistration] = useState(
    vehicle?.registrationNumber ?? '',
  );
  const [makeModel, setMakeModel] = useState(vehicle?.makeModel ?? '');
  const [replacement, setReplacement] = useState(false);
  const [replacementReason, setReplacementReason] = useState('');
  const locked = ['REJECTED', 'SUSPENDED'].includes(summary.approvalStatus);
  const profileLocked =
    locked ||
    summary.approvalStatus === 'APPROVED' ||
    ['IN_REVIEW', 'VERIFIED'].includes(summary.kyc?.status ?? '');
  const kycEditable =
    !locked &&
    ['PENDING', 'NEEDS_CORRECTION'].includes(summary.kyc?.status ?? '');
  const uploadEnabled = summary.capabilities?.documentUploadsEnabled ?? true;
  const kycEnabled =
    summary.capabilities?.manualKycEnabled ??
    summary.kyc?.status !== 'PROVIDER_UNAVAILABLE';
  const canUploadIdentity = !profileLocked && summary.profileComplete && kycEnabled && uploadEnabled && (!summary.kyc || kycEditable);
  const requirements = summary.requiredDocuments.vehicleByCategory;
  const vehicleTypes =
    category && requirements
      ? requirements[category] ?? []
      : summary.requiredDocuments.vehicle;
  const currentVehicleTypes =
    vehicle && requirements
      ? requirements[vehicle.category] ?? []
      : vehicle ? summary.requiredDocuments.vehicle : vehicleTypes;
  const requestedType = (parent: typeof vehicle | typeof summary.kyc) =>
    parent?.reviewedAt && ['REJECTED','NEEDS_CORRECTION'].includes(parent.status)
      ? parent.documents.find(doc => doc.status==='REJECTED' && doc.reviewedAt===parent.reviewedAt)?.documentType
      : undefined;
  const corrected = (parent: typeof vehicle | typeof summary.kyc) =>
    !parent?.reviewedAt || !['REJECTED','NEEDS_CORRECTION'].includes(parent.status) ||
    parent.documents.some(doc => Date.parse(doc.createdAt)>Date.parse(parent.reviewedAt!));
  const kycReady = corrected(summary.kyc) && documentsReady(
    summary.kyc?.documents ?? [],
    summary.requiredDocuments.kyc,
  );
  const vehicleDirty = !!vehicle && !replacement &&
    (canonicalPlate(registration) !== canonicalPlate(vehicle.registrationNumber) || makeModel.trim() !== vehicle.makeModel || category !== vehicle.category || variant !== (vehicle.variant??undefined));
  const vehicleReady =
    !!vehicle && corrected(vehicle) && !replacement && !vehicleDirty && validPlate(registration) && documentsReady(vehicle.documents, currentVehicleTypes);
  const canEditVehicle =
    !locked && !!vehicle && ['DRAFT', 'REJECTED'].includes(vehicle.status);
  const refreshRef = useRef(onRefresh);
  const picking = useRef(false);
  refreshRef.current = onRefresh;
  useEffect(() => {
    void NativeModules.OnboardingFiles?.pruneTemporary().catch(() => undefined);
    const refresh = () => {
      if (!operation.current && !picking.current)
        void refreshRef
          .current()
          .catch(() =>
            setError('Could not refresh verification status. Please retry.'),
          );
    };
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh();
    }, 20_000);
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setPreview(null);
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, []);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (operation.current) return true;
      if(summary.eligible&&step!=='HELP'&&onApprovedHome){onApprovedHome();return true;}
      if (preview) {
        setPreview(null);
        return true;
      }
      if (limited && step === 'HOME' && section !== 'Home') {
        setSection('Home');
        return true;
      }
      if (step !== 'HOME') {
        setSection('Home');
        setStep(backStep);
        return true;
      }
      return false;
    });
    return () => back.remove();
  }, [step, preview, limited, section, backStep,summary.eligible,onApprovedHome]);
  useEffect(() => {
    if (locked) {
      setStep('HOME');
      setPreview(null);
    }
  }, [locked]);
  useEffect(() => {
    if (syncedVehicleId.current === vehicle?.id) return;
    syncedVehicleId.current = vehicle?.id;
    setRegistration(vehicle?.registrationNumber ?? '');
    setMakeModel(vehicle?.makeModel ?? '');
    if (vehicle) setCategory(vehicle.category);
    setVariant(vehicle?.variant??undefined);
    setReplacement(false);
  }, [vehicle]);
  const run = async (
    key: string,
    action: () => Promise<unknown>,
    after?: Step,
  ) => {
    if (operation.current) return;
    operation.current = true;
    setBusy(key);
    setError(null);
    try {
      await action();
      await onRefresh();
      if (after) setStep(after);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The request failed. Please retry.',
      );
    } finally {
      operation.current = false;
      setBusy(null);
    }
  };
  const selectDocument = (
    kind: 'KYC' | 'VEHICLE',
    ownerId: string,
    type: string,
  ) => {
    const pick = async (camera: boolean) => {
      if (operation.current || picking.current) return;
      picking.current = true;
      let temporaryUri: string | undefined;
      try {
        if (camera && !(await requestCameraPermission()))
          throw new Error(
            'Camera access is unavailable. Allow camera access in Android settings or choose Gallery.',
          );
        const options = {
          mediaType: 'photo' as const,
          quality: 0.9 as const,
          includeExtra: false,
          saveToPhotos: false,
        };
        const result = camera
          ? await launchCamera(options)
          : await launchImageLibrary({ ...options, selectionLimit: 1 });
        if (!result || result.didCancel) return;
        if (result.errorCode)
          throw new Error(
            result.errorCode === 'permission'
              ? 'Camera access is unavailable. Allow camera access in Android settings or choose Gallery.'
              : 'The photo could not be selected. Please retry.',
          );
        const asset = result.assets?.[0];
        if (!asset?.uri) throw new Error('Select a document photograph.');
        temporaryUri = asset.uri;
        const key = `${kind}-${type}`;
        const limits = summary.capabilities
          ? {
              maxBytes: summary.capabilities.maxDocumentBytes,
              allowedContentTypes: summary.capabilities.allowedContentTypes,
            }
          : undefined;
        const onProgress = (value: UploadProgress) =>
          setProgress(current => ({ ...current, [key]: value }));
        await run(key, async () => {
          try {
            if (kind === 'KYC')
              await api.uploadKycDocument(
                ownerId || (await api.startKyc()).id,
                type,
                asset,
                onProgress,
                limits,
              );
            else
              await api.uploadVehicleDocument(
                ownerId,
                type,
                asset,
                onProgress,
                limits,
              );
          } finally {
            setProgress(current => {
              const next = { ...current };
              delete next[key];
              return next;
            });
          }
        });
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : 'Document selection failed.',
        );
      } finally {
        picking.current = false;
        if (temporaryUri)
          await NativeModules.OnboardingFiles?.removeTemporary(
            temporaryUri,
          ).catch(() => undefined);
      }
    };
    Alert.alert(
      'Add document',
      'Use a clear photograph and follow the approved masking instructions.',
      [
        { text: 'Camera', onPress: () => void pick(true) },
        { text: 'Gallery', onPress: () => void pick(false) },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };
  const showPreview = (kind: 'KYC' | 'VEHICLE', document: OnboardingDocument) =>
    void run('preview', async () => {
      const result = await api.previewDocument(kind, document.id);
      if (!['image/png', 'image/jpeg'].includes(result.contentType))
        throw new Error(
          'This evidence format is available for authorized administrator review only.',
        );
      if (!result.url.startsWith('https://'))
        throw new Error('Secure preview is unavailable.');
      if (previewTimer.current) clearTimeout(previewTimer.current);
      setPreview(result.url);
      previewTimer.current = setTimeout(
        () => setPreview(null),
        Math.min(result.expiresInSeconds, 60) * 1000,
      );
    });
  const documents = (
    kind: 'KYC' | 'VEHICLE',
    types: readonly string[],
    records: readonly OnboardingDocument[],
    ownerId: string,
    editable: boolean,
  ) =>
    types.length ? (
      types.map(type => {
        const document = latestDocument(records, type);
        const requested=requestedType(kind==='KYC'?summary.kyc:vehicle);
        const allowChange=editable&&uploadEnabled&&!busy&&(!requested||type===requested);
        if(step==="VEHICLE" && kind==="VEHICLE" && !document && !progress["VEHICLE-"+type]){
          return <VehicleUpload key={type} type={type} index={option?vehicles.indexOf(option):-1} enabled={editable&&uploadEnabled&&!busy} upload={()=>selectDocument(kind,ownerId,type)}/>;
        }
        if(step==="KYC" && kind==="KYC" && !document && !progress["KYC-"+type]){
          return <EmptyDocument key={type} type={type} enabled={editable && uploadEnabled && !busy} upload={()=>selectDocument(kind,ownerId,type)}/>;
        }
        return (
          <DocumentCard
            key={`${kind}-${type}`}
            type={type}
            document={document}
            progress={progress[`${kind}-${type}`]}
            editable={allowChange}
            onUpload={() => selectDocument(kind, ownerId, type)}
            onPreview={() => document && showPreview(kind, document)}
            onConfirm={
              !locked && editable && uploadEnabled && !busy && document
                ? () =>
                    void run('confirmation', () =>
                      api.retryDocumentCompletion(kind, ownerId, document.id),
                    )
                : undefined
            }
          />
        );
      })
    ) : (
      <Notice title="Verification unavailable">
        The required document policy is not configured. Uploads and submission
        will be available after approved requirements are published.
      </Notice>
    );
  const identityLocked = startAtHome && !route.complete[1];
  const vehicleLocked = startAtHome && !route.complete[2] && !route.vehicleFix && !route.complete[3];
  const [alertVisible,setAlertVisible]=useState(false);
  const go = (next: Step) => {
    if (startAtHome && next === 'CHECKLIST') setSection('Home');
    setError(null);

    setStep(next);
  };
  const alerts = <VerificationAlerts visible={alertVisible} show={setAlertVisible}
    pending={step==='STATUS'&&route.reviewing&&!locked&&!summary.eligible}
    refresh={()=>refreshRef.current()} open={()=>{if(!operation.current&&!picking.current)go('STATUS')}}/>;
  if(step!=='HELP'&&(locked||step==='STATUS'||(summary.eligible&&onApprovedHome))){
    return <><VerificationStatus summary={summary} error={error} busy={!!busy}
      home={()=>{if(summary.eligible&&onApprovedHome)return onApprovedHome();setSection('Home');go('HOME')}}
      help={()=>go('HELP')} signOut={()=>void onSignOut()}
      refresh={()=>void run('refresh',async()=>{})}
      edit={(target,type)=>{go(target);const owner=target==='KYC'?summary.kyc:vehicle;
        if(type&&owner&&uploadEnabled&&target!=='CHECKLIST'&&(target==='KYC'?canUploadIdentity:canEditVehicle))selectDocument(target,owner.id,type);
      }}/>{alerts}</>
  }
  // Keep unverified sessions outside MainTabNavigator. Mounting it starts
  // tracking, dispatch and trip recovery even before a tab is pressed.
  if (step === 'CATEGORY' && !locked) {
    const toVehicle = route.complete[2] || replacement || route.vehicleFix;
    const protectedVehicle = !!vehicle && !canEditVehicle && !replacement;
    return <SafeAreaView style={[s.safe,{backgroundColor:'white'}]}>
      <VehicleType initialCategory={category} initialVariant={variant} summary={summary} busy={!!busy||protectedVehicle} toVehicle={toVehicle}
        error={protectedVehicle?'Vehicle is locked during or after review.':error}
        back={()=>go(backStep)} help={()=>go('HELP')}
        retry={()=>void run('refresh',async()=>{})}
        save={(chosenCategory,chosenVariant)=>{
          if (protectedVehicle || operation.current) return;
          void run('category',async()=>{
            const changed = chosenVariant === undefined ? chosenCategory !== summary.selectedVehicleCategory : chosenVariant !== savedOption(summary)?.id;
            if (!vehicle && !replacement && changed) await api.saveVehicleCategory(chosenCategory,chosenVariant);
            setCategory(chosenCategory);setVariant(chosenVariant);
          },toVehicle?'VEHICLE':'KYC');
        }} />
      {alerts}
    </SafeAreaView>;
  }
  if ((limited || step === 'PROFILE') && !locked) {
    const {reviewing, correction} = route;
    const title = correction ? 'Correction required' : reviewing ? 'Verification in progress' : 'Complete your KYC';
    const action = correction ? 'Review corrections' : reviewing ? 'View status' :
      (summary.profile?.detailsComplete ?? summary.profileComplete) ? 'Continue KYC' : 'Complete your KYC';
    const openKyc = () => { setSection('Home'); go(reviewing||correction||route.next==='STATUS'?'STATUS':'CHECKLIST'); };
    return (
      <SafeAreaView style={[s.safe, {backgroundColor: '#fff'}]}>
        {step === 'PROFILE' ? (
          <PersonalDetails summary={summary} profile={profile} locked={profileLocked} busy={!!busy} error={error}
            back={() => {setSection('Home');go(backStep);}} help={() => go('HELP')}
            submit={values => {
              const updated = {...profile,...values};
              void run('profile',async () => {
                await api.updateProfile(updated);
                setProfile(updated);
                await clearDraft(summary.driverId);
              },vehicle && !canEditVehicle && !replacement ? 'STATUS' : 'CATEGORY');
            }} />
        ) : step === 'CHECKLIST' ? (
          <VerificationChecklist summary={summary} error={error} back={() => go('HOME')}
            help={() => go('HELP')} advance={() => go(route.next)} editType={()=>go('CATEGORY')} />
        ) : <ScrollView key={section} contentContainerStyle={s.limitedBody}>
          {section !== 'Home' && <Text accessibilityRole="header" style={s.title}>{section}</Text>}
          {error ? <Notice title="Unable to refresh" danger>{error}</Notice> : null}
          {section === 'Home' ? (
            <LimitedDriverHome summary={summary} vehicle={vehicle ?? summary.activeVehicle}
              walletBalancePaise={walletBalancePaise} action={action} reviewing={reviewing}
              correction={correction} openKyc={openKyc} openStatus={() => go('STATUS')}
              openHelp={() => go('HELP')} openEarnings={() => setSection('Earnings')} />
          ) : section === 'Account' ? (
            <>
              <Action title="Personal profile" onPress={() => go('PROFILE')} />
              <Action title="Document review status" secondary onPress={() => go('STATUS')} />
              <Action title="Help & support" secondary onPress={() => go('HELP')} />
              <Action title="Sign out" secondary onPress={() => void onSignOut()} />
            </>
          ) : (
            <View style={s.card}>
              <Text style={s.cardTitle}>{title}</Text>
              <Text style={s.explanation}>{section} will be available after driver approval.</Text>
              <Action title={action} onPress={openKyc} />
            </View>
          )}
        </ScrollView>}
        {step !== 'PROFILE' && <View style={s.tabs}>
          {([['Home','home'],['Trips','calendar_today'],['Earnings','payments'],
            ['Wallet','account_balance_wallet'],['Account','person_outline']] as const).map(([name,icon]) => (
            <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name}
              accessibilityState={{selected: section === name}} style={s.tab}
              onPress={() => { setSection(name); go("HOME"); }}>
              <Icon name={icon} size={22} color={section === name ? '#070F28' : palette.muted} />
              <Text style={[s.tabLabel, section === name && {color: '#070F28'}]}>{name}</Text>
              <View style={{height: 3, width: 18, borderRadius: 2, backgroundColor: section === name ? '#8AD9B4' : 'transparent'}} />
            </Pressable>
          ))}
        </View>}
        {alerts}
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[s.safe,(step==="KYC"||step==="VEHICLE")&&{backgroundColor:"#fff"}]}>
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backStep === 'CHECKLIST' ? 'Back to checklist' : 'Back to onboarding home'}
          onPress={() => { setSection('Home'); go(backStep); }}
          style={s.headerButton}
        >
          <Icon name="arrow_back" size={23} color={palette.ink} />
        </Pressable>
        <Text style={[s.headerTitle,(step==="KYC"||step==="VEHICLE")&&{fontSize:17,textAlign:"left",color:"#0B142E"}]}>{TITLES[step]}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          onPress={() => go('HELP')}
          style={s.headerButton}
        >
          <Icon name="help_outline" size={21} color={palette.ink} />
        </Pressable>
      </View>
      <KeyboardAvoidingView
        style={s.grow}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          key={step} ref={identityScroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.content,(step==="KYC"||step==="VEHICLE")&&{padding:15}]}
        >
          {error ? (
            <Notice title="Request could not be completed" danger>
              {error}
            </Notice>
          ) : null}
          {step === 'KYC' && summary.kyc?.status === 'NEEDS_CORRECTION' && summary.kyc.rejectionReason ? (
            <Notice title="Identity correction" danger>{summary.kyc.rejectionReason}</Notice>
          ) : step === 'VEHICLE' && vehicle?.status === 'REJECTED' && vehicle.rejectionReason ? (
            <Notice title="Vehicle correction" danger>{vehicle.rejectionReason}</Notice>
          ) : summary.latestDecision?.reason ? (
            <Notice title={label(summary.latestDecision.action)} danger>
              {summary.latestDecision.reason}
            </Notice>
          ) : null}
          {step === 'KYC' ? (
            <>
              {(!kycEnabled || !uploadEnabled || summary.kyc?.status === 'PROVIDER_UNAVAILABLE') && (
                <Notice title="Identity verification unavailable">Uploads are securely disabled. Please try again later.</Notice>
              )}
              {summary.kyc?.status === 'REJECTED' && summary.kyc.rejectionReason && (
                <Notice title="Action required" danger>{summary.kyc.rejectionReason}</Notice>
              )}
              {summary.kyc && !kycEditable && <Badge status={summary.kyc.status} />}
              {summary.kyc && (['EXPIRED','REJECTED','PROVIDER_UNAVAILABLE'].includes(summary.kyc.status)||!!(summary.kyc.expiresAt&&Date.parse(summary.kyc.expiresAt)<=Date.now())) ? (
                <Action title="Restart identity verification" disabled={locked || !kycEnabled || !uploadEnabled || !summary.profileComplete || !!busy}
                  onPress={()=>void run('kyc-start',()=>api.startKyc())} />
              ) : (
                <IdentityDocuments summary={summary} busy={!!busy} scroll={identityScroll}
                  editable={canUploadIdentity} enabled={kycEnabled && uploadEnabled}
                  ready={!!summary.kyc && kycReady}
                  documents={documents('KYC',summary.requiredDocuments.kyc,summary.kyc?.documents??[],summary.kyc?.id??'',canUploadIdentity)}
                  submit={fields=>{
                    const id=summary.kyc?.id;
                    if(!id || !kycReady || !canUploadIdentity || picking.current) return;
                    void run('kyc-submit',async()=>{
                      if(Object.keys(fields).length){
                        const updated={...profileForm(summary),...fields};
                        await api.updateProfile(updated);
                        setProfile({...updated,drivingLicenseNumber:undefined});
                      }
                      await api.submitKyc(id);
                    },!vehicle || canEditVehicle?'VEHICLE':'STATUS');
                  }} />
              )}
              {summary.kyc?.status==='VERIFIED' && <Text style={s.success}>Identity verified</Text>}
              {!vehicleLocked && <Action title="Continue to vehicle details" secondary disabled={!summary.profileComplete || locked || !!busy} onPress={()=>go('VEHICLE')}/>}
            </>
          ) : null}
          {step === 'VEHICLE' ? (
            <>
              {vehicleDirty&&<Notice title="Unsaved vehicle changes">Save before uploading documents or submitting for review.</Notice>}
              {!uploadEnabled&&<Notice title="Secure upload unavailable">Try again later.</Notice>}
              <VehicleDetails category={category} option={option} scroll={identityScroll}
                registration={registration} model={makeModel} onReg={setRegistration} onModel={setMakeModel}
                change={()=>go('CATEGORY')} busy={!!busy} saved={!!vehicle&&!replacement}
                fieldsLocked={!!requestedType(vehicle)} editable={!locked&&(!vehicle||canEditVehicle||replacement)} dirty={vehicleDirty}
                replacement={replacement} reason={replacementReason} setReason={setReplacementReason}
                save={()=>{
                  if(!category||!validPlate(registration)||makeModel.trim().length<2||locked)return;
                  const input={category,variant:option?.id,registrationNumber:canonicalPlate(registration),makeModel:makeModel.trim()};
                  void run('vehicle',async()=>{
                    if(replacement) await api.requestReplacement({...input,reason:replacementReason.trim()});
                    else if(vehicle&&canEditVehicle)await api.updateVehicle(vehicle.id,input);
                    else if(!vehicle)await api.createVehicle(input);
                  });
                }}
                count={vehicle&&!replacement&&!vehicleDirty?vehicleTypes.filter(t=>documentsReady(vehicle.documents,[t])).length:0}
                total={vehicleTypes.length}
                documents={documents('VEHICLE',vehicleTypes,vehicle&&!replacement&&!vehicleDirty?vehicle.documents:[],vehicle?.id??'',canEditVehicle&&!vehicleDirty&&!replacement)}
                canSubmit={vehicleReady&&canEditVehicle&&uploadEnabled}
                submit={()=>vehicle&&vehicleReady&&canEditVehicle&&!picking.current&&void run('vehicle-submit',()=>api.submitVehicle(vehicle.id),'STATUS')}
              />
              {vehicle?.active&&!replacement&&!locked&&<Action title="Change vehicle — reverification required" secondary onPress={()=>{setReplacement(true);setRegistration('');setMakeModel('');setVariant(undefined);setCategory(null)}}/>}
              {vehicle&&<Action title="Review saved information" secondary onPress={()=>go('REVIEW')}/>}
            </>
          ) : null}
          {step === 'REVIEW' ? (
            <>
              <Text style={s.title}>Review your saved details</Text>
              <Text style={s.body}>
                This summary shows information saved in your MultipleRide
                account.
              </Text>
              <View style={s.card}>
                <Text style={s.cardTitle}>Personal information</Text>
                <Text style={s.body}>
                  {summary.profile?.name ?? summary.profileName}
                </Text>
                <Text style={s.body}>{summary.profile?.email}</Text>
                <Text style={s.body}>
                  {summary.profile?.residentialAddress}
                </Text>
                <Text style={s.body}>
                  {summary.profile?.city} {summary.profile?.state}{' '}
                  {summary.profile?.pinCode}
                </Text>
                <Text style={s.body}>
                  DOB: {summary.profile?.dateOfBirth ?? 'Not saved'}
                </Text>
                <Action
                  title="View / edit personal information"
                  secondary
                  onPress={() => go('PROFILE')}
                />
              </View>
              <View style={s.card}>
                <Text style={s.cardTitle}>Vehicle</Text>
                <Text style={s.body}>
                  {vehicle
                    ? `${vehicles.find(item=>item.id===vehicle.variant)?.title??CATEGORY_LABELS[vehicle.category]} · ${
                        vehicle.makeModel
                      } · ${vehicle.registrationNumber}`
                    : 'Vehicle information not saved'}
                </Text>
                <Action
                  title="View / edit vehicle"
                  secondary
                  onPress={() => go('VEHICLE')}
                />
              </View>
              <Text style={s.section}>REMAINING REQUIREMENTS</Text>
              <Text style={s.body}>
                {summary.profile?.detailsComplete
                  ? '✓ Personal details saved'
                  : '• Complete personal information'}
              </Text>
              <Text style={s.body}>
                {summary.kyc?.status === 'VERIFIED'
                  ? '✓ Identity verified'
                  : kycReady
                  ? '• Identity evidence ready for review'
                  : '• Identity evidence or scanning incomplete'}
              </Text>
              <Text style={s.body}>
                {vehicle?.status === 'VERIFIED'
                  ? '✓ Vehicle verified'
                  : vehicleReady
                  ? '• Vehicle evidence ready for review'
                  : '• Vehicle evidence or scanning incomplete'}
              </Text>
              {summary.profile?.ageEligible === null ? (
                <Text style={s.body}>
                  • Approved age policy awaiting configuration
                </Text>
              ) : summary.profile?.ageEligible === false ? (
                <Text style={s.error}>
                  Age does not meet the configured eligibility policy.
                </Text>
              ) : null}
              <Action
                title="Review identity documents"
                secondary
                onPress={() => go('KYC')}
              />
              <Action
                title="Submit ready evidence for review"
                disabled={
                  !!busy ||
                  locked ||
                  (!kycEditable && !canEditVehicle) ||
                  (kycEditable && !kycReady) ||
                  (canEditVehicle && !vehicleReady) ||
                  !kycEnabled
                }
                busy={busy === 'review'}
                onPress={() =>
                  void run(
                    'review',
                    async () => {
                      if (kycEditable && summary.kyc)
                        await api.submitKyc(summary.kyc.id);
                      if (canEditVehicle && vehicle)
                        await api.submitVehicle(vehicle.id);
                    },
                    'STATUS',
                  )
                }
              />
            </>
          ) : null}
          {step === 'HOME' ? (
            <>
              <Text style={s.step}>DRIVER ACCOUNT</Text>
              <Text style={s.title}>
                Welcome, {summary.profileName ?? 'driver'}.
              </Text>
              <Notice
                title={
                  summary.approvalStatus === 'SUSPENDED'
                    ? 'Account suspended'
                    : summary.approvalStatus === 'REJECTED'
                    ? 'Application rejected'
                    : 'Verification in progress'
                }
                danger={locked}
              >
                {locked
                  ? 'New submissions are disabled. Contact support or wait for an administrator to request a correction.'
                  : 'Your account is saved. Trips and going online become available after MultipleRide confirms eligibility.'}
              </Notice>
              <View style={s.card}>
                <Text style={s.cardTitle}>Account status</Text>
                <Badge status={summary.approvalStatus} />
                <Action
                  title="GO ONLINE — APPROVAL REQUIRED"
                  disabled
                  onPress={() => {}}
                />
              </View>
              <Action
                title="Personal profile"
                secondary
                onPress={() => go('PROFILE')}
              />
              <Action
                title="Continue onboarding"
                secondary
                disabled={locked}
                onPress={() => go(initialStep(summary))}
              />
              <Action
                title="Document review status"
                secondary
                onPress={() => go('STATUS')}
              />
              <Action
                title="Help / support"
                secondary
                onPress={() => go('HELP')}
              />
              <Action
                title="Sign out"
                secondary
                onPress={() => void onSignOut()}
              />
            </>
          ) : null}
          {step === 'HELP' ? <SupportContactPanel showAccountDeletion /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
      {step !== "KYC" && step !== "VEHICLE" && <View style={s.tabs}>
        {(
          [
            ['HOME', 'home', 'Home'],
            ['STATUS', 'fact_check', 'Status'],
            ['PROFILE', 'person', 'Profile'],
            ['HELP', 'help_outline', 'Help'],
          ] as const
        ).map(([target, icon, title]) => (
          <Pressable
            key={target}
            accessibilityRole="tab"
            accessibilityState={{ selected: step === target }}
            accessibilityLabel={title}
            onPress={() => { setSection('Home'); go(target); }}
            style={s.tab}
          >
            <Icon
              name={icon}
              size={22}
              color={step === target ? '#111111' : palette.muted}
            />
            <Text style={s.tabLabel}>{title}</Text>
          </Pressable>
        ))}
      </View>}
      <Modal visible={!!preview}
        onRequestClose={() => setPreview(null)}
        animationType="slide"
      >
        <SafeAreaView style={[s.safe,(step==="KYC"||step==="VEHICLE")&&{backgroundColor:"#fff"}]}>
          <Action
            title="Close private preview"
            onPress={() => setPreview(null)}
          />
          {preview ? (
            <Image
              accessibilityLabel="Your uploaded evidence"
              source={{ uri: preview, cache: 'reload' }}
              resizeMode="contain"
              style={s.grow}
              onError={() => {
                setPreview(null);
                setError('Private preview could not be loaded. Please retry.');
              }}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
      {alerts}
    </SafeAreaView>
  );
};
const s = StyleSheet.create({
  limitedBody: { paddingHorizontal: 16, paddingVertical: 12, gap: 15 },
  explanation: { color: palette.ink, fontSize: 15, lineHeight: 22 },
  safe: { flex: 1, backgroundColor: '#FAFBFD' },
  grow: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
    minHeight: 56,
  },
  headerButton: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    color: palette.ink,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  content: { padding: 20, paddingBottom: 30, flexGrow: 1 },
  step: { fontSize: 11, letterSpacing: 1, color: palette.ink, marginBottom: 8 },
  title: {
    fontSize: 23,
    fontWeight: '700',
    color: palette.ink,
    marginBottom: 12,
  },
  body: { color: palette.ink, fontSize: 13, lineHeight: 21, marginBottom: 15 },
  caption: {
    color: palette.muted,
    fontSize: 11,
    lineHeight: 17,
    marginBottom: 15,
  },
  section: {
    fontSize: 11,
    color: palette.ink,
    letterSpacing: 0.7,
    marginTop: 22,
    marginBottom: 14,
  },
  category: {
    backgroundColor: '#FFFFFF',
    borderColor: palette.line,
    borderWidth: 1,
    padding: 15,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginBottom: 13,
    minHeight: 75,
  },
  selected: { borderColor: palette.ink, borderWidth: 2 },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryText: {
    color: palette.ink,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  spacer: { flex: 1, minHeight: 30 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 15 },
  option: {
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 6,
    padding: 10,
  },
  optionText: { color: palette.ink, fontSize: 11 },
  error: { color: palette.red, fontSize: 12, marginVertical: 10 },
  success: {
    color: palette.green,
    fontSize: 14,
    fontWeight: '700',
    marginVertical: 13,
  },
  link: {
    color: palette.ink,
    textDecorationLine: 'underline',
    marginBottom: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 13,
    padding: 16,
    marginBottom: 16,
  },
  cardTitle: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: palette.line,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 58,
    gap: 4,
  },
  tabLabel: { color: palette.muted, fontSize: 10 },
});
