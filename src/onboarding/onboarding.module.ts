import { Module } from '@nestjs/common';
import { OnboardingController } from './onboarding.controller';
import {
  AdminOnboardingController,
  InternalEligibilityController,
} from './admin-onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { DocumentStorageService } from './document-storage.service';
import { GuardDutyScanController } from './guardduty-scan.controller';
import { GuardDutyScanService } from './guardduty-scan.service';
import { DriverDeletionController, PartnerDeletionController } from './partner-deletion.controller';
import { PartnerDeletionService } from './partner-deletion.service';
@Module({
  controllers: [
    OnboardingController,
    AdminOnboardingController,
    InternalEligibilityController,
    GuardDutyScanController,
    PartnerDeletionController,
    DriverDeletionController,
  ],
  providers: [OnboardingService, DocumentStorageService, GuardDutyScanService, PartnerDeletionService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
