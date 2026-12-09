'use client';
import React, { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, Eye } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Button } from '@/components/ui/Button/Button';
import { EmptyState } from '@/components/ui/EmptyState/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState/ErrorState';
import { PageSkeleton } from '@/components/ui/PageSkeleton/PageSkeleton';
import { Pagination } from '@/components/ui/Pagination/Pagination';
import { getDrivers } from '@/services/onboardingService';
import { displayName } from '@/services/reviewRules';
import type { ApprovalStatus } from '@/types/onboarding';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { StatusBadge } from '@/features/onboarding/StatusBadge';
import m from '@/components/ui/shared/module.module.css';
const PAGE_SIZE = 10;
const initials = (name: string) => name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase();
export default function DriversListPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [kycFilter, setKycFilter] = useState('all');
  const [page, setPage] = useState(1);
  const fetcher = useCallback(() => getDrivers(statusFilter === 'all' ? undefined : statusFilter.toUpperCase() as ApprovalStatus), [statusFilter]);
  const { data, loading, error, refresh } = useReviewData(fetcher);
  const drivers = (data ?? []).map(driver => ({ ...driver, name: displayName(driver),
    phone: driver.user.phone ?? '—', vehicleNumber: driver.vehicles[0]?.registrationNumber ?? '—',
    vehicleCategory: driver.vehicles[0]?.category ?? 'Not selected',
    kycStatus: driver.kycApplications[0]?.status ?? null,
  })).filter(driver => [driver.name, driver.phone, driver.id, driver.vehicleNumber].join(' ').toLowerCase().includes(search.toLowerCase()))
    .filter(driver => kycFilter === 'all' || (kycFilter === 'approved' ? driver.kycStatus === 'VERIFIED' :
      kycFilter === 'rejected' ? ['REJECTED', 'NEEDS_CORRECTION'].includes(driver.kycStatus ?? '') :
      !['VERIFIED', 'REJECTED', 'NEEDS_CORRECTION'].includes(driver.kycStatus ?? '')));
  const paginated = drivers.slice((Math.min(page, Math.max(1, Math.ceil(drivers.length / PAGE_SIZE))) - 1) * PAGE_SIZE, Math.min(page, Math.max(1, Math.ceil(drivers.length / PAGE_SIZE))) * PAGE_SIZE);
  return (
    <AdminLayout pageTitle="Drivers">
      {loading ? (
        <PageSkeleton rows={8} showToolbar />
      ) : error ? <ErrorState description={error} onRetry={() => { void refresh(); }} /> : (
      <div className={m.page}>
        <div className={m.pageHeader}>
          <div>
            <h2 className={m.pageTitle}>Drivers</h2>
            <p className={m.pageSubtitle}>Live onboarding queue · latest 100 drivers per selected status. Search filters these loaded records.</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
        </div>

        <div className={m.toolbar}>
          <div className={m.toolbarLeft}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, color: 'var(--color-text-tertiary)', pointerEvents: 'none' }} />
              <input className={m.filterSelect} style={{ paddingLeft: 36, width: '100%' }} placeholder="Search name, phone, ID, vehicle…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search drivers" />
              {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 10, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--color-text-tertiary)' }} aria-label="Clear search"><X size={14} /></button>}
            </div>
          </div>
          <div className={m.toolbarRight}>
            <select className={m.filterSelect} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter status">
              <option value="all">All Status</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
              <option value="rejected">Rejected</option><option value="under_review">Under review</option>
            </select>
            <select className={m.filterSelect} value={kycFilter} onChange={(e) => setKycFilter(e.target.value)} aria-label="Filter KYC">
              <option value="all">All KYC</option>
              <option value="approved">KYC Approved</option>
              <option value="pending">KYC Pending</option>
              <option value="rejected">KYC Rejected</option>
            </select>
            <select className={m.filterSelect} disabled aria-label="Eligibility unavailable"><option>Eligibility: open driver review</option></select>
            <select className={m.filterSelect} disabled aria-label="Online status unavailable"><option>Online: not integrated</option></select>
          </div>
        </div>

        <div className={m.tableCard}>
          {drivers.length === 0 ? (
            <EmptyState title="No drivers found" description="Try adjusting your search or filters." />
          ) : (
            <>
              <div className={`${m.tableWrap} admin-table-wrap`}>
                <table>
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Driver ID</th>
                      <th>Phone</th>
                      <th>Vehicle</th>
                      <th>KYC</th>
                      <th>Online</th>
                      <th>Eligibility</th>
                      <th>Wallet</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div className={m.cellAvatar}>
                            <div className={m.avatarCircle} style={{ background: 'var(--color-success-50)', color: 'var(--color-success-700)' }}>{initials(d.name)}</div>
                            <div>
                              <div className={m.cellPrimary}>{d.name}</div>
                              <div className={m.cellSecondary}>{d.vehicleCategory}</div>
                            </div>
                          </div>
                        </td>
                        <td><span className={m.cellId}>{d.id}</span></td>
                        <td>{d.phone}</td>
                        <td>
                          <div className={m.cellPrimary}>{d.vehicleNumber}</div>
                          <div className={m.cellSecondary}>{d.vehicleCategory}</div>
                        </td>
                        <td><StatusBadge status={d.kycStatus} /></td>
                        <td>Not integrated</td>
                        <td>Backend review required</td>
                        <td>Not integrated</td>
                        <td><StatusBadge status={d.approvalStatus} /></td>
                        <td>
                          <div className={m.actionCell}>
                            <Button size="sm" variant="ghost" onClick={() => router.push(`/drivers/${d.id}`)} leftIcon={<Eye size={14} />}>View</Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={m.resultCount}><span>{drivers.length} driver{drivers.length !== 1 ? 's' : ''} found</span></div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={drivers.length} onPageChange={setPage} />
            </>
          )}
        </div>
      </div>
      )}

    </AdminLayout>
  );
}
