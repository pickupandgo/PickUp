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
import { getDriver, decideDriver } from '@/services/onboardingService';
import { approvalBlockers, dateLabel, displayName, label } from '@/services/reviewRules';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { ReviewAction } from '@/features/onboarding/ReviewAction';
import { ReviewHistory } from '@/features/onboarding/ReviewHistory';
import { StatusBadge } from '@/features/onboarding/StatusBadge';
import { PartnerDeletionPanel } from './PartnerDeletionPanel';
import m from '@/components/ui/shared/module.module.css';
export default function DriverDetailPage({ driverId }: { driverId: string }) {
  const router = useRouter();
  const fetcher = useCallback(() => getDriver(driverId), [driverId]);
  const { data: raw, loading, error, refresh } = useReviewData(fetcher);
  if (loading) return <AdminLayout pageTitle="Driver Detail"><Loader fullPage /></AdminLayout>;
  if (error || !raw) return <AdminLayout pageTitle="Driver Detail"><ErrorState description={error ?? 'Driver unavailable'} onRetry={() => { void refresh(); }} /></AdminLayout>;
  const blockers = approvalBlockers(raw);
  const driver = { ...raw, name: displayName(raw), phone: raw.user.phone ?? '—',
    registeredAt: dateLabel(raw.createdAt), lastTripDate: null,
    kycId: raw.kycApplications[0]?.id, kycStatus: raw.kycApplications[0]?.status,
    vehicleId: raw.vehicles[0]?.id, vehicleNumber: raw.vehicles[0]?.registrationNumber ?? '—',
    vehicleCategory: raw.vehicles[0]?.category ?? '—',
  };
  return (
    <AdminLayout pageTitle={`Driver — ${driver.name}`}>
      <div className={m.detailPage}>
        {/* Header */}
        <div className={m.detailHeader}>
          <button className={m.backBtn} onClick={() => router.push('/drivers')}><ArrowLeft size={16} /> Drivers</button>
          <h2 className={m.detailTitle}>{driver.name}</h2>
          <div className={m.detailHeaderRight}>
            <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
            {!raw.partnerDeletedAt && (['APPROVE', 'REJECT', 'CORRECTION', 'SUSPEND'] as const).map(decision =>
              <ReviewAction key={decision} title={decision === 'CORRECTION' ? 'Request correction' : label(decision) + ' driver'}
                description="This audited decision is enforced by the backend. Approval does not prove dispatch engine readiness."
                variant={decision === 'APPROVE' ? 'primary' : decision === 'REJECT' || decision === 'SUSPEND' ? 'danger' : 'secondary'}
                disabled={decision === 'APPROVE' ? blockers.length > 0 || raw.approvalStatus === 'APPROVED' : decision === 'SUSPEND' && raw.approvalStatus === 'SUSPENDED'}
                action={reason => decideDriver(raw.id, decision, reason)} onRefresh={refresh} />)}
          </div>
        </div>

        {/* Existing summary card layout with actual onboarding state. */}
        <div className={m.statBoxes}>
          {[
            { label: 'Account', value: raw.user.status },
            { label: 'Driver', value: raw.partnerDeletedAt ? 'Access closed' : raw.approvalStatus },
            { label: 'KYC', value: driver.kycStatus ?? 'Not submitted' },
            { label: 'Vehicle', value: raw.vehicles[0]?.status ?? 'Not submitted' },
          ].map((s) => (
            <div key={s.label} className={m.statBox}>
              <div className={m.statBoxValue}>{s.value}</div>
              <div className={m.statBoxLabel}>{s.label}</div>
            </div>
          ))}
        </div>

        <div className={m.detailGrid}>
          {/* Left */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            {/* Profile */}
            <Card>
              <CardHeader title="Driver Profile" />
              <div className={m.infoGrid}>
                <div className={m.infoItem}><span className={m.infoLabel}>Driver ID</span><span className={m.infoValue}><span className={m.cellId}>{driver.id}</span></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Name</span><span className={m.infoValue}>{driver.name}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Phone</span><span className={m.infoValue}>{driver.phone}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Email</span><span className={m.infoValue}>{driver.email ?? '—'}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Language</span><span className={m.infoValue}>Not provided</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>City</span><span className={m.infoValue}>{driver.city ?? '—'}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Registered</span><span className={m.infoValue}>{driver.registeredAt}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Last Trip</span><span className={m.infoValue}>{driver.lastTripDate ?? '—'}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Account Status</span><span className={m.infoValue}><StatusBadge status={raw.user.status} /></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Online Status</span><span className={m.infoValue}>Not integrated</span></div>
              </div>
            </Card>

            <Card><CardHeader title="Personal Details" /><div className={m.infoGrid}>
              {Object.entries({ 'Date of birth': dateLabel(raw.dateOfBirth), Gender: raw.gender,
                Address: raw.residentialAddress, State: raw.state, 'PIN code': raw.pinCode,
                'Licence (last four)': raw.drivingLicenseLast4, 'Licence expiry': dateLabel(raw.licenceExpiresOn),
                'Licence classes': raw.licenceVehicleClasses.join(', '),
                'Profile complete': raw.profile.detailsComplete ? 'Yes' : 'No',
                'Missing fields': raw.profile.missingFields.join(', ') || 'None' }).map(([key, value]) =>
                <div key={key} className={m.infoItem}><span className={m.infoLabel}>{key}</span><span className={m.infoValue}>{value || '—'}</span></div>)}
            </div></Card>
            {/* Eligibility */}
            <Card>
              <CardHeader title="Eligibility" description="Backend approval prerequisites; dispatch authorization remains server-enforced" />
              <StatusBadge status={raw.approvalStatus} />
              {blockers.length ? <ul>{blockers.map(reason => <li key={reason}>{reason}</li>)}</ul> :
                <p>Displayed prerequisites are met. Only the backend can approve and authorize this driver.</p>}
              <p>Live internal eligibility is not exposed to this browser. Approval alone does not confirm dispatch readiness.</p>
            </Card>
          </div>

          {/* Right */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            {/* KYC Summary */}
            <Card>
              <CardHeader title="KYC Summary" action={
                <Button size="sm" variant="outline" disabled={!driver.kycId} onClick={() => router.push(`/kyc/${driver.kycId}?driverId=${driver.id}`)} rightIcon={<ExternalLink size={12} />}>View KYC</Button>
              } />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <div className={m.infoItem}><span className={m.infoLabel}>KYC ID</span><span className={m.infoValue}><span className={m.cellId}>{driver.kycId}</span></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>KYC Status</span><span className={m.infoValue}><StatusBadge status={driver.kycStatus} /></span></div>
              </div>
            </Card>

            {/* Vehicle Summary */}
            <Card>
              <CardHeader title="Vehicle Summary" action={
                <Button size="sm" variant="outline" disabled={!driver.vehicleId} onClick={() => router.push(`/vehicles/${driver.vehicleId}?driverId=${driver.id}`)} rightIcon={<ExternalLink size={12} />}>View Vehicle</Button>
              } />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <div className={m.infoItem}><span className={m.infoLabel}>Vehicle Number</span><span className={m.infoValue} style={{ fontFamily: 'monospace', fontWeight: 700 }}>{driver.vehicleNumber}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Category</span><span className={m.infoValue}><Badge variant="neutral">{driver.vehicleCategory}</Badge></span></div>
              </div>
            </Card>

            {/* Wallet Summary */}
            <Card>
              <CardHeader title="Wallet Summary" description="Not integrated" />
              <p>Financial data is unavailable in this onboarding integration.</p>
            </Card>
          </div>
        </div>
        <Card><CardHeader title="Onboarding History" />
          {raw.kycApplications.map(app => <p key={app.id}><Button size="sm" variant="ghost"
            onClick={() => router.push(`/kyc/${app.id}?driverId=${raw.id}`)}>KYC · {label(app.status)} · {dateLabel(app.createdAt)}</Button></p>)}
          {raw.vehicles.map(vehicle => <p key={vehicle.id}><Button size="sm" variant="ghost"
            onClick={() => router.push(`/vehicles/${vehicle.id}?driverId=${raw.id}`)}>{vehicle.registrationNumber} · {label(vehicle.status)} · {vehicle.active ? 'Active' : 'Inactive'}</Button></p>)}
          {raw.vehicleChangeRequests.map(change => <p key={change.id}>Replacement {label(change.status)} · {change.reason} · {dateLabel(change.createdAt)}</p>)}
        </Card>
        <ReviewHistory driver={raw} />
        <PartnerDeletionPanel driverId={driverId} onRefresh={refresh} />
      </div>
    </AdminLayout>
  );
}
