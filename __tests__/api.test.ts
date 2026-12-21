jest.mock('../src/config/env', () => ({
  env: { API_BASE_URL: 'https://api.pickup.dev', REQUEST_TIMEOUT_MS: 5000 }
}));
import { ApiClient } from '../src/services/api/ApiClient';
import { ApiError } from '../src/services/api/ApiError';

describe('ApiClient', () => {
  let client: ApiClient;

  beforeEach(() => {
    // @ts-ignore
    ApiClient.instance = undefined; // Reset singleton
    client = ApiClient.getInstance();
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('performs a successful GET request', async () => {
    const mockResponse = { data: 'success' };
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true, headers: { get: () => 'application/json' },
      json: async () => mockResponse,
    });

    const result = await client.get('/test');
    expect(result).toEqual(mockResponse);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.pickup.dev/test',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('throws ApiError on HTTP failure', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 404, headers: { get: () => 'application/json' },
      json: async () => ({ message: 'Not found' }),
    });

    try { await client.get('/test'); } catch (e: any) { expect(e).toBeInstanceOf(ApiError); expect(e.statusCode).toBe(404); }
  });

  it('retries on network failure if retryable', async () => {
    (globalThis.fetch as jest.Mock)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true }),
      });

    const result = await client.get('/retry-test', { retryable: true });
    expect(result).toEqual({ success: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });
  const ok = (data: string) => ({
    ok: true, headers: { get: () => 'application/json' }, json: async () => data,
  });

  it('never reuses an in-flight request from a previous login', async () => {
    client.setToken('first');
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(ok('old')).mockResolvedValueOnce(ok('new'));
    const previous = client.get('/profile');
    client.setToken('second');
    const current = client.get('/profile');
    await expect(previous).rejects.toThrow('Sign-in changed');
    await expect(current).resolves.toBe('new');
  });

  it('keeps public and authenticated reads separate', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(ok('private')).mockResolvedValueOnce(ok('public'));
    await expect(Promise.all([client.get('/a'), client.get('/a', { withAuth: false })]))
      .resolves.toEqual(['private', 'public']);
  });

  it('settles a stalled request even if the native layer ignores abort', async () => {
    jest.useFakeTimers();
    try {
      (globalThis.fetch as jest.Mock).mockReturnValue(new Promise(() => {}));
      const check = expect(client.get('/stuck', { timeoutMs: 50, maxRetries: 0 })).rejects.toThrow('timed out');
      await jest.advanceTimersByTimeAsync(60);
      await check;
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });

  it('preserves a text error for a nested service failure', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: false, status: 503, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: { message: 'Please retry later' } }),
    });
    await expect(client.get('/busy', { maxRetries: 0 })).rejects.toThrow('Please retry later');
  });

  it('does not retry an intentional abort', async () => {
    const ctrl = new AbortController();
    (globalThis.fetch as jest.Mock).mockImplementationOnce((_url, opts) => new Promise((_, reject) => {
      opts.signal.addEventListener('abort', () => reject(new Error('cancelled')));
    }));
    const pending = client.get('/cancel', { signal: ctrl.signal });
    ctrl.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('gives every attempt a fresh timeout even when a caller supplies a signal', async () => {
    jest.useFakeTimers();
    try {
      (globalThis.fetch as jest.Mock).mockImplementation((_url, opts) => new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => reject(new Error('cancelled')));
      }));
      const pending = client.get('/slow', { signal: new AbortController().signal, timeoutMs: 50, maxRetries: 1 });
      const check = expect(pending).rejects.toThrow('Request timed out');
      await jest.advanceTimersByTimeAsync(2300);
      await check;
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    } finally { jest.useRealTimers(); }
  });
});
