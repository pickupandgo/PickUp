import { getAuth } from '@react-native-firebase/auth';
import { env } from '../../config/env';
import { SERVER_STARTING_MESSAGE, waitForBackend } from '../serviceReadiness';
import { getFirebaseIdToken } from './firebaseToken';
import { createPaymentsApi, type PaymentsApi } from './paymentsApi';
import { createPaymentsClient } from './paymentsClient';
import { PaymentsApiError } from './paymentsErrors';

let api: PaymentsApi | null = null;

/** The payments backend API, or null when PAYMENTS_API_BASE_URL is not configured. */
export function getPaymentsApi(): PaymentsApi | null {
  if (!env.PAYMENTS_API_BASE_URL) {
    return null;
  }
  if (!api) {
    const client = createPaymentsClient({
      baseUrl: env.PAYMENTS_API_BASE_URL,
      getToken: getFirebaseIdToken,
      timeoutMs: env.REQUEST_TIMEOUT_MS,
    });
    api = createPaymentsApi({
      async request(request) {
        if (request.method === 'GET' && /^\/v1\/trips(?:\/|$)/.test(request.path)) {
          const uid = getAuth().currentUser?.uid;
          if (uid) {
            const ready = await waitForBackend();
            if (getAuth().currentUser?.uid !== uid) {
              throw new PaymentsApiError('NOT_SIGNED_IN', 'Your sign-in session changed.', 401);
            }
            if (!ready) throw new PaymentsApiError('SERVICE_UNAVAILABLE', SERVER_STARTING_MESSAGE, 503);
          }
        }
        return client.request(request);
      },
    });
  }
  return api;
}
