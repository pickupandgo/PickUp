'use client';
import React, { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, XCircle } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Card, CardHeader } from '@/components/ui/Card/Card';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { Input } from '@/components/ui/Input/Input';
import { Loader } from '@/components/ui/Loader/Loader';
import { ErrorState } from '@/components/ui/ErrorState/ErrorState';
import { getReviewDriver, reviewKyc, verifyKyc } from '@/services/onboardingService';
import { canVerifyKyc, dateLabel, displayName, label } from '@/services/reviewRules';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { ReviewAction } from '@/features/onboarding/ReviewAction';
import { ReviewHistory } from '@/features/onboarding/ReviewHistory';
import { StatusBadge } from '@/features/onboarding/StatusBadge';
import { EvidenceList } from '@/features/onboarding/EvidenceList';
import m from '@/components/ui/shared/module.module.css';
import styles from './KYCDetailPage.module.css';
export default function KYCDetailPage({ kycId, driverId }: { kycId: string; driverId?: string }) {
  const router = useRouter();
  const fetcher = useCallback(() => getReviewDriver('KYC', kycId, driverId), [kycId, driverId]);
  const { data: raw, loading, error, refresh } = useReviewData(fetcher);
  const [legalName, setLegalName] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  if (loading) return <AdminLayout pageTitle="KYC Review"><Loader fullPage /></AdminLayout>;
  const app = raw?.kycApplications.find(item => item.id === kycId);
  if (error || !raw || !app) return <AdminLayout pageTitle="KYC Review"><ErrorState description={error ?? 'KYC record not found for this driver.'}
    onRetry={() => { void refresh(); }} /></AdminLayout>;
  const record = { ...app, driverId: raw.id, driverName: displayName(raw), driverPhone: raw.user.phone ?? '—',
    vehicleNumber: raw.vehicles[0]?.registrationNumber ?? '—', vehicleCategory: raw.vehicles[0]?.category ?? '—',
    submittedAt: dateLabel(app.createdAt), reviewedAt: app.reviewedAt ? dateLabel(app.reviewedAt) : null,
    correctionRequested: app.status === 'NEEDS_CORRECTION',
  };
  const isLatest = raw.kycApplications[0]?.id === app.id;
  const readyToVerify = isLatest && canVerifyKyc(raw, app);
  const checklistComplete = raw.reviewPolicy.checklist.length > 0 && raw.reviewPolicy.checklist.every(key => checklist[key] === true);
  const isActionable = isLatest && ['PENDING', 'IN_REVIEW', 'VERIFIED'].includes(record.status);
  return (
    <AdminLayout pageTitle={`KYC — ${record.driverName}`}>
      <div className={m.detailPage}>
        {/* Header */}
        <div className={m.detailHeader}>
          <button className={m.backBtn} onClick={() => router.push('/kyc')}><ArrowLeft size={16} /> KYC Verification</button>
          <h2 className={m.detailTitle}>{record.driverName}</h2>
          <div className={m.detailHeaderRight}>
            <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
            <StatusBadge status={record.status} />
            <ReviewAction title="Verify KYC" description="Verify only against the active backend policy and individually verified evidence."
              variant="primary" disabled={!readyToVerify} valid={checklistComplete && legalName.trim().length >= 3 && legalName.trim().length <= 120}
              action={reason => verifyKyc(record.id, legalName.trim(), reason,
                Object.fromEntries(raw.reviewPolicy.checklist.map(key => [key, checklist[key] === true])))} onRefresh={refresh}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <Input id="kyc-legal-name" label="Verified legal name" required minLength={3} maxLength={120}
                  value={legalName} onChange={event => setLegalName(event.target.value)} />
                <p>Active policy: {raw.reviewPolicy.version ?? 'Unavailable'}</p>
                {raw.reviewPolicy.checklist.map(key => <label key={key}>
                  <input type="checkbox" checked={checklist[key] === true} onChange={event =>
                    setChecklist(previous => ({ ...previous, [key]: event.target.checked }))} /> {label(key)}
                </label>)}
              </div>
            </ReviewAction>
            <ReviewAction title="Request correction" description="The driver must correct and resubmit the specified evidence."
              disabled={!isActionable} action={reason => reviewKyc(record.id, 'NEEDS_CORRECTION', reason)} onRefresh={refresh} />
            <ReviewAction title="Reject KYC" description="Reject this KYC application with an audited reason."
              variant="danger" disabled={!isActionable} action={reason => reviewKyc(record.id, 'REJECTED', reason)} onRefresh={refresh} />
          </div>
        </div>

        <div className={m.detailGrid}>
          {/* Left — Driver info + Docs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            {/* Driver Info */}
            <Card>
              <CardHeader title="Driver Information" />
              <div className={m.infoGrid}>
                <div className={m.infoItem}><span className={m.infoLabel}>Driver ID</span><span className={m.infoValue}><span className={m.cellId}>{record.driverId}</span></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Name</span><span className={m.infoValue}>{record.driverName}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Phone</span><span className={m.infoValue}>{record.driverPhone}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Vehicle Number</span><span className={m.infoValue} style={{ fontFamily: 'monospace', fontWeight: 700 }}>{record.vehicleNumber}</span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Vehicle Category</span><span className={m.infoValue}><Badge variant="neutral">{record.vehicleCategory}</Badge></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Submitted</span><span className={m.infoValue}>{record.submittedAt}</span></div>
              </div>
            </Card>

            <EvidenceList key={record.id} kind="KYC" documents={record.documents}
              required={raw.reviewPolicy.requiredKycDocuments} reviewable={record.status === 'IN_REVIEW'} onRefresh={refresh} />
          </div>

          {/* Right — Status + Review info */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            <Card>
              <CardHeader title="KYC Status" />
              {!readyToVerify && <p>Verification requires an IN REVIEW application, the current enabled policy, and every required latest document verified.</p>}
              <p>Policy: {record.policyVersion ?? 'Unavailable'} · Provider: {label(record.provider)}</p>
              <p>Expires: {dateLabel(record.expiresAt)}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className={m.infoItem}><span className={m.infoLabel}>Overall Status</span><span className={m.infoValue}><StatusBadge status={record.status} /></span></div>
                <div className={m.infoItem}><span className={m.infoLabel}>Submitted</span><span className={m.infoValue}>{record.submittedAt}</span></div>
                {record.reviewedAt && <div className={m.infoItem}><span className={m.infoLabel}>Reviewed</span><span className={m.infoValue}>{record.reviewedAt}</span></div>}
                {record.rejectionReason && (
                  <div className={styles.rejectBanner}>
                    <XCircle size={14} />
                    <span>{record.rejectionReason}</span>
                  </div>
                )}
                {record.correctionRequested && (
                  <div className={styles.correctionBanner}>
                    <span>Correction Requested</span>
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader title="Document Summary" />
              <div className={styles.docSummary}>
                {['VERIFIED', 'QUARANTINED', 'REJECTED'].map((s) => {
                  const count = record.documents.filter((d) => d.status === s).length;
                  const colors = { VERIFIED: 'var(--color-success-600)', QUARANTINED: 'var(--color-warning-600)', REJECTED: 'var(--color-danger-600)' };
                  return (
                    <div key={s} className={styles.summaryItem}>
                      <span className={styles.summaryCount} style={{ color: colors[s as keyof typeof colors] }}>{count}</span>
                      <span className={styles.summaryLabel}>{s.charAt(0).toUpperCase() + s.slice(1)}</span>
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
