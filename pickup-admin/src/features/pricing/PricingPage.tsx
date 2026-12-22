'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Card } from '@/components/ui/Card/Card';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { Loader } from '@/components/ui/Loader/Loader';
import { apiClient } from '@/services/apiClient';
import m from '@/components/ui/shared/module.module.css';
import styles from './PricingPage.module.css';

type Slab = { upToMeters: number | null; perKmPaise: number };
type SlabRate = { baseFarePaise: number; includedMeters: number; capacityGrams: number | null; slabs: Slab[] };
type LegacyRate = { firstLegBasePaise: number; additionalLegBasePaise: number; perKmPaise: number; minimumLegFarePaise: number };
type PricingVersion = { code: string; effectiveFrom: string } & (
  { model: 'ROUTE_SLAB_V2'; config: { vehicles: Record<string, SlabRate> } } |
  { model: 'LEG_DISTANCE_V1'; config: { vehicles: Record<string, LegacyRate> } }
);
const names: Record<string, string> = {
  TWO_WHEELER: 'Goods Bike', LIGHT_THREE_WHEELER: 'Light Goods Auto (90 kg)', THREE_WHEELER: 'Standard Goods Auto',
  MINI_TRUCK: 'Tata Ace', PICKUP_TRUCK: 'Pickup (1250 kg)', HEAVY_PICKUP_TRUCK: 'Heavy Pickup (1750 kg)',
  PASSENGER_BIKE: 'Passenger Bike', PASSENGER_AUTO: 'Passenger Auto Rickshaw',
};
const money = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
function Metric({ label, value }: { label: string; value: string }) {
  return <div className={styles.metric}><span className={styles.metricLabel}>{label}</span><span className={styles.metricValue}>{value}</span></div>;
}

export default function PricingPage() {
  const [version, setVersion] = useState<PricingVersion | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await apiClient<PricingVersion>('/admin/pricing-versions/current');
      if (!data?.config?.vehicles || !['ROUTE_SLAB_V2', 'LEG_DISTANCE_V1'].includes(data.model))
        throw new Error('Unsupported pricing model.');
      setVersion(data);
    } catch { setVersion(null); setError('Current backend rate card could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <AdminLayout pageTitle="Fare & Pricing">
    {loading ? <Loader fullPage /> : <div className={m.page}>
      <div className={m.pageHeader}>
        <div><h2 className={m.pageTitle}>Fare & Pricing</h2>
          <p className={m.pageSubtitle}>{version ? 'Active rate card ' + version.code + ' ? Effective ' + new Date(version.effectiveFrom).toLocaleString('en-IN') : 'Authoritative backend pricing'}</p></div>
        <div className={m.pageActions}><Button variant="outline" onClick={() => void load()}>Refresh</Button></div>
      </div>
      {error && <Card><p role="alert">{error}</p></Card>}
      {version && <div className={m.detailGrid} style={{ gridTemplateColumns: '1fr' }}>
        {version.model === 'ROUTE_SLAB_V2' ? Object.entries(version.config.vehicles).map(([category, rate]) => {
          let lower = rate.includedMeters;
          return <Card key={category}><div className={styles.priceRow}>
            <div className={styles.priceInfo}><div className={styles.priceTitleRow}><h3 className={styles.priceTitle}>{names[category] ?? category}</h3><Badge variant="neutral">Distance Based</Badge></div>
              <p className={styles.priceDesc}>{rate.capacityGrams === null ? 'Passenger ride' : 'Up to ' + rate.capacityGrams / 1000 + ' kg'}</p></div>
            <div className={styles.priceMetrics}><Metric label="Base fare" value={money(rate.baseFarePaise)} />
              <Metric label="Included distance" value={rate.includedMeters / 1000 + ' km'} />
              {rate.slabs.map((slab, index) => { const label = slab.upToMeters === null ? lower / 1000 + ' km onward' : lower / 1000 + '?' + slab.upToMeters / 1000 + ' km'; lower = slab.upToMeters ?? lower; return <Metric key={index} label={label} value={money(slab.perKmPaise) + '/km'} />; })}
            </div></div></Card>;
        }) : Object.entries(version.config.vehicles).map(([category, rate]) => <Card key={category}><div className={styles.priceRow}>
          <div className={styles.priceInfo}><h3 className={styles.priceTitle}>{names[category] ?? category}</h3><Badge variant="neutral">Legacy per-leg fare</Badge></div>
          <div className={styles.priceMetrics}><Metric label="First leg base" value={money(rate.firstLegBasePaise)} /><Metric label="Additional leg base" value={money(rate.additionalLegBasePaise)} /><Metric label="Per km" value={money(rate.perKmPaise)} /><Metric label="Minimum per leg" value={money(rate.minimumLegFarePaise)} /></div>
        </div></Card>)}
        <Card><p>Rates are versioned on the backend. A reviewed new version is published through the existing audited pricing workflow. Existing quotes keep their original pricing.</p></Card>
      </div>}
    </div>}
  </AdminLayout>;
}
