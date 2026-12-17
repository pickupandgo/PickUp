import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config';
import { DisabledRazorpayGateway } from './disabled-razorpay.gateway';
import { RazorpayHttpGateway } from './razorpay-http.gateway';
import { RazorpayGateway } from './razorpay.gateway';

@Module({
  providers: [
    {
      provide: RazorpayGateway,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): RazorpayGateway =>
        config.razorpay ? new RazorpayHttpGateway(config) : new DisabledRazorpayGateway(),
    },
  ],
  exports: [RazorpayGateway],
})
export class RazorpayModule {}
