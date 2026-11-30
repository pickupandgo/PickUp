import AsyncStorage from '@react-native-async-storage/async-storage';
import { UUID_PATTERN } from './responseChecks';

export interface WalletRechargeReference {
  readonly paymentId: string;
  readonly amountPaise: number;
}

function storageKey(uid: string): string {
  return 'wallet:last-recharge:' + encodeURIComponent(uid);
}

export function rememberWalletRecharge(
  uid: string,
  reference: WalletRechargeReference,
) {
  return AsyncStorage.setItem(storageKey(uid), JSON.stringify(reference));
}

export async function readWalletRecharge(
  uid: string,
): Promise<WalletRechargeReference | null> {
  const saved = await AsyncStorage.getItem(storageKey(uid));
  if (!saved) return null;
  try {
    const value: Partial<WalletRechargeReference> | null = JSON.parse(saved);
    if (
      typeof value?.paymentId !== 'string' ||
      !UUID_PATTERN.test(value.paymentId) ||
      typeof value.amountPaise !== 'number' ||
      !Number.isSafeInteger(value.amountPaise) ||
      value.amountPaise <= 0
    ) {
      return null;
    }
    return { paymentId: value.paymentId, amountPaise: value.amountPaise };
  } catch {
    return null;
  }
}
