export const isPassengerCategory = (category?: string | null): boolean =>
  category === 'PASSENGER_BIKE' || category === 'PASSENGER_AUTO';
export type BookingService = 'GOODS' | 'PASSENGER';
