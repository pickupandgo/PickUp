ALTER TABLE engine_bookings DROP CONSTRAINT engine_bookings_amounts,
  ADD CONSTRAINT engine_bookings_amounts CHECK (payable_paise >= 0 AND distance_meters >= 0
    AND ((vehicle_category IN ('PASSENGER_BIKE','PASSENGER_AUTO') AND weight_grams = 0)
      OR (vehicle_category NOT IN ('PASSENGER_BIKE','PASSENGER_AUTO') AND weight_grams > 0)));

-- A passenger destination is confirmed with the verified OTP and backend payment gate.
-- Goods deliveries still require the durable photo reference.
ALTER TABLE engine_stops DROP CONSTRAINT engine_stops_delivered,
  ADD CONSTRAINT engine_stops_delivered CHECK
    (status <> 'DELIVERED' OR (delivered_at IS NOT NULL AND (proof_uri IS NOT NULL OR otp_verified)));

CREATE FUNCTION guard_passenger_destination() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE category text;
BEGIN
  SELECT vehicle_category INTO category FROM engine_bookings WHERE id = NEW.booking_id;
  IF category IN ('PASSENGER_BIKE','PASSENGER_AUTO') THEN
    IF NEW.sequence <> 1 THEN
      RAISE EXCEPTION 'Passenger booking must have one destination';
    END IF;
    IF NEW.status = 'DELIVERED' AND (NOT NEW.otp_verified OR NEW.proof_uri IS NOT NULL) THEN
      RAISE EXCEPTION 'Passenger destination requires verified OTP and no cargo photo';
    END IF;
  ELSIF NEW.status = 'DELIVERED' AND NEW.proof_uri IS NULL THEN
    RAISE EXCEPTION 'Goods delivery requires photo proof';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_guard_passenger_destination BEFORE INSERT OR UPDATE ON engine_stops
  FOR EACH ROW EXECUTE FUNCTION guard_passenger_destination();
