'use client';
import React, { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Card, CardHeader } from '@/components/ui/Card/Card';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { Loader } from '@/components/ui/Loader/Loader';
import { ErrorState } from '@/components/ui/ErrorState/ErrorState';
import { getReviewDriver, reviewVehicle } from '@/services/onboardingService';
import { dateLabel, displayName, requiredEvidenceVerified } from '@/services/reviewRules';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { ReviewAction } from '@/features/onboarding/ReviewAction';
import { ReviewHistory } from '@/features/onboarding/ReviewHistory';
import { StatusBadge } from '@/features/onboarding/StatusBadge';
import { EvidenceList } from '@/features/onboarding/EvidenceList';
import m from '@/components/ui/shared/module.module.css';
import styles from './VehicleDetailPage.module.css';
export default function VehicleDetailPage({ vehicleId, driverId }: { vehicleId: string; driverId?: string }) {
  const router = useRouter();
  const fetcher = useCallback(() => getReviewDriver('VEHICLE', vehicleId, driverId), [vehicleId, driverId]);
  const { data: raw, loading, error, refresh } = useReviewData(fetcher);
  if (loading) return <AdminLayout pageTitle="Vehicle Detail"><Loader fullPage /></AdminLayout>;
  const item = raw?.vehicles.find(vehicle => vehicle.id === vehicleId);
  if (error || !raw || !item) return <AdminLayout pageTitle="Vehicle Detail"><ErrorState description={error ?? 'Vehicle not found for this driver.'}
    onRetry={() => { void refresh(); }} /></AdminLayout>;
  const vehicle = { ...item, driverId: raw.id, driverName: displayName(raw), driverPhone: raw.user.phone ?? '—',
    registeredAt: dateLabel(item.createdAt) };
  const isDisabled = !vehicle.active;
  const requirements = raw.reviewPolicy.requiredVehicleDocumentsByCategory[vehicle.category];
  const documentsReady = requiredEvidenceVerified(requirements, vehicle.documents);
  const reviewable = ['SUBMITTED', 'IN_REVIEW'].includes(vehicle.status);
  return (
    <AdminLayout pageTitle={`Vehicle — ${vehicle.registrationNumber}`}>
      <div className={m.detailPage} style={{ opacity: isDisabled ? 0.92 : 1 }}>
        {/* Header */}
        <div className={m.detailHeader}>
          <button className={m.backBtn} onClick={() => router.push('/vehicles')}><ArrowLeft size={16} /> Vehicles</button>
          <div>
            <h2 className={m.detailTitle} style={{ fontFamily: 'monospace', letterSpacing: '0.03em' }}>{vehicle.registrationNumber}</h2>
            <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>{vehicle.makeModel}</p>
          </div>
          <div className={m.detailHeaderRight}>
            <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
            <ReviewAction title="Begin vehicle review" description="Move this submitted vehicle into review."
              disabled={vehicle.status !== 'SUBMITTED'} action={reason => reviewVehicle(vehicle.id, 'IN_REVIEW', reason)} onRefresh={refresh} />
            <ReviewAction title="Verify vehicle" description="Verify this vehicle only after its required evidence has been individually reviewed."
              variant="primary" disabled={!reviewable || !documentsReady}
              action={reason => reviewVehicle(vehicle.id, 'VERIFIED', reason)} onRefresh={refresh} />
            <ReviewAction title="Reject / return for correction" description="Reject this submission and let the driver replace incorrect evidence."
              variant="danger" disabled={!reviewable}
              action={reason => reviewVehicle(vehicle.id, 'REJECTED', reason)} onRefresh={refresh} />
          </div>
        </div>

        {/* Status Banner if disabled */}
        {isDisabled && (
          <div className={styles.disabledBanner}>
            <span>⚠️ This vehicle is currently <strong>Disabled</strong> and not available for operations.</span>
          </div>
        )}

        <div className={m.detailGrid}>
          {/* Left */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            {/* Vehicle Info */}
            <Card>
              <CardHeader title="Vehicle Information" />
              <div className={m.infoGrid}>
                <div className={m.infoItem}><span className={m.infoLabel}>Vehicle ID</span><span className={m.infoValue}><span className={m.cellId}>{vehicle.id}</span></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Registration No.</span><span className={m.infoValue} style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 'var(--font-size-md)' }}>{vehicle.registrationNumber}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Category</span><span className={m.infoValue}><Badge variant="neutral">{vehicle.category}</Badge></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Make & Model</span><span className={m.infoValue}>{vehicle.makeModel}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Year</span><span className={m.infoValue}>Not provided</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Color</span><span className={m.infoValue}>Not provided</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Capacity</span><span className={m.infoValue}>Not provided</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Registered</span><span className={m.infoValue}>{vehicle.registeredAt}</span></div>
              </div>
            </Card>

            {/* Driver info */}
            <Card>
              <CardHeader title="Assigned Driver" action={
                <Button size="sm" variant="outline" onClick={() => router.push(`/drivers/${vehicle.driverId}`)} rightIcon={<ExternalLink size={12} />}>View Driver</Button>
              } />
              <div className={m.infoGrid}>
                <div className={m.infoItem}><span className={m.infoLabel}>Driver ID</span><span className={m.infoValue}><span className={m.cellId}>{vehicle.driverId}</span></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Name</span><span className={m.infoValue}>{vehicle.driverName}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Phone</span><span className={m.infoValue}>{vehicle.driverPhone}</span></div>
              </div>
            </Card>

            <EvidenceList key={vehicle.id} kind="VEHICLE" documents={vehicle.documents} required={requirements}
              reviewable={reviewable} onRefresh={refresh} />
            <Card><CardHeader title="Vehicle Images" description="Images are shown with the submitted evidence above." />
              <p>Only actual submitted evidence is available. No placeholder photographs are used.</p>
            </Card>
          </div>

          {/* Right */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            <Card>
              <CardHeader title="Verification Status" />
              {vehicle.rejectionReason && <p role="alert">{vehicle.rejectionReason}</p>}
              <p>Verified vehicle identity is locked. Replacement and activation remain backend controlled.</p>
              {!documentsReady && <p>All required latest documents must be clean-scanned and verified before vehicle verification.</p>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className={m.infoItem}><span className={m.infoLabel}>Verification</span><span className={m.infoValue}><StatusBadge status={vehicle.status} /></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Operational</span><span className={m.infoValue}><Badge variant={vehicle.active ? "success" : "neutral"} dot>{vehicle.active ? "Active" : "Inactive"}</Badge></span></div>
                {vehicle.verifiedAt && <div className={m.infoItem}><span className={m.infoLabel}>Verified On</span><span className={m.infoValue}>{vehicle.verifiedAt}</span></div>}
              </div>
            </Card>

            <Card>
              <CardHeader title="Document Health" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                {['VERIFIED', 'QUARANTINED', 'REJECTED', 'PENDING_UPLOAD'].map((s) => {
                  const count = vehicle.documents.filter((d) => d.status === s).length;
                  if (count === 0) return null;
                  const colors = { VERIFIED: 'var(--color-success-600)', REJECTED: 'var(--color-danger-600)', QUARANTINED: 'var(--color-warning-600)', PENDING_UPLOAD: 'var(--color-danger-600)' };
                  return (
                    <div key={s} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', textTransform: 'capitalize' }}>{s}</span>
                      <span style={{ fontWeight: 700, color: colors[s as keyof typeof colors] }}>{count}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
        <ReviewHistory driver={raw} />
      </div>
    </AdminLayout>
  );
}
