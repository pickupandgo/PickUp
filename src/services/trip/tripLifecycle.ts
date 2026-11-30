import type { ActiveTrip } from '../../types/trip';

// DELIVERED still needs the engine's explicit completion/payment confirmation.
export const isTerminalTrip = (trip: ActiveTrip): boolean => trip.engineStatus
  ? ['COMPLETED', 'CANCELLED'].includes(trip.engineStatus)
  : ['completed', 'cancelled', 'expired'].includes(trip.status);

export function canTakeDropProof(trip: ActiveTrip | null, stopId: string): boolean {
  const current = trip?.stops[trip.currentStopIndex];
  return trip?.engineStatus === 'DROP_PROGRESS' && current?.id === stopId &&
    current.type !== 'pickup' && current.engineStatus === 'ARRIVED' && current.otpVerified === true;
}
