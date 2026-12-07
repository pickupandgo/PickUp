-- Run after grants and function hardening.
\set ON_ERROR_STOP on

DO $verify$
BEGIN
    IF pg_has_role(
        'mr_app', 'mr_ci_backend_owner', 'MEMBER'
    )
    OR has_schema_privilege(
        'mr_app', 'public', 'CREATE'
    )
    OR has_database_privilege(
        'mr_app', current_database(), 'TEMP'
    )
    THEN
        RAISE EXCEPTION 'Runtime isolation failure';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_roles
        WHERE rolname IN ('mr_app', 'mr_ci_backend_owner')
        AND (
            rolcanlogin OR rolsuper OR rolcreatedb
            OR rolcreaterole OR rolbypassrls
            OR rolreplication
        )
    )
    THEN
        RAISE EXCEPTION 'Unexpected elevated role';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p', 'S')
        AND pg_get_userbyid(c.relowner)
            <> 'mr_ci_backend_owner'
    )
    THEN
        RAISE EXCEPTION 'Incorrect object owner';
    END IF;

    IF (
        SELECT count(*)
        FROM public._prisma_migrations
        WHERE finished_at IS NOT NULL
        AND rolled_back_at IS NULL
    ) <> 34
    THEN
        RAISE EXCEPTION 'Unexpected migration history';
    END IF;
END
$verify$;
