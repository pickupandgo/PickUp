export const VEHICLE_CATEGORIES = [
  'TWO_WHEELER',
  'THREE_WHEELER',
  'FOUR_WHEELER',
  'MINI_TRUCK',
  'PICKUP_TRUCK',
] as const;

export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const VEHICLE_VARIANTS: Readonly<Record<string, VehicleCategory>> = {
  PASSENGER_BIKE: 'TWO_WHEELER',
  PASSENGER_AUTO: 'THREE_WHEELER',
  GOODS_BIKE: 'TWO_WHEELER',
  GOODS_3W_LIGHT: 'THREE_WHEELER',
  GOODS_3W_STANDARD: 'THREE_WHEELER',
  GOODS_TATA_ACE: 'MINI_TRUCK',
  GOODS_PICKUP_1250: 'PICKUP_TRUCK',
  GOODS_PICKUP_1750: 'PICKUP_TRUCK',
};

export const QUOTE_ONLY_VEHICLES = ['JCB'] as const;

const cargoLimits: Readonly<Record<string, { overGrams?: number; upToGrams: number }>> = {
  GOODS_BIKE: { upToGrams: 25_000 },
  GOODS_3W_LIGHT: { upToGrams: 90_000 },
  GOODS_3W_STANDARD: { overGrams: 90_000, upToGrams: 500_000 },
  GOODS_TATA_ACE: { upToGrams: 750_000 },
  GOODS_PICKUP_1250: { upToGrams: 1_250_000 },
  GOODS_PICKUP_1750: { upToGrams: 1_750_000 },
};

export function baseVehicleCategory(code: string): string {
  return VEHICLE_VARIANTS[code] ?? code;
}

export function withinCargoCapacity(code: string, weightGrams: number): boolean {
  const limit = cargoLimits[code];
  return !limit || (weightGrams > (limit.overGrams ?? 0) && weightGrams <= limit.upToGrams);
}

/** Legacy bookings are goods bookings. Never infer an exact variant from a broad category. */
export function matchesVehicle(
  requested: string,
  category: string | null,
  variant?: string | null,
): boolean {
  if (!category || requested === 'JCB') return false;
  if (VEHICLE_VARIANTS[requested]) {
    return category === VEHICLE_VARIANTS[requested] && variant === requested;
  }
  return requested === category && !variant?.startsWith('PASSENGER_');
}
