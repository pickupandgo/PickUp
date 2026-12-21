import type { DriverOnboardingSummary } from './DriverOnboardingService';
import { editableVehicle } from './onboardingPresentation';

import { savedOption } from './vehicleOptions';

export function checklist(summary: DriverOnboardingSummary) {
  const vehicle = editableVehicle(summary.vehicles) ?? summary.activeVehicle;
  const profile = summary.profile?.detailsComplete ?? summary.profileComplete;
  const category =
    !!vehicle ||
    (summary.availableVehicleVariants !== undefined
      ? !!savedOption(summary)
      : !!summary.selectedVehicleCategory ||
        summary.availableVehicleCategories === undefined);
  const identity = summary.kyc?.status;
  const submitted = identity === 'IN_REVIEW' || identity === 'VERIFIED';
  const personal = profile && (category || submitted);
  const sent =
    !!vehicle &&
    ['SUBMITTED', 'IN_REVIEW', 'VERIFIED'].includes(vehicle.status);
  const identityFix = identity === 'NEEDS_CORRECTION';
  const vehicleFix = vehicle?.status === 'REJECTED';
  const blocked =
    identity === 'PROVIDER_UNAVAILABLE' ||
    identity === 'EXPIRED' ||
    identity === 'REJECTED' ||
    summary.capabilities?.manualKycEnabled === false;
  const complete = [true, personal, submitted, sent];
  const progress = complete.filter(Boolean).length;
  const next: 'PROFILE' | 'CATEGORY' | 'KYC' | 'VEHICLE' | 'STATUS' = !profile
    ? 'PROFILE'
    : !personal
    ? 'CATEGORY'
    : identityFix
    ? 'KYC'
    : vehicleFix
    ? 'VEHICLE'
    : !submitted
    ? blocked
      ? 'STATUS'
      : 'KYC'
    : !sent
    ? 'VEHICLE'
    : 'STATUS';
  const correction = identityFix || vehicleFix;
  const reviewing = progress === 4;
  const number =
    next === 'PROFILE' || next === 'CATEGORY' ? 2 : next === 'KYC' ? 3 : 4;
  const reason = identityFix
    ? summary.kyc?.rejectionReason
    : vehicleFix
    ? vehicle?.rejectionReason
    : null;
  return {
    vehicle,
    complete,
    progress,
    next,
    number,
    correction,
    reviewing,
    reason,
    identityFix,
    vehicleFix,
    action:
      next === 'STATUS'
        ? 'View status'
        : correction
        ? 'Review corrections'
        : 'Continue to step ' + number,
  };
}
