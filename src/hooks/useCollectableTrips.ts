import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getPaymentsApi } from '../services/payments';
import { isCollectable } from '../services/payments/collectionFlow';
import type { DriverTripDto } from '../services/payments/collectionsDto';

export interface UseCollectableTripsOptions {
  /** How often to re-check while the screen is focused. */
  readonly pollIntervalMs?: number;
}

const DEFAULT_POLL_INTERVAL_MS = 20_000;

/**
 * The driver's running trips whose payment can be collected right now, as the payments backend's
 * payment gate reports them (pay at pickup once arrived; pay at delivery at the drop the driver
 * is at, or after the last drop for an older booking).
 * Re-checked while the screen is focused, so a banner appears as soon as the window opens.
 * Failures are silent: the banner just stays hidden and the next check tries again.
 */
export function useCollectableTrips(
  options: UseCollectableTripsOptions = {},
): readonly DriverTripDto[] {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const [trips, setTrips] = useState<readonly DriverTripDto[]>([]);
  useFocusEffect(
    useCallback(() => {
      const api = getPaymentsApi();
      setTrips([]);
      if (!api) return undefined;
      let generation = 0;
      let timer: ReturnType<typeof setInterval> | undefined;
      const stop = () => {
        generation++;
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
      };
      const start = () => {
        if (timer !== undefined) return;
        const owner = generation;
        let busy = false;
        const load = async () => {
          if (busy || owner !== generation) return;
          busy = true;
          try {
            const list = await api.listActiveTrips();
            if (owner === generation) setTrips(list.filter(isCollectable));
          } catch {
            if (owner === generation) setTrips([]);
          } finally {
            busy = false;
          }
        };
        timer = setInterval(load, pollIntervalMs);
        load();
      };
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') start();
        else {
          stop();
          setTrips([]);
        }
      });
      if (AppState.currentState === 'active') start();
      return () => {
        subscription.remove();
        stop();
      };
    }, [pollIntervalMs]),
  );

  return trips;
}
