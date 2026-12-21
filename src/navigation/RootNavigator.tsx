import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../types/navigation';
import { AuthStack } from './stacks/AuthStack';
import { MainTabNavigator } from './MainTabNavigator';
import {
  AuthService,
  type DriverAccount,
  type DriverOnboardingSummary,
} from '../services/auth/AuthService';
import { DriverOnboardingScreen } from '../screens/onboarding/DriverOnboardingFlow';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { ActiveTripChatScreen } from '../screens/trip/ActiveTripChatScreen';
import { SupportScreen } from '../screens/account/SupportScreen';
import { PrivacyScreen } from '../screens/account/PrivacyScreen';
import { LegalInformationScreen } from '../screens/account/LegalInformationScreen';
import { DataPermissionsScreen } from '../screens/account/DataPermissionsScreen';
import { HelpSupportScreen } from '../screens/account/HelpSupportScreen';
import { NotificationSettingsScreen } from '../screens/notifications/NotificationSettingsScreen';
import { DriverAccountStatus } from '../components/auth/DriverAccountStatus';
import { ApiError, NetworkError } from '../services/api/ApiError';
import { OnboardingRequestError } from '../services/onboarding/DriverOnboardingService';

const Stack = createNativeStackNavigator<RootStackParamList>();

const progressCopy = {
  session: { title: 'Preparing sign-in', message: 'Checking your secure session.' },
  connecting: {
    title: 'Connecting to server',
    message: 'You’re signed in. The account service can take a moment to start after being idle.',
  },
  account: {
    title: 'Checking your account',
    message: 'Loading your Partner profile and approval status.',
  },
} as const;

type AccountIssue = {
  title: string;
  message: string;
  retryLabel?: string;
  sessionExpired?: boolean;
};

function describeAccountIssue(error: unknown): AccountIssue {
  const status = error instanceof ApiError ? error.statusCode
    : error instanceof OnboardingRequestError ? error.status : undefined;
  if (status === 403) {
    return {
      title: 'Partner access unavailable',
      message: 'This sign-in cannot access the Partner account. For deletion status, open Help & account options and select Delete account, then Review request. Your Customer account is unaffected.',
      retryLabel: 'Check access',
    };
  }
  if (status === 401) {
    return {
      title: 'Sign in again',
      message: 'Your sign-in session expired. Return to sign-in to continue.',
      sessionExpired: true,
    };
  }
  if (error instanceof NetworkError || (status !== undefined && status >= 500)) {
    return {
      title: 'Couldn’t reach the account service',
      message: 'You’re still signed in. Check your internet connection and retry. The server may still be starting.',
      retryLabel: 'Retry connection',
    };
  }
  if (error instanceof ApiError && error.code === 'CONFIG_ERROR') {
    return {
      title: 'Account service unavailable',
      message: error.message,
    };
  }
  return {
    title: 'We could not verify your account',
    message: error instanceof Error && (status === 400 || status === 403 || status === 409)
      ? error.message
      : 'We couldn’t finish checking your Partner account. Try again or open Help for support.',
    retryLabel: 'Try again',
  };
}

export const RootNavigator: React.FC<{
  onReadyChange?: (ready: boolean) => void;
}> = ({ onReadyChange }) => {
  const [step, setStep] = useState<keyof typeof progressCopy | null>('session');
  const [sessionKnown, setSessionKnown] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const generation = useRef(0);
  const invalidateSession = useCallback(() => { ++generation.current; }, []);
  const mounted = useRef(false);
  const [account, setAccount] = useState<DriverAccount | null>(null);
  const [approvalNotice,setApprovalNotice]=useState<string|null>(null);
  const refreshSequence=useRef(0);
  const [onboarding, setOnboarding] = useState<DriverOnboardingSummary | null>(
    null,
  );
  const [bootstrapError, setBootstrapError] = useState<AccountIssue | null>(null);

  useEffect(() => {
    // Once Firebase identifies the session, the account screen can explain any remaining wait.
    onReadyChange?.(sessionKnown);
  }, [sessionKnown, onReadyChange]);

  const bootstrap = useCallback(async () => {
    if (!mounted.current) return;
    const request = ++generation.current;
    const uid = getAuth().currentUser?.uid;
    const current = () =>
      mounted.current &&
      request === generation.current &&
      !!uid &&
      getAuth().currentUser?.uid === uid;
    if (!uid) return;
    setSessionKnown(true);
    setStep('connecting');
    setBootstrapError(null);
    setIsAuthenticated(false);
    setAccount(null);
    setApprovalNotice(null);
    setOnboarding(null);
    try {
      const driverAccount = await AuthService.getInstance().bootstrapDriver(() => {
        if (current()) setStep('account');
      });
      if (!current()) return;
      setStep('account');
      const onboardingState = await AuthService.getInstance().getOnboarding();
      if (!current()) return;
      if (onboardingState.driverId !== driverAccount.driverId) {
        throw new Error('Driver identity mismatch');
      }
      setAccount(driverAccount);
      setOnboarding(onboardingState);
      setIsAuthenticated(true);
    } catch (error) {
      if (!current()) return;
      setAccount(null);
      setIsAuthenticated(false);
      setBootstrapError(describeAccountIssue(error));
    } finally {
      if (current()) setStep(null);
    }
  }, []);

  const refreshOnboarding = useCallback(async () => {
    const request = generation.current;
    const uid = getAuth().currentUser?.uid;
    const seq=++refreshSequence.current;
    let state: DriverOnboardingSummary;
    try {
      state = await AuthService.getInstance().getOnboarding();
    } catch (error) {
      // An explicit role denial must also remove previously mounted Partner data.
      if (error instanceof OnboardingRequestError && error.status === 403 &&
          mounted.current && request === generation.current &&
          uid && uid === getAuth().currentUser?.uid && seq === refreshSequence.current) {
        invalidateSession();
        setIsAuthenticated(false);
        setOnboarding(null);
        setAccount(null);
        setApprovalNotice(null);
        setBootstrapError(describeAccountIssue(error));
        return;
      }
      throw error;
    }
    if(seq!==refreshSequence.current)return;
    if (
      !mounted.current ||
      !uid ||
      uid !== getAuth().currentUser?.uid ||
      request !== generation.current
    )
      return;
    if (state.driverId !== account?.driverId) {
      throw new Error('Driver identity mismatch');
    }
    if(!state.eligible||state.approvalStatus!=='APPROVED')setApprovalNotice(null);
    else if(!onboarding?.eligible)setApprovalNotice(state.driverId);
    setOnboarding(state);
    setAccount(current =>
      current ? { ...current, approvalStatus: state.approvalStatus } : current,
    );
  }, [account?.driverId, onboarding?.eligible, invalidateSession]);

  useEffect(() => {
    // The KYC flow already refreshes on resume. Check the approved stack too.
    if (!isAuthenticated || !onboarding?.eligible || approvalNotice) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshOnboarding().catch(() => {
        // A transient network failure does not revoke access.
      });
    });
    return () => sub.remove();
  }, [isAuthenticated, onboarding?.eligible, approvalNotice, refreshOnboarding]);

  useEffect(() => {
    const authGeneration = generation;
    const authMounted = mounted;
    mounted.current = true;
    const authService = AuthService.getInstance();

    // observeAuthState handles Firebase auth state changes
    if (authService.observeAuthState) {
      const unsubscribe = authService.observeAuthState(async user => {
        if (!mounted.current) return;
        // A token restore that finished after logout must not reopen the partner stack.
        if (user && user.uid !== getAuth().currentUser?.uid) return;
        if (user) {
          // Token restoration may finish after signout or a different sign-in.
          if (getAuth().currentUser?.uid !== user.uid) return;
          await bootstrap();
        } else {
          invalidateSession();
          setIsAuthenticated(false);
          setAccount(null);
          setApprovalNotice(null);
    setOnboarding(null);
          setBootstrapError(null);
          setSessionKnown(true);
          setStep(null);
        }
      }, uid => {
        if (!mounted.current) return;
        ++generation.current;
        setIsAuthenticated(false);
        setAccount(null);
        setApprovalNotice(null);
    setOnboarding(null);
        setBootstrapError(null);
        setSessionKnown(true);
        setStep(uid ? 'session' : null);
      });
      return () => {
        authMounted.current = false;
        invalidateSession();
        unsubscribe();
      };
    } else {
      // Missing authentication infrastructure must never open protected routes.
      setBootstrapError({
        title: 'Sign-in unavailable',
        message: 'Restart MultipleRide Partner to try signing in again.',
      });
      setSessionKnown(true);
      setStep(null);
      return () => {
        authMounted.current = false;
        ++authGeneration.current;
      };
    }
  }, [bootstrap, invalidateSession]);

  const renderAuthStack = useCallback(
    () => <AuthStack initialRouteName="UnifiedAuth" />,
    [],
  );

  const signOut = () => { void AuthService.getInstance().logout(); };

  if (step) {
    return (
      <DriverAccountStatus
        {...progressCopy[step]}
        loading
        secondary={step === 'session' ? undefined : { label: 'Sign out', onPress: signOut }}
      />
    );
  }

  if (bootstrapError) {
    const primary = bootstrapError.sessionExpired
      ? { label: 'Back to sign in', onPress: signOut }
      : bootstrapError.retryLabel
        ? { label: bootstrapError.retryLabel, onPress: bootstrap }
        : undefined;
    const canSignOut = !bootstrapError.sessionExpired && !!getAuth().currentUser;

    return (
      <DriverAccountStatus
        title={bootstrapError.title}
        message={bootstrapError.message}
        showSupport
        primary={primary}
        secondary={canSignOut ? { label: 'Sign out', onPress: signOut } : undefined}
      />
    );
  }

  if (
    isAuthenticated &&
    account &&
    (approvalNotice===account.driverId || onboarding?.eligible !== true ||
      onboarding.approvalStatus !== 'APPROVED' ||
      account.approvalStatus !== 'APPROVED')
  ) {
    if (!onboarding) {
      return (
        <DriverAccountStatus
          title="Account review"
          showSupport
          message="Could not load your onboarding state."
          primary={{ label: 'Try again', onPress: bootstrap }}
          secondary={{ label: 'Sign out', onPress: signOut }}
        />
      );
    }
    return (
      <DriverOnboardingScreen
        key={account.driverId}
        startAtHome={
          ['PENDING', 'UNDER_REVIEW'].includes(account.approvalStatus) &&
          ['PENDING', 'UNDER_REVIEW'].includes(onboarding.approvalStatus) &&
          onboarding.eligible === false &&
          !onboarding.eligibilityReasons?.some(reason =>
            ['USER_INACTIVE', 'PARTNER_ACCOUNT_DELETED'].includes(reason),
          )
        }
        walletBalancePaise={account.walletBalancePaise}
        summary={onboarding}
        onRefresh={refreshOnboarding}
        onApprovedHome={()=>setApprovalNotice(null)}
        onSignOut={() => AuthService.getInstance().logout()}
      />
    );
  }

  return (
    <Stack.Navigator
      key={isAuthenticated ? `driver:${getAuth().currentUser?.uid ?? ''}` : 'guest'}
      screenOptions={{ headerShown: false }}
      initialRouteName={isAuthenticated ? 'Main' : 'Auth'}
    >
      {isAuthenticated &&
      account &&
      onboarding?.eligible === true &&
      account.approvalStatus === 'APPROVED' ? (
        <>
          <Stack.Screen name="Main" component={MainTabNavigator} />
          <Stack.Screen name="Support" component={SupportScreen} />
          <Stack.Screen name="Privacy" component={PrivacyScreen} />
          <Stack.Screen name="LegalInformation" component={LegalInformationScreen} />
          <Stack.Screen name="DataPermissions" component={DataPermissionsScreen} />
          <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
          <Stack.Screen name="TripChat" component={ActiveTripChatScreen} />
          <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
          <Stack.Screen
            name="Notifications"
            component={NotificationsScreen}
            getId={() => 'partner-notifications'}
          />
        </>
      ) : (
        <Stack.Screen name="Auth" children={renderAuthStack} />
      )}
    </Stack.Navigator>
  );
};

export default RootNavigator;
