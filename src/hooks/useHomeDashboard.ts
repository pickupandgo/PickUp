import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getAuth, onAuthStateChanged } from '@react-native-firebase/auth';
import { HomeDashboardService, businessDate, type DailyEarnings } from '../services/dashboard/HomeDashboardService';
import { NetworkError } from '../services/api/ApiError';
import { OnboardingRequestError, type DriverOnboardingSummary } from '../services/onboarding/DriverOnboardingService';
import type { WalletBalance } from '../types/wallet';
import { describePaymentsError, PaymentsApiError } from '../services/payments/paymentsErrors';
import { useTabRefresh } from './useTabRefresh';

function retryableRead(cause: unknown): boolean {
  if (cause instanceof PaymentsApiError) return cause.retryable;
  if (cause instanceof OnboardingRequestError) return cause.status === 408 || cause.status >= 500;
  if (cause instanceof NetworkError) return true;
  return cause instanceof Error && /network|offline|time.?out|timed out|failed to fetch/i.test(cause.message);
}

type Card = 'vehicle' | 'today' | 'wallet';
export interface DashboardResource<T> {
  readonly data: T | null;
  readonly loading: boolean;
  readonly error: string | null;
}
const initial = <T>(): DashboardResource<T> => ({ data: null, loading: true, error: null });
const service = new HomeDashboardService();

/** Refresh at focus, app resume, trip transition, pull-to-refresh and the IST date boundary. */
export function useHomeDashboard(tripKey: string) {
  const [vehicle, setVehicle] = useState(initial<DriverOnboardingSummary>);
  const [today, setToday] = useState(initial<DailyEarnings>);
  const [wallet, setWallet] = useState(initial<WalletBalance>);
  const { schedule, cancel } = useTabRefresh('HomeTab');
  const ready = useRef<{ uid: string; date: string; trip: string } | null>(null);
  const generation = useRef(0);
  const focused = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const observedTrip = useRef(tripKey);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempt = useRef(0);
  const clearRetry = useCallback(() => {
    clearTimeout(retry.current);
    retry.current = undefined;
  }, []);

  const refresh = useCallback(function reload(only?: Set<Card>): Promise<void> {
    cancel();
    clearRetry();
    if (!focused.current) return Promise.resolve();
    if (!only) attempt.current = 0;
    if (inFlight.current) return inFlight.current;
    const request = ++generation.current;
    const user = getAuth().currentUser;
    const uid = user?.uid;
    const date = businessDate();
    const current = () => focused.current && request === generation.current && getAuth().currentUser?.uid === uid;
    ready.current = null;
    const failed = new Set<Card>();
    let hadError = false;
    async function load<T>(card: Card, fetch: () => Promise<T>, set: (next: DashboardResource<T>) => void) {
      if (only && !only.has(card)) return;
      if (!only) set(initial());
      try {
        if (!user) throw new Error('Please sign in again to continue.');
        const data = await fetch();
        if (current()) set({ data, loading: false, error: null });
      } catch (cause) {
        hadError = true;
        if (retryableRead(cause)) failed.add(card);
        if (current()) set({ data: null, loading: false, error: cause instanceof PaymentsApiError
          ? describePaymentsError(cause) : cause instanceof Error ? cause.message : 'Unable to load. Please retry.' });
      }
    }
    const work = Promise.all([
      load('vehicle', () => service.getVehicles(), setVehicle),
      load('today', async () => {
        const data = await service.getToday(date);
        if (businessDate() !== date) throw new Error('A new day has started. Pull to refresh today’s earnings.');
        return data;
      }, setToday),
      load('wallet', () => service.getWallet(), setWallet),
    ]).then(() => undefined).finally(() => {
      if (request === generation.current) inFlight.current = null;
      if (current() && uid && !hadError && !only) {
        ready.current = { uid, date, trip: observedTrip.current };
      }
      // Retry transient reads only. Keep the other cards intact.
      const delay = [4000, 10000, 25000][attempt.current];
      const visible = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
      if (user && current() && failed.size > 0 && delay && visible()) {
        attempt.current++;
        retry.current = setTimeout(() => {
          if (current() && visible()) void reload(businessDate() === date ? failed : undefined).catch(() => {});
        }, delay);
      }
    });
    inFlight.current = work;
    return work;
  }, [cancel, clearRetry]);

  useFocusEffect(useCallback(() => {
    focused.current = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const last = ready.current;
    const run = () => { void refresh().catch(() => undefined); };
    if (focused.current) schedule(run, !!last && last.uid === getAuth().currentUser?.uid &&
      last.date === businessDate() && last.trip === observedTrip.current);
    let focusUid = getAuth().currentUser?.uid;
    const unsubscribe = onAuthStateChanged(getAuth(), user => {
      if (!user || user.uid !== focusUid) {
        ready.current = null;
        cancel(); clearRetry();
        ++generation.current;
        inFlight.current = null;
        const expired = { data: null, loading: false, error: 'Please sign in again to continue.' };
        setVehicle(expired); setToday(expired); setWallet(expired);
        focusUid = user?.uid;
        if (user) refresh().catch(() => undefined);
      }
    });
    let midnight: ReturnType<typeof setTimeout>;
    const scheduleMidnight = () => {
      const nextMidnight = Date.parse(`${businessDate()}T00:00:00+05:30`) + 86_400_000;
      midnight = setTimeout(() => {
        ++generation.current; inFlight.current = null;
        refresh().catch(() => undefined);
        scheduleMidnight();
      }, Math.max(1, nextMidnight - Date.now()));
    };
    if (focused.current) scheduleMidnight();
    const appState = AppState.addEventListener('change', state => {
      clearTimeout(midnight);
      focused.current = state === 'active';
      if (focused.current) {
        run();
        scheduleMidnight();
      } else {
        ++generation.current; inFlight.current = null;
        clearRetry(); cancel();
      }
    });
    return () => {
      cancel();
      focused.current = false; ++generation.current; inFlight.current = null;
      clearRetry(); appState.remove(); unsubscribe(); clearTimeout(midnight);
    };
  }, [refresh, clearRetry, schedule, cancel]));

  useEffect(() => {
    if (observedTrip.current === tripKey) return;
    observedTrip.current = tripKey;
    ready.current = null;
    if (focused.current) {
      // Discard an older in-flight snapshot when the trip lifecycle changes.
      ++generation.current; inFlight.current = null;
      refresh().catch(() => undefined);
    }
  }, [tripKey, refresh]);

  return { vehicle, today, wallet, refresh };
}
