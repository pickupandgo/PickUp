import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { launchCamera } from 'react-native-image-picker';
import { KeyboardAvoidingView, Modal, NativeModules, PermissionsAndroid, ScrollView, Platform, PanResponder, type GestureResponderEvent, type PanResponderGestureState } from 'react-native';
import { PrimaryButton } from '../src/components/atoms/PrimaryButton';
import { SecondaryButton } from '../src/components/atoms/SecondaryButton';
import { OTPInput } from '../src/components/atoms/OTPInput';
import { CollectPaymentBanner } from '../src/components/molecules/CollectPaymentBanner';
import { CollectPaymentScreen } from '../src/screens/trip/CollectPaymentScreen';
import * as payments from '../src/services/payments';
import type { UsePaymentGateResult } from '../src/hooks/usePaymentGate';
import { EngineApiError } from '../src/services/engine/engineClient';
import {
  parsePaymentGate,
  parseTrip,
} from '../src/services/payments/collectionsDto';
import { TripController } from '../src/services/trip/TripController';
import { otpVerificationLabels, tripCompletedLabels } from '../src/data/mockData';
import { TripCompletedScreen } from '../src/screens/trip/TripCompletedScreen';
import type { ActiveTrip, TripStop } from '../src/types/trip';
import { ArrivedAtPickupScreen } from '../src/screens/trip/ArrivedAtPickupScreen';
import { ActiveTripScreen } from '../src/screens/trip/ActiveTripScreen';
import { PickupOTPScreen } from '../src/screens/trip/PickupOTPScreen';
import { DropOTPScreen } from '../src/screens/trip/DropOTPScreen';
import { DeliveryProofPreviewScreen } from '../src/screens/trip/DeliveryProofPreviewScreen';
import { DeliveryProofCameraScreen } from '../src/screens/trip/DeliveryProofCameraScreen';
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn() }));
jest.mock('../src/hooks/useTripEarning', () => ({ useTripEarning: () => ({ earning: null, loading: false, error: null, reload: jest.fn() }) }));
jest.mock('../src/hooks/useTripHistory', () => ({ useTripHistory: () => ({ items: [], financeLoading: false }) }));
import { uploadDeliveryProof } from '../src/services/trip/DeliveryProofService';
jest.mock('../src/services/trip/DeliveryProofService', () => ({ uploadDeliveryProof: jest.fn(async () => 'proof:33333333-3333-4333-8333-333333333331') }));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ currentUser: { uid: 'driver-1' } }),
  getIdToken: jest.fn(async () => 'token'),
}));
jest.mock('../src/config/env', () => ({
  env: {
    API_BASE_URL: 'https://engine.example.in',
    PAYMENTS_API_BASE_URL: 'https://payments.example.in',
    IS_MOCK_MODE: false,
    REQUEST_TIMEOUT_MS: 5000,
  },
}));

/** What the engine and the payment backend answered, as the screens' hooks return it. */
const mockState: {
  trip: ActiveTrip | null;
  gate: UsePaymentGateResult | null;
  focused: boolean;
} = {
  trip: null,
  gate: null,
  focused: true,
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockState.focused,
  useFocusEffect: (callback: () => void | (() => void)) =>
    require('react').useEffect(callback, [callback]),
  usePreventRemove: () => undefined,
}));
jest.mock('../src/hooks/useActiveTrip', () => ({
  useLiveTrip: () => mockState.trip,
  useActiveTrip: () => mockState.trip,
  useTripResource: () => ({ trip: mockState.trip, sessionUid: 'driver-1', status: 'ready', error: null }),
}));
jest.mock('../src/hooks/usePaymentGate', () => ({
  usePaymentGate: () => mockState.gate,
}));
jest.mock('../src/hooks/useCollectableTrips', () => ({ useCollectableTrips: () => [] }));
jest.mock('../src/hooks/useTripRoute', () => ({
  useTripRoute: () => ({ route: null, error: null, isLoading: false, retry: jest.fn() }),
}));
jest.mock('../src/components/notifications/ChatUnreadBadge', () => ({ ChatUnreadBadge: () => null }));
jest.mock('../src/location', () => ({
  useDriverLocation: () => ({ currentLocation: null }),
}));
// AsyncStorage (the language setting) ships ESM only; the screens render in English keys.
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const STOP_ID = '33333333-3333-4333-8333-333333333331';
const BACKEND_TRIP_ID = '6f1c1a3e-2a4b-4c5d-8e9f-0a1b2c3d4e5f';
const VERIFY = otpVerificationLabels.verifyLabel;

const pickup: TripStop = {
  id: `${TRIP_ID}-pickup`,
  type: 'pickup',
  label: 'Pickup',
  address: 'Sardarpura',
  latitude: 26.29,
  longitude: 73.02,
  status: 'current',
};

function drop(overrides: Partial<TripStop> = {}): TripStop {
  return {
    id: STOP_ID,
    type: 'drop',
    label: 'Drop-off 1',
    address: 'Ratanada',
    latitude: 26.3,
    longitude: 73.03,
    status: 'current',
    sequence: 1,
    engineStatus: 'ARRIVED',
    otpVerified: false,
    ...overrides,
  };
}

function trip(
  engineStatus: string,
  stops: TripStop[],
  current = 0,
): ActiveTrip {
  return {
    id: TRIP_ID,
    status: 'in_transit',
    engineStatus,
    stops,
    currentStopIndex: current,
    estimatedEarning: 500,
    currency: '₹',
    totalDistanceKm: 4,
    loadType: 'other',
    goodsType: 'other',
    vehicleId: 'unknown',
    vehicleRegistration: 'unknown',
    paymentTripId: BACKEND_TRIP_ID,
  };
}

function gate(raw: Record<string, unknown> | null): UsePaymentGateResult {
  if (!raw) {
    return {
      view: { kind: 'loading' },
      gate: null,
      error: null,
      paidWith: null,
      refresh: jest.fn(),
    };
  }
  const paymentGate = parsePaymentGate({
    stage: 'PICKUP',
    stopSequence: null,
    paymentState: 'PAYMENT_REQUIRED',
    amountPaise: 50_000,
    cashFeePaise: 5_000,
    handoverAllowed: false,
    collectionId: null,
    lastFailure: null,
    ...raw,
  });
  const backendTrip = parseTrip({
    tripId: BACKEND_TRIP_ID,
    bookingId: '0f8fad5b-d9cb-469f-a165-70867728950e',
    externalRef: 'ENG-1001',
    status: 'DRIVER_ARRIVED',
    assignedAt: '2026-10-02T08:00:00.000Z',
    completedAt: null,
    payment: {
      method: 'PAY_AT_PICKUP',
      status: 'UNPAID',
      farePaise: 50_000,
      platformFeePaise: 5_000,
      driverSharePaise: 45_000,
      collectionStage: 'PICKUP',
      collectionOpen: true,
      paymentGate: { ...paymentGate },
      stops: [],
    },
  });
  return {
    view: {
      kind: 'ready',
      engineTripId: TRIP_ID,
      trip: backendTrip,
      gate: paymentGate,
    },
    gate: paymentGate,
    error: null,
    paidWith: null,
    refresh: jest.fn(),
  };
}

const navigation = () =>
  ({ navigate: jest.fn(), goBack: jest.fn(), popToTop: jest.fn(), popTo: jest.fn(), replace: jest.fn(), isFocused: () => true } as any);

async function render(element: React.ReactElement) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(element);
  });
  return renderer;
}

const buttons = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  [
    ...renderer.root.findAllByType(PrimaryButton),
    ...renderer.root.findAllByType(SecondaryButton),
  ].map(
    b => b.props as { label: string; disabled?: boolean; onPress: () => void },
  );

const button = (renderer: ReactTestRenderer.ReactTestRenderer, label: string) =>
  buttons(renderer).find(b => b.label === label);

const texts = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  JSON.stringify(renderer.toJSON());

describe('completion identity and terminal confirmation', () => {
  it('does not show a completed summary from a mismatched hook result or route snapshot', async () => {
    mockState.trip = trip('COMPLETED', [pickup, drop()]);
    const r = await render(<TripCompletedScreen navigation={navigation()}
      route={{ params: { tripId: 'different-trip', notificationTrip: mockState.trip } } as any} />);
    expect(JSON.stringify(r.toJSON())).toContain('Trip unavailable');
    expect(button(r, tripCompletedLabels.backToHomeLabel)).toBeUndefined();
  });

  it('does not claim completion while the matching server trip is still active', async () => {
    mockState.trip = trip('DELIVERED', [pickup, drop()]);
    const r = await render(<TripCompletedScreen navigation={navigation()}
      route={{ params: { tripId: TRIP_ID } } as any} />);
    expect(JSON.stringify(r.toJSON())).toContain('Completion has not been confirmed');
    expect(button(r, tripCompletedLabels.backToHomeLabel)).toBeUndefined();
  });

  it('uses the selected completed trip and leaves another current trip intact on Home', async () => {
    const controller = TripController.getInstance();
    controller.setTrip({ ...trip('IN_TRANSIT', [pickup, drop()]), id: 'another-active-trip' });
    mockState.trip = trip('COMPLETED', [pickup, drop()]);
    const nav = navigation();
    const r = await render(<TripCompletedScreen navigation={nav}
      route={{ params: { tripId: TRIP_ID, notificationTrip: controller.getTrip() } } as any} />);
    expect(button(r, tripCompletedLabels.backToHomeLabel)).toBeDefined();
    await ReactTestRenderer.act(async () => button(r, tripCompletedLabels.backToHomeLabel)!.onPress());
    expect(controller.getTrip()?.id).toBe('another-active-trip');
    expect(nav.popToTop).toHaveBeenCalled();
    controller.clearTrip();
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(launchCamera).mockReset();
  mockState.trip = null;
  mockState.gate = null;
  mockState.focused = true;
});

describe('unified active trip', () => {
  const action = (renderer: ReactTestRenderer.ReactTestRenderer, label: string) =>
    renderer.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0]?.props;

  it('can refresh a trip from the stops sheet after payment and OTP verification', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockState.trip = trip('DROP_PROGRESS', [{ ...pickup, status: 'completed' }, drop({ otpVerified: true })], 1);
    const refresh = jest.spyOn(TripController.prototype, 'refreshTrip').mockResolvedValue(mockState.trip);
    const r = await render(<ActiveTripScreen navigation={navigation()} route={{ params: { tripId: TRIP_ID } } as any} />);
    await ReactTestRenderer.act(async () => action(r, 'All stops')!.onPress());
    await ReactTestRenderer.act(async () => action(r, 'trip.refresh')!.onPress());
    expect(refresh).toHaveBeenCalledWith(TRIP_ID);
    expect(action(r, 'Close details')).toBeUndefined();
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('marks pickup arrival on the map, gates OTP, and keeps starting a separate action', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const nav = navigation();
    const screen = <ActiveTripScreen navigation={nav} route={{ params: { tripId: TRIP_ID } } as any} />;
    mockState.trip = trip('DRIVER_ASSIGNED', [pickup, drop({ engineStatus: 'PENDING' })]);
    const arrive = jest.spyOn(TripController.prototype, 'arriveAtPickup').mockResolvedValue({ trip: mockState.trip, changed: true });
    const start = jest.spyOn(TripController.prototype, 'startTrip');
    const r = await render(screen);
    await ReactTestRenderer.act(async () => action(r, 'I’ve arrived')!.onPress());
    expect(arrive).toHaveBeenCalledWith(TRIP_ID);
    expect(nav.navigate).not.toHaveBeenCalled();
    expect(action(r, 'Verify pickup OTP')).toBeUndefined();

    mockState.trip = trip('DRIVER_ARRIVED', [pickup, drop({ engineStatus: 'PENDING' })]);
    mockState.gate = gate(null);
    await ReactTestRenderer.act(async () => r.update(React.cloneElement(screen)));
    await ReactTestRenderer.act(async () => action(r, 'Verify pickup OTP')!.onPress());
    expect(r.root.findAllByType(Modal)).toHaveLength(0);
    const keyboardSheet = r.root.findByType(KeyboardAvoidingView);
    expect(keyboardSheet.props.behavior).toBe('padding');
    const otpBody = keyboardSheet.findByType(ScrollView);
    expect(otpBody.findAllByType(OTPInput)).toHaveLength(1);
    expect(otpBody.findAllByType(PrimaryButton)).toHaveLength(0);
    expect(button(r, VERIFY)?.disabled).toBe(true);
    expect(nav.navigate).not.toHaveBeenCalled();

    mockState.trip = trip('PICKUP_VERIFIED', [pickup, drop({ engineStatus: 'PENDING' })]);
    await ReactTestRenderer.act(async () => r.update(React.cloneElement(screen)));
    expect(button(r, VERIFY)).toBeUndefined();
    expect(action(r, 'trip.startTrip')).toBeDefined();
    expect(start).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('opens payment from drop verification and resumes the same OTP panel on return', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockState.trip = trip('DROP_PROGRESS', [{ ...pickup, status: 'completed' }, drop()], 1);
    mockState.gate = gate({ stage: 'DROP', stopSequence: 1 });
    const nav = navigation();
    const screen = <ActiveTripScreen navigation={nav} route={{ params: { tripId: TRIP_ID } } as any} />;
    const r = await render(screen);
    await ReactTestRenderer.act(async () => action(r, 'All stops').onPress());
    expect(r.root.findAllByType(CollectPaymentBanner)).toHaveLength(0);
    await ReactTestRenderer.act(async () => action(r, 'Close details').onPress());
    await ReactTestRenderer.act(async () => action(r, 'Verify delivery').onPress());
    expect(r.root.findByType(OTPInput).props.disabled).toBe(true);
    const slider = r.root.findAllByProps({ accessibilityLabel: 'trip.collectPayment' })
      .find(node => node.props.onAccessibilityAction)!;
    await ReactTestRenderer.act(async () => {
      slider.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    });
    expect(nav.navigate).toHaveBeenCalledWith('CollectPayment', { tripId: BACKEND_TRIP_ID });
    mockState.focused = false;
    await ReactTestRenderer.act(async () => r.update(React.cloneElement(screen)));
    expect(r.root.findAllByType(OTPInput)).toHaveLength(0);
    mockState.focused = true;
    mockState.gate = gate({
      stage: 'DROP', stopSequence: 1, paymentState: 'PAYMENT_CONFIRMED', handoverAllowed: true,
    });
    await ReactTestRenderer.act(async () => r.update(React.cloneElement(screen)));
    expect(texts(r)).toContain('Drop 1 verification');
    expect(r.root.findByType(OTPInput).props.disabled).toBe(false);
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('only opens the summary after the server confirms completion', async () => {
    mockState.trip = trip('DELIVERED', [pickup, drop({ engineStatus: 'DELIVERED', status: 'completed' })], 1);
    const complete = jest.spyOn(TripController.prototype, 'completeTrip')
      .mockResolvedValueOnce({ trip: mockState.trip, changed: false, completion: 'PENDING' })
      .mockResolvedValueOnce({ trip: { ...mockState.trip, engineStatus: 'COMPLETED' }, changed: true });
    const nav = navigation();
    const r = await render(<ActiveTripScreen navigation={nav} route={{ params: { tripId: TRIP_ID } } as any} />);
    await ReactTestRenderer.act(async () => action(r, 'trip.completeTrip')!.onPress());
    expect(texts(r)).toContain('trip.completionPending');
    expect(nav.navigate).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => action(r, 'trip.completeTrip')!.onPress());
    expect(complete).toHaveBeenCalledTimes(2);
    expect(nav.navigate).toHaveBeenCalledWith('TripCompleted', { tripId: TRIP_ID });
    await ReactTestRenderer.act(async () => r.unmount());
  });
});

test.each([true, false])('failed cash switch resumes QR polling (immediate rejection %s)', async immediate => {
  const view = gate({ stage: 'DROP', stopSequence: 1, amountPaise: 29590, cashFeePaise: 2959 }).view;
  if (view.kind !== 'ready') throw new Error('Expected a collectable trip');
  const pending = {
    tripId: BACKEND_TRIP_ID, collectionId: 'original', status: 'PENDING', method: 'ONLINE_QR',
    amountPaise: 29590, qr: { product: 'QR_CODE', url: 'https://example.test/test.png' },
  };
  let failCash!: (err: Error) => void;
  const startCollection = jest.fn().mockResolvedValueOnce(pending)
    .mockImplementationOnce(() => immediate ? Promise.reject(new Error('offline')) : new Promise((_, reject) => { failCash = reject; }));
  const getCollection = jest.fn().mockResolvedValue({ ...pending, status: 'COMPLETED' });
  jest.spyOn(payments, 'getPaymentsApi').mockReturnValue({
    ...payments.getPaymentsApi()!, getTrip: jest.fn().mockResolvedValue(view.trip),
    getWallet: jest.fn().mockResolvedValue({ balancePaise: 570000 }),
    startCollection, getCollection,
  });
  jest.useFakeTimers();
  const r = await render(<CollectPaymentScreen navigation={navigation()} route={{ params: { tripId: BACKEND_TRIP_ID } } as any} />);
  const press = (label: string) => r.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0].props.onPress();
  try {
    await ReactTestRenderer.act(async () => { press('collect.qr'); });
    await ReactTestRenderer.act(async () => { press('collect.switchToCash'); });
    await ReactTestRenderer.act(async () => { press('collect.confirmCash'); });
    if (!immediate) await ReactTestRenderer.act(async () => { failCash(new Error('offline')); });
    await ReactTestRenderer.act(async () => { jest.advanceTimersByTime(3100); });
    expect(getCollection).toHaveBeenCalledTimes(1);
    expect(getCollection).toHaveBeenCalledWith(BACKEND_TRIP_ID, 'original');
    expect(texts(r)).toContain('collect.paidOnline');
    expect(startCollection).toHaveBeenCalledTimes(2);
  } finally {
    await ReactTestRenderer.act(async () => r.unmount());
    jest.useRealTimers();
  }
});

test('cash confirmation shows the fee and records cash only when confirmed', async () => {
  const view = gate({ stage: 'DROP', stopSequence: 1, amountPaise: 29_590, cashFeePaise: 2_959 }).view;
  if (view.kind !== 'ready') throw new Error('Expected a collectable trip');
  const startCollection = jest.fn().mockResolvedValue({
    status: 'COMPLETED', method: 'CASH', amountPaise: 29_590, platformFeePaise: 2_959,
  });
  const api = payments.getPaymentsApi()!;
  jest.spyOn(payments, 'getPaymentsApi').mockReturnValue({
    ...api,
    getTrip: jest.fn().mockResolvedValue(view.trip),
    getWallet: jest.fn().mockResolvedValue({ balancePaise: 570_000 }),
    startCollection,
  });
  const nav = navigation();
  const r = await render(<CollectPaymentScreen navigation={nav} route={{ params: { tripId: BACKEND_TRIP_ID } } as any} />);
  const press = (label: string) => r.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0].props.onPress();
  await ReactTestRenderer.act(async () => press('collect.cash'));
  expect(texts(r)).toContain('collect.walletDeduction');
  expect(r.root.findByType(Modal)).toBeDefined();
  expect(startCollection).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => press('common.cancel'));
  expect(startCollection).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => press('collect.cash'));
  await ReactTestRenderer.act(async () => press('collect.confirmCash'));
  expect(startCollection).toHaveBeenCalledTimes(1);
  expect(startCollection).toHaveBeenCalledWith(BACKEND_TRIP_ID, {
    method: 'CASH', amountPaise: 29_590, stopSequence: 1,
  }, expect.any(String));
  expect(texts(r)).toContain('collect.walletFeeDeducted');
  expect(texts(r)).toContain('₹295.90');
  expect(texts(r)).toContain('₹29.59');
  await ReactTestRenderer.act(async () => press('collect.done'));
  expect(nav.goBack).toHaveBeenCalledTimes(1);
  await ReactTestRenderer.act(async () => r.unmount());
});

describe('pickup screen (review G table)', () => {
  const route = { params: { tripId: TRIP_ID, stopId: pickup.id } } as any;

  it('offers only ARRIVED while on the way', async () => {
    mockState.trip = trip('DRIVER_ASSIGNED', [
      pickup,
      drop({ engineStatus: 'PENDING' }),
    ]);
    mockState.gate = gate(null);
    const arrive = jest
      .spyOn(TripController.prototype, 'arriveAtPickup')
      .mockResolvedValue({ trip: mockState.trip, changed: true });
    const r = await render(
      <ArrivedAtPickupScreen navigation={navigation()} route={route} />,
    );
    expect(button(r, 'trip.enterSenderOtp')).toBeUndefined();
    expect(button(r, 'trip.startTrip')).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.arrived')!.onPress(),
    );
    expect(arrive).toHaveBeenCalledWith(TRIP_ID);
  });

  it('keeps ENTER SENDER OTP locked while the pickup payment is owed, and offers COLLECT', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [
      pickup,
      drop({ engineStatus: 'PENDING' }),
    ]);
    mockState.gate = gate({});
    const nav = navigation();
    const r = await render(
      <ArrivedAtPickupScreen navigation={nav} route={route} />,
    );
    expect(button(r, 'trip.enterSenderOtp')?.disabled).toBe(true);
    expect(button(r, 'trip.startTrip')).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.collectPayment')!.onPress(),
    );
    // The collect screen works on the payment backend's trip id.
    expect(nav.navigate).toHaveBeenCalledWith('CollectPayment', {
      tripId: BACKEND_TRIP_ID,
    });
  });

  it('unlocks ENTER SENDER OTP once the payment backend allows the handover', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [
      pickup,
      drop({ engineStatus: 'PENDING' }),
    ]);
    mockState.gate = gate({
      paymentState: 'PAYMENT_CONFIRMED',
      handoverAllowed: true,
    });
    const r = await render(
      <ArrivedAtPickupScreen navigation={navigation()} route={route} />,
    );
    expect(button(r, 'trip.enterSenderOtp')?.disabled).toBe(false);
  });

  it('lets a pay-at-delivery pickup proceed without payment', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [
      pickup,
      drop({ engineStatus: 'PENDING' }),
    ]);
    mockState.gate = gate({
      paymentState: 'NOT_REQUIRED',
      amountPaise: null,
      cashFeePaise: null,
      handoverAllowed: true,
    });
    const r = await render(
      <ArrivedAtPickupScreen navigation={navigation()} route={route} />,
    );
    expect(button(r, 'trip.enterSenderOtp')?.disabled).toBe(false);
    expect(button(r, 'trip.collectPayment')).toBeUndefined();
  });

  it('offers START TRIP only after a verified pickup, and stays put if it fails', async () => {
    mockState.trip = trip('PICKUP_VERIFIED', [
      pickup,
      drop({ engineStatus: 'PENDING' }),
    ]);
    mockState.gate = gate(null);
    const start = jest
      .spyOn(TripController.prototype, 'startTrip')
      .mockRejectedValue(
        new EngineApiError('PAYMENT_BACKEND_UNAVAILABLE', 'x', 503),
      );
    const nav = navigation();
    const r = await render(
      <ArrivedAtPickupScreen navigation={nav} route={route} />,
    );
    expect(button(r, 'trip.enterSenderOtp')).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.startTrip')!.onPress(),
    );
    expect(start).toHaveBeenCalledTimes(1);
    expect(nav.navigate).not.toHaveBeenCalled();
    expect(texts(r)).toContain('trip.errBackendUnavailable');
  });
});

describe('pickup OTP screen', () => {
  const route = { params: { tripId: TRIP_ID, stopId: pickup.id } } as any;
  it('uses native Android resize once, scrolls OTP content, and keeps Verify outside that scroll', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockState.trip = trip('DRIVER_ARRIVED', [pickup]); mockState.gate = gate({});
    const r = await render(<PickupOTPScreen navigation={navigation()} route={route} />);
    expect(r.root.findByType(KeyboardAvoidingView).props.behavior).toBeUndefined();
    const scroll = r.root.findByType(ScrollView);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.findAllByType(OTPInput)).toHaveLength(1);
    expect(scroll.findAllByType(PrimaryButton)).toHaveLength(0);
    expect(button(r, VERIFY)).toBeDefined();
    await ReactTestRenderer.act(async () => r.unmount());
  });
  it('never auto-redirects a verified OTP screen after Back; Continue returns to the existing pickup route', async () => {
    jest.useFakeTimers();
    mockState.trip = trip('PICKUP_VERIFIED', [pickup]);
    mockState.gate = gate({ handoverAllowed: true });
    const nav = navigation();
    const r = await render(<PickupOTPScreen navigation={nav} route={route} />);
    await ReactTestRenderer.act(async () => jest.advanceTimersByTime(5000));
    expect(nav.navigate).not.toHaveBeenCalled(); expect(nav.popTo).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => button(r, 'Continue')!.onPress());
    expect(nav.popTo).toHaveBeenCalledWith('ArrivedAtPickup', { tripId: TRIP_ID, stopId: pickup.id });
    await ReactTestRenderer.act(async () => r.unmount()); jest.useRealTimers();
  });

  it('cannot verify before the payment backend allows the handover', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [pickup]);
    mockState.gate = gate({});
    const verify = jest.spyOn(TripController.prototype, 'verifyPickupOTP');
    const r = await render(
      <PickupOTPScreen navigation={navigation()} route={route} />,
    );
    await ReactTestRenderer.act(async () =>
      r.root.findByType(OTPInput).props.onChange('1234'),
    );
    expect(button(r, VERIFY)?.disabled).toBe(true);
    expect(texts(r)).toContain('trip.otpLocked');
    expect(verify).not.toHaveBeenCalled();
  });

  it('clears a rejected pickup code and accepts a complete replacement in one edit', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [pickup]);
    mockState.gate = gate({ paymentState: 'PAYMENT_CONFIRMED', handoverAllowed: true });
    const verify = jest.spyOn(TripController.prototype, 'verifyPickupOTP')
      .mockRejectedValueOnce(new EngineApiError('BAD_REQUEST', 'Wrong code', 400));
    const r = await render(<PickupOTPScreen navigation={navigation()} route={route} />);
    const field = () => r.root.findByType(OTPInput);
    expect(field().props.singleField).toBe(true);
    await ReactTestRenderer.act(async () => field().props.onChange('0000'));
    await ReactTestRenderer.act(async () => button(r, VERIFY)!.onPress());
    expect(verify).toHaveBeenCalledTimes(1);
    expect(field().props.value).toBe('');
    expect(button(r, VERIFY)?.disabled).toBe(true);
    await ReactTestRenderer.act(async () => field().props.onChange('4321'));
    expect(field().props.hasError).toBe(false);
    expect(button(r, VERIFY)?.disabled).toBe(false);
  });

  it('verifies only the pickup once allowed (the trip is started separately)', async () => {
    mockState.trip = trip('DRIVER_ARRIVED', [pickup]);
    mockState.gate = gate({
      paymentState: 'PAYMENT_CONFIRMED',
      handoverAllowed: true,
    });
    const verify = jest
      .spyOn(TripController.prototype, 'verifyPickupOTP')
      .mockResolvedValue({
        trip: trip('PICKUP_VERIFIED', [pickup]),
        changed: true,
      });
    const start = jest.spyOn(TripController.prototype, 'startTrip');
    const r = await render(
      <PickupOTPScreen navigation={navigation()} route={route} />,
    );
    await ReactTestRenderer.act(async () =>
      r.root.findByType(OTPInput).props.onChange('1234'),
    );
    const verifyButton = button(r, VERIFY)!;
    expect(verifyButton.disabled).toBe(false);
    await ReactTestRenderer.act(async () => verifyButton.onPress());
    expect(verify).toHaveBeenCalledWith(TRIP_ID, '1234');
    expect(start).not.toHaveBeenCalled();
  });
});

describe('drop screen (review G table)', () => {
  const route = { params: { tripId: TRIP_ID, stopId: STOP_ID } } as any;
  const dropGate = (raw: Record<string, unknown>) =>
    gate({
      stage: 'DROP',
      stopSequence: 1,
      amountPaise: 20_000,
      cashFeePaise: 2_000,
      ...raw,
    });

  it('locks the drop OTP of an unpaid pay-at-delivery drop and offers COLLECT', async () => {
    const createPan = jest.spyOn(PanResponder, 'create');
    mockState.trip = trip(
      'DROP_PROGRESS',
      [{ ...pickup, status: 'completed' }, drop()],
      1,
    );
    mockState.gate = dropGate({});
    const nav = navigation();
    const r = await render(<DropOTPScreen navigation={nav} route={route} />);
    await ReactTestRenderer.act(async () =>
      r.root.findByType(OTPInput).props.onChange('5678'),
    );
    expect(button(r, 'trip.verifyDropOtp')?.disabled).toBe(true);
    expect(texts(r)).toContain('trip.paymentDue');
    expect(texts(r)).toContain('trip.slideToCollect');
    const slider = r.root.findAllByProps({ accessibilityLabel: 'trip.collectPayment' })
      .find(node => node.props.onAccessibilityAction)!;
    await ReactTestRenderer.act(async () => {
      slider.props.onLayout({ nativeEvent: { layout: { width: 320 } } });
    });
    const gesture = createPan.mock.calls.at(-1)![0];
    const event = {} as GestureResponderEvent;
    expect(gesture.onMoveShouldSetPanResponderCapture!(event, { dx: 10, dy: 30 } as PanResponderGestureState)).toBe(false);
    await ReactTestRenderer.act(async () => {
      gesture.onPanResponderRelease!(event, { dx: 100 } as PanResponderGestureState);
    });
    expect(nav.navigate).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      gesture.onPanResponderRelease!(event, { dx: 270 } as PanResponderGestureState);
    });
    expect(nav.navigate).toHaveBeenCalledWith('CollectPayment', {
      tripId: BACKEND_TRIP_ID,
    });
    expect(nav.navigate).toHaveBeenCalledTimes(1);
    createPan.mockRestore();
  });

  it('opens the drop OTP once that drop is paid', async () => {
    mockState.trip = trip(
      'DROP_PROGRESS',
      [{ ...pickup, status: 'completed' }, drop()],
      1,
    );
    mockState.gate = dropGate({
      paymentState: 'PAYMENT_CONFIRMED',
      handoverAllowed: true,
    });
    const nav = navigation();
    const verifiedTrip = trip('DROP_PROGRESS', [
      { ...pickup, status: 'completed' }, drop({ otpVerified: true }),
    ], 1);
    const verify = jest.spyOn(TripController.prototype, 'verifyDropOTP')
      .mockResolvedValue({ trip: verifiedTrip, changed: true });
    const r = await render(<DropOTPScreen navigation={nav} route={route} />);
    await ReactTestRenderer.act(async () =>
      r.root.findByType(OTPInput).props.onChange('5678'),
    );
    expect(r.root.findByType(OTPInput).props.singleField).toBe(true);
    expect(button(r, 'trip.verifyDropOtp')?.disabled).toBe(false);
    await ReactTestRenderer.act(async () => button(r, 'trip.verifyDropOtp')!.onPress());
    expect(verify).toHaveBeenCalledWith(TRIP_ID, STOP_ID, '5678');
    expect(nav.navigate).toHaveBeenCalledWith('DeliveryProofCamera', { tripId: TRIP_ID, stopId: STOP_ID });
    expect(launchCamera).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('acts only on the current drop', async () => {
    const second = drop({
      id: '33333333-3333-4333-8333-333333333332',
      sequence: 2,
      label: 'Drop-off 2',
      engineStatus: 'PENDING',
      status: 'pending',
    });
    mockState.trip = trip(
      'IN_TRANSIT',
      [
        { ...pickup, status: 'completed' },
        drop({ engineStatus: 'IN_TRANSIT' }),
        second,
      ],
      1,
    );
    mockState.gate = gate(null);
    const r = await render(
      <DropOTPScreen
        navigation={navigation()}
        route={{ params: { tripId: TRIP_ID, stopId: second.id } } as any}
      />,
    );
    expect(texts(r)).toContain('trip.notCurrentStop');
    expect(r.root.findAllByType(OTPInput)).toHaveLength(0);
  });

  it('shows a failed delivery as failed (not completed), with RETRY and REFRESH', async () => {
    mockState.trip = trip(
      'DROP_PROGRESS',
      [
        { ...pickup, status: 'completed' },
        drop({ engineStatus: 'DELIVERY_FAILED', failureReason: 'Shop closed' }),
      ],
      1,
    );
    mockState.gate = gate(null);
    const retry = jest
      .spyOn(TripController.prototype, 'arriveAtDrop')
      .mockResolvedValue({ trip: mockState.trip, changed: true });
    const refresh = jest
      .spyOn(TripController.prototype, 'refreshTrip')
      .mockResolvedValue(mockState.trip);
    const r = await render(
      <DropOTPScreen navigation={navigation()} route={route} />,
    );
    expect(texts(r)).toContain('trip.failedTitle');
    expect(button(r, 'trip.nextDrop')).toBeUndefined();
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.retryDelivery')!.onPress(),
    );
    expect(retry).toHaveBeenCalledWith(TRIP_ID, STOP_ID);
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.refresh')!.onPress(),
    );
    expect(refresh).toHaveBeenCalledWith(TRIP_ID);
  });

  it('asks for COMPLETE TRIP when every drop is done, and never completes on its own', async () => {
    const complete = jest
      .spyOn(TripController.prototype, 'completeTrip')
      .mockResolvedValue({
        trip: trip('DELIVERED', []),
        changed: false,
        completion: 'PENDING',
      });
    mockState.trip = trip(
      'DELIVERED',
      [
        { ...pickup, status: 'completed' },
        drop({ engineStatus: 'DELIVERED', status: 'completed' }),
      ],
      1,
    );
    mockState.gate = gate(null);
    const nav = navigation();
    const r = await render(<DropOTPScreen navigation={nav} route={route} />);
    expect(complete).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () =>
      button(r, 'trip.completeTrip')!.onPress(),
    );
    expect(complete).toHaveBeenCalledWith(TRIP_ID);
    // 202: shown as pending, no completion screen.
    expect(nav.navigate).not.toHaveBeenCalledWith(
      'TripCompleted',
      expect.anything(),
    );
    expect(texts(r)).toContain('trip.completionPending');
  });
});

describe('delivery proof', () => {
  beforeEach(() => jest.mocked(uploadDeliveryProof).mockResolvedValue('proof:33333333-3333-4333-8333-333333333331'));
  const route = {
    params: { tripId: TRIP_ID, stopId: STOP_ID, photoUri: 'file:///proof.jpg' },
  } as any;

  it('opens the native camera only from the verified prompt, and leaves cancellation at that prompt', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockState.trip = trip('DROP_PROGRESS', [{ ...pickup, status: 'completed' }, drop({ otpVerified: true })], 1);
    const nav = navigation();
    const r = await render(<DeliveryProofCameraScreen navigation={nav} route={route} />);
    expect(texts(r)).toContain('trip.otpVerifiedStatus');
    expect(launchCamera).not.toHaveBeenCalled();
    jest.mocked(launchCamera).mockResolvedValueOnce({ didCancel: true });
    await ReactTestRenderer.act(async () => button(r, 'trip.photoCapture')!.onPress());
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.goBack).not.toHaveBeenCalled();

    jest.mocked(launchCamera).mockResolvedValueOnce({
      assets: [{ uri: 'file:///captured.jpg', type: 'image/jpeg' }],
    });
    await ReactTestRenderer.act(async () => button(r, 'trip.photoCapture')!.onPress());
    expect(launchCamera).toHaveBeenCalledTimes(2);
    expect(nav.replace).toHaveBeenCalledWith('DeliveryProofPreview', {
      tripId: TRIP_ID, stopId: STOP_ID, photoUri: 'file:///captured.jpg', photoType: 'image/jpeg',
    });
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('opens the in-app Android camera and reviews a captured photo without uploading it', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const capture = jest.fn().mockResolvedValue({
      uri: 'file:///android-proof.jpg',
      type: 'image/jpeg',
    });
    const previousCamera = NativeModules.DeliveryCamera;
    NativeModules.DeliveryCamera = { capture };
    try {
      mockState.trip = trip('DROP_PROGRESS', [{ ...pickup, status: 'completed' }, drop({ otpVerified: true })], 1);
      const nav = navigation();
      const r = await render(<DeliveryProofCameraScreen navigation={nav} route={route} />);
      expect(capture).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => button(r, 'trip.photoCapture')!.onPress());
      expect(capture).toHaveBeenCalledTimes(1);
      expect(launchCamera).not.toHaveBeenCalled();
      expect(nav.replace).toHaveBeenCalledWith('DeliveryProofPreview', {
        tripId: TRIP_ID, stopId: STOP_ID, photoUri: 'file:///android-proof.jpg', photoType: 'image/jpeg',
      });
      expect(uploadDeliveryProof).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => r.unmount());
    } finally {
      if (previousCamera === undefined) delete NativeModules.DeliveryCamera;
      else NativeModules.DeliveryCamera = previousCamera;
    }
  });

  it('stays on the drop when the delivery is refused, and never shows success', async () => {
    mockState.trip = trip(
      'DROP_PROGRESS',
      [{ ...pickup, status: 'completed' }, drop({ otpVerified: true })],
      1,
    );
    jest
      .spyOn(TripController.prototype, 'confirmDropDelivery')
      .mockRejectedValue(
        new EngineApiError('PAYMENT_REQUIRED', 'Payment is required', 409),
      );
    const nav = navigation();
    const r = await render(
      <DeliveryProofPreviewScreen navigation={nav} route={route} />,
    );
    await ReactTestRenderer.act(async () => buttons(r)[0].onPress());
    expect(texts(r)).toContain('trip.errPaymentRequired');
    expect(texts(r)).toContain('trip.deliveryNotConfirmed');
    expect(texts(r)).not.toContain('trip.delivered');
    expect(button(r, 'trip.tryAgain')).toBeDefined();
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('returns to the active trip after the last photo without completing it', async () => {
    mockState.trip = trip(
      'DELIVERED',
      [
        { ...pickup, status: 'completed' },
        drop({ engineStatus: 'DELIVERED', status: 'completed' }),
      ],
      1,
    );
    const complete = jest.spyOn(TripController.prototype, 'completeTrip');
    const nav = navigation();
    const r = await render(<DeliveryProofPreviewScreen navigation={nav} route={route} />);
    expect(texts(r)).toContain('trip.delivered');
    await ReactTestRenderer.act(async () => button(r, 'trip.backToTrip')!.onPress());
    expect(nav.popTo).toHaveBeenCalledWith('ActiveTrip', { tripId: TRIP_ID });
    expect(complete).not.toHaveBeenCalled();
  });

  it('never confirms delivery when the upload fails', async () => {
    mockState.trip = trip('DROP_PROGRESS', [{ ...pickup, status: 'completed' }, drop({ otpVerified: true })], 1);
    jest.mocked(uploadDeliveryProof).mockRejectedValue(new Error('Upload failed. Retry.'));
    const confirm = jest.spyOn(TripController.prototype, 'confirmDropDelivery');
    const r = await render(<DeliveryProofPreviewScreen navigation={navigation()} route={route} />);
    await ReactTestRenderer.act(async () => buttons(r)[0].onPress());
    expect(confirm).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Upload failed. Retry.');
    expect(texts(r)).not.toContain('trip.delivered');
  });
});
