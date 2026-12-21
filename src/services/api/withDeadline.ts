/** Settle even when a native fetch, body read or token provider ignores abort. */
export async function withDeadline<T>(
  timeoutMs: number, operation: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal | null,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const interrupted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => {
      reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError' }));
    }, { once: true });
  });
  parent?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    if (parent?.aborted) abort();
    if (controller.signal.aborted) return await interrupted;
    return await Promise.race([interrupted, operation(controller.signal)]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
  }
}
