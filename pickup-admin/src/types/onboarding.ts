/** Backend-owned onboarding contracts; no mock status translation. */
export type ApprovalStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type KycStatus = 'PENDING' | 'PROVIDER_UNAVAILABLE' | 'IN_REVIEW' | 'VERIFIED' | 'REJECTED' | 'NEEDS_CORRECTION' | 'EXPIRED' | 'REVOKED';
export type VehicleStatus = 'DRAFT' | 'SUBMITTED' | 'IN_REVIEW' | 'VERIFIED' | 'REJECTED' | 'REVOKED';
export interface Evidence {
  id: string; documentType: string; version: number; contentType: string; sizeBytes: number;
  status: string; rejectionReason: string | null; uploadedAt: string | null;
  scannedAt: string | null; reviewedAt: string | null; createdAt: string;
}
export interface KycApplication {
  id: string; provider: string; status: KycStatus; rejectionReason: string | null;
  policyVersion: string | null; createdAt: string; updatedAt: string;
}
export interface KycDetails extends KycApplication {
  expiresAt: string | null; verifiedAt: string | null; reviewedAt: string | null;
  verificationChecklist: Record<string, boolean> | null; documents: Evidence[];
}
export interface Vehicle {
  id: string; category: string; registrationNumber: string; makeModel: string;
  status: VehicleStatus; active: boolean; rejectionReason: string | null;
  createdAt: string; updatedAt: string;
}
export interface VehicleDetails extends Vehicle {
  verifiedAt: string | null; reviewedAt: string | null; documents: Evidence[];
}
export interface DriverRow {
  id: string; profileName: string | null; legalName: string | null;
  partnerDeletedAt?: string | null;
  approvalStatus: ApprovalStatus; createdAt: string; updatedAt: string;
  user: { phone: string | null; status: string };
  kycApplications: KycApplication[]; vehicles: Vehicle[];
}
export interface DriverDetails extends Omit<DriverRow, 'kycApplications' | 'vehicles'> {
  email: string | null; dateOfBirth: string | null; gender: string | null;
  residentialAddress: string | null; city: string | null; state: string | null;
  pinCode: string | null; drivingLicenseLast4: string | null;
  licenceExpiresOn: string | null; licenceVehicleClasses: string[];
  profile: { detailsComplete: boolean; missingFields: string[]; ageEligible: boolean; minimumAge: number };
  kycApplications: KycDetails[]; vehicles: VehicleDetails[];
  auditTrail: { id: string; actorUserId: string | null; action: string; targetType: string;
    targetId: string; reason: string | null; createdAt: string }[];
  vehicleChangeRequests: { id: string; currentVehicleId: string; replacementVehicleId: string;
    status: string; reason: string; createdAt: string; resolvedAt: string | null }[];
  reviewPolicy: { enabled: boolean; version: string | null; checklist: string[];
    requiredKycDocuments: string[]; requiredVehicleDocumentsByCategory: Record<string, string[]> };
}
export interface AdminSession {
  userId: string; role: 'ADMIN'; authenticatedAt: string | null; signInProvider: string | null;
}
