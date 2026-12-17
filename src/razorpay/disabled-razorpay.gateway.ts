import { paymentProviderDisabled } from './razorpay-availability';
import { RazorpayGateway } from './razorpay.gateway';

export class DisabledRazorpayGateway extends RazorpayGateway {
  createOrder(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }

  findOrderByReceipt(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }

  fetchPayment(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }

  capturePayment(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }

  fetchOrderPayments(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }

  fetchOrder(): Promise<never> {
    return Promise.reject(paymentProviderDisabled());
  }
}
