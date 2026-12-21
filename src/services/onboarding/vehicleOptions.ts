import type {
  DriverOnboardingSummary,
  VehicleCategory,
} from './DriverOnboardingService';
export const vehicles = [
  {
    id: 'PASSENGER_BIKE',
    category: 'TWO_WHEELER',
    title: 'Bike / Activa / EV',
    detail: '2-Wheeler',
  },
  {
    id: 'PASSENGER_AUTO',
    category: 'THREE_WHEELER',
    title: 'Auto / Taxi',
    detail: '3-Wheeler',
  },
  {
    id: 'GOODS_BIKE',
    category: 'TWO_WHEELER',
    title: 'Bike / Activa / EV',
    detail: '20\u201325 kg',
  },
  {
    id: 'GOODS_3W_LIGHT',
    category: 'THREE_WHEELER',
    title: 'Mini Taxi 3W \u00b7 Light',
    detail: 'Up to 90 kg',
  },
  {
    id: 'GOODS_3W_STANDARD',
    category: 'THREE_WHEELER',
    title: 'Mini Taxi 3W \u00b7 Standard',
    detail: 'Over 90 kg to 500 kg',
  },
  {
    id: 'GOODS_TATA_ACE',
    category: 'MINI_TRUCK',
    title: 'Tata Ace',
    detail: '750 kg  \u2022  7 \u00d7 4.5 ft',
  },
  {
    id: 'GOODS_PICKUP_1250',
    category: 'PICKUP_TRUCK',
    title: 'Pickup',
    detail: '1,250 kg  \u2022  8 \u00d7 5.5 ft',
  },
  {
    id: 'GOODS_PICKUP_1750',
    category: 'PICKUP_TRUCK',
    title: 'Pickup',
    detail: '1,750 kg  \u2022  9 \u00d7 5.5 ft',
  },
] as const;
export type VehicleOption = (typeof vehicles)[number];
export function availableOptions(s: DriverOnboardingSummary) {
  return vehicles.filter(
    v =>
      s.availableVehicleVariants?.includes(v.id) &&
      s.availableVehicleCategories?.includes(v.category),
  );
}
export function savedOption(s: DriverOnboardingSummary) {
  return availableOptions(s).find(
    v =>
      v.id === s.selectedVehicleVariant &&
      v.category === s.selectedVehicleCategory,
  );
}
export function optionLabel(
  s: DriverOnboardingSummary,
  c: VehicleCategory,
  fallback: string,
) {
  const v = savedOption(s);
  return v && v.category === c ? v.title + ' (' + v.detail + ')' : fallback;
}
