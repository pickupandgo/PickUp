import { priceLegDistanceV1, type PricedDrop, type PricingRoute } from './leg-distance-v1';
import { priceRouteSlabV2 } from './route-slab-v2';
import type { PricingConfig } from './pricing-config';

export type { PricedDrop, PricingRoute } from './leg-distance-v1';

/** Prices a route with the model its pricing version names. */
export function priceRoute(pricing: PricingConfig, route: PricingRoute): PricedDrop[] {
  switch (pricing.model) {
    case 'LEG_DISTANCE_V1':
      return priceLegDistanceV1(pricing.config, route);
    case 'ROUTE_SLAB_V2':
      return priceRouteSlabV2(pricing.config, route);
  }
}
