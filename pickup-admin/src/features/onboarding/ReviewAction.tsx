'use client';
import { useRef, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal/Modal';
import { Button } from '@/components/ui/Button/Button';
import styles from '@/features/kyc/KYCDetailPage.module.css';

export function ReviewAction({ title, description, action, onRefresh, disabled, variant = 'secondary', children, valid = true }:
  { title: string; description: string; action: (reason: string) => Promise<unknown>;
    onRefresh: () => Promise<void>; disabled?: boolean; variant?: 'primary' | 'secondary' | 'danger';
    children?: ReactNode; valid?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  function close() { if (!lock.current) setOpen(false); }
  async function submit() {
    if (lock.current || !confirmed || reason.trim().length < 3 || !valid || disabled) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      await action(reason.trim());
      toast.success(title + ' completed');
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The operation was not confirmed.');
      // Never auto-replay a state-changing request.
      setConfirmed(false);
    } finally {
      await onRefresh();
      lock.current = false; setBusy(false);
    }
  }
  return <>
    <Button size="sm" variant={variant} disabled={disabled} onClick={() => {
      setReason(''); setError(null); setConfirmed(false); setOpen(true);
    }}>{title}</Button>
    <Modal isOpen={open} onClose={close} title={title} description={description} size="md"
      footer={<><Button variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
        <Button variant={variant} isLoading={busy} disabled={disabled || !valid || !confirmed || reason.trim().length < 3}
          onClick={() => { void submit(); }}>Confirm {title}</Button></>}>
      {children}
      <label htmlFor={'reason-' + title}>Review reason (required)</label>
      <textarea id={'reason-' + title} className={styles.reasonInput} minLength={3} maxLength={1000}
        required rows={3} value={reason} disabled={busy} onChange={event => { setReason(event.target.value); setConfirmed(false); }} />
      <label><input type="checkbox" checked={confirmed} disabled={busy}
        onChange={event => setConfirmed(event.target.checked)} /> I reviewed the current evidence and confirm this decision.</label>
      {error && <p role="alert">{error}</p>}
    </Modal>
  </>;
}
