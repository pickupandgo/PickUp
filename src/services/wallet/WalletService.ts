import type { WalletBalance, Transaction } from '../../types/wallet';
import { getPaymentsApi } from '../payments';
import type { PaymentsApi } from '../payments/paymentsApi';
import { PaymentsApiError } from '../payments/paymentsErrors';
import { toTransaction, toWalletBalance } from './walletMapping';

export interface TransactionPage {
  readonly items: readonly Transaction[];
  /** Pass to getTransactions for the next (older) page; null when there are no more. */
  readonly nextCursor: string | null;
}

/**
 * Read access to the driver's wallet. Money only moves through the server: recharges go
 * through the payments top-up flow (services/payments/topUpFlow), never through this service.
 */
export interface IWalletService {
  getBalance(): Promise<WalletBalance>;
  getTransactions(cursor?: string): Promise<TransactionPage>;
}

/** Where wallet data comes from in this build. */
export type WalletMode = 'backend' | 'unavailable';

const PAGE_SIZE = 20;

/** The payments + wallet backend (PAYMENTS_API_BASE_URL). */
export class BackendWalletService implements IWalletService {
  constructor(private readonly api: PaymentsApi) {}

  async getBalance(): Promise<WalletBalance> {
    return toWalletBalance(await this.api.getWallet());
  }

  async getTransactions(cursor?: string): Promise<TransactionPage> {
    const page = await this.api.listTransactions({ limit: PAGE_SIZE, cursor });
    return {
      items: page.items.map(toTransaction),
      nextCursor: page.nextCursor,
    };
  }
}

/** Builds without a payments backend. Never falls back to sample data. */
export class UnavailableWalletService implements IWalletService {
  async getBalance(): Promise<WalletBalance> {
    throw notConfigured();
  }

  async getTransactions(): Promise<TransactionPage> {
    throw notConfigured();
  }
}

function notConfigured(): PaymentsApiError {
  return new PaymentsApiError(
    'NOT_CONFIGURED',
    'Payments backend is not configured',
    0,
  );
}

export class WalletService {
  private static instance: IWalletService | undefined;

  static getMode(): WalletMode {
    if (getPaymentsApi()) {
      return 'backend';
    }
    return 'unavailable';
  }

  static getInstance(): IWalletService {
    if (!WalletService.instance) {
      const api = getPaymentsApi();
      if (api) {
        WalletService.instance = new BackendWalletService(api);
      } else {
        WalletService.instance = new UnavailableWalletService();
      }
    }
    return WalletService.instance;
  }
}
