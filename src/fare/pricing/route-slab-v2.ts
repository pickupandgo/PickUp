import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { divideHalfUp } from '../../common/money';
import type { RouteSlabV2Config } from './pricing-config';
import { isPassengerCategory } from './pricing-config';
import { type PricedDrop, type PricingRoute, UnpricedCategoryError } from './leg-distance-v1';

const METERS_PER_KM = 1000n;
const MIN_DROP_PAISE = 100n;

/** The base is charged once. The marginal charge for each metre is determined by its
 * cumulative position on the ordered route. Prefix totals are rounded to paise, so
 * their differences always reconcile exactly with the whole-route price.
 */
export function priceRouteSlabV2(config: RouteSlabV2Config, route: PricingRoute): PricedDrop[] {
  const rates = config.vehicles[route.vehicleCategory];
  if (!rates) throw new UnpricedCategoryError(route.vehicleCategory);
  const passenger = isPassengerCategory(route.vehicleCategory);
  if (
    passenger
      ? route.weightGrams !== 0 || route.legDistancesMeters.length !== 1
      : route.weightGrams <= 0 ||
        rates.capacityGrams === null ||
        route.weightGrams > rates.capacityGrams
  ) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      HttpStatus.UNPROCESSABLE_ENTITY,
      passenger
        ? 'Passenger rides require one destination and no goods weight'
        : 'Goods weight exceeds the selected vehicle capacity or is invalid',
    );
  }

  let distance = 0;
  let previous = 0n;
  const fares = route.legDistancesMeters.map((meters) => {
    if (!Number.isSafeInteger(meters) || meters < 0) throw new RangeError('Invalid leg distance');
    distance += meters;
    let lower = rates.includedMeters;
    let numerator = BigInt(rates.baseFarePaise) * METERS_PER_KM;
    for (const slab of rates.slabs) {
      const upper = Math.min(distance, slab.upToMeters ?? distance);
      if (upper > lower) numerator += BigInt(upper - lower) * BigInt(slab.perKmPaise);
      if (slab.upToMeters === null || upper === distance) break;
      lower = slab.upToMeters;
    }
    const prefix = divideHalfUp(numerator, METERS_PER_KM);
    const fare = prefix - previous;
    previous = prefix;
    return fare;
  });

  // Existing payment obligations require at least INR 1 per drop. Reallocate part of
  // other drops' already-priced fare for zero/sub-rupee marginal legs, without
  // increasing the route total, inventing a second base or issuing a zero-value payment.
  if (previous < BigInt(fares.length) * MIN_DROP_PAISE) {
    throw new AppError(
      ErrorCode.AMOUNT_OUT_OF_RANGE,
      HttpStatus.UNPROCESSABLE_ENTITY,
      'The route fare cannot support separate payment for this many drops',
    );
  }
  for (let index = 0; index < fares.length; index++) {
    let deficit = MIN_DROP_PAISE - fares[index]!;
    if (deficit <= 0n) continue;
    for (let donor = 0; donor < fares.length && deficit > 0n; donor++) {
      if (donor === index) continue;
      const available = fares[donor]! - MIN_DROP_PAISE;
      if (available <= 0n) continue;
      const transfer = available < deficit ? available : deficit;
      fares[donor] = fares[donor]! - transfer;
      fares[index] = fares[index]! + transfer;
      deficit -= transfer;
    }
    if (deficit !== 0n) throw new Error('Drop allocation did not reconcile');
  }
  return fares.map((farePaise) => ({ farePaise, taxPaise: 0n }));
}
