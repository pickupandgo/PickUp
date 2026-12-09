import type { Metadata } from 'next';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute/ProtectedRoute';
import KYCDetailPage from '@/features/kyc/KYCDetailPage';

export const metadata: Metadata = {
  title: 'KYC Review — Pick Up Admin Panel',
};

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ driverId?: string }>;
}

export default async function KYCDetailRoute({ params, searchParams }: Props) {
  const { id } = await params;
  const { driverId } = await searchParams;
  return <ProtectedRoute><KYCDetailPage kycId={id} driverId={driverId} /></ProtectedRoute>;
}
