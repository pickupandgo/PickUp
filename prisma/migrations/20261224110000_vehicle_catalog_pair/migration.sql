-- A broad category remains valid for existing vehicles with no variant.
ALTER TABLE vehicles
  ADD CONSTRAINT ck_vehicle_catalog_pair CHECK (
    variant IS NULL OR (
      (category = 'TWO_WHEELER' AND variant IN ('PASSENGER_BIKE','GOODS_BIKE')) OR
      (category = 'THREE_WHEELER' AND variant IN ('PASSENGER_AUTO','GOODS_3W_LIGHT','GOODS_3W_STANDARD')) OR
      (category = 'MINI_TRUCK' AND variant = 'GOODS_TATA_ACE') OR
      (category = 'PICKUP_TRUCK' AND variant IN ('GOODS_PICKUP_1250','GOODS_PICKUP_1750'))
    )
  );

-- Existing restricted application roles also need access to update the new column.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mr_app') THEN
    GRANT UPDATE (variant) ON TABLE public.vehicles TO mr_app;
  END IF;
END;
$$;
