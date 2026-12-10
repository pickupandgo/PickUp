import { apiClient } from './apiClient';
import type { ApprovalStatus, DriverDetails, DriverRow } from '@/types/onboarding';
export const getDrivers = (status?: ApprovalStatus) =>
  apiClient<DriverRow[]>('/admin/onboarding/drivers?limit=100' + (status ? '&approvalStatus=' + status : ''));
export const getDriver = (id: string) =>
  apiClient<DriverDetails>('/admin/onboarding/drivers/' + encodeURIComponent(id));
export async function getReviewDriver(kind: 'KYC' | 'VEHICLE', id: string, driverId?: string) {
  if (driverId) return getDriver(driverId);
  const queue = await getDrivers();
  const owner = queue.find(driver => kind === 'KYC'
    ? driver.kycApplications.some(app => app.id === id)
    : driver.vehicles.some(vehicle => vehicle.id === id));
  if (!owner) throw new Error('Open this historical record through its Driver details page.');
  return getDriver(owner.id);
}
export const reviewDocument = (kind: 'KYC' | 'VEHICLE', id: string, decision: 'VERIFIED' | 'REJECTED', reason: string) =>
  apiClient('/admin/onboarding/documents/' + kind + '/' + encodeURIComponent(id) + '/review',
    { method: 'PATCH', body: JSON.stringify({ decision, reason }) });
export const downloadDocument = (kind: 'KYC' | 'VEHICLE', id: string) =>
  apiClient<{ url: string; expiresInSeconds: number }>('/admin/onboarding/documents/' + kind + '/' + encodeURIComponent(id) + '/download');
export const verifyKyc = (id: string, legalName: string, reason: string, checklist: Record<string, boolean>) =>
  apiClient('/admin/onboarding/kyc/' + encodeURIComponent(id) + '/verify',
    { method: 'PATCH', body: JSON.stringify({ legalName, reason, checklist }) });
export const reviewKyc = (id: string, decision: 'REJECTED' | 'NEEDS_CORRECTION', reason: string) =>
  apiClient('/admin/onboarding/kyc/' + encodeURIComponent(id) + '/review',
    { method: 'PATCH', body: JSON.stringify({ decision, reason }) });
export const reviewVehicle = (id: string, decision: 'VERIFIED' | 'REJECTED' | 'IN_REVIEW', reason: string) =>
  apiClient('/admin/onboarding/vehicles/' + encodeURIComponent(id) + '/review',
    { method: 'PATCH', body: JSON.stringify({ decision, reason }) });
export const decideDriver = (id: string, decision: 'APPROVE' | 'REJECT' | 'CORRECTION' | 'SUSPEND', reason: string) =>
  apiClient('/admin/onboarding/drivers/' + encodeURIComponent(id) + '/decision',
    { method: 'PATCH', body: JSON.stringify({ decision, reason }) });

export interface PartnerDeletion {
  hasCustomerAccount: boolean;
  request: {
    inboxReference: string;
    verifiedAt: string;
    providerReviewReference: string | null;
    purgeAfter: string | null;
    completedAt: string | null;
  } | null;
}

const deletionPath = (id: string) => '/admin/onboarding/drivers/' + encodeURIComponent(id) + '/deletion';
export const getPartnerDeletion = (id: string) => apiClient<PartnerDeletion>(deletionPath(id));
export const recordPartnerDeletion = (id: string, inboxReference: string, providerReviewReference: string) =>
  apiClient<PartnerDeletion>(deletionPath(id), {
    method: 'POST',
    body: JSON.stringify({ inboxReference, ownershipVerified: true, providerReviewReference: providerReviewReference || undefined }),
  });
export const fulfillPartnerDeletion = (id: string) => apiClient<PartnerDeletion>(deletionPath(id) + '/fulfill', {
  method: 'POST', body: JSON.stringify({ confirmed: true }),
});
