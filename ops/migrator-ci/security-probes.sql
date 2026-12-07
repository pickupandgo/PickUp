-- Run after grants and function hardening.
\set ON_ERROR_STOP on

BEGIN;
SET LOCAL search_path = pg_catalog, public, pg_temp;

DO $tests$
DECLARE
    customer_result record;
    driver_result record;
    repeated_result record;
BEGIN
    IF current_user <> session_user
        OR current_user NOT IN ('mr_ci_runtime_upgrade', 'mr_ci_runtime_fresh')
    THEN
        RAISE EXCEPTION 'Expected separately authenticated runtime login';
    END IF;

    BEGIN
        SET ROLE mr_ci_backend_owner;
        RAISE EXCEPTION 'Runtime unexpectedly assumed the object owner';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Runtime cannot assume the object owner';
    END;

    BEGIN
        UPDATE public._prisma_migrations SET logs = NULL WHERE false;
        RAISE EXCEPTION 'Migration ledger UPDATE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Migration ledger UPDATE denied';
    END;

    SELECT * INTO customer_result
    FROM public.register_customer(
        'firebase',
        'mr-ci-dual-profile-customer',
        '+15555559001'
    );

    IF customer_result.outcome IS DISTINCT FROM 'CREATED'
    THEN
        RAISE EXCEPTION 'Customer registration failed';
    END IF;

    SELECT * INTO driver_result
    FROM public.register_driver(
        'firebase',
        'mr-ci-dual-profile-customer',
        '+15555559001'
    );

    IF driver_result.outcome IS DISTINCT FROM 'CREATED'
    OR driver_result.registered_user_id IS DISTINCT FROM
        customer_result.registered_user_id
    THEN
        RAISE EXCEPTION 'Dual-profile registration failed';
    END IF;

    SELECT * INTO repeated_result
    FROM public.register_driver(
        'firebase',
        'mr-ci-dual-profile-customer',
        '+15555559001'
    );

    IF repeated_result.outcome IS DISTINCT FROM 'EXISTING'
    OR repeated_result.registered_driver_id IS DISTINCT FROM
        driver_result.registered_driver_id
    THEN
        RAISE EXCEPTION 'Registration idempotence failed';
    END IF;

    IF (
        SELECT count(*)
        FROM public.driver_wallets
        WHERE driver_id = driver_result.registered_driver_id
    ) <> 1
    THEN
        RAISE EXCEPTION 'Driver wallet uniqueness failed';
    END IF;

    RAISE NOTICE 'PASS: Customer-to-Driver registration';
    RAISE NOTICE 'PASS: Same identity and unique wallet';
    RAISE NOTICE 'PASS: Registration idempotence';

    SELECT * INTO driver_result
    FROM public.register_driver(
        'firebase',
        'mr-ci-dual-profile-driver',
        '+15555559002'
    );

    SELECT * INTO customer_result
    FROM public.register_customer(
        'firebase',
        'mr-ci-dual-profile-driver',
        '+15555559002'
    );

    IF driver_result.outcome IS DISTINCT FROM 'CREATED'
    OR customer_result.outcome IS DISTINCT FROM 'CREATED'
    OR customer_result.registered_user_id IS DISTINCT FROM
        driver_result.registered_user_id
    THEN
        RAISE EXCEPTION 'Driver-to-Customer registration failed';
    END IF;

    RAISE NOTICE 'PASS: Driver-to-Customer registration';

    BEGIN
        UPDATE public.users SET phone = phone WHERE false;
        RAISE EXCEPTION 'Identity UPDATE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Direct identity UPDATE denied';
    END;

    BEGIN
        UPDATE public.driver_wallet_transactions
        SET id = id WHERE false;

        RAISE EXCEPTION 'Ledger UPDATE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Wallet ledger UPDATE denied';
    END;

    BEGIN
        UPDATE public.payments SET amount_paise = amount_paise WHERE false;
        RAISE EXCEPTION 'Payment amount UPDATE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Payment amount UPDATE denied';
    END;

    BEGIN
        UPDATE public.delivery_proofs SET key = key WHERE false;
        RAISE EXCEPTION 'Proof key UPDATE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Delivery proof key UPDATE denied';
    END;

    BEGIN
        DELETE FROM public.delivery_proofs WHERE false;
        RAISE EXCEPTION 'Proof DELETE unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Delivery proof DELETE denied';
    END;

    BEGIN
        PERFORM 1 FROM public._prisma_migrations LIMIT 1;
        RAISE EXCEPTION 'Migration ledger unexpectedly accessible';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Migration ledger access denied';
    END;

    BEGIN
        CREATE TABLE public.mr_ci_forbidden_ddl(id integer);
        RAISE EXCEPTION 'Runtime DDL unexpectedly allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'PASS: Runtime DDL denied';
    END;

    IF NOT has_function_privilege(
        current_user,
        'public.booking_collected_status(uuid)',
        'EXECUTE'
    )
    OR NOT has_function_privilege(
        current_user,
        'public.booking_money_status(uuid)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION 'Missing booking helper privileges';
    END IF;

    RAISE NOTICE 'PASS: Booking helper permissions';
END
$tests$;

ROLLBACK;

\echo PASS: Synthetic registration records rolled back
\echo SECURITY_POLICY_TESTS_PASS
