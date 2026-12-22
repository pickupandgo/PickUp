import { readFileSync } from 'node:fs';
import { parsePricingConfig } from './pricing-config';
import { priceRoute } from './price-route';

const config = parsePricingConfig(
  'ROUTE_SLAB_V2',
  JSON.parse(readFileSync('pricing/multiple-ride-rate-card-v2.json', 'utf8')),
);
const quote = (vehicleCategory: string, legDistancesMeters: number[], weightGrams = 0) =>
  priceRoute(config, { vehicleCategory, legDistancesMeters, weightGrams });
const total = (vehicleCategory: string, distances: number[], weight = 0) =>
  quote(vehicleCategory, distances, weight).reduce((sum, row) => sum + row.farePaise, 0n);

describe('approved rate card V2', () => {
  it.each([
    [1000, 5000n],
    [2000, 5000n],
    [3000, 6450n],
    [6000, 10800n],
    [8000, 13580n],
    [12000, 19140n],
    [13000, 20530n],
  ])('passenger auto at %i metres costs %s paise', (distance, fare) => {
    expect(total('PASSENGER_AUTO', [distance])).toBe(fare);
  });
  it('charges one base and cumulative marginal rates across all goods drops', () => {
    const fares = quote('TWO_WHEELER', [3000, 4000, 2000], 10000);
    expect(fares.map((row) => row.farePaise)).toEqual([2850n, 3350n, 1600n]);
    expect(total('TWO_WHEELER', [9000], 10000)).toBe(7800n);
    expect(fares.every((row) => row.taxPaise === 0n)).toBe(true);
  });
  it('preserves the route total on included-distance and zero-distance drops', () => {
    expect(quote('TWO_WHEELER', [1000, 1000, 0], 1000).map((row) => row.farePaise)).toEqual([
      1800n,
      100n,
      100n,
    ]);
    expect(total('TWO_WHEELER', [1000, 1000, 0], 1000)).toBe(2000n);
  });
  it('rejects a multi-drop passenger ride or nonzero cargo weight', () => {
    expect(() => quote('PASSENGER_BIKE', [1000, 2000])).toThrow();
    expect(() => quote('PASSENGER_BIKE', [1000], 1)).toThrow();
  });
  it('rejects loads exceeding each vehicle capacity', () => {
    expect(() => quote('LIGHT_THREE_WHEELER', [2000], 90001)).toThrow();
    expect(() => quote('TWO_WHEELER', [2000], 0)).toThrow();
  });
  it('prices all eight distinct variants from their own rate', () => {
    for (const [category, weight, expected] of [
      ['TWO_WHEELER', 1000, 2000],
      ['LIGHT_THREE_WHEELER', 1000, 5000],
      ['THREE_WHEELER', 1000, 18500],
      ['MINI_TRUCK', 1000, 25000],
      ['PICKUP_TRUCK', 1000, 45000],
      ['HEAVY_PICKUP_TRUCK', 1000, 55000],
      ['PASSENGER_BIKE', 0, 2000],
      ['PASSENGER_AUTO', 0, 5000],
    ] as const)
      expect(total(category, [1000], weight)).toBe(BigInt(expected));
  });
});
