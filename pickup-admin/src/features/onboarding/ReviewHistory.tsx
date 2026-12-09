import { Card, CardHeader } from '@/components/ui/Card/Card';
import type { DriverDetails } from '@/types/onboarding';
import { dateLabel, label } from '@/services/reviewRules';
import m from '@/components/ui/shared/module.module.css';
export function ReviewHistory({ driver }: { driver: DriverDetails }) {
  return <Card><CardHeader title="Review History" description="Latest 100 backend audit records" />
    <div className={m.tableWrap}><table><thead><tr><th>When</th><th>Administrator</th><th>Decision</th><th>Reason</th></tr></thead>
      <tbody>{driver.auditTrail.map(action => <tr key={action.id}><td>{dateLabel(action.createdAt)}</td>
        <td>{action.actorUserId ?? 'System'}</td><td>{label(action.action)}</td><td>{action.reason ?? '—'}</td></tr>)}</tbody>
    </table>{!driver.auditTrail.length && <p>No review history recorded.</p>}</div></Card>;
}
