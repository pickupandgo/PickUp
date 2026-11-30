import { env } from '../../config/env';
import { getFirebaseIdToken } from './firebaseToken';
import { createPaymentsApi, type PaymentsApi } from './paymentsApi';
import { createPaymentsClient } from './paymentsClient';

let api: PaymentsApi | null = null;

/** The payments backend API, or null when PAYMENTS_API_BASE_URL is not configured. */
export function getPaymentsApi(): PaymentsApi | null {
  if (!env.PAYMENTS_API_BASE_URL) {
    return null;
  }
  api ??= createApi(env.PAYMENTS_API_BASE_URL, getFirebaseIdToken);
  return api;
}

export function getPaymentsApiForUser(
  uid: string | undefined,
): PaymentsApi | null {
  const baseUrl = env.PAYMENTS_API_BASE_URL;
  if (!uid || !baseUrl) return null;
  return createApi(baseUrl, forceRefresh =>
    getFirebaseIdToken(forceRefresh, uid),
  );
}

function createApi(
  baseUrl: string,
  getToken: (forceRefresh: boolean) => Promise<string>,
) {
  return createPaymentsApi(
    createPaymentsClient({
      baseUrl,
      getToken,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
    }),
  );
}
