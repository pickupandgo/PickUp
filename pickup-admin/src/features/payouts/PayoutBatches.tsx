'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { Badge, type BadgeVariant } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { Card } from '@/components/ui/Card/Card';
import { apiClient } from '@/services/apiClient';
import { bankAccountStatusLabels } from '@/services/proxyPolicy';
import styles from './PayoutBatches.module.css';

const batchesPath = '/admin/payout-batches';
const amountFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});
const amount = (paise: number) => amountFormat.format(paise / 100);
const date = (iso: string) => dateFormat.format(new Date(iso));

interface Batch {
  batchId: string;
  cycleKey: string;
  origin: string;
  cutoffAt: string;
  status: 'PREPARED' | 'EXECUTING' | 'COMPLETED';
  payoutCount: number;
  totalAmountPaise: number;
  createdAt: string;
}

interface Payout {
  payoutId: string;
  driverId: string;
  bankAccountId: string;
  amountPaise: number;
  status: 'PREPARED' | 'SUBMITTING' | 'SUBMITTED' | 'PROCESSED' | 'FAILED' | 'REVERSED';
  providerStatus: string | null;
  providerPayoutId: string | null;
  failureReason: string | null;
  utr: string | null;
}

interface BankAccount {
  driverLegalName: string | null;
  accountHolderName: string;
  accountNumberLast4: string;
  status: string;
}

type BatchDetail = Batch & { payouts: Payout[] };

const labels: Record<Batch['status'] | Payout['status'], { label: string; variant: BadgeVariant }> = {
  PREPARED: { label: 'Prepared', variant: 'neutral' },
  EXECUTING: { label: 'In progress', variant: 'info' },
  COMPLETED: { label: 'Completed', variant: 'neutral' },
  SUBMITTING: { label: 'Submitting', variant: 'warning' },
  SUBMITTED: { label: 'Submitted', variant: 'info' },
  PROCESSED: { label: 'Processed', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
  REVERSED: { label: 'Reversed', variant: 'danger' },
};

const refreshMessages: Record<string, string> = {
  APPLIED: 'Provider status updated.',
  ALREADY_APPLIED: 'Provider status matches the current record.',
  STALE_UPDATE: 'The provider returned an older status. The latest recorded status was kept.',
  NOT_FOUND_AT_PROVIDER: 'The provider could not find this payout. Check the reference before taking further action.',
  NOT_SUBMITTED: 'This payout is still prepared.',
  MISMATCH: 'The provider record did not match this payout. Review it in RazorpayX.',
  CONFLICTING_STATE: 'The provider reported a conflicting status. Review it in RazorpayX.',
};

function StatusBadge({ status }: { status: keyof typeof labels }) {
  const item = labels[status];
  return <Badge variant={item?.variant ?? 'neutral'}>{item?.label ?? status}</Badge>;
}

function fetchBatch(id: string) {
  return apiClient<BatchDetail>(batchesPath + '/' + encodeURIComponent(id));
}

function fetchBankAccount(id: string) {
  return apiClient<BankAccount>('/admin/bank-accounts/' + encodeURIComponent(id));
}

export default function PayoutBatches() {
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [payoutId, setPayoutId] = useState<string | null>(null);
  const [bank, setBank] = useState<BankAccount | null>(null);
  const [working, setWorking] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const locked = useRef(true);

  useEffect(() => {
    const request = new AbortController();
    apiClient<Batch[]>(batchesPath, { signal: request.signal })
      .then(result => { if (!request.signal.aborted) setBatches(result); })
      .catch(cause => { if (!request.signal.aborted) setError(cause.message); })
      .finally(() => {
        if (!request.signal.aborted) {
          locked.current = false;
          setWorking(false);
        }
      });
    return () => request.abort();
  }, []);

  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setWorking(true);
    setError('');
    setFeedback('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the payout record.');
    } finally {
      locked.current = false;
      setWorking(false);
    }
  }

  const payout = batch?.payouts.find(item => item.payoutId === payoutId);
  const bankStatus = bank && (bankAccountStatusLabels[bank.status as keyof typeof bankAccountStatusLabels] ?? bank.status);

  function refreshList() {
    void run(async () => {
      const [result, selected] = await Promise.all([
        apiClient<Batch[]>(batchesPath),
        batch ? fetchBatch(batch.batchId) : Promise.resolve(null),
      ]);
      setBatches(result);
      setBatch(selected);
      if (payout) setBank(await fetchBankAccount(payout.bankAccountId));
    });
  }

  function refreshProviderStatus(selectedBatch: BatchDetail, selectedPayout: Payout) {
    void run(async () => {
      const result = await apiClient<{ payout: Payout; outcome: string }>(
        '/admin/payouts/' + encodeURIComponent(selectedPayout.payoutId) + '/refresh-status',
        { method: 'POST', body: '{}' },
      );
      setBatch({
        ...selectedBatch,
        payouts: selectedBatch.payouts.map(item => item.payoutId === selectedPayout.payoutId ? result.payout : item),
      });
      setFeedback(refreshMessages[result.outcome] ?? 'Provider status checked. Review the current payout details.');
      const fresh = await fetchBatch(selectedBatch.batchId);
      setBatch(fresh);
      setBatches(previous => previous?.map(item => item.batchId === fresh.batchId ? fresh : item) ?? null);
      setBank(await fetchBankAccount(result.payout.bankAccountId));
    });
  }

  return <AdminLayout pageTitle="Driver Payouts">
    <div className={styles.workspace} aria-busy={working}>
      <div className={styles.toolbar}>
        <span className={styles.muted}>Latest payout batches</span>
        <Button variant="secondary" size="sm" leftIcon={<RefreshCw size={15} />}
          onClick={refreshList} disabled={working}>Refresh batches</Button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      <div className={styles.columns}>
        <Card className={styles.panel}>
          <h2>Batches</h2>
          {batches === null && working && <p role="status">Loading batches…</p>}
          {batches?.length === 0 && <p className={styles.muted}>No payout batches yet.</p>}
          <ul className={styles.batches}>
            {batches?.map(item => <li key={item.batchId}>
              <button type="button" className={styles.batchButton} aria-pressed={batch?.batchId === item.batchId}
                disabled={working} onClick={() => void run(async () => {
                  setBatch(await fetchBatch(item.batchId));
                  setPayoutId(null);
                  setBank(null);
                })}>
                <span className={styles.itemLine}><strong>{item.cycleKey}</strong><StatusBadge status={item.status} /></span>
                <span className={styles.itemLine}><span>{amount(item.totalAmountPaise)}</span>
                  <span>{item.payoutCount} {item.payoutCount === 1 ? 'payout' : 'payouts'}</span></span>
                <span className={styles.muted}>{date(item.createdAt)} IST</span>
              </button>
            </li>)}
          </ul>
        </Card>

        <Card className={styles.panel}>
          {!batch ? <p className={styles.muted}>Select a batch to review its payouts.</p> : <>
            <div className={styles.itemLine}>
              <h2>{batch.cycleKey}</h2><StatusBadge status={batch.status} />
            </div>
            <dl className={styles.facts}>
              <div><dt>Batch amount</dt><dd>{amount(batch.totalAmountPaise)}</dd></div>
              <div><dt>Earnings cutoff</dt><dd>{date(batch.cutoffAt)} IST</dd></div>
              <div><dt>Prepared by</dt><dd>{batch.origin === 'SCHEDULE' ? 'Weekly schedule' : 'Admin'}</dd></div>
            </dl>
            {batch.payouts.length === 0 ? <p className={styles.muted}>There are no payouts in this batch.</p> :
              <div className={styles.tableWrap} tabIndex={0} aria-label="Payouts in this batch" role="region">
                <table className={styles.table}>
                  <thead><tr><th scope="col">Driver ID</th><th scope="col">Payout amount</th>
                    <th scope="col">Status</th><th scope="col">UTR</th><th scope="col">Details</th></tr></thead>
                  <tbody>{batch.payouts.map(item => <tr key={item.payoutId} data-selected={payoutId === item.payoutId}>
                    <td className={styles.reference} title={item.driverId}>{item.driverId.slice(0, 8)}</td>
                    <td>{amount(item.amountPaise)}</td><td><StatusBadge status={item.status} /></td>
                    <td className={styles.reference}>{item.utr ?? '—'}</td>
                    <td><Button size="sm" variant="ghost" disabled={working} aria-pressed={payoutId === item.payoutId}
                      aria-label={'View payout for driver ' + item.driverId.slice(0, 8)} onClick={() => void run(async () => {
                        setPayoutId(item.payoutId);
                        setBank(null);
                        setBank(await fetchBankAccount(item.bankAccountId));
                      })}>View</Button></td>
                  </tr>)}</tbody>
                </table>
              </div>}
            {payout && <section className={styles.detail} aria-labelledby="payout-detail-heading">
              <div className={styles.itemLine}>
                <h3 id="payout-detail-heading">Payout details</h3>
                <Button size="sm" variant="secondary" disabled={working || payout.status === 'PREPARED'}
                  onClick={() => refreshProviderStatus(batch, payout)}>Refresh provider status</Button>
              </div>
              <dl className={styles.facts}>
                <div><dt>Driver</dt><dd>{bank?.driverLegalName ?? payout.driverId}</dd></div>
                <div><dt>Destination bank</dt><dd>{bank ? bank.accountHolderName + ' •••• ' + bank.accountNumberLast4 : 'Unavailable'}</dd></div>
                <div><dt>Bank approval</dt><dd>{bankStatus ?? 'Unavailable'}</dd></div>
                <div><dt>Provider status</dt><dd>{payout.providerStatus ?? '—'}</dd></div>
                <div><dt>Provider reference</dt><dd>{payout.providerPayoutId ?? '—'}</dd></div>
                <div><dt>UTR</dt><dd>{payout.utr ?? '—'}</dd></div>
                {payout.failureReason && <div><dt>Failure reason</dt><dd>{payout.failureReason}</dd></div>}
              </dl>
            </section>}
          </>}
        </Card>
      </div>
    </div>
  </AdminLayout>;
}
