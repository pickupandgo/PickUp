import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { LocationResult } from '../location';
import { useTripResource } from './useActiveTrip';
import { EngineRoutingProvider } from '../services/routing/EngineRoutingProvider';
import {
  TripRoutePlanner,
  type RouteState,
} from '../services/routing/TripRoutePlanner';

export interface UseTripRouteConfig {
  currentLocation?: LocationResult | null;
  enabled?: boolean;
  tripId?: string;
  deviationThresholdMeters?: number;
  staleRouteThresholdMs?: number;
  currentStopOnly?: boolean;
}
export type UseTripRouteResult = RouteState & { retry: () => void };
export function useTripRoute(config?: UseTripRouteConfig): UseTripRouteResult {
  const [retryAttempt, setRetryAttempt] = useState(0);
  const currentLocation = config?.currentLocation ?? null;
  const enabled = config?.enabled !== false;
  const resource = useTripResource(config?.tripId);
  const trip = resource.trip;
  const stopId = config?.currentStopOnly ? trip?.stops[trip.currentStopIndex]?.id : '';
  const owner = `${resource.sessionUid ?? ''}:${trip?.id ?? ''}:${stopId ?? ''}`;
  const planner = useRef<TripRoutePlanner | null>(null);
  if (!planner.current)
    planner.current = new TripRoutePlanner(
      new EngineRoutingProvider(),
      config?.deviationThresholdMeters,
      config?.staleRouteThresholdMs,
      config?.currentStopOnly,
    );
  const retry = useCallback(() => {
    planner.current?.invalidate();
    setRetryAttempt(value => value + 1);
  }, []);
  const [state, setState] = useState<{ owner: string; value: RouteState }>({
    owner: '',
    value: { route: null, isLoading: false, error: null },
  });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const current = planner.current!;
    const tick = () => {
      const work = current.update(trip, currentLocation);
      const publish = (value: RouteState) => {
        if (active) setState(previous => previous.owner === owner && previous.value === value
          ? previous : { owner, value });
      };
      publish(current.state);
      void work.then(publish);
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const sync = (status: string | null | undefined) => {
      if (timer !== undefined) clearInterval(timer);
      if (status && status !== 'active') return;
      tick();
      timer = setInterval(tick, 5000);
    };
    const subscription = AppState.addEventListener('change', sync);
    sync(AppState.currentState);
    return () => {
      active = false;
      subscription.remove();
      if (timer !== undefined) clearInterval(timer);
    };
  }, [trip, currentLocation, owner, retryAttempt, enabled]);
  useEffect(() => () => planner.current?.invalidate(), []);
  return {
    ...(state.owner === owner
      ? state.value
      : { route: null, isLoading: true, error: null }),
    retry,
  };
}
