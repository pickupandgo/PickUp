import type { Metadata } from 'next';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute/ProtectedRoute';
import PayoutBatches from '@/features/payouts/PayoutBatches';

export const metadata: Metadata = { title: 'Driver payouts — Multiple Ride' };

export default function PayoutsPage() {
  return <ProtectedRoute><PayoutBatches /></ProtectedRoute>;
}
