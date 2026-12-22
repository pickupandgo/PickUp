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
const PAGE_SIZE = 10;
const VEHICLE_CATEGORIES = ['TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER', 'MINI_TRUCK', 'PICKUP_TRUCK', 'LIGHT_THREE_WHEELER', 'HEAVY_PICKUP_TRUCK', 'PASSENGER_BIKE', 'PASSENGER_AUTO'];
export default function VehiclesListPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [verifyFilter, setVerifyFilter] = useState('all');
  const [opsFilter, setOpsFilter] = useState('all');
  const [page, setPage] = useState(1);
  const fetcher = useCallback(() => getDrivers(), []);
  const { data, loading, error, refresh } = useReviewData(fetcher);
  const vehicles = (data ?? []).flatMap(driver => driver.vehicles.map(vehicle => ({
    ...vehicle, driverId: driver.id, driverName: displayName(driver), driverPhone: driver.user.phone ?? '—',
    registeredAt: dateLabel(vehicle.createdAt), operationalStatus: vehicle.active ? 'enabled' : 'disabled',
  }))).filter(vehicle =>
    (categoryFilter === 'all' || vehicle.category === categoryFilter) &&
    (verifyFilter === 'all' || vehicle.status === verifyFilter) &&
    (opsFilter === 'all' || vehicle.operationalStatus === opsFilter) &&
    [vehicle.registrationNumber, vehicle.driverName, vehicle.driverPhone, vehicle.id].join(' ').toLowerCase().includes(search.toLowerCase()));
  const safePage = Math.min(page, Math.max(1, Math.ceil(vehicles.length / PAGE_SIZE)));
  const paginated = vehicles.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  return (
    <AdminLayout pageTitle="Vehicles">
      {loading ? (
        <PageSkeleton rows={8} showToolbar />
      ) : error ? <ErrorState description={error} onRetry={() => { void refresh(); }} /> : (
      <div className={m.page}>
        <div className={m.pageHeader}>
          <div>
            <h2 className={m.pageTitle}>Vehicles</h2>
            <p className={m.pageSubtitle}>Live vehicle queue · latest vehicle per driver in the latest 100 driver records. History is available in Driver details.</p>
          </div>
        </div>

        <Button size="sm" variant="secondary" onClick={() => { void refresh(); }}>Refresh</Button>
        <div className={m.toolbar}>
          <div className={m.toolbarLeft}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, color: 'var(--color-text-tertiary)', pointerEvents: 'none' }} />
              <input className={m.filterSelect} style={{ paddingLeft: 36, width: '100%' }} placeholder="Search vehicle, driver…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search vehicles" />
              {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 10, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--color-text-tertiary)' }} aria-label="Clear search"><X size={14} /></button>}
            </div>
          </div>
          <div className={m.toolbarRight}>
            <select className={m.filterSelect} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter category">
              <option value="all">All Categories</option>
              {VEHICLE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className={m.filterSelect} value={verifyFilter} onChange={(e) => setVerifyFilter(e.target.value)} aria-label="Filter verification">
              <option value="all">All Verification</option>
              <option value="VERIFIED">Verified</option>
              <option value="SUBMITTED">Submitted</option><option value="DRAFT">Draft</option><option value="IN_REVIEW">In review</option>
              <option value="REJECTED">Rejected</option><option value="REVOKED">Revoked</option>
            </select>
            <select className={m.filterSelect} value={opsFilter} onChange={(e) => setOpsFilter(e.target.value)} aria-label="Filter operational">
              <option value="all">All Operational</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        </div>

        <div className={m.tableCard}>
          {vehicles.length === 0 ? (
            <EmptyState title="No vehicles found" description="Try adjusting your search or filters." />
          ) : (
            <>
              <div className={`${m.tableWrap} admin-table-wrap`}>
                <table>
                  <thead>
                    <tr>
                      <th>Vehicle</th>
                      <th>Category</th>
                      <th>Driver</th>
                      <th>Capacity</th>
                      <th>Year</th>
                      <th>Verification</th>
                      <th>Operational</th>
                      <th>Registered</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((v) => (
                      <tr key={v.id} style={{ opacity: v.operationalStatus === 'disabled' ? 0.7 : 1 }}>
                        <td>
                          <div className={m.cellAvatar}>
                            <div className={m.avatarCircle} style={{ background: 'var(--color-warning-50)', color: 'var(--color-warning-700)', fontSize: 'var(--font-size-xs)', letterSpacing: '-0.04em' }}>
                              {v.registrationNumber.slice(-4)}
                            </div>
                            <div>
                              <div className={m.cellPrimary} style={{ fontFamily: 'monospace', fontWeight: 700, letterSpacing: '0.02em' }}>{v.registrationNumber}</div>
                              <div className={m.cellSecondary}>{v.makeModel}</div>
                            </div>
                          </div>
                        </td>
                        <td><Badge variant="neutral">{v.category}</Badge></td>
                        <td>
                          <div className={m.cellPrimary}>{v.driverName}</div>
                          <div className={m.cellSecondary}>{v.driverPhone}</div>
                        </td>
                        <td>Not provided</td>
                        <td style={{ color: 'var(--color-text-secondary)' }}>Not provided</td>
                        <td><StatusBadge status={v.status} /></td>
                        <td><Badge variant={v.active ? "success" : "neutral"}>{v.active ? "Active" : "Inactive"}</Badge></td>
                        <td style={{ color: 'var(--color-text-secondary)' }}>{v.registeredAt}</td>
                        <td>
                          <div className={m.actionCell}>
                            <Button size="sm" variant="ghost" onClick={() => router.push(`/vehicles/${v.id}?driverId=${v.driverId}`)} leftIcon={<Eye size={14} />}>View</Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={m.resultCount}><span>{vehicles.length} vehicle{vehicles.length !== 1 ? 's' : ''} found</span></div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={vehicles.length} onPageChange={setPage} />
            </>
          )}
        </div>
      </div>
      )}

    </AdminLayout>
  );
}
