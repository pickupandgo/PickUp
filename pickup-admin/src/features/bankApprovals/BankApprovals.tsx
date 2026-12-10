'use client';

import { useEffect, useRef, useState } from 'react';
import { AdminLayout } from '@/components/layout/AdminLayout/AdminLayout';
import { apiClient } from '@/services/apiClient';
import { bankAccountStatusLabels as statuses } from '@/services/proxyPolicy';
import styles from './BankApprovals.module.css';

const bankAccountsPath = '/admin/bank-accounts';
type Status = keyof typeof statuses;

interface Account {
  bankAccountId: string;
  accountHolderName: string;
  ifsc: string;
  accountNumberLast4: string;
  status: Status;
  statusReason: string | null;
}

interface Validation {
  validationId: string;
  status: string;
  accountStatus: string | null;
  registeredName: string | null;
  comparedName: string | null;
  nameMatchResult: string | null;
  failureReason: string | null;
  createdAt: string;
}

interface AccountDetail extends Account {
  driverLegalName: string | null;
  changeRequest: { stepUpAuthTime: string | null } | null;
  validations: Validation[];
}

function listAccounts(status: Status, signal?: AbortSignal) {
  return apiClient<Account[]>(bankAccountsPath + '?status=' + status, { signal });
}

function accountPath(id: string) {
  return bankAccountsPath + '/' + encodeURIComponent(id);
}

function loadAccount(id: string) {
  return apiClient<AccountDetail>(accountPath(id));
}

function dateLabel(value: string) { return new Date(value).toLocaleString('en-IN'); }

export default function BankApprovals() {
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<Status>('PENDING_VERIFICATION');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selected, setSelected] = useState<AccountDetail | null>(null);
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    const request = new AbortController();
    listAccounts('PENDING_VERIFICATION', request.signal).then(items => {
      if (request.signal.aborted) return;
      setAccounts(items);
      setLoaded(true);
    }).catch(cause => {
      if (request.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Bank review is unavailable.');
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, []);

  async function run(action: () => Promise<void>) {
    if (loading || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setFeedback('');
    try { await action(); }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Bank review is unavailable.');
    } finally { lock.current = false; setBusy(false); }
  }

  const loadList = (filter: Status) => void run(async () => {
    setAccounts(await listAccounts(filter));
    setLoaded(true);
    setStatus(filter);
    setSelected(null);
    setReason('');
  });

  const view = (id: string) => void run(async () => {
    setSelected(await loadAccount(id));
    setReason('');
  });

  const latest = selected?.validations[0];
  const pending = selected?.status === 'PENDING_VERIFICATION';
  const canApprove = pending && !!selected?.changeRequest?.stepUpAuthTime && !!selected.driverLegalName &&
    latest?.status === 'COMPLETED' && latest.accountStatus === 'ACTIVE' && latest.comparedName === selected.driverLegalName;
  const sufficientReason = reason.trim().length >= 10;
  function decide(action: 'approve' | 'reject' | 'revalidate' | 'refreshValidation') {
    if (!selected || !pending || (action === 'approve' && !canApprove)) return;
    if ((action === 'approve' || action === 'refreshValidation') && !latest) return;
    if ((action === 'reject' || (action === 'approve' && latest?.nameMatchResult !== 'MATCH')) && !sufficientReason) return;

    const id = selected.bankAccountId;
    const path = accountPath(id);
    const note = reason.trim();
    const actions = {
      approve: {
        path: path + '/approve',
        warning: 'Approve this bank account for future driver payouts?',
        body: latest?.nameMatchResult === 'MATCH'
          ? { verificationId: latest?.validationId }
          : { verificationId: latest?.validationId, mismatchResolution: note },
      },
      reject: { path: path + '/reject', warning: 'Reject this bank account?', body: { reason: note } },
      revalidate: {
        path: path + '/validations',
        warning: 'Start a new bank validation? The provider may charge a verification fee.',
        body: {},
      },
      refreshValidation: {
        path: path + '/validations/' + encodeURIComponent(latest?.validationId ?? '') + '/refresh',
        warning: '',
        body: {},
      },
    };
    const request = actions[action];
    if (request.warning && !window.confirm(request.warning)) return;

    void run(async () => {
      setSelected(null);
      await apiClient(request.path, { method: 'POST', body: JSON.stringify(request.body) });
      const messages = { approve: 'Bank account approved.', reject: 'Bank account rejected.',
        revalidate: 'Bank validation requested.', refreshValidation: 'Bank validation refreshed.' };
      setFeedback(messages[action]);
      setReason('');
      const [detail, items] = await Promise.all([
        loadAccount(id), listAccounts(status),
      ]);
      setSelected(detail);
      setAccounts(items);
      setLoaded(true);
    });
  }

  return <AdminLayout pageTitle="Bank Approvals">
    <div className={styles.workspace}>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      <div className={styles.columns} aria-busy={loading || busy}>
        <section className={styles.card}>
          <div className={styles.row}>
            <label>Status <select value={status} disabled={loading || busy} onChange={event => loadList(event.target.value as Status)}>
              {Object.entries(statuses).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select></label>
            <button disabled={loading || busy} onClick={() => loadList(status)}>Refresh list</button>
          </div>
          {loading ? <p role="status">Loading bank accounts…</p> : loaded && (accounts.length === 0 ? <p>No accounts in this status.</p> : <ul className={styles.accounts}>
            {accounts.map(account => <li key={account.bankAccountId}>
              <button disabled={busy} aria-pressed={selected?.bankAccountId === account.bankAccountId}
                onClick={() => view(account.bankAccountId)}>
                <strong>{account.accountHolderName}</strong><span>•••• {account.accountNumberLast4} · {account.ifsc}</span>
              </button>
            </li>)}
          </ul>)}
        </section>
        <section className={styles.card}>
          {selected ? <>
            <h2>{selected.accountHolderName}</h2>
            <dl className={styles.details}>
              <dt>Bank account</dt><dd>•••• {selected.accountNumberLast4} · {selected.ifsc}</dd>
              <dt>Review status</dt><dd>{statuses[selected.status]}</dd>
              <dt>Driver KYC name</dt><dd>{selected.driverLegalName || 'Missing'}</dd>
              <dt>Phone verified</dt><dd>{selected.changeRequest?.stepUpAuthTime ? dateLabel(selected.changeRequest.stepUpAuthTime) : 'No verification recorded'}</dd>
              {selected.statusReason && <><dt>Decision reason</dt><dd>{selected.statusReason}</dd></>}
            </dl>
            <h3>Bank validations</h3>
            {selected.validations.length === 0 ? <p>No bank validation recorded.</p> : <ul className={styles.validations}>
              {selected.validations.map(validation => <li key={validation.validationId}>
                <strong>{validation.registeredName || 'Bank name unavailable'}</strong>
                <span>{validation.status} · {validation.accountStatus ?? 'Account status pending'} · {validation.nameMatchResult ?? 'Match pending'}</span>
                <span>Compared with {validation.comparedName ?? 'no KYC name'} · {dateLabel(validation.createdAt)}</span>
                {validation.failureReason && <span>{validation.failureReason}</span>}
              </li>)}
            </ul>}
            {pending && <>
              <div className={styles.actions}>
                {latest?.status === 'CREATED' ? <button disabled={busy} onClick={() => decide('refreshValidation')}>Refresh bank validation</button> :
                  <button disabled={busy} onClick={() => decide('revalidate')}>Start new validation</button>}
              </div>
              {!canApprove && <p>Approval requires phone verification, a recorded KYC name and a completed bank validation showing an active account.</p>}
              <label>Decision reason <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500}
                placeholder="Required for rejection or a bank name that differs from KYC" disabled={busy} /></label>
              <div className={styles.actions}>
                <button className={styles.primary} disabled={busy || !canApprove || (latest?.nameMatchResult !== 'MATCH' && !sufficientReason)}
                  onClick={() => decide('approve')}>Approve bank account</button>
                <button disabled={busy || !sufficientReason} onClick={() => decide('reject')}>Reject bank account</button>
              </div>
            </>}
          </> : <p>Select an account to see its verification details.</p>}
        </section>
      </div>
    </div>
  </AdminLayout>;
}
