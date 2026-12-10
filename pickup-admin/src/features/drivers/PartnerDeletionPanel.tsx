'use client';

import { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button/Button';
import { Card, CardHeader } from '@/components/ui/Card/Card';
import { Modal } from '@/components/ui/Modal/Modal';
import { useReviewData } from '@/features/onboarding/useReviewData';
import { ApiError } from '@/services/apiTransport';
import {
  fulfillPartnerDeletion, getPartnerDeletion, recordPartnerDeletion,
} from '@/services/onboardingService';
import styles from '@/features/kyc/KYCDetailPage.module.css';

const reference = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,99}$/;
const deletionErrors: Partial<Record<string, string>> = {
  PARTNER_DELETION_CASE_REQUIRED: 'Record the verified inbox request first.',
  PARTNER_DELETION_ACTIVE_TRIP: 'Resolve the active trip before deleting this Partner account.',
  PARTNER_DELETION_WALLET_OPEN: 'Resolve the wallet balance or pending top-up before deletion.',
  PARTNER_DELETION_FINANCE_OPEN: 'Resolve outstanding earnings, payouts, bank changes, collections, refunds or disputes before deletion.',
  PARTNER_DELETION_PROVIDER_REVIEW: 'Record the provider privacy review reference before deletion.',
  DOCUMENT_STORAGE_UNAVAILABLE: 'Private document cleanup is unavailable. Check storage permissions and retry.',
};

export function PartnerDeletionPanel({ driverId, onRefresh }: { driverId: string; onRefresh: () => Promise<void> }) {
  const fetcher = useCallback(() => getPartnerDeletion(driverId), [driverId]);
  const { data: state, refresh, error } = useReviewData(fetcher);
  const [inboxRef, setInboxRef] = useState('');
  const [providerRef, setProviderRef] = useState('');
  const [verified, setVerified] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const lock = useRef(false);
  const request = state?.request;

  async function run(kind: 'record' | 'fulfill') {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailure('');
    try {
      if (kind === 'record') {
        await recordPartnerDeletion(driverId, request?.inboxReference ?? inboxRef.trim(), providerRef.trim());
      } else {
        await fulfillPartnerDeletion(driverId);
        setConfirm(false);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The request could not be confirmed.';
      setFailure(cause instanceof ApiError ? deletionErrors[cause.code] ?? message : message);
    } finally {
      await refresh();
      if (kind === 'fulfill') await onRefresh();
      setBusy(false);
      lock.current = false;
    }
  }

  const sharedAccount = state?.hasCustomerAccount
    ? 'The Customer account will keep the same sign-in and its data.'
    : 'This request applies to the Partner account.';
  const recordEnabled = verified && reference.test(inboxRef.trim()) && (!providerRef.trim() || reference.test(providerRef.trim()));

  return <Card>
    <CardHeader title="Partner account deletion" />
    {!state && (error
      ? <><p role="alert">{error}</p><Button variant="secondary" onClick={() => { void refresh(); }}>Retry</Button></>
      : <p>Loading deletion status…</p>)}
    {state && <>
      <p>{sharedAccount}</p>
      {!request ? <>
        <p>Record a request from the support inbox after verifying ownership of this Partner account.</p>
        <label htmlFor="partner-inbox-reference">Inbox case reference</label>
        <input id="partner-inbox-reference" className={styles.reasonInput} maxLength={100} value={inboxRef}
          onChange={(event) => { setInboxRef(event.target.value); setVerified(false); }} />
        <label htmlFor="partner-ownership-confirmed">
          <input type="checkbox" id="partner-ownership-confirmed" checked={verified}
            onChange={(event) => setVerified(event.target.checked)} /> I verified ownership and confirmed Partner account deletion with the requester.
        </label>
        <div><Button size="sm" variant="secondary" isLoading={busy} disabled={!recordEnabled}
          onClick={() => { void run('record'); }}>Record verified request</Button></div>
      </> : <>
        <p>Inbox case <strong>{request.inboxReference}</strong></p>
        {request.completedAt ? <p role="status">Partner account deletion completed on {new Date(request.completedAt).toLocaleString()}.</p> : <>
          {request.purgeAfter ? <p role="status">Driver access is closed. Remaining cleanup can run after {new Date(request.purgeAfter).toLocaleString()}.</p>
            : <p role="status">Ownership verified. Ready for the deletion checks.</p>}
          {!request.purgeAfter && !request.providerReviewReference && <details>
            <summary>Record provider privacy review</summary>
            <p>Use this when payout or external verification records need review. Enter the provider case reference after that review is complete.</p>
            <label htmlFor="partner-provider-reference">Provider case reference</label>
            <input id="partner-provider-reference" className={styles.reasonInput} maxLength={100} value={providerRef}
              onChange={(event) => setProviderRef(event.target.value)} />
            <Button size="sm" variant="secondary" disabled={!reference.test(providerRef.trim()) || busy}
              onClick={() => { void run('record'); }}>Save provider review</Button>
          </details>}
          <Button size="sm" variant="danger" disabled={busy} onClick={() => { setFailure(''); setConfirm(true); }}>
            {request.purgeAfter ? 'Continue deletion' : 'Delete Partner account'}
          </Button>
        </>}
      </>}
    </>}
    {!confirm && failure && <p role="alert">{failure}</p>}
    <Modal isOpen={confirm} onClose={() => { if (!busy) setConfirm(false); }} title="Confirm Partner account deletion" size="md"
      footer={<><Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
        <Button variant="danger" isLoading={busy} onClick={() => { void run('fulfill'); }}>Confirm deletion</Button></>}>
      <p>Driver access will end and eligible Partner data will be permanently removed. {sharedAccount}</p>
      {failure && <p role="alert">{failure}</p>}
    </Modal>
  </Card>;
}
