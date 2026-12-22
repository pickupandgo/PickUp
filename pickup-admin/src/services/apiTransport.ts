import { allowedProxyRoute } from './proxyPolicy';

/** Transport is injectable for security tests. Never log headers, bodies, or download URLs. */
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message); this.name = 'ApiError';
  }
}
export interface TokenSession {
  getToken(forceRefresh?: boolean): Promise<string>;
  invalidate(): Promise<void>;
}
export function createApiClient(session: TokenSession, transport: typeof fetch = fetch) {
  return async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const method = (options.method ?? 'GET').toUpperCase();
    const pathname = path.split('?')[0];
    const payoutReview = /^\/admin\/(payout-batches|payouts)(\/|$)/.test(pathname) &&
      allowedProxyRoute(method, pathname.slice(1));
    const pricingRead = pathname === '/admin/pricing-versions/current' && method === 'GET' && path === pathname;
    if ((!/^\/admin\/(session|onboarding\/|bank-accounts(?:[/?]|$))/.test(path) && !payoutReview && !pricingRead) || path.includes('..')) {
      throw new ApiError(400, 'INVALID_ROUTE', 'Unsupported administrative request.');
    }
    const safeRetry = method === 'GET';
    async function send(refresh = false) {
      let token: string;
      try { token = await session.getToken(refresh); }
      catch {
        await session.invalidate();
        throw new ApiError(401, 'SESSION_EXPIRED', 'Your session expired. Please sign in again.');
      }
      try {
        return await transport('/api/backend' + path, {
          ...options, method, cache: 'no-store', credentials: 'omit',
          headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: 'Bearer ' + token },
          signal: options.signal ?? AbortSignal.timeout(30_000),
        });
      } catch {
        throw new ApiError(0, 'BACKEND_UNAVAILABLE',
          method === 'GET' ? 'Backend unavailable. Please retry.' :
          'The result could not be confirmed. Refresh the record before trying again.');
      }
    }
    let response = await send();
    // Mutations are never automatically replayed, including after a 401.
    if (response.status === 401 && safeRetry) response = await send(true);
    if (response.status === 401 || response.status === 403) {
      await session.invalidate();
      throw new ApiError(response.status, 'ADMIN_ACCESS_DENIED',
        'Administrator access was denied. Please sign in with an active administrator account.');
    }
    if (!response.ok) {
      let code = 'REQUEST_FAILED';
      try {
        const body = await response.json();
        const suppliedCode = body?.error?.code ?? body?.code;
        if (typeof suppliedCode === 'string' && /^[A-Z0-9_]{1,80}$/.test(suppliedCode)) code = suppliedCode;
      } catch { /* Never display arbitrary upstream text or HTML. */ }
      const message = response.status === 409
        ? 'This record changed or is not ready for that action. Refresh and review its current state.'
        : response.status === 503 ? 'Verification or storage is temporarily unavailable.'
        : response.status === 400 ? 'The request was rejected. Check the required fields and current policy.'
        : response.status === 404 ? 'The record or clean-scanned document is unavailable.'
        : 'The backend could not complete this request.';
      throw new ApiError(response.status, code, message + ' (' + code + ')');
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  };
}
