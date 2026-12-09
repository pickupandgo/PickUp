'use client';
import React, { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, Eye } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { EmptyState } from '@/components/ui/EmptyState/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState/ErrorState';
import { PageSkeleton } from '@/components/ui/PageSkeleton/PageSkeleton';
import { Pagination } from '@/components/ui/Pagination/Pagination';
import { getDrivers } from '@/services/onboardingService';
import { dateLabel, displayName } from '@/services/reviewRules';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { StatusBadge } from '@/features/onboarding/StatusBadge';
import m from '@/components/ui/shared/module.module.css';
import styles from './KYCListPage.module.css';
const PAGE_SIZE = 10;
const initials = (name: string) => name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase();
const STATUS_TABS = [{ label: 'All', value: 'all' }, { label: 'Pending', value: 'pending' },
  { label: 'Verified', value: 'approved' }, { label: 'Rejected / correction', value: 'rejected' }];
export default function KYCListPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('all');
  const [page, setPage] = useState(1);
  const fetcher = useCallback(() => getDrivers(), []);
  const { data, loading, error, refresh } = useReviewData(fetcher);
  const all = (data ?? []).flatMap(driver => driver.kycApplications.map(app => ({
    ...app, driverId: driver.id, driverName: displayName(driver), driverPhone: driver.user.phone ?? '—',
    vehicleNumber: driver.vehicles[0]?.registrationNumber ?? '—', vehicleCategory: driver.vehicles[0]?.category ?? '—',
    submittedAt: dateLabel(app.createdAt),
    group: app.status === 'VERIFIED' ? 'approved' : ['REJECTED', 'NEEDS_CORRECTION'].includes(app.status) ? 'rejected' : 'pending',
  })));
  const counts: Record<string, number> = { all: all.length, pending: 0, approved: 0, rejected: 0 };
  all.forEach(record => { counts[record.group]++; });
  const records = all.filter(record => (tab === 'all' || record.group === tab) &&
    [record.driverName, record.driverPhone, record.driverId, record.vehicleNumber].join(' ').toLowerCase().includes(search.toLowerCase()));
  const safePage = Math.min(page, Math.max(1, Math.ceil(records.length / PAGE_SIZE)));
  const paginated = records.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  return (
    <AdminLayout pageTitle="KYC Verification">
      {loading ? (
        <PageSkeleton rows={6} showToolbar />
      ) : error ? <ErrorState description={error} onRetry={() => { void refresh(); }} /> : (
      <div className={m.page}>
        <div className={m.pageHeader}>
          <div>
            <h2 className={m.pageTitle}>KYC Verification</h2>
            <p className={m.pageSubtitle}>Live KYC queue · latest 100 drivers. Open a record for authoritative evidence and policy.</p>
          </div>
        </div>

        <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
        {/* Status Tabs */}
        <div className={styles.tabs}>
          {STATUS_TABS.map((t) => (
            <button
              key={t.value}
              className={`${styles.tab} ${tab === t.value ? styles['tab--active'] : ''}`}
              onClick={() => { setTab(t.value); setPage(1); }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className={m.toolbar}>
          <div className={m.toolbarLeft} style={{ maxWidth: 340 }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, color: 'var(--color-text-tertiary)', pointerEvents: 'none' }} />
              <input className={m.filterSelect} style={{ paddingLeft: 36, width: '100%' }} placeholder="Search driver, ID, vehicle…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search KYC" />
              {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 10, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--color-text-tertiary)' }} aria-label="Clear search"><X size={14} /></button>}
            </div>
          </div>
        </div>

        <div className={m.tableCard}>
          {records.length === 0 ? (
            <EmptyState title="No KYC records found" description="Try adjusting your search or status filter." />
          ) : (
            <>
              <div className={`${m.tableWrap} admin-table-wrap`}>
                <table>
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Driver ID</th>
                      <th>Vehicle</th>
                      <th>Category</th>
                      <th>Submitted</th>
                      <th>Documents</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((r) => {
                      return (
                        <tr key={r.id}>
                          <td>
                            <div className={m.cellAvatar}>
                              <div className={m.avatarCircle} style={{ background: 'var(--color-warning-50)', color: 'var(--color-warning-700)' }}>{initials(r.driverName)}</div>
                              <div>
                                <div className={m.cellPrimary}>{r.driverName}</div>
                                <div className={m.cellSecondary}>{r.driverPhone}</div>
                              </div>
                            </div>
                          </td>
                          <td><span className={m.cellId}>{r.driverId}</span></td>
                          <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.vehicleNumber}</td>
                          <td><Badge variant="neutral">{r.vehicleCategory}</Badge></td>
                          <td style={{ color: 'var(--color-text-secondary)' }}>{r.submittedAt}</td>
                          <td>Open review for evidence</td>
                          <td><StatusBadge status={r.status} /></td>
                          <td>
                            <div className={m.actionCell}>
                              <Button size="sm" variant="ghost" onClick={() => router.push(`/kyc/${r.id}?driverId=${r.driverId}`)} leftIcon={<Eye size={14} />}>Review</Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className={m.resultCount}><span>{records.length} record{records.length !== 1 ? 's' : ''} found</span></div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onPageChange={setPage} />
            </>
          )}
        </div>
      </div>
      )}
    </AdminLayout>
  );
}
