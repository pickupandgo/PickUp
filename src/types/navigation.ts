/**
 * Navigation type definitions for React Navigation.
 */

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type {
  CompositeScreenProps,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { TripOffer, ActiveTrip } from './trip';

// ─── Auth Stack ────────────────────────────────────────────────────

export type AuthStackParamList = {
  UnifiedAuth: undefined;
  OTPVerification: {
    readonly phone: string;
    readonly intendedRole?: 'driver';
    readonly authMode?: 'signup' | 'login';
  };
  VehicleSelection: { readonly language: string };
  LanguageSelection: undefined;
};

// ─── Home Stack ────────────────────────────────────────────────────

export type HomeStackParamList = {
  DriverHome: undefined;
  ActiveTrip: {
    readonly tripId: string;
    readonly notificationTrip?: ActiveTrip;
  };
  Navigation: { readonly tripId: string };
  MultiStopJourney: { readonly tripId: string };
  ArrivedAtPickup: { readonly tripId: string; readonly stopId: string };
  PickupOTP: { readonly tripId: string; readonly stopId: string };
  DropOTP: { readonly tripId: string; readonly stopId: string };
  DeliveryProofCamera: { readonly tripId: string; readonly stopId: string };
  DeliveryProofPreview: {
    readonly tripId: string;
    readonly stopId: string;
    readonly photoUri: string;
    readonly photoType?: string;
  };
  TripCompleted: {
    readonly tripId: string;
    readonly notificationTrip?: ActiveTrip;
  };
  /** Pickup / delivery payment. `tripId` is the payments backend's trip id (not the engine's). */
  CollectPayment: { readonly tripId: string };
  CancellationReason: { readonly tripId: string; readonly testOnly?: boolean };
  CancellationProcessing: {
    readonly tripId: string;
    readonly reason: string;
    readonly testOnly?: boolean;
  };
  CancellationResult: {
    readonly tripId: string;
    readonly success: boolean;
    readonly message?: string;
    readonly syncPending?: boolean;
  };
  ActiveTripChat: ChatRouteParams;
  TripOffer: { readonly offer: TripOffer; readonly driverId: string };
};

// ─── Trips Stack ───────────────────────────────────────────────────

export type TripsStackParamList = {
  TripHistory: undefined;
  HistoricalTripDetail: { readonly tripId: string };
};

// ─── Earnings Stack ────────────────────────────────────────────────

export type EarningsStackParamList = {
  EarningsHistory: undefined;
  PayoutList: undefined;
  PayoutReceipt: { payoutId: string };
  BankAccountLink: { mode: 'change' | 'status' } | undefined;
  TripEarningsDetail: { readonly tripId: string };
};

// ─── Wallet Stack ──────────────────────────────────────────────────

export type RechargeOutcomeKind =
  | 'success'
  | 'pending'
  | 'cancelled'
  | 'failed';

export type WalletStackParamList = {
  DriverWallet: undefined;
  Recharge: undefined;
  /** One recharge attempt. The key is reused for every retry of this attempt. */
  RechargeProcessing: {
    readonly amountPaise: number;
    readonly idempotencyKey: string;
  };
  RechargeResult: {
    readonly outcome: RechargeOutcomeKind;
    readonly startedAt?: number;
    readonly providerPaymentId?: string;
    readonly orderId?: string;
    readonly amountPaise: number;
    readonly paymentId?: string;
    /** New wallet balance, when the server returned it. */
    readonly balancePaise?: number;
    /** Driver-safe failure message. */
    readonly message?: string;
    /** Server request id, shown as a support reference. */
    readonly requestId?: string;
    /** True when Checkout was used, so money may have left the driver's account. */
    readonly paymentAttempted?: boolean;
  };
  TransactionHistory: undefined;
  WalletReceipt: { transaction: import('./wallet').Transaction };
};

// ─── Account Stack ─────────────────────────────────────────────────

export type AccountStackParamList = {
  FloatingWindow: undefined;
  Profile: undefined;
  EditProfile: undefined;
  Privacy: undefined;
  LegalInformation: { readonly document: 'privacy' | 'terms' };
  DataPermissions: undefined;
  HelpSupport: { readonly topic?: 'privacy' } | undefined;
  DocumentsHub: undefined;
  PersonalDocuments: { readonly documentId?: string } | undefined;
  KYCStatus: undefined;
  VehicleDocuments: { readonly vehicleId?: string } | undefined;
  DocumentPreview: import('../services/documents/DocumentPreviewService').DocumentReference;
  VehicleStatus: undefined;
  Settings: undefined;
  Subscription: undefined;
  SubscriptionProcessing: undefined;
  SubscriptionResult: { readonly success: boolean };
  LanguageSelection: undefined;
  AccountRestricted: undefined;
};

// ─── Main Tab Navigator ───────────────────────────────────────────

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList>;
  TripsTab: NavigatorScreenParams<TripsStackParamList>;
  EarningsTab: NavigatorScreenParams<EarningsStackParamList>;
  WalletTab: NavigatorScreenParams<WalletStackParamList>;
  AccountTab: NavigatorScreenParams<AccountStackParamList>;
};

// ─── Root Navigator ────────────────────────────────────────────────

export type RootStackParamList = {
  Support: undefined;
  Privacy: undefined;
  LegalInformation: AccountStackParamList['LegalInformation'];
  DataPermissions: AccountStackParamList['DataPermissions'];
  HelpSupport: AccountStackParamList['HelpSupport'];
  Auth: NavigatorScreenParams<AuthStackParamList>;
  Onboarding: NavigatorScreenParams<AuthStackParamList>;
  Main: NavigatorScreenParams<MainTabParamList>;
  Notifications: { readonly notificationId?: string } | undefined;
  NotificationSettings: undefined;
  TripChat: ChatRouteParams;
};

/** Engine IDs are for display/navigation only; chat uses a confirmed backend reference. */
export type ChatRouteParams = {
  readonly tripId?: string;
  readonly paymentTripId?: string;
  readonly bookingId?: string;
};

// ─── Screen Props Helpers ──────────────────────────────────────────

export type AuthScreenProps<T extends keyof AuthStackParamList> =
  NativeStackScreenProps<AuthStackParamList, T>;

export type HomeScreenProps<T extends keyof HomeStackParamList> =
  CompositeScreenProps<
    NativeStackScreenProps<HomeStackParamList, T>,
    CompositeScreenProps<
      BottomTabScreenProps<MainTabParamList>,
      NativeStackScreenProps<RootStackParamList>
    >
  >;

export type TripsScreenProps<T extends keyof TripsStackParamList> =
  CompositeScreenProps<
    NativeStackScreenProps<TripsStackParamList, T>,
    BottomTabScreenProps<MainTabParamList>
  >;

export type EarningsScreenProps<T extends keyof EarningsStackParamList> =
  CompositeScreenProps<
    NativeStackScreenProps<EarningsStackParamList, T>,
    CompositeScreenProps<
      BottomTabScreenProps<MainTabParamList>,
      NativeStackScreenProps<RootStackParamList>
    >
  >;

export type WalletScreenProps<T extends keyof WalletStackParamList> =
  CompositeScreenProps<
    NativeStackScreenProps<WalletStackParamList, T>,
    CompositeScreenProps<
      BottomTabScreenProps<MainTabParamList>,
      NativeStackScreenProps<RootStackParamList>
    >
  >;

export type AccountScreenProps<T extends keyof AccountStackParamList> =
  CompositeScreenProps<
    NativeStackScreenProps<AccountStackParamList, T>,
    CompositeScreenProps<
      BottomTabScreenProps<MainTabParamList>,
      NativeStackScreenProps<RootStackParamList>
    >
  >;

export type RootScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;
