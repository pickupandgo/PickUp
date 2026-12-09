'use client';
import React from 'react';
import { TrendingUp, Package, Truck, MapPin, AlertOctagon, IndianRupee, PieChart, Activity } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Card, CardHeader } from '@/components/ui/Card/Card';
import { Button } from '@/components/ui/Button/Button';
import m from '@/components/ui/shared/module.module.css';
import styles from './DashboardPage.module.css';
export default function DashboardPage() {
  return (
    <AdminLayout pageTitle="Dashboard">
      <div className={m.page}>
        <div className={m.pageHeader}>
          <div>
            <h2 className={m.pageTitle}>Logistics Operations Center</h2>
            <p className={m.pageSubtitle}>Driver onboarding is connected. Financial metrics, trips and reports are not integrated.</p>
          </div>
          <div className={m.pageActions}>
            <select className={m.filterSelect} defaultValue="Today" disabled aria-label="Metrics not integrated">
              <option value="Today">Today</option>
              <option value="Yesterday">Yesterday</option>
              <option value="This Week">This Week</option>
              <option value="This Month">This Month</option>
            </select>
          </div>
        </div>

        {/* KPIs */}
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span className={styles.kpiLabel}>Total Bookings</span>
              <div className={styles.kpiIcon}><Package size={18} /></div>
            </div>
            <div className={styles.kpiValue}>—</div>
            <div className={`${styles.kpiTrend} ${styles.up}`}>
              <TrendingUp size={14} /> Not integrated
            </div>
          </div>
          
          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span className={styles.kpiLabel}>Active Trips</span>
              <div className={styles.kpiIcon} style={{ color: 'var(--color-warning-600)', background: 'var(--color-warning-50)' }}><Activity size={18} /></div>
            </div>
            <div className={styles.kpiValue}>—</div>
            <div className={styles.kpiTrend} style={{ color: 'var(--color-text-tertiary)' }}>Not integrated</div>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span className={styles.kpiLabel}>Online Drivers</span>
              <div className={styles.kpiIcon} style={{ color: 'var(--color-success-600)', background: 'var(--color-success-50)' }}><Truck size={18} /></div>
            </div>
            <div className={styles.kpiValue}>—</div>
            <div className={styles.kpiTrend} style={{ color: 'var(--color-text-tertiary)' }}>Not integrated</div>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span className={styles.kpiLabel}>Total Revenue</span>
              <div className={styles.kpiIcon}><IndianRupee size={18} /></div>
            </div>
            <div className={styles.kpiValue}>—</div>
            <div className={`${styles.kpiTrend} ${styles.up}`}>
              <TrendingUp size={14} /> Not integrated
            </div>
          </div>
        </div>

        {/* Live Ops & Commision Row */}
        <div className={styles.opsGrid}>
          {/* Live Operations Summary */}
          <Card>
            <CardHeader 
              title="Live Trips Overview" 
              icon={<MapPin size={18} color="var(--color-brand-500)" />} 
              action={<Button size="sm" variant="outline" disabled>Open Live Map</Button>}
            />
            <p>Live trip data is not integrated.</p>
          </Card>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            <Card>
              <CardHeader title="Platform Commission" icon={<PieChart size={18} />} />
              <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--color-brand-600)', margin: 'var(--space-2) 0' }}>
                ₹—
              </div>
              <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>Financial API not integrated.</p>
            </Card>

            <div className={styles.kpiCard}>
              <div className={styles.kpiHeader}>
                <span className={styles.kpiLabel}>Cancellations</span>
                <div className={styles.kpiIcon} style={{ color: 'var(--color-danger-600)', background: 'var(--color-danger-50)' }}><AlertOctagon size={18} /></div>
              </div>
              <div className={styles.kpiValue}>—</div>
            </div>
          </div>
        </div>

        {/* Recent Data Row */}
        <div className={styles.opsGrid}>
          <Card>
            <CardHeader title="Recent Bookings" action={<Button size="sm" variant="ghost" disabled>View All</Button>} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <p>Booking data is not integrated.</p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Recent Cancellations" />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <p>Cancellation data is not integrated.</p>
            </div>
          </Card>
        </div>

      </div>
    </AdminLayout>
  );
}
