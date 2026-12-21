import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import type { MainTabParamList } from '../types/navigation';

type Tab = keyof MainTabParamList;
// One short-lived navigation hint, never a cache of account or payment data.
let press: { tab: Tab; at: number } | undefined;
export function noteTabPress(tab: Tab) {
  press = { tab, at: Date.now() };
}

// Only debounce repeat tab taps. The first load and returns from nested
// screens (including recharge and bank edits) must still be immediate.
export function useTabRefresh(tab?: Tab) {
  const seen = useRef(false);
  const pending = useRef<(() => void) | undefined>(undefined);
  const cancel = useCallback(() => {
    pending.current?.();
    pending.current = undefined;
  }, []);
  const schedule = useCallback((refresh: () => void, ready: boolean) => {
    cancel();
    const hint = press;
    if (hint?.tab === tab) press = undefined;
    const elapsed = hint ? Date.now() - hint.at : Infinity;
    const defer = tab && seen.current && ready && hint?.tab === tab && elapsed >= 0 && elapsed < 400;
    seen.current = true;
    if (!defer) {
      refresh();
      return cancel;
    }
    const run = () => {
      cancel();
      refresh();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = (state: string | null | undefined) => {
      clearTimeout(timer);
      if (state === 'active') timer = setTimeout(run, 500);
    };
    const listener = AppState.addEventListener('change', sync);
    pending.current = () => { clearTimeout(timer); listener.remove(); };
    sync(AppState.currentState ?? 'active');
    return cancel;
  }, [cancel, tab]);
  return { schedule, cancel };
}
