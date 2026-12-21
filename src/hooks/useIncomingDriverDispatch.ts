import { useEffect } from 'react';
import { AppState } from 'react-native';
import { getCurrentDriverId } from '../services/engine/dispatch';
import { incomingOffers } from '../services/trip/incomingOfferRuntime';

/** Home owns explicit LIVE eligibility; the offer inbox/surface outlive tab focus. */
export function useIncomingDriverDispatch({ enabled }: { readonly enabled: boolean }) {
  useEffect(() => {
    const uid = getCurrentDriverId();
    if (!enabled || !uid) return;
    incomingOffers.start(uid);
    const tick = () => {
      incomingOffers.expire();
      if (AppState.currentState === 'active') incomingOffers.refresh();
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const sync = (state: string | null | undefined) => {
      clearInterval(timer);
      if (state === 'active') {
        tick();
        timer = setInterval(tick, 3000);
      }
    };
    const foreground = AppState.addEventListener('change', sync);
    sync(AppState.currentState);
    return () => {
      clearInterval(timer);
      foreground.remove();
      incomingOffers.stop();
    };
  }, [enabled]);
}
