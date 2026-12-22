import type { FareQuote } from '../api/types';
import type { BookingDraft } from './BookingContext';
import { vehicleCategoryFor } from '../data/mockData';
import { isPassengerCategory } from '../utils/rideCategory';

export const quoteMatchesDraft = (quote: FareQuote, draft: BookingDraft): boolean => {
  const category = vehicleCategoryFor(draft.vehicleType);
  const passenger = isPassengerCategory(category);
  const same = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) =>
    Math.abs(a.latitude - b.latitude) < 0.000001 && Math.abs(a.longitude - b.longitude) < 0.000001;
  return !!draft.pickup && same(quote.pickup, draft.pickup) &&
    quote.vehicleCategory === category &&
    (!passenger || draft.drops.length === 1) &&
    Math.abs(quote.weightKg - (passenger ? 0 : draft.weightKg ?? 10)) < 0.000001 &&
    quote.drops.length === draft.drops.length &&
    [...quote.drops].sort((a, b) => a.sequence - b.sequence).every((drop, i) => same(drop, draft.drops[i]));
};
