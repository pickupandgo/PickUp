import { getAuth, getIdToken, PhoneAuthProvider, reauthenticateWithCredential, verifyPhoneNumber } from '@react-native-firebase/auth';
import { env } from '../../config/env';
import { parseBankAccount } from './earningsDto';
import { createPaymentsClient, type PaymentsClient } from './paymentsClient';
import { PaymentsApiError } from './paymentsErrors';

export interface BankDetails {
  readonly accountHolderName: string;
  readonly ifsc: string;
  readonly accountNumber: string;
  readonly confirmAccountNumber: string;
}

export function validBankDetails(details: BankDetails): boolean {
  return /^[A-Za-z][A-Za-z .'-]{1,118}[A-Za-z.]$/.test(details.accountHolderName.trim()) &&
    /^[A-Z]{4}0[A-Z0-9]{6}$/.test(details.ifsc) && /^\d{9,18}$/.test(details.accountNumber) &&
    details.accountNumber === details.confirmAccountNumber;
}

export function createBankAccountLinkApi(client: PaymentsClient) {
  return {
    async start() {
      const response = await client.request({ method: 'POST', path: '/v1/bank-account/change-requests' });
      const challenge = response as { changeRequestId?: string; status?: string; expiresAt?: string;
        stepUp?: { method?: string; phoneNumberHint?: string } } | null;
      if (!challenge || typeof challenge.changeRequestId !== 'string' ||
        !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(challenge.changeRequestId) ||
        challenge.status !== 'PENDING_STEP_UP' || typeof challenge.expiresAt !== 'string' ||
        !Number.isFinite(Date.parse(challenge.expiresAt)) || challenge.stepUp?.method !== 'FIREBASE_PHONE_REAUTH' ||
        typeof challenge.stepUp.phoneNumberHint !== 'string') {
        throw new PaymentsApiError('INVALID_RESPONSE', 'Invalid bank verification request', 0);
      }
      return { id: challenge.changeRequestId, expiresAt: Date.parse(challenge.expiresAt), phoneHint: challenge.stepUp.phoneNumberHint };
    },
    async confirm(id: string, details: BankDetails) {
      return parseBankAccount(await client.request({ method: 'POST',
        path: `/v1/bank-account/change-requests/${encodeURIComponent(id)}/confirm`,
        body: { ...details, accountHolderName: details.accountHolderName.trim() },
      }));
    },
  };
}

function signedInUser(uid: string) {
  const user = getAuth().currentUser;
  if (!user || user.uid !== uid) throw new PaymentsApiError('NOT_SIGNED_IN', 'Driver session changed', 401);
  return user;
}

/** Do not automatically replay a request that can supersede an existing bank challenge. */
export function getBankAccountLinkApi(uid: string) {
  const baseUrl = env.PAYMENTS_API_BASE_URL;
  if (!baseUrl) throw new PaymentsApiError('PAYOUT_PROVIDER_NOT_CONFIGURED', 'Bank linking unavailable', 503);
  return createBankAccountLinkApi(createPaymentsClient({ baseUrl, maxAttempts: 1,
    timeoutMs: env.REQUEST_TIMEOUT_MS,
    getToken: async () => {
      const token = await getIdToken(signedInUser(uid), true);
      signedInUser(uid);
      return token;
    },
  }));
}

export function sendBankAccountOtp(uid: string): Promise<{ verificationId: string; code: string }> {
  const phone = signedInUser(uid).phoneNumber;
  if (!phone) return Promise.reject(new PaymentsApiError('BANK_PHONE_REQUIRED', 'Registered phone missing', 400));
  // Unlike signing in with a phone number, verification alone never switches the current account.
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new PaymentsApiError('TIMEOUT', 'OTP delivery timed out', 0)), 60_000);
    try {
      // A login SMS may have just been consumed. This explicit bank step-up needs a fresh code.
      verifyPhoneNumber(getAuth(), phone, 0, true).on('state_changed', snapshot => {
        if (snapshot.error || snapshot.verificationId) clearTimeout(timer);
        if (snapshot.error) reject(snapshot.error);
        else if (snapshot.verificationId) resolve({ verificationId: snapshot.verificationId, code: snapshot.code ?? '' });
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

export async function reauthenticateBankAccount(uid: string, verificationId: string, code: string) {
  const credential = PhoneAuthProvider.credential(verificationId, code);
  const result = await reauthenticateWithCredential(signedInUser(uid), credential);
  if (result.user.uid !== uid) throw new PaymentsApiError('NOT_SIGNED_IN', 'Driver session changed', 401);
  signedInUser(uid);
}
