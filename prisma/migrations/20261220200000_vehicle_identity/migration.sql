ALTER TABLE vehicles ADD COLUMN variant VARCHAR(40);
-- A draft must not reserve someone else's plate. Resolve any pre-existing
-- conflicts before applying this index. Never silently reassign an active plate.
CREATE UNIQUE INDEX uq_vehicle_review_plate ON vehicles
 ((upper(replace(replace(registration_number, ' ', ''), '-', ''))))
 WHERE status IN ('SUBMITTED','IN_REVIEW','VERIFIED') OR active;
CREATE OR REPLACE FUNCTION guard_verified_vehicle_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.category, NEW.variant, NEW.registration_number, NEW.make_model)
     IS DISTINCT FROM (OLD.category, OLD.variant, OLD.registration_number, OLD.make_model)
     AND (OLD.active OR OLD.status NOT IN ('DRAFT','REJECTED')) THEN
    RAISE EXCEPTION 'verified vehicle changes require replacement and reverification'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER trg_guard_verified_vehicle_identity ON vehicles;
CREATE TRIGGER trg_guard_verified_vehicle_identity
BEFORE UPDATE OF category,variant,registration_number,make_model ON vehicles
FOR EACH ROW EXECUTE FUNCTION guard_verified_vehicle_identity();