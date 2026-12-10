import type { Metadata } from 'next';
import BankApprovals from '@/features/bankApprovals/BankApprovals';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute/ProtectedRoute';

export const metadata: Metadata = { title: 'Bank approvals — Multiple Ride' };

export default function BankApprovalsPage() {
  return <ProtectedRoute><BankApprovals /></ProtectedRoute>;
}
