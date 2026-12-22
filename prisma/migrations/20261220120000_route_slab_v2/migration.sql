-- Extend the pricing model and allow zero cargo weight only for passenger quotes.
ALTER TABLE pricing_versions
  DROP CONSTRAINT pricing_versions_model_valid,
  ADD CONSTRAINT pricing_versions_model_valid CHECK (model IN ('LEG_DISTANCE_V1', 'ROUTE_SLAB_V2'));

ALTER TABLE fare_quotes
  DROP CONSTRAINT fare_quotes_weight_range,
  ADD CONSTRAINT fare_quotes_weight_range CHECK (
    (vehicle_category IN ('PASSENGER_BIKE','PASSENGER_AUTO') AND weight_grams = 0)
    OR (vehicle_category NOT IN ('PASSENGER_BIKE','PASSENGER_AUTO') AND weight_grams > 0 AND weight_grams <= 100000000)
  );

-- Preserve all legacy categories and introduce distinct passenger and cargo classes.
ALTER TABLE vehicles DROP CONSTRAINT vehicles_category_check,
  ADD CONSTRAINT vehicles_category_check CHECK (category IN ('TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER', 'MINI_TRUCK', 'PICKUP_TRUCK', 'LIGHT_THREE_WHEELER', 'HEAVY_PICKUP_TRUCK', 'PASSENGER_BIKE', 'PASSENGER_AUTO'));
ALTER TABLE drivers DROP CONSTRAINT ck_driver_category_draft,
  ADD CONSTRAINT ck_driver_category_draft CHECK (selected_vehicle_category IS NULL OR selected_vehicle_category IN ('TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER', 'MINI_TRUCK', 'PICKUP_TRUCK', 'LIGHT_THREE_WHEELER', 'HEAVY_PICKUP_TRUCK', 'PASSENGER_BIKE', 'PASSENGER_AUTO'));
