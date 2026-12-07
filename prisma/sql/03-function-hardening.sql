-- MultipleRide post-migration database security policy.
-- Execute as the application schema object owner AFTER migrations.
-- This file must not be executed using runtime credentials.
-- No business records or migration ledger rows are modified.

\set ON_ERROR_STOP on

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

DO $guard$
BEGIN
    IF has_schema_privilege('public', 'public', 'CREATE')
    THEN
        RAISE EXCEPTION 'Unsafe PUBLIC schema CREATE privilege';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        AND pg_get_userbyid(p.proowner) <> current_user
    )
    THEN
        RAISE EXCEPTION 'Unexpected application function owner';
    END IF;

    IF (
        SELECT count(*)
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        AND p.prosecdef
    ) <> 6
    THEN
        RAISE EXCEPTION 'Unexpected SECURITY DEFINER inventory';
    END IF;
END
$guard$;

REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM PUBLIC;

ALTER DEFAULT PRIVILEGES
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER FUNCTION public.admin_set_driver_legal_name_after_kyc(
    uuid, uuid, uuid, text
)
SET search_path TO pg_catalog, public, pg_temp;

ALTER FUNCTION public.admin_set_driver_status(
    uuid, text, uuid, text
)
SET search_path TO pg_catalog, public, pg_temp;

ALTER FUNCTION public.purge_closed_chat_conversations(integer)
SET search_path TO pg_catalog, public, pg_temp;

ALTER FUNCTION public.register_customer(
    text, text, text, text, text
)
SET search_path TO pg_catalog, public, pg_temp;

ALTER FUNCTION public.register_driver(
    text, text, text, text, text,
    text, text, text, text
)
SET search_path TO pg_catalog, public, pg_temp;

ALTER FUNCTION public.sync_collection_refunded()
SET search_path TO pg_catalog, public, pg_temp;

DO $verify$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        AND has_function_privilege(
            'public', p.oid, 'EXECUTE'
        )
    )
    THEN
        RAISE EXCEPTION 'PUBLIC function execution detected';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        AND p.prosecdef
        AND NOT coalesce(
            'search_path=pg_catalog, public, pg_temp'
                = ANY(p.proconfig),
            false
        )
    )
    THEN
        RAISE EXCEPTION 'Unsafe SECURITY DEFINER search path';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        WHERE t.tgrelid = 'public.delivery_proofs'::regclass
        AND t.tgname =
            'delivery_proof_immutable_binding_and_receipt'
        AND t.tgenabled = 'O'
    )
    THEN
        RAISE EXCEPTION 'Delivery proof security trigger missing';
    END IF;

    RAISE NOTICE 'PASS: Post-migration function security policy';
END
$verify$;

COMMIT;
