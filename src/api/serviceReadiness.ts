import { useEffect } from 'react';
import { AppState } from 'react-native';
import { env } from '../config/env';

const READY_WINDOW_MS = 75_000;
const PROBE_TIMEOUT_MS = 15_000;
// A free instance can spin down after 15 minutes without traffic.
const FRESH_FOR_MS = 12 * 60_000;

export const SERVER_STARTING_MESSAGE =
  'The server is taking longer than expected to start. Please try again.';

function probe(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout>;
  const expired = new Promise<false>(resolve => {
    timeout = setTimeout(() => {
      resolve(false);
      controller.abort();
    }, timeoutMs);
  });
  const check = async () => {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      // A hosting provider can respond with a loading page during cold start.
      return response.ok && (await response.json())?.status === 'ok';
    } catch {
      return false;
    }
  };
  return Promise.race([expired, check()]).finally(() => clearTimeout(timeout));
}

async function probeUntilReady(url: string): Promise<boolean> {
  const deadline = Date.now() + READY_WINDOW_MS;
  let backoff = 1_000;
  while (Date.now() < deadline) {
    if (await probe(url, Math.min(PROBE_TIMEOUT_MS, deadline - Date.now()))) return true;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await new Promise<void>(resolve => setTimeout(resolve, Math.min(backoff, remaining)));
    backoff = Math.min(backoff * 2, 5_000);
  }
  return false;
}

/** Share one bounded warm-up per service. A caller can leave without cancelling other callers. */
export function createRenderReadiness(baseUrl: string | undefined, path: string) {
  // Local and other deployments keep their existing connection behavior.
  const url = baseUrl && /^https:\/\/[a-z0-9-]+\.onrender\.com(?=\/|$)/i.test(baseUrl)
    ? `${baseUrl.replace(/\/+$/, '')}${path}`
    : undefined;
  let readyUntil = 0;
  let pending: Promise<boolean> | undefined;

  return function waitForReadiness(signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return Promise.resolve(false);
    if (!url || Date.now() < readyUntil) return Promise.resolve(true);

    const flight = pending ??= probeUntilReady(url).then(ready => {
      if (ready) readyUntil = Date.now() + FRESH_FOR_MS;
      return ready;
    }).finally(() => { pending = undefined; });

    if (!signal) return flight;
    return new Promise<boolean>(resolve => {
      const cancel = () => {
        signal.removeEventListener('abort', cancel);
        resolve(false);
      };
      signal.addEventListener('abort', cancel);
      if (signal.aborted) cancel();
      void flight.then(ready => {
        signal.removeEventListener('abort', cancel);
        resolve(ready);
      });
    });
  };
}

export const waitForBackend = createRenderReadiness(env?.paymentsApiBaseUrl, '/health/ready');
export const waitForEngine = createRenderReadiness(env?.engineApiBaseUrl || env?.apiBaseUrl, '/health');

export function useServiceReadiness() {
  useEffect(() => {
    const warm = () => {
      void waitForBackend();
      void waitForEngine();
    };
    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') warm();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') warm();
    });
    return () => subscription.remove();
  }, []);
}
