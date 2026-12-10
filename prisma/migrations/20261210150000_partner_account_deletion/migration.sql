ALTER TABLE drivers ADD COLUMN partner_deleted_at timestamptz(6);

CREATE TABLE partner_deletion_cases (
    driver_id uuid PRIMARY KEY REFERENCES drivers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    inbox_reference varchar(100) NOT NULL UNIQUE,
    verified_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    verified_at timestamptz(6) NOT NULL DEFAULT now(),
    provider_review_reference varchar(100),
    purge_after timestamptz(6),
    completed_at timestamptz(6),
    CHECK (completed_at IS NULL OR (purge_after IS NOT NULL AND completed_at >= purge_after))
);

CREATE FUNCTION begin_partner_deletion(p_driver_id uuid, p_admin_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_driver drivers%ROWTYPE;
    v_case partner_deletion_cases%ROWTYPE;
    v_balance bigint;
    v_delay interval := interval '0 seconds';
    v_now timestamptz := clock_timestamp();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_admin_id AND role = 'ADMIN' AND status = 'ACTIVE') THEN
        RAISE EXCEPTION 'active administrator required' USING ERRCODE = '42501';
    END IF;

    -- Registration locks the user first. Assignment holds a share lock on the Driver row.
    PERFORM 1 FROM users WHERE id = (SELECT user_id FROM drivers WHERE id = p_driver_id) FOR UPDATE;
    SELECT * INTO v_driver FROM drivers WHERE id = p_driver_id FOR UPDATE;
    SELECT * INTO v_case FROM partner_deletion_cases WHERE driver_id = p_driver_id FOR UPDATE;
    IF v_case.driver_id IS NULL THEN RETURN 'CASE_REQUIRED'; END IF;
    IF v_driver.partner_deleted_at IS NOT NULL THEN RETURN 'READY'; END IF;

    IF EXISTS (SELECT 1 FROM trips WHERE driver_id = p_driver_id AND status NOT IN ('COMPLETED','CANCELLED')) THEN
        RETURN 'ACTIVE_TRIP';
    END IF;
    SELECT balance_paise INTO v_balance FROM driver_wallets WHERE driver_id = p_driver_id FOR UPDATE;
    IF coalesce(v_balance, 0) <> 0 OR EXISTS (
        SELECT 1 FROM payments WHERE user_id = v_driver.user_id AND purpose = 'DRIVER_WALLET_TOPUP'
          AND status IN ('PENDING','REFUND_PENDING')
    ) THEN RETURN 'WALLET_OPEN'; END IF;
    IF EXISTS (SELECT 1 FROM driver_earnings WHERE driver_id = p_driver_id AND status NOT IN ('PAID','SETTLED_IN_CASH'))
       OR EXISTS (SELECT 1 FROM driver_payouts WHERE driver_id = p_driver_id AND status NOT IN ('PROCESSED','FAILED','REVERSED'))
       OR EXISTS (SELECT 1 FROM payment_collections WHERE collected_by_driver_id = p_driver_id AND status = 'PENDING')
       OR EXISTS (SELECT 1 FROM payment_disputes d JOIN trips t ON t.booking_id = d.booking_id
                   WHERE t.driver_id = p_driver_id AND lower(d.status) NOT IN ('closed','won','lost'))
       OR EXISTS (SELECT 1 FROM payment_refunds r JOIN trips t ON t.booking_id = r.booking_id
                   WHERE t.driver_id = p_driver_id AND r.status IN ('PENDING','PROCESSING'))
       OR EXISTS (SELECT 1 FROM bank_account_change_requests WHERE driver_id = p_driver_id
                   AND status IN ('PENDING_STEP_UP','STEP_UP_VERIFIED') AND expires_at > v_now)
    THEN RETURN 'FINANCE_OPEN'; END IF;
    IF v_case.provider_review_reference IS NULL AND (
        EXISTS (SELECT 1 FROM driver_bank_accounts WHERE driver_id = p_driver_id)
        OR EXISTS (SELECT 1 FROM kyc_applications WHERE driver_id = p_driver_id AND provider_reference IS NOT NULL)
    ) THEN RETURN 'PROVIDER_REVIEW_REQUIRED'; END IF;

    IF EXISTS (SELECT 1 FROM kyc_documents doc JOIN kyc_applications app ON app.id = doc.application_id
               WHERE app.driver_id = p_driver_id)
       OR EXISTS (SELECT 1 FROM vehicle_documents doc JOIN vehicles v ON v.id = doc.vehicle_id
                  WHERE v.driver_id = p_driver_id AND doc.storage_key IS NOT NULL)
    THEN
        -- Upload links already issued before the lock can live for up to 900 seconds.
        v_delay := interval '15 minutes';
    END IF;
    v_now := clock_timestamp();
    UPDATE drivers SET partner_deleted_at = v_now, approval_status = 'SUSPENDED',
        approved_at = NULL, approved_by_user_id = NULL, updated_at = v_now WHERE id = p_driver_id;
    UPDATE partner_deletion_cases SET purge_after = v_now + v_delay WHERE driver_id = p_driver_id;
    UPDATE driver_wallets SET status = 'BLOCKED', updated_at = v_now WHERE driver_id = p_driver_id;
    DELETE FROM device_tokens WHERE user_id = v_driver.user_id AND role = 'DRIVER';
    DELETE FROM inbox_notifications WHERE user_id = v_driver.user_id AND role = 'DRIVER';
    INSERT INTO admin_actions(actor_user_id,action,target_type,target_id,details)
        VALUES (p_admin_id,'PARTNER_DELETION_STARTED','DRIVER',p_driver_id::text,
                jsonb_build_object('caseReference',v_case.inbox_reference));
    RETURN 'READY';
END;
$$;

CREATE FUNCTION complete_partner_deletion(p_driver_id uuid, p_admin_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    v_case partner_deletion_cases%ROWTYPE;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_admin_id AND role = 'ADMIN' AND status = 'ACTIVE') THEN
        RAISE EXCEPTION 'active administrator required' USING ERRCODE = '42501';
    END IF;
    PERFORM 1 FROM drivers WHERE id = p_driver_id AND partner_deleted_at IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    SELECT * INTO v_case FROM partner_deletion_cases WHERE driver_id = p_driver_id FOR UPDATE;
    IF v_case.completed_at IS NOT NULL THEN RETURN true; END IF;
    IF v_case.purge_after IS NULL OR v_case.purge_after > clock_timestamp() THEN RETURN false; END IF;

    DELETE FROM document_scan_events WHERE object_key IN (
        SELECT doc.storage_key FROM kyc_documents doc JOIN kyc_applications app ON app.id = doc.application_id
          WHERE app.driver_id = p_driver_id
        UNION
        SELECT doc.storage_key FROM vehicle_documents doc JOIN vehicles v ON v.id = doc.vehicle_id
          WHERE v.driver_id = p_driver_id
    );
    DELETE FROM kyc_events WHERE application_id IN (SELECT id FROM kyc_applications WHERE driver_id = p_driver_id);
    DELETE FROM kyc_documents WHERE application_id IN (SELECT id FROM kyc_applications WHERE driver_id = p_driver_id);
    DELETE FROM kyc_applications WHERE driver_id = p_driver_id;
    DELETE FROM vehicle_change_requests WHERE driver_id = p_driver_id;
    DELETE FROM vehicle_documents WHERE vehicle_id IN (SELECT id FROM vehicles WHERE driver_id = p_driver_id);
    DELETE FROM vehicles WHERE driver_id = p_driver_id;
    DELETE FROM chat_messages WHERE sender_role = 'DRIVER'
      AND sender_user_id = (SELECT user_id FROM drivers WHERE id = p_driver_id);
    UPDATE drivers SET profile_name = NULL, legal_name = NULL, email = NULL, date_of_birth = NULL,
        gender = NULL, residential_address = NULL, city = NULL, state = NULL, pin_code = NULL,
        selected_vehicle_category = NULL, driving_license_ciphertext = NULL, driving_license_last4 = NULL,
        licence_expires_on = NULL, licence_vehicle_classes = '{}', vehicle_type = NULL,
        vehicle_make_model = NULL, vehicle_registration_number = NULL, driving_license_number = NULL,
        updated_at = clock_timestamp()
      WHERE id = p_driver_id;
    UPDATE partner_deletion_cases SET completed_at = clock_timestamp() WHERE driver_id = p_driver_id;
    INSERT INTO admin_actions(actor_user_id,action,target_type,target_id,details)
        VALUES (p_admin_id,'PARTNER_DELETION_COMPLETED','DRIVER',p_driver_id::text,
                jsonb_build_object('caseReference',v_case.inbox_reference));
    RETURN true;
END;
$$;

-- In-flight registration and old clients cannot restore a deleted profile.
CREATE FUNCTION protect_deleted_partner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.partner_deleted_at IS NOT NULL AND (
        NEW.partner_deleted_at IS DISTINCT FROM OLD.partner_deleted_at OR NEW.approval_status <> 'SUSPENDED'
        OR NEW.approved_at IS NOT NULL OR NEW.approved_by_user_id IS NOT NULL
        OR num_nonnulls(NEW.profile_name, NEW.legal_name, NEW.email, NEW.date_of_birth, NEW.gender,
            NEW.residential_address, NEW.city, NEW.state, NEW.pin_code, NEW.selected_vehicle_category,
            NEW.driving_license_ciphertext, NEW.driving_license_last4, NEW.licence_expires_on,
            NEW.vehicle_type, NEW.vehicle_make_model, NEW.vehicle_registration_number, NEW.driving_license_number) > 0
        OR cardinality(NEW.licence_vehicle_classes) > 0
    ) THEN RETURN NULL; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER keep_deleted_partner_scrubbed BEFORE UPDATE ON drivers
FOR EACH ROW EXECUTE FUNCTION protect_deleted_partner();

-- A request authenticated just before deletion cannot reserve new Driver-only obligations.
CREATE FUNCTION prevent_deleted_partner_topup() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_deleted_at timestamptz;
BEGIN
    SELECT partner_deleted_at INTO v_deleted_at FROM drivers WHERE user_id = NEW.user_id FOR SHARE;
    IF v_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Partner account is closed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER no_closed_partner_topup BEFORE INSERT ON payments
FOR EACH ROW WHEN (NEW.purpose = 'DRIVER_WALLET_TOPUP') EXECUTE FUNCTION prevent_deleted_partner_topup();

CREATE FUNCTION prevent_deleted_partner_bank_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_deleted_at timestamptz;
BEGIN
    SELECT partner_deleted_at INTO v_deleted_at FROM drivers WHERE id = NEW.driver_id FOR SHARE;
    IF v_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Partner account is closed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER no_closed_partner_bank_change BEFORE INSERT ON bank_account_change_requests
FOR EACH ROW EXECUTE FUNCTION prevent_deleted_partner_bank_change();

REVOKE ALL ON FUNCTION begin_partner_deletion(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION complete_partner_deletion(uuid,uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mr_app') THEN
    GRANT SELECT, INSERT ON partner_deletion_cases TO mr_app;
    GRANT UPDATE (provider_review_reference) ON partner_deletion_cases TO mr_app;
    GRANT EXECUTE ON FUNCTION begin_partner_deletion(uuid,uuid), complete_partner_deletion(uuid,uuid) TO mr_app;
  END IF;
END $$;
