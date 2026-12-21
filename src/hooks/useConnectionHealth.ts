import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeLocationModule } from '../location/NativeLocationModule';

export function useConnectionHealth(enabled = true) {
  const [health, setHealth] = useState('DISCONNECTED');
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let epoch = 0;
    const sync = (state: string | null | undefined) => {
      clearTimeout(timer);
      const run = ++epoch;
      if (state === 'background' || state === 'inactive') return;
      const poll = async () => {
        try {
          const value = await NativeLocationModule.getConnectionHealth();
          if (run === epoch) setHealth(value);
        } catch {
          if (run === epoch) setHealth('DISCONNECTED');
        }
        if (run === epoch) timer = setTimeout(poll, 5000);
      };
      void poll();
    };
    const sub = AppState.addEventListener('change', sync);
    sync(AppState.currentState);
    return () => {
      ++epoch;
      clearTimeout(timer);
      sub.remove();
    };
  }, [enabled]));
  return enabled ? health : 'DISCONNECTED';
}
