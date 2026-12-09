import { Badge } from '@/components/ui/Badge/Badge';
import { label } from '@/services/reviewRules';
export function StatusBadge({ status }: { status: string | null | undefined }) {
  const variant = ['APPROVED', 'VERIFIED', 'ACTIVE'].includes(status ?? '') ? 'success' :
    ['REJECTED', 'REVOKED', 'SUSPENDED', 'EXPIRED', 'MALICIOUS'].includes(status ?? '') ? 'danger' :
    !status ? 'neutral' : 'warning';
  return <Badge variant={variant}>{status ? label(status) : 'Not submitted'}</Badge>;
}
