export const VEHICLE_CATEGORIES = [
  'TWO_WHEELER',
  'THREE_WHEELER',
  'FOUR_WHEELER',
  'MINI_TRUCK',
  'PICKUP_TRUCK',
  'LIGHT_THREE_WHEELER',
  'HEAVY_PICKUP_TRUCK',
  'PASSENGER_BIKE',
  'PASSENGER_AUTO',
] as const;
export const isPassengerVehicle = (
  category: string | null | undefined,
): boolean => category === 'PASSENGER_BIKE' || category === 'PASSENGER_AUTO';
