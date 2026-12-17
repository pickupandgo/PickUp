import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error';
import { ErrorCode } from '../common/errors/error-codes';
import type { AppConfig } from '../config/app-config';

export function paymentProviderDisabled(): AppError {
  return new AppError(
    ErrorCode.PAYMENT_PROVIDER_DISABLED,
    HttpStatus.SERVICE_UNAVAILABLE,
    'Online payment services are currently unavailable',
  );
}

export function requireRazorpay(config: AppConfig): NonNullable<AppConfig['razorpay']> {
  if (!config.razorpay) {
    throw paymentProviderDisabled();
  }
  return config.razorpay;
}
