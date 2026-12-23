import React from 'react';
import {vehicles,savedOption} from '../src/services/onboarding/vehicleOptions';
import TestRenderer from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { DriverOnboardingScreen } from '../src/screens/onboarding/DriverOnboardingFlow';
import {
  DriverOnboardingService,
  type DriverOnboardingSummary,
  type OnboardingDocument,
} from '../src/services/onboarding/DriverOnboardingService';
import {
  documentState,
  documentsReady,
  latestDocument,
} from '../src/services/onboarding/onboardingPresentation';

const base: DriverOnboardingSummary = {
  driverId: 'driver',
  approvalStatus: 'PENDING',
  profileComplete: true,
  profileName: 'Test Driver',
  selectedVehicleCategory: 'MINI_TRUCK',
  availableVehicleCategories: ['TWO_WHEELER', 'MINI_TRUCK'],
  eligible: false,
  eligibilityReasons: ['DRIVER_NOT_APPROVED'],
  next: 'KYC',
  profile: {
    name: 'Test Driver',
    phone: '+919999999999',
    dateOfBirth: '1990-01-01',
    email: 'a@example.test',
    gender: null,
    residentialAddress: '123 Test Road',
    city: 'Test City',
    state: 'Test State',
    pinCode: '342001',
    detailsComplete: true,
    age: 36,
    ageEligible: null,
    minimumAge: null,
    licenceLast4: null,
    licenceExpiresOn: null,
    licenceVehicleClasses: [],
  },
  capabilities: {
    manualKycEnabled: true,
    documentUploadsEnabled: true,
    maxDocumentBytes: 1000000,
    allowedContentTypes: ['image/jpeg'],
    licenceNumberEnabled: false,
  },
  kyc: {
    id: 'kyc',
    provider: 'MANUAL_ADMIN_VERIFICATION',
    status: 'PENDING',
    documents: [],
  },
  vehicles: [],
  activeVehicle: null,
  requiredDocuments: { kyc: ['TEST_PORTRAIT'], vehicle: ['TEST_RC'] },
  latestDecision: null,
};
const content = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root
    .findAllByType(Text)
    .map(n => n.props.children)
    .flat(Infinity)
    .filter(v => typeof v === 'string')
    .join(' ');
const button = (renderer: TestRenderer.ReactTestRenderer, title: string) =>
  renderer.root.findAll(
    n =>
      n.props.accessibilityLabel === title &&
      typeof n.props.onPress === 'function',
  )[0]!;
describe('Professional onboarding navigation and security states', () => {
  let rendered: TestRenderer.ReactTestRenderer;
  const refresh = jest.fn(async () => undefined);
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(async () => {
    if (rendered) await TestRenderer.act(() => rendered.unmount());
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  const render = async (overrides: Partial<DriverOnboardingSummary> = {}, startAtHome = false) => {
    await TestRenderer.act(() => {
      rendered = TestRenderer.create(
        <DriverOnboardingScreen
          startAtHome={startAtHome}
          summary={{ ...base, ...overrides }}
          onRefresh={refresh}
          onSignOut={async () => {}}
        />,
      );
    });
  };
  it('opens limited Home, then profile on demand and returns to Home', async () => {
    await render({ profile: undefined, profileComplete: false, next: 'PROFILE' }, true);
    expect(content(rendered)).toContain('Complete your KYC');
    expect(content(rendered)).not.toContain('Full name');
    await TestRenderer.act(() => button(rendered, 'Complete your KYC').props.onPress());
    expect(content(rendered)).toContain('Verification checklist');
    await TestRenderer.act(() => button(rendered, 'Continue to step 2').props.onPress());
    expect(content(rendered)).toContain('Full name');
    expect(content(rendered)).toContain('Step 2 of 4');
    await TestRenderer.act(() => button(rendered, 'Back to checklist').props.onPress());
    await TestRenderer.act(() => button(rendered, 'Back to Home').props.onPress());
    expect(content(rendered)).toContain("You're offline");
    for (const section of ['Trips', 'Earnings', 'Wallet']) {
      await TestRenderer.act(() => button(rendered, section).props.onPress());
      expect(content(rendered)).toContain('will be available after driver approval');
    }
    await TestRenderer.act(() => button(rendered, 'Account').props.onPress());
    expect(content(rendered)).toContain('Sign out');
  });
  it('keeps a new driver offline and routes the locked action to the profile', async () => {
    await render({ profile: undefined, profileComplete: false, kyc: null, next: 'PROFILE' }, true);
    expect(content(rendered)).toContain('1 of 4 steps complete');
    expect(content(rendered)).toContain('No vehicle added');
    expect(button(rendered, 'Recharge')).toBeUndefined();
    await TestRenderer.act(() => button(rendered, 'Go online').props.onPress());
    await TestRenderer.act(() => button(rendered, 'Continue to step 2').props.onPress());
    expect(content(rendered)).toContain('Full name');
  });
  it('does not treat completed submissions as approval', async () => {
    await render({
      next: 'FINAL_REVIEW', approvalStatus: 'UNDER_REVIEW',
      kyc: { id: 'kyc', provider: 'MANUAL_ADMIN_VERIFICATION', status: 'VERIFIED', documents: [] },
      vehicles: [{id:'v',category:'MINI_TRUCK',registrationNumber:'TEST',makeModel:'Test truck',
        status:'SUBMITTED',active:false,documents:[]}],
    }, true);
    expect(content(rendered)).toContain('4 of 4 steps complete');
    expect(content(rendered)).toContain('Test truck');
    expect(content(rendered)).toContain("You're offline");
    expect(button(rendered, 'View status')).toBeDefined();
  });
  it('resumes the missing vehicle even during identity review', async () => {
    await render({ next:'KYC_REVIEW',approvalStatus:'UNDER_REVIEW',kyc:{...base.kyc!,status:'IN_REVIEW'} },true);
    await TestRenderer.act(() => button(rendered,'Continue KYC').props.onPress());
    expect(content(rendered)).toContain('3 of 4 steps complete');
    await TestRenderer.act(() => button(rendered,'Continue to step 4').props.onPress());
    expect(content(rendered)).toContain('Step 4 of 4');
  });
  it('resumes the saved category step before identity', async () => {
    await render({availableVehicleCategories:['MINI_TRUCK'],selectedVehicleCategory:null},true);
    await TestRenderer.act(() => button(rendered,'Continue KYC').props.onPress());
    expect(content(rendered)).toContain('1 of 4 steps complete');
    await TestRenderer.act(() => button(rendered,'Continue to step 2').props.onPress());
    expect(content(rendered)).toContain('Vehicle type');
    const save=jest.spyOn(DriverOnboardingService.getInstance(),'saveVehicleCategory').mockResolvedValue({});
    await TestRenderer.act(()=>button(rendered,'Mini Truck / Tata Ace').props.onPress());
    expect(save).not.toHaveBeenCalled();
    await TestRenderer.act(async()=>button(rendered,'Save and continue').props.onPress());
    expect(save).toHaveBeenCalledWith('MINI_TRUCK',undefined);
    expect(content(rendered)).toContain('Identity documents');
  });
  it('shows a correction and opens the correct document group', async () => {
    await render({selectedVehicleCategory:'MINI_TRUCK',kyc:{...base.kyc!,status:'NEEDS_CORRECTION',rejectionReason:'Unreadable licence'}},true);
    await TestRenderer.act(() => button(rendered,'Review corrections').props.onPress());
    expect(content(rendered)).toContain('Unreadable licence');
    await TestRenderer.act(() => button(rendered,'Review corrections').props.onPress());
    expect(content(rendered)).toContain('Step 3 of 4');
  });
  it('resumes rejected vehicle details and displays the admin reason',async()=>{
    await render({kyc:{...base.kyc!,status:'VERIFIED'},vehicles:[{id:'v',category:'MINI_TRUCK',registrationNumber:'TEST',makeModel:'Test truck',status:'REJECTED',active:false,documents:[],rejectionReason:'RC is blurred'}]},true);
    await TestRenderer.act(()=>button(rendered,'Review corrections').props.onPress());
    expect(content(rendered)).toContain('RC is blurred');
    await TestRenderer.act(()=>button(rendered,'Review corrections').props.onPress());
    expect(content(rendered)).toContain('Step 4 of 4');
    expect(content(rendered)).toContain('RC is blurred');
  });
  it('keeps downstream forms locked via status before profile completion',async()=>{
    await render({profile:undefined,profileComplete:false,next:'PROFILE'},true);
    await TestRenderer.act(()=>button(rendered,'Verification updates').props.onPress());
    expect(button(rendered,'View identity / resolve corrections')).toBeUndefined();
    expect(button(rendered,'View vehicle / resolve corrections')).toBeUndefined();
    await TestRenderer.act(()=>button(rendered,'Continue verification').props.onPress());
    expect(content(rendered)).not.toContain('Upload documents');
  });
  it('shows actual upload controls but never permits incomplete KYC submission', async () => {
    await render();
    expect(content(rendered)).toContain('Not uploaded');
    expect(button(rendered, 'Save and submit for review').props.disabled).toBe(
      true,
    );
    expect(button(rendered, 'Upload Test Portrait')).toBeDefined();
  });
  it('keeps DL input gated and hides the reference when encryption is off', async()=>{
    await render();
    expect(content(rendered)).not.toContain('Where to find your DL number');
  });
  it('shows one inline guide after the upload rows when enabled', async()=>{
    await render({capabilities:{...base.capabilities!,licenceNumberEnabled:true}});
    const screen=content(rendered);
    expect(screen).toContain('Where is my DL number?');
    expect(screen.indexOf('Where to find your DL number')).toBeGreaterThan(screen.indexOf('Upload documents'));
    expect(button(rendered,'Save and submit for review').props.disabled).toBe(true);
  });
  it('uses backend pending scan state and keeps submission disabled', async () => {
    await render({
      kyc: {
        ...base.kyc!,
        documents: [
          {
            id: 'doc',
            documentType: 'TEST_PORTRAIT',
            version: 1,
            status: 'QUARANTINED',
            scannedAt: null,
            createdAt: '2026-01-01',
          },
        ],
      },
    });
    expect(content(rendered)).toContain('Malware scan pending');
    expect(button(rendered, 'Save and submit for review').props.disabled).toBe(
      true,
    );
  });
  it('offers camera/gallery selection and handles cancellation without creating an upload', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const upload = jest.spyOn(
      DriverOnboardingService.getInstance(),
      'uploadKycDocument',
    );
    (launchCamera as jest.Mock).mockResolvedValue({ didCancel: true });
    (launchImageLibrary as jest.Mock).mockResolvedValue({ didCancel: true });
    await render();
    await TestRenderer.act(() =>
      button(rendered, 'Upload Test Portrait').props.onPress(),
    );
    const options = alert.mock.calls[0][2]!;
    expect(options.map(o => o.text)).toEqual(['Camera', 'Gallery', 'Cancel']);
    await TestRenderer.act(async () => {
      options[0].onPress?.();
    });
    expect(launchCamera).toHaveBeenCalledWith(
      expect.objectContaining({ saveToPhotos: false, includeExtra: false }),
    );
    expect(upload).not.toHaveBeenCalled();
  });
  it('allows a restricted dashboard with dispatch unavailable', async () => {
    await render();
    await TestRenderer.act(() => button(rendered, 'Back to onboarding home').props.onPress());
    expect(
      button(rendered, 'GO ONLINE — APPROVAL REQUIRED').props.disabled,
    ).toBe(true);
    expect(content(rendered)).not.toContain('Accept booking');
    await TestRenderer.act(() => button(rendered, 'Status').props.onPress());
    expect(content(rendered)).toContain('Verification status');
  });
  it.each(vehicles)('persists $id only on confirmation',async item=>{
    const summary={...base,availableVehicleVariants:vehicles.map(v=>v.id),availableVehicleCategories:vehicles.map(v=>v.category),selectedVehicleCategory:null};
    await render(summary,true);
    await TestRenderer.act(()=>button(rendered,'Continue KYC').props.onPress());
    await TestRenderer.act(()=>button(rendered,'Continue to step 2').props.onPress());
    expect(button(rendered,'Save and continue').props.disabled).toBe(true);
    const save=jest.spyOn(DriverOnboardingService.getInstance(),'saveVehicleCategory').mockResolvedValue({});
    const group=item.id.startsWith('PASSENGER')?'Passenger rides':'Goods loading';
    await TestRenderer.act(()=>button(rendered,group+', '+item.title+', '+item.detail).props.onPress());
    expect(save).not.toHaveBeenCalled();
    await TestRenderer.act(async()=>button(rendered,'Save and continue').props.onPress());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(item.category,item.id);
    expect(savedOption({...summary,selectedVehicleCategory:item.category,selectedVehicleVariant:item.id})).toEqual(item);
    expect(content(rendered)).toContain('Identity documents');
  });
  it('shows the ninth JCB card as help without selecting an onboarding vehicle', async () => {
    await render({
      availableVehicleVariants: vehicles.map(v => v.id),
      availableVehicleCategories: vehicles.map(v => v.category),
      selectedVehicleCategory: null,
      quoteOnlyVehicleCodes: ['JCB'],
    }, true);
    await TestRenderer.act(() => button(rendered, 'Continue KYC').props.onPress());
    await TestRenderer.act(() => button(rendered, 'Continue to step 2').props.onPress());
    expect(button(rendered, 'Save and continue').props.disabled).toBe(true);
    expect(rendered.root.findAllByProps({ accessibilityRole: 'radio' }).filter(
      node => typeof node.props.onPress === 'function',
    )).toHaveLength(8);
    const save = jest.spyOn(DriverOnboardingService.getInstance(), 'saveVehicleCategory').mockResolvedValue({});
    await TestRenderer.act(() => button(rendered, 'JCB, Get Quote').props.onPress());
    expect(save).not.toHaveBeenCalled();
    expect(content(rendered)).toContain('HELP');
  });
  it('keeps the category incomplete if the catalog is empty',async()=>{
    await render({availableVehicleCategories:['MINI_TRUCK'],availableVehicleVariants:[],selectedVehicleCategory:null},true);
    await TestRenderer.act(()=>button(rendered,'Continue KYC').props.onPress());
    await TestRenderer.act(()=>button(rendered,'Continue to step 2').props.onPress());
    expect(button(rendered,'Save and continue').props.disabled).toBe(true);
    expect(button(rendered,'Refresh vehicle types')).toBeDefined();
  });
  const clean: OnboardingDocument = {
    id: 'proof', documentType: 'TEST_RC', version: 1, status: 'QUARANTINED',
    scannedAt: '2026-12-01', createdAt: '2026-12-01',
  };
  const vehicle = {
    id: 'vehicle', category: 'MINI_TRUCK', registrationNumber: 'RJ19QA1234',
    makeModel: 'Synthetic Truck', status: 'DRAFT', active: false, documents: [clean],
  } as const;
  it('saves licence data before review and blocks double submission',async()=>{
    const service=DriverOnboardingService.getInstance();
    const patch=jest.spyOn(service,'updateProfile').mockResolvedValue({});
    const send=jest.spyOn(service,'submitKyc').mockResolvedValue({});
    await render({capabilities:{...base.capabilities!,licenceNumberEnabled:true},kyc:{...base.kyc!,documents:[{...clean,documentType:'TEST_PORTRAIT'}]}});
    const input=(name:string)=>rendered.root.findAll(n=>n.props.accessibilityLabel===name && typeof n.props.onChangeText==='function')[0]!;
    await TestRenderer.act(()=>{
      input('Driving licence number').props.onChangeText('RJ1920201234567');
      input('Expiry date').props.onChangeText('12062040');
    });
    expect(input('Driving licence number').props.secureTextEntry).toBe(true);
    const submit=button(rendered,'Save and submit for review');
    await TestRenderer.act(async()=>{submit.props.onPress();submit.props.onPress()});
    expect(patch).toHaveBeenCalledWith(expect.objectContaining({drivingLicenseNumber:'RJ1920201234567',licenceExpiresOn:'2040-06-12'}));
    expect(send).toHaveBeenCalledTimes(1);
    expect(patch.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]!);
  });
  it('keeps the form open if saving licence details fails',async()=>{
    const service=DriverOnboardingService.getInstance();
    jest.spyOn(service,'updateProfile').mockRejectedValue(new Error('Save failed'));
    const send=jest.spyOn(service,'submitKyc').mockResolvedValue({});
    await render({capabilities:{...base.capabilities!,licenceNumberEnabled:true},kyc:{...base.kyc!,documents:[{...clean,documentType:'TEST_PORTRAIT'}]}});
    await TestRenderer.act(async()=>button(rendered,'Save and submit for review').props.onPress());
    expect(send).not.toHaveBeenCalled();
    expect(content(rendered)).toContain('Save failed');
  });
  it('goes directly to step four when identity is submitted without a vehicle', async () => {
    jest.spyOn(DriverOnboardingService.getInstance(), 'submitKyc').mockResolvedValue({});
    await render({ kyc: { ...base.kyc!, documents: [{ ...clean, documentType: 'TEST_PORTRAIT' }] } });
    await TestRenderer.act(async () => button(rendered, 'Save and submit for review').props.onPress());
    expect(content(rendered)).toContain('Step 4 of 4');
  });
  it('keeps a formatted plate clean and shows the selected vehicle proof policy',async()=>{
    await render({next:'VEHICLE',kyc:{...base.kyc!,status:'IN_REVIEW'},vehicles:[vehicle],requiredDocuments:{kyc:[],vehicle:['DEFAULT'],vehicleByCategory:{MINI_TRUCK:['TEST_RC']}}});
    const field=rendered.root.findAll(n=>n.props.accessibilityLabel==='Registration number'&&!!n.props.onChangeText)[0]!;
    await TestRenderer.act(()=>field.props.onChangeText('rj19 qa-1234'));
    expect(button(rendered,'Submit for review').props.disabled).toBe(false);
    expect(content(rendered)).not.toContain('Unsaved vehicle changes');
    expect(content(rendered)).toContain('Where to find your RC number');
  });
  it('requires a fresh upload if the selected variant changes within one category',async()=>{
    await render({next:'VEHICLE',kyc:{...base.kyc!,status:'IN_REVIEW'},vehicles:[{...vehicle,category:'PICKUP_TRUCK',variant:'GOODS_PICKUP_1250'}],
    selectedVehicleCategory:'PICKUP_TRUCK',selectedVehicleVariant:'GOODS_PICKUP_1250',availableVehicleCategories:['PICKUP_TRUCK'],availableVehicleVariants:['GOODS_PICKUP_1250','GOODS_PICKUP_1750']});
    expect(content(rendered)).toContain('1,250 kg');
    await TestRenderer.act(()=>rendered.root.findAll(n=>n.props.accessibilityRole==='button'&&n.props.children?.props?.children==='Change'&&!!n.props.onPress)[0]!.props.onPress());
    const alternate=rendered.root.findAll(n=>n.props.accessibilityLabel?.includes('1,750')&&!!n.props.onPress)[0]!;
    await TestRenderer.act(()=>alternate.props.onPress());
    await TestRenderer.act(async()=>button(rendered,'Save and continue').props.onPress());
    expect(content(rendered)).toContain('Unsaved vehicle changes');
    expect(button(rendered,'Submit for review').props.disabled).toBe(true);
  });
  it('blocks both review paths when the registration field differs from saved evidence', async () => {
    await render({ next: 'VEHICLE', kyc: { ...base.kyc!, status: 'IN_REVIEW' }, vehicles: [vehicle] });
    const submit = () => button(rendered, 'Submit for review').props.disabled;
    expect(submit()).toBe(false);
    const field = rendered.root.findAll(n => n.props.accessibilityLabel === 'Registration number' && !!n.props.onChangeText)[0]!;
    await TestRenderer.act(() => field.props.onChangeText('RJ19QA1235'));
    expect(submit()).toBe(true);
    expect(content(rendered)).toContain('Unsaved vehicle changes');
    await TestRenderer.act(() => button(rendered, 'Review saved information').props.onPress());
    expect(button(rendered, 'Submit ready evidence for review').props.disabled).toBe(true);
  });
  it('does not tell an applicant under review to submit more requirements', async () => {
    await render({ next: 'VEHICLE_REVIEW', kyc: { ...base.kyc!, status: 'IN_REVIEW' },
      vehicles: [{ ...vehicle, status: 'SUBMITTED' }] });
    expect(content(rendered)).toContain('No action is needed');
  });
  it('keeps final rejection separate from an editable document correction',async()=>{
    await render({approvalStatus:'REJECTED',latestDecision:{action:'DRIVER_REJECTED',reason:'Review failed',createdAt:'2026-12-19'}});
    expect(content(rendered)).toContain('Review failed');
    expect(button(rendered,'Contact support')).toBeDefined();
    expect(button(rendered,'Sign out')).toBeDefined();
    expect(button(rendered,'Review corrections')).toBeUndefined();
  });
  it('does not show internal approval notes on suspension',async()=>{
    await render({approvalStatus:'SUSPENDED',latestDecision:{action:'DRIVER_APPROVED',reason:'Internal',createdAt:'2026-12-19'}});
    expect(content(rendered)).toContain('Account suspended');
    expect(content(rendered)).not.toContain('Internal');
  });
  it('shows rejection reason without a locally fabricated approval', async () => {
    await render({
      kyc: {
        ...base.kyc!,
        status: 'NEEDS_CORRECTION',
        rejectionReason: 'Synthetic unreadable evidence',
        documents: [],
      },
    });
    expect(content(rendered)).toContain('Synthetic unreadable evidence');
    expect(content(rendered)).not.toContain('Identity verified');
  });
});
describe('Document lifecycle presentation', () => {
  const doc: OnboardingDocument = {
    id: 'doc',
    documentType: 'TEST',
    version: 1,
    status: 'QUARANTINED',
    createdAt: '2026-01-01',
    scannedAt: null,
  };
  it('requires a real clean scan and keeps clean separate from human verification', () => {
    expect(documentState(doc)).toBe('SCANNING');
    expect(documentsReady([doc], ['TEST'])).toBe(false);
    expect(documentState({ ...doc, scannedAt: '2026-01-01' })).toBe(
      'PENDING_REVIEW',
    );
    expect(
      documentsReady([{ ...doc, scannedAt: '2026-01-01' }], ['TEST']),
    ).toBe(true);
    expect(documentsReady([], [])).toBe(false);
  });
  it('uses the newest document version even if older evidence was verified', () => {
    const docs = [
      { ...doc, status: 'VERIFIED' as const },
      { ...doc, id: 'new', version: 2, status: 'REJECTED' as const },
    ];
    expect(latestDocument(docs, 'TEST')?.id).toBe('new');
    expect(documentsReady(docs, ['TEST'])).toBe(false);
  });
});

describe('Identity licence form',()=>{
  const {licenceErrors}=require('../src/screens/onboarding/IdentityDocuments');
  it('accepts empty optional values, a future leap day and a spaced DL',()=>{
    expect(licenceErrors('','')).toBe('');
    expect(licenceErrors('RJ19 2020 1234567','29/02/2040')).toBe('');
  });
  it('blocks invalid, partial, impossible and expired entries',()=>{
    expect(licenceErrors('----  ','')).toMatch(/DL number/);
    for(const expiry of ['21/','31/04/2035','29/02/2033','01/01/2000']){
      expect(licenceErrors('',expiry)).toMatch(/expiry/);
    }
  });
});