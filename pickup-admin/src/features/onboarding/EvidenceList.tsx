'use client';
import { useEffect, useRef, useState } from 'react';
import { FileText, Eye } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card/Card';
import { Button } from '@/components/ui/Button/Button';
import { Modal } from '@/components/ui/Modal/Modal';
import { ReviewAction } from './ReviewAction';
import { StatusBadge } from './StatusBadge';
import { cleanEvidence, dateLabel, label, latestEvidence } from '@/services/reviewRules';
import { downloadDocument, reviewDocument } from '@/services/onboardingService';
import type { Evidence } from '@/types/onboarding';
import styles from '@/features/kyc/KYCDetailPage.module.css';
import m from '@/components/ui/shared/module.module.css';
interface Preview { document: Evidence; url: string; ttlSeconds: number }
export function EvidenceList({ kind, documents, required, reviewable, onRefresh }:
  { kind: 'KYC' | 'VEHICLE'; documents: Evidence[]; required: string[] | undefined;
    reviewable: boolean; onRefresh: () => Promise<void> }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [viewed, setViewed] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const current = latestEvidence(documents);
  useEffect(() => {
    const active = generation;
    return () => { ++active.current; };
  }, []);
  useEffect(() => {
    if (!preview) return;
    const timer = setTimeout(() => setPreview(null), preview.ttlSeconds * 1000);
    return () => clearTimeout(timer);
  }, [preview]);
  async function open(document: Evidence) {
    if (busy) return;
    const request = ++generation.current;
    setBusy(document.id); setError(null); setLoadedId(null);
    try {
      const result = await downloadDocument(kind, document.id);
      const url = new URL(result.url);
      if (url.protocol !== 'https:' || url.username || url.password ||
          !url.hostname.endsWith('.amazonaws.com') || !result.expiresInSeconds) throw new Error('Unsafe evidence URL');
      if (request === generation.current) setPreview({ document, url: result.url,
        ttlSeconds: Math.max(1, Math.min(300, result.expiresInSeconds) - 5) });
    } catch {
      if (request === generation.current) setError('Secure preview unavailable. Refresh to check the current scan and review state.');
    } finally { if (request === generation.current) setBusy(null); }
  }
  const missing = required?.filter(type => !current.some(doc => doc.documentType === type)) ?? [];
  return <Card><CardHeader title={kind === 'KYC' ? 'Documents' : 'Vehicle Documents'}
    description="Preview clean-scanned evidence before making an individual review decision." />
    {!required?.length && <p role="alert">Required document policy is unavailable. Verification is disabled.</p>}
    {!!missing.length && <p role="alert">Missing required evidence: {missing.map(label).join(', ')}</p>}
    {error && <p role="alert">{error}</p>}
    <div className={styles.docList}>{current.map(doc => {
      const actionable = reviewable && cleanEvidence(doc) && doc.status === 'QUARANTINED';
      return <div key={doc.id} className={styles.docItem}>
        <div className={styles.docIcon}><FileText size={18} /></div>
        <div className={styles.docInfo}><span className={styles.docName}>{label(doc.documentType)}</span>
          <span className={styles.docNumber}>Version {doc.version} · {doc.scannedAt ? 'Security scan complete' : 'Awaiting a trusted clean scan'}</span>
          {doc.rejectionReason && <span className={styles.docRejectNote}>{doc.rejectionReason}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)', marginLeft: 'auto' }}>
          <StatusBadge status={doc.status} />
          <Button size="sm" variant="outline" leftIcon={<Eye size={12} />} disabled={!cleanEvidence(doc) || !!busy}
            isLoading={busy === doc.id} onClick={() => { void open(doc); }}>Preview</Button>
          <ReviewAction title="Verify document" description={'Verify version ' + doc.version + ' of ' + label(doc.documentType) + '.'}
            disabled={!actionable || !viewed.includes(doc.id)} action={reason => reviewDocument(kind, doc.id, 'VERIFIED', reason)} onRefresh={onRefresh} />
          <ReviewAction title="Reject document" description={'Reject version ' + doc.version + ' of ' + label(doc.documentType) + '.'}
            variant="danger" disabled={!actionable} action={reason => reviewDocument(kind, doc.id, 'REJECTED', reason)} onRefresh={onRefresh} />
        </div>
      </div>;
    })}</div>
    {!current.length && <p>No evidence uploaded. The driver must upload and submit documents through the Driver App.</p>}
    <details><summary>Document version history</summary>{documents.map(doc => <p key={doc.id}>
      {label(doc.documentType)} · v{doc.version} · {label(doc.status)} · {dateLabel(doc.reviewedAt)} {doc.rejectionReason}
    </p>)}</details>
    <Modal isOpen={!!preview && current.some(doc => doc.id === preview.document.id && cleanEvidence(doc))}
      onClose={() => { ++generation.current; setPreview(null); }} title={preview ? label(preview.document.documentType) : 'Document Preview'} size="lg">
      {preview && <div className={styles.previewBody}>
        {preview.document.contentType.startsWith('image/') ?
          /* eslint-disable-next-line @next/next/no-img-element -- Signed private evidence must never be cached by an image optimizer. */
          <img src={preview.url} alt={label(preview.document.documentType)} referrerPolicy="no-referrer"
            onLoad={() => setLoadedId(preview.document.id)}
            onError={() => { setLoadedId(null); setError('The private evidence could not be displayed. Reopen the preview.'); }}
            style={{ maxWidth: '100%', maxHeight: '60vh', objectFit: 'contain' }} /> :
          <iframe title="Private document evidence" src={preview.url} referrerPolicy="no-referrer"
            onLoad={() => setLoadedId(preview.document.id)}
            sandbox="" style={{ width: '100%', height: '60vh', border: 0 }} />}
        <div className={m.infoItem}><span className={m.infoLabel}>Security</span>
          <span className={m.infoValue}>Temporary, exact-version private preview. Reopen when expired.</span></div>
        <Button size="sm" variant="secondary" disabled={loadedId !== preview.document.id} onClick={() => {
          setViewed(ids => [...new Set([...ids, preview.document.id])]); setPreview(null);
        }}>I have inspected this evidence</Button>
      </div>}
    </Modal>
  </Card>;
}
