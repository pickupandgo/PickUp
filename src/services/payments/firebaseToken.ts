import { getAuth, getIdToken } from '@react-native-firebase/auth';
import { PaymentsApiError } from './paymentsErrors';

/**
 * The signed-in driver's Firebase ID token for the payments backend. The SDK caches it and
 * refreshes it when it is close to expiry; `forceRefresh` fetches a new one.
 */
export async function getFirebaseIdToken(
  forceRefresh: boolean,
  expectedUid?: string,
): Promise<string> {
  const user = getAuth().currentUser;
  if (!user || (expectedUid !== undefined && user.uid !== expectedUid)) {
    throw new PaymentsApiError('NOT_SIGNED_IN', 'Not signed in', 401);
  }
  const token = await getIdToken(user, forceRefresh);
  if (expectedUid !== undefined && getAuth().currentUser?.uid !== expectedUid) {
    throw new PaymentsApiError('NOT_SIGNED_IN', 'Sign-in changed', 401);
  }
  return token;
}

/** The signed-in driver's phone number, used only to prefill Razorpay Checkout. */
export function getSignedInPhoneNumber(): string | undefined {
  return getAuth().currentUser?.phoneNumber ?? undefined;
}
