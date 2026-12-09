import type { DriverDetails, Evidence, KycDetails } from '../types/onboarding';
export function latestEvidence(documents: Evidence[]) {
  const latest = new Map<string, Evidence>();
  for (const doc of documents) {
    if ((latest.get(doc.documentType)?.version ?? -1) < doc.version) latest.set(doc.documentType, doc);
  }
  return [...latest.values()];
}
export function cleanEvidence(doc: Evidence) {
  return !!doc.scannedAt && !!doc.uploadedAt && ['QUARANTINED', 'VERIFIED'].includes(doc.status);
}
export function requiredEvidenceVerified(required: string[] | undefined, documents: Evidence[]) {
  const latest = latestEvidence(documents);
  return !!required?.length && required.every(type =>
    latest.some(doc => doc.documentType === type && doc.status === 'VERIFIED' && cleanEvidence(doc)));
}
export function canVerifyKyc(driver: DriverDetails, app: KycDetails) {
  const policy = driver.reviewPolicy;
  return policy.enabled && !!policy.version && policy.checklist.length > 0 &&
    app.provider === 'MANUAL_ADMIN_VERIFICATION' && app.status === 'IN_REVIEW' &&
    app.policyVersion === policy.version &&
    requiredEvidenceVerified(policy.requiredKycDocuments, app.documents);
}
export function approvalBlockers(driver: DriverDetails, now = Date.now()) {
  const reasons: string[] = [];
  const kyc = driver.kycApplications[0];
  const active = driver.vehicles.filter(vehicle => vehicle.active);
  if (driver.user.status !== 'ACTIVE') reasons.push('Account is not active');
  if (driver.approvalStatus === 'SUSPENDED' || driver.approvalStatus === 'REJECTED')
    reasons.push('Driver is suspended or rejected');
  if (!driver.profile.detailsComplete || !driver.profile.ageEligible)
    reasons.push('Profile or age requirements are incomplete');
  if (!kyc || kyc.status !== 'VERIFIED' ||
      (kyc.expiresAt && new Date(kyc.expiresAt).getTime() <= now) ||
      !requiredEvidenceVerified(driver.reviewPolicy.requiredKycDocuments, kyc.documents))
    reasons.push('Valid verified KYC and required evidence are needed');
  if (active.length !== 1 || active[0]?.status !== 'VERIFIED' ||
      !requiredEvidenceVerified(driver.reviewPolicy.requiredVehicleDocumentsByCategory[active[0]?.category], active[0]?.documents ?? []))
    reasons.push('An active verified vehicle and its required evidence are needed');
  return reasons; // UI guidance only. Backend approval is always authoritative.
}
export const displayName = (driver: { profileName: string | null; legalName: string | null }) =>
  driver.legalName || driver.profileName || 'Name not provided';
export const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
export const dateLabel = (date: string | null | undefined) => date ? new Date(date).toLocaleString() : '—';
