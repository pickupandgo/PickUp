"""Pair two independently consistent Render exports, with encrypted-only disk output."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


EXPECTED_DATABASES = {"backend": "multipleride_j9os", "engine": "multipleride_engine"}
EXPECTED_HOST = "dpg-dbdia7hsrm7s73brlpk0-a.oregon-postgres.render.com"


def client(command, stage, env=None, payload=None, timeout=120):
    result = subprocess.run(
        command, input=payload, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        env=env, timeout=timeout, check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"{stage} failed (exit {result.returncode})")
    return result.stdout


def database_environment(database):
    env = os.environ.copy()
    if env.get("PGHOST") != EXPECTED_HOST or env.get("PGSSLMODE") != "verify-full":
        raise RuntimeError("Unexpected Render connection target or TLS mode")
    if not env.get("PGPASSWORD") or not env.get("PGSSLROOTCERT"):
        raise RuntimeError("Protected connection or CA input is missing")
    env.update(
        PGDATABASE=database, PGAPPNAME="multipleride-migration-readonly",
        PGCONNECT_TIMEOUT="8", PGOPTIONS="-c default_transaction_read_only=on",
        MR_RECONCILE_KEY_ROWS="true", MR_RECONCILE_ALL_TABLES="true",
    )
    return env


def open_snapshot(env):
    keeper = subprocess.Popen(
        ["psql", "-X", "-w", "-Atq", "-v", "ON_ERROR_STOP=1"], env=env,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    try:
        keeper.stdin.write(b"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '10s';
SET LOCAL idle_in_transaction_session_timeout = '180s';
SET LOCAL timezone = 'UTC';
SELECT json_build_object('database', current_database(),
  'read_only', current_setting('transaction_read_only')='on',
  'tls', (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),
  'started_utc', transaction_timestamp(),
  'wal_at_capture', pg_current_wal_lsn(),
  'public_sequences', (SELECT count(*) FROM pg_class c JOIN pg_namespace n
                       ON n.oid=c.relnamespace WHERE c.relkind='S' AND n.nspname='public'),
  'snapshot', pg_export_snapshot());
""")
        keeper.stdin.flush()
        line = keeper.stdout.readline()
        if not line:
            raise RuntimeError("Unable to open Render read-only snapshot")
        meta = json.loads(line)
        if meta["database"] != env["PGDATABASE"] or not meta["read_only"] or not meta["tls"]:
            raise RuntimeError("Unexpected snapshot database, access, or TLS")
        return keeper, meta
    except BaseException:
        close_snapshot(keeper)
        raise


def close_snapshot(keeper):
    if keeper.poll() is not None:
        return
    try:
        keeper.communicate(b"ROLLBACK;\n\\q\n", timeout=5)
    except subprocess.TimeoutExpired:
        keeper.kill()
        keeper.wait()


def encrypt_and_verify(age, recipient, identity, data, output):
    client([age, "--encrypt", "-r", recipient, "-o", str(output)], "age encryption",
           payload=data)
    restored = client([age, "--decrypt", "-i", "-", str(output)],
                      "age authenticated decrypt", payload=identity)
    source_hash = hashlib.sha256(data).hexdigest()
    if hashlib.sha256(restored).hexdigest() != source_hash:
        raise RuntimeError("Authenticated plaintext checksum did not match")
    with output.open("rb") as encrypted:
        ciphertext_hash = hashlib.file_digest(encrypted, "sha256").hexdigest()
    return {
        "file": output.name,
        "encrypted_bytes": output.stat().st_size,
        "ciphertext_sha256": ciphertext_hash,
        "authenticated_plaintext_sha256": source_hash,
    }


def export_one(name, env, meta, args, recipient, identity, directory):
    data = client(
        ["pg_dump", "--format=custom", "--no-owner", "--no-privileges",
         "--lock-wait-timeout=5s", f"--snapshot={meta['snapshot']}"],
        f"{name} pg_dump", env=env,
    )
    if not data.startswith(b"PGDMP"):
        raise RuntimeError(f"{name} did not produce a PostgreSQL custom archive")
    toc = client(["pg_restore", "--list"], f"{name} archive TOC", payload=data)
    table_data = len(re.findall(rb"(?m)^\d+; \d+ \d+ TABLE DATA ", toc))
    sequence_sets = len(re.findall(rb"(?m)^\d+; \d+ \d+ SEQUENCE SET ", toc))
    if not table_data or sequence_sets < meta["public_sequences"]:
        raise RuntimeError(f"{name} TOC did not contain the expected data and sequence entries")

    audit = client(
        ["psql", "-X", "-w", "-Atq", "-v", "ON_ERROR_STOP=1",
         "-v", f"audit_snapshot={meta['snapshot']}", "-f", args.audit_sql],
        f"{name} same-snapshot audit", env=env, timeout=155,
    )
    rows = [json.loads(line) for line in audit.splitlines() if line.startswith(b"{")]
    checked = next(row for row in rows if row["kind"] == "target")
    if checked["database"] != meta["database"] or not checked["read_only"] or not checked["tls"]:
        raise RuntimeError(f"{name} audit target did not agree with its backup")
    tables = {row["table"]: row["rows"] for row in rows
              if row["kind"] == "table" and row["availability"] == "present"}
    mandatory = {"users", "customers", "drivers", "auth_identities", "bookings"} if name == "backend" else {
        "engine_bookings", "engine_trips", "engine_outbox",
    }
    if not mandatory.issubset(tables):
        raise RuntimeError(f"{name} audit omitted a required business table")
    files = [
        encrypt_and_verify(args.age, recipient, identity, data, directory / f"{name}.dump.age"),
        encrypt_and_verify(args.age, recipient, identity, audit, directory / f"{name}.audit.jsonl.age"),
    ]
    fks = [row for row in rows if row["kind"] == "foreign_key"]
    return {
        "snapshot": {key: value for key, value in meta.items() if key != "snapshot"},
        "table_data_entries": table_data, "sequence_set_entries": sequence_sets,
        "table_counts": tables, "foreign_keys_checked": len(fks),
        "foreign_key_orphans": sum(row["orphans"] for row in fks), "files": files,
        "cross_database_keys": {row["namespace"]: set(row["keys"]) for row in rows
                                if row["kind"] == "cross_database_keys"},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--age", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--audit-sql", required=True)
    args = parser.parse_args()
    identity = sys.stdin.buffer.read(8192)
    recipient = os.environ["MR_BACKUP_AGE_RECIPIENT"]
    if not identity.startswith(b"AGE-SECRET-KEY-") or not re.fullmatch(r"age1[a-z0-9]{58}", recipient):
        raise RuntimeError("Backup key material did not match the approved format")

    directory = Path(tempfile.mkdtemp(prefix="render-full-", dir=args.output_dir))
    opened = {}
    try:
        for name, database in EXPECTED_DATABASES.items():
            env = database_environment(database)
            keeper, meta = open_snapshot(env)
            opened[name] = (keeper, env, meta)
        with ThreadPoolExecutor(max_workers=2) as executor:
            pending = {name: executor.submit(export_one, name, env, meta, args, recipient,
                                             identity, directory)
                       for name, (_, env, meta) in opened.items()}
            exported = {name: task.result() for name, task in pending.items()}
    finally:
        for keeper, _, _ in opened.values():
            close_snapshot(keeper)

    a = exported["backend"].pop("cross_database_keys")
    b = exported["engine"].pop("cross_database_keys")
    report = {
        "completed_utc": datetime.now(timezone.utc).isoformat(),
        "directory": directory.name,
        "independently_consistent_snapshots": True,
        "cross_database_atomic_snapshot": False,
        "source_writes_frozen": False,
        "archives": exported,
        "cross_database_links": {
            key: {"matching": len(a[key] & b[key]), "backend_only": len(a[key] - b[key]),
                  "engine_only": len(b[key] - a[key])}
            for key in sorted(a.keys() & b.keys())
        },
    }
    (directory / "sanitized-backup-manifest.json").write_text(json.dumps(report, indent=2) + "\n",
                                                               encoding="utf-8")
    print(json.dumps(report, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError, KeyError) as error:
        # Subprocess output and credentials aren't safe to print from an operator run.
        if isinstance(error, RuntimeError):
            print(str(error), file=sys.stderr)
        else:
            print(f"Encrypted backup stopped ({type(error).__name__})", file=sys.stderr)
        raise SystemExit(1)
