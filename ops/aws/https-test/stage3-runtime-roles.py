"""Provision read-only Stage 3 roles on the two verified restore-test databases."""

import base64
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
from urllib.parse import urlsplit


HOST = "multipleride-restore-test-20261123.cr0a6qweqy1l.ap-south-1.rds.amazonaws.com"
OWNER = "mr_rds_operator"
VERIFICATION_TABLES = {
    "backend": (
        "auth_identities", "users", "drivers", "customers", "vehicles",
        "kyc_applications", "kyc_documents", "vehicle_documents", "delivery_proofs",
        "driver_wallets", "driver_wallet_transactions", "driver_earnings", "bookings",
        "booking_stops", "trips", "fare_quotes", "pricing_versions", "fee_rules",
        "inbox_notifications", "notification_preferences", "chat_messages",
    ),
    "engine": ("engine_bookings", "engine_trips", "engine_stops", "engine_driver_positions", "engine_offers"),
}


def psql(database, sql, env, read_only=True, login=OWNER):
    child_env = {**env, "PGOPTIONS": "-c statement_timeout=12000 -c lock_timeout=5000"}
    if read_only:
        child_env["PGOPTIONS"] += " -c default_transaction_read_only=on"
    result = subprocess.run(
        ["psql", "-X", "-w", "-Atq", "-h", HOST, "-U", login, "-d", database,
         "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", "-"],
        input=sql, text=True, env=child_env, capture_output=True,
    )
    if result.returncode:
        safe = next((label for pattern, label in (
            ("password authentication failed", "credential authentication failed"),
            ("permission denied", "RDS permission denied"),
            ("certificate", "TLS certificate verification failed"),
            ("timeout", "RDS connection or operation timed out"),
        ) if pattern in result.stderr.lower()), "RDS command failed")
        raise SystemExit(f"{database}: {safe}")
    return result.stdout.strip()


def scram_verifier(password):
    salt = secrets.token_bytes(16)
    iterations = 4096
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    client_key = hmac.digest(salted, b"Client Key", "sha256")
    stored_key = hashlib.sha256(client_key).digest()
    server_key = hmac.digest(salted, b"Server Key", "sha256")

    def b64(value):
        return base64.b64encode(value).decode("ascii")

    return f"SCRAM-SHA-256${iterations}:{b64(salt)}${b64(stored_key)}:{b64(server_key)}"


def main():
    os.umask(0o077)
    if os.geteuid() != 0:
        raise SystemExit("Run in the authorized test host terminal with sudo.")
    backup_root = Path("/opt/multipleride-test")
    if not (backup_root / "stage3-rollback-rtp4qb3d").is_dir():
        raise SystemExit("Verified test configuration backup is missing.")

    container = "multipleride-aws-rehearsal-backend-1"
    live, = json.loads(subprocess.check_output(["docker", "inspect", container]))
    labels = live["Config"]["Labels"]
    if labels.get("com.docker.compose.project") != "multipleride-aws-rehearsal":
        raise SystemExit("Unexpected Compose project.")
    environment = dict(item.split("=", 1) for item in live["Config"]["Env"])
    source_url = urlsplit(environment["DATABASE_URL"])
    if source_url.hostname != HOST or source_url.path != "/mr_aws_smoke_backend":
        raise SystemExit("Unexpected database target for the existing Backend container.")
    ca, = [m["Source"] for m in live["Mounts"] if m["Destination"] == "/certs/rds-global-bundle.pem"]
    if not Path(ca).is_file():
        raise SystemExit("Existing RDS CA mount is unavailable.")
    env = {
        key: value for key, value in os.environ.items()
        if not key.startswith("PG")
    }
    env.update(PGSSLMODE="verify-full", PGSSLROOTCERT=ca, PGCONNECT_TIMEOUT="8",
               PGAPPNAME="multipleride-stage3-operator")
    password = getpass.getpass("Restore-test PostgreSQL password for mr_rds_operator (hidden): ")
    owner_env = {**env, "PGPASSWORD": password}

    authority = psql("postgres", """
SELECT rolcreaterole AND NOT rolsuper,
       (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),
       (SELECT count(*) FROM pg_database
        WHERE datname IN ('mr_verified_backend_20261213','mr_verified_engine_20261213')
          AND pg_get_userbyid(datdba)=current_user),
       (SELECT count(*) FROM pg_roles
        WHERE rolname IN ('mr_verified_backend_runtime','mr_verified_engine_runtime'))
FROM pg_roles WHERE rolname=current_user;
""", owner_env)
    print("Operator check (createrole, TLS, owned targets, existing roles):", authority, flush=True)
    if authority != "t|t|2|0":
        raise SystemExit("Role setup stopped. It requires CREATEROLE, ownership of both targets, and absent runtime role names.")

    roles = {}
    grants = {}
    for side, tables in VERIFICATION_TABLES.items():
        database = f"mr_verified_{side}_20261213"
        role = f"mr_verified_{side}_runtime"
        live_tables = set(psql(
            database, "SELECT tablename FROM pg_tables WHERE schemaname='public';", owner_env
        ).splitlines())
        essential = {"auth_identities", "users", "drivers", "customers", "vehicles", "driver_wallets"} \
            if side == "backend" else {"engine_bookings", "engine_trips"}
        if not essential <= live_tables:
            raise SystemExit(f"{side}: database does not contain required verification tables.")
        grants[side] = tuple(name for name in tables if name in live_tables)
        roles[side] = (database, role, secrets.token_urlsafe(36))

    expiry = psql("postgres", "SELECT (clock_timestamp()+interval '72 hours')::text;", owner_env)
    if not expiry or "'" in expiry or "\n" in expiry:
        raise SystemExit("Could not prepare rehearsal credential expiry.")
    stage = Path(tempfile.mkdtemp(prefix="stage3-runtime-", dir=backup_root))
    for side, (database, role, secret) in roles.items():
        with (stage / f"{side}.json").open("x", encoding="utf-8") as out:
            json.dump({"database": database, "role": role, "password": secret, "expiry": expiry}, out)
    print("Private credentials staged on Lightsail:", stage, flush=True)

    psql("postgres", "\n".join(
        f"CREATE ROLE {role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT "
        f"NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10 PASSWORD '{scram_verifier(secret)}' "
        f"VALID UNTIL '{expiry}';"
        for _, role, secret in roles.values()
    ), owner_env, read_only=False)
    for side, (database, role, _) in roles.items():
        relations = ", ".join(f'public."{name}"' for name in grants[side])
        psql(database, f"""
GRANT CONNECT ON DATABASE {database} TO {role};
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO {role};
GRANT SELECT ON {relations} TO {role};
ALTER ROLE {role} IN DATABASE {database} SET default_transaction_read_only=on;
""", owner_env, read_only=False)

    psql("postgres", "\n".join(
        f"ALTER ROLE {role} LOGIN;" for _, role, _ in roles.values()
    ), owner_env, read_only=False)
    for side, (database, role, secret) in roles.items():
        other = next(db for db, _, _ in roles.values() if db != database)
        result = psql(database, f"""
SELECT current_database()='{database}',
       current_user='{role}',
       NOT has_database_privilege(current_user,'{other}','CONNECT'),
       NOT has_schema_privilege(current_user,'public','CREATE'),
       current_setting('transaction_read_only')='on',
       (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),
       NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user));
""", {**env, "PGPASSWORD": secret}, read_only=False, login=role)
        if result != "t|t|t|t|t|t|t":
            raise SystemExit(f"{side}: runtime isolation verification failed. No service was attached.")
        print(f"{side}: runtime role, private TLS, cross-target access denial and read-only session verified.")


if __name__ == "__main__":
    main()
