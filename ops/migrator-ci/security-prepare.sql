-- Synthetic CI databases only.
\set ON_ERROR_STOP on

BEGIN;

DO $guard$
BEGIN
    IF current_database() NOT IN (
        'mr_migrator_upgrade_ci',
        'mr_migrator_fresh_ci'
    ) OR current_user <> 'ci_owner'
    THEN
        RAISE EXCEPTION 'Unsafe CI database target';
    END IF;
END
$guard$;

SET LOCAL search_path = pg_catalog, public, pg_temp;

SELECT format(
    'REVOKE CONNECT, TEMP ON DATABASE %I FROM PUBLIC;',
    current_database()
)
\gexec

REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT USAGE, CREATE ON SCHEMA public
TO mr_ci_backend_owner;

GRANT USAGE ON SCHEMA public TO mr_app;

SELECT format(
    'ALTER %s %I.%I OWNER TO mr_ci_backend_owner;',
    CASE WHEN t.typtype = 'd'
         THEN 'DOMAIN' ELSE 'TYPE' END,
    n.nspname,
    t.typname
)
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
AND t.typtype IN ('e', 'd')
\gexec

SELECT format(
    'ALTER TABLE %I.%I OWNER TO mr_ci_backend_owner;',
    n.nspname,
    c.relname
)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
AND c.relkind IN ('r', 'p')
\gexec

SELECT format(
    'ALTER SEQUENCE %I.%I OWNER TO mr_ci_backend_owner;',
    n.nspname,
    c.relname
)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
AND c.relkind = 'S'
\gexec

SELECT format(
    'ALTER ROUTINE %I.%I(%s) OWNER TO mr_ci_backend_owner;',
    n.nspname,
    p.proname,
    pg_get_function_identity_arguments(p.oid)
)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
AND p.prokind IN ('f', 'p', 'w')
\gexec

COMMIT;

SET ROLE mr_ci_backend_owner;
SET search_path = pg_catalog, public, pg_temp;

\echo PASS: Dedicated CI object ownership
