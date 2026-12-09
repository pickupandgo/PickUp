'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
export function useReviewData<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const value = await fetcher();
      if (mounted.current && sequence.current === request) { setData(value); setError(null); }
    } catch (failure) {
      if (mounted.current && sequence.current === request) {
        setData(null);
        setError(failure instanceof Error ? failure.message : 'Unable to load the current record.');
      }
    } finally {
      if (mounted.current && sequence.current === request) setLoading(false);
    }
  }, [fetcher]);
  useEffect(() => {
    mounted.current = true;
    const activeSequence = sequence;
    queueMicrotask(() => { if (mounted.current) void refresh(); });
    const onFocus = () => { void refresh(); };
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30_000);
    window.addEventListener('focus', onFocus);
    return () => { mounted.current = false; ++activeSequence.current; clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [refresh]);
  return { data, error, loading, refresh };
}
