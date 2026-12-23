import type { TripHistoryRecord } from '../../types/tripHistory';
import type { VehicleCategory } from '../onboarding/DriverOnboardingService';
import { historyVehicle } from './tripHistoryPresentation';
import { vehicles } from '../onboarding/vehicleOptions';

/** One source for all three trip vehicle displays. No current-vehicle lookup is permitted.
 * EngineTrip has no vehicle relation/snapshot; its only verified field is booked category.
 */
export function historicalVehicle(trip: Pick<TripHistoryRecord, 'vehicleCategory'>) {
  const category = historyVehicle(trip.vehicleCategory);
  const artworkKey = vehicles.find(option => option.id === trip.vehicleCategory)?.category ?? trip.vehicleCategory;
  const suppliedArtwork = new Set(['TWO_WHEELER', 'THREE_WHEELER', 'MINI_TRUCK', 'PICKUP_TRUCK']);
  return { title: category.label, icon: category.icon, model: null, registration: null,
    detailsNote: 'Model and registration were not recorded for this trip.',
    artworkCategory: artworkKey && suppliedArtwork.has(artworkKey) ? artworkKey as VehicleCategory : null };
}
