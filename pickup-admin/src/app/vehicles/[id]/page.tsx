import type { Metadata } from 'next';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute/ProtectedRoute';
import VehicleDetailPage from '@/features/vehicles/VehicleDetailPage';

export const metadata: Metadata = {
  title: 'Vehicle Detail — Pick Up Admin Panel',
};

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ driverId?: string }>;
}

export default async function VehicleDetailRoute({ params, searchParams }: Props) {
  const { id } = await params;
  const { driverId } = await searchParams;
  return <ProtectedRoute><VehicleDetailPage vehicleId={id} driverId={driverId} /></ProtectedRoute>;
}
