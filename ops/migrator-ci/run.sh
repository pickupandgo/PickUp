#!/usr/bin/env bash
set -euo pipefail
umask 077
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${GITHUB_REPOSITORY:-}" = pickupandgo/PickUp
source "$GITHUB_WORKSPACE/ops/ci/verify-source.sh"
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
p=mr-migrator-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT
s=$RUNNER_TEMP/$p
scripts=$GITHUB_WORKSPACE/ops/migrator-ci
out=$GITHUB_WORKSPACE/migrator-evidence
image=$IMAGE:$GITHUB_SHA
pg=postgres:16.15-alpine@sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139
mkdir -m 700 "$s";mkdir -p "$out" "$s/source" "$s/tls"
phase(){ printf '%s\n' "$1" > "$out/phase.txt"; }
phase pinned-source-and-image
git diff --exit-code "$SOURCE_COMMIT" -- Dockerfile .dockerignore src prisma package.json package-lock.json prisma.config.ts
git archive "$SOURCE_COMMIT" | tar -x -C "$s/source"
# Pin the unchanged base model for an independent historical-drift observation.
python3 - "$s/baseline.prisma" <<'PYBASE'
import hashlib,json,pathlib,subprocess,sys
meta=json.load(open('ops/migrator-ci/historical-model-drift.json'))
assert hashlib.sha256(pathlib.Path('ops/migrator-ci/historical-model-drift.sql').read_bytes()).hexdigest()==meta['observation_sql_sha256']
data=subprocess.check_output(['git','show',meta['base_commit']+':prisma/schema.prisma'])
assert hashlib.sha256(data).hexdigest()==meta['base_schema_sha256']
pathlib.Path(sys.argv[1]).write_bytes(data)
PYBASE
chmod 444 "$s/baseline.prisma"
python3 "$scripts/test-runtime-model-delta.py"
find "$s/source" -type d -exec chmod 755 {} +
find "$s/source" -type f -exec chmod 644 {} +
docker build --target migrate --build-arg NODE_IMAGE=node:24.23.0-alpine3.24@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c \
 --label org.opencontainers.image.source=https://github.com/pickupandgo/PickUp \
 --label org.opencontainers.image.revision="$SOURCE_COMMIT" --label io.multipleride.target=migrate -t "$image" "$s/source"
test "$(docker image inspect --format '{{.Config.User}}' "$image")" = node
test "$(docker image inspect --format '{{json .Config.Cmd}}' "$image")" = '["node","node_modules/prisma/build/index.js","migrate","deploy"]'
docker image inspect --format '{{.Id}}' "$image" > "$out/tested-image-id.txt"
common=(--label "io.multipleride.migrator-ci=$p" --read-only --cap-drop ALL --security-opt no-new-privileges --memory 512m --memory-swap 512m --cpus 1 --pids-limit 128)
docker run --rm --network none "${common[@]}" --mount "type=bind,source=$scripts,target=/release,readonly" --entrypoint node "$image" /release/verify-image.cjs > "$out/image-inventory-check.json"
cp "$scripts/inventory.json" "$out/migration-inventory.json"
phase synthetic-TLS-PostgreSQL
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=migrator-ci.invalid -addext subjectAltName=IP:127.0.0.1 \
 -keyout "$s/tls/server.key" -out "$s/tls/server.crt" >/dev/null 2>&1
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=untrusted-ci.invalid \
 -keyout "$s/tls/bad.key" -out "$s/tls/bad.crt" >/dev/null 2>&1
chmod 755 "$s/tls";chmod 444 "$s/tls/server.crt" "$s/tls/bad.crt";chmod 400 "$s/tls/server.key";sudo chown 70:70 "$s/tls/server.key"
export MR_MIGRATOR_STATE=$s
python3 - <<'PY'
import os,pathlib,secrets
p=pathlib.Path(os.environ['MR_MIGRATOR_STATE']);pw='dummy_migrator_ci_'+secrets.token_hex(24)
passwords=[pw]
(p/'db.env').write_text('POSTGRES_USER=ci_owner\nPOSTGRES_PASSWORD='+pw+'\nPOSTGRES_DB=mr_migrator_upgrade_ci\nPOSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 --auth-local=trust\n')
for name,db in [('upgrade','mr_migrator_upgrade_ci'),('fresh','mr_migrator_fresh_ci')]:
 base='postgresql://ci_owner:'+pw+'@127.0.0.1:5432/'+db+'?schema=public&sslmode=require&sslaccept=strict&sslcert=/ci-ca.pem&connect_timeout=5&socket_timeout=30'
 (p/(name+'.env')).write_text('MR_MIGRATOR_CI=true\nCHECKPOINT_DISABLE=1\nPRISMA_HIDE_UPDATE_MESSAGE=true\nDATABASE_URL='+base+'\n')
 with (p/'login-roles.sql').open('a') as sql:
  for kind,group,options in [
   ('migrate','mr_ci_backend_owner','INHERIT FALSE, SET TRUE'),
   ('runtime','mr_app','INHERIT TRUE, SET FALSE'),
  ]:
   role=f'mr_ci_{kind}_{name}'
   password='dummy_migrator_ci_'+secrets.token_hex(24)
   passwords.append(password)
   url=base.replace('ci_owner:'+pw,role+':'+password,1)
   (p/f'{kind}-{name}.env').write_text(
     'MR_MIGRATOR_CI=true\nCHECKPOINT_DISABLE=1\nPRISMA_HIDE_UPDATE_MESSAGE=true\n'
     f'DATABASE_URL={url}\nPGUSER={role}\nPGPASSWORD={password}\nPGDATABASE={db}\n'
   )
   sql.write(f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE "
             f"NOREPLICATION NOBYPASSRLS PASSWORD '{password}';\n")
   sql.write(f'GRANT {group} TO {role} WITH {options};\n')
   sql.write(f'GRANT CONNECT ON DATABASE {db} TO {role};\n')
   if kind=='migrate':
    sql.write(f'ALTER ROLE {role} IN DATABASE {db} SET role TO {group};\n')
(p/'password').write_text('\n'.join(passwords)+'\n')
for password in passwords:
 print('::add-mask::'+password)
PY
docker pull "$pg"
docker network create --internal --subnet 172.29.64.0/28 --label io.multipleride.migrator-ci="$p" "$p-net" >/dev/null
docker run -d --name "$p-db" "${common[@]}" --network "$p-net" --ip 172.29.64.2 --user postgres --env-file "$s/db.env" \
 --mount "type=bind,source=$s/tls,target=/tls,readonly" \
 --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,nodev,size=805306368,uid=70,gid=70,mode=700 \
 --tmpfs /var/run/postgresql:rw,noexec,nosuid,nodev,size=8388608,uid=70,gid=70,mode=775 \
 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16777216,mode=1777 "$pg" \
 -c ssl=on -c ssl_cert_file=/tls/server.crt -c ssl_key_file=/tls/server.key -c shared_buffers=64MB -c max_connections=30 -c password_encryption=scram-sha-256 -c max_wal_size=128MB -c min_wal_size=32MB
for i in $(seq 1 45);do
 if docker exec "$p-db" pg_isready -h 127.0.0.1 -U ci_owner -d mr_migrator_upgrade_ci >/dev/null;then break;fi
 test "$(docker inspect --format '{{.State.Running}}' "$p-db")" = true;sleep 1
done
docker exec "$p-db" pg_isready -h 127.0.0.1 -U ci_owner -d mr_migrator_upgrade_ci >/dev/null
psql(){ docker exec -i "$p-db" psql -X -q -v ON_ERROR_STOP=1 -U ci_owner -d mr_migrator_upgrade_ci "$@"; }
test "$(psql -Atc 'SHOW server_version')" = 16.15
psql -c 'CREATE DATABASE mr_migrator_fresh_ci OWNER ci_owner;'
psql <<'SQL'
CREATE ROLE mr_ci_backend_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE mr_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE CONNECT, TEMP ON DATABASE postgres, template1 FROM PUBLIC;
SQL
psql < "$s/login-roles.sql" 2>&1 | python3 "$scripts/sanitize.py" "$s/password"
# Validate the actual hosted authentication rules and stored verifier types.
test "$(psql -Atc \
 "SELECT count(*) FROM pg_hba_file_rules WHERE type LIKE 'host%' AND auth_method <> 'scram-sha-256'")" = 0
test "$(psql -Atc \
 "SELECT count(*) FROM pg_authid WHERE rolname ~ '^mr_ci_(migrate|runtime)_(upgrade|fresh)$' AND rolpassword LIKE 'SCRAM-SHA-256%' AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)")" = 4
pid=$(docker inspect --format '{{.State.Pid}}' "$p-db")
sudo nsenter -t "$pid" -n iptables -N MR_MIG_OUT
sudo nsenter -t "$pid" -n iptables -A MR_MIG_OUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
for address in 127.0.0.1 172.29.64.2;do sudo nsenter -t "$pid" -n iptables -A MR_MIG_OUT -d "$address/32" -p tcp --dport 5432 -j ACCEPT;done
sudo nsenter -t "$pid" -n iptables -A MR_MIG_OUT -j DROP
sudo nsenter -t "$pid" -n iptables -I OUTPUT 1 -j MR_MIG_OUT
sudo nsenter -t "$pid" -n ip6tables -I OUTPUT 1 -j DROP
helper(){
 local target=$1;shift
 # SQL catalog/ACL probes use the existing locked test dependencies. Keep actual
 # Prisma/TLS commands on the minimal migrate image and its exact CLI version.
 local probe_image=$image
 case "$1" in
  /release/test-db.cjs|/release/acl.cjs) probe_image=mr-reconciled-test-deps ;;
  /release/tls-tests.cjs|/app/node_modules/prisma/build/index.js) ;;
  *) echo 'Unreviewed migrator CI helper' >&2;return 1 ;;
 esac
 docker run --rm --user node --name "$p-helper" "${common[@]}" --network "container:$p-db" --env-file "$s/$target.env" \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=67108864,mode=1777 \
  --mount "type=bind,source=$scripts,target=/release,readonly" \
  --mount "type=bind,source=$s/baseline.prisma,target=/ci-baseline.prisma,readonly" \
  --mount "type=bind,source=$s/tls/server.crt,target=/ci-ca.pem,readonly" --mount "type=bind,source=$s/tls/bad.crt,target=/bad-ca.pem,readonly" \
  --entrypoint node "$probe_image" "$@"
}
deploy(){
 local target=$1 suffix=$2
 docker run --name "$p-$suffix" "${common[@]}" --network "container:$p-db" --env-file "$s/$target.env" \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=67108864,mode=1777 \
  --mount "type=bind,source=$s/tls/server.crt,target=/ci-ca.pem,readonly" "$image" \
  2>&1 | python3 "$scripts/sanitize.py" "$s/password" | tee "$out/$suffix.log"
}
phase exact-32-migration-baseline-and-existing-synthetic-records
psql <<'SQL'
CREATE TABLE _prisma_migrations(id varchar(36) PRIMARY KEY,checksum varchar(64) NOT NULL,finished_at timestamptz,migration_name varchar(255) NOT NULL,logs text,rolled_back_at timestamptz,started_at timestamptz NOT NULL DEFAULT now(),applied_steps_count integer NOT NULL DEFAULT 0);
SQL
count=0
while IFS='|' read -r name hash;do
 file=$s/source/prisma/migrations/$name/migration.sql
 psql < "$file" >> "$out/baseline.log" 2>&1
 id=$(cat /proc/sys/kernel/random/uuid)
 psql -c "INSERT INTO _prisma_migrations(id,checksum,finished_at,migration_name,applied_steps_count) VALUES('$id','$hash',now(),'$name',1);" < /dev/null
 count=$((count+1));if test "$count" = 5;then psql < "$scripts/seed-early.sql";fi
done < <(python3 -c 'import json; i=json.load(open("ops/migrator-ci/inventory.json")); print("\n".join(r["name"]+"|"+r["historical_ledger_sha256"] for r in i["migrations"][:i["baseline_count"]]))')
test "$count" = 32
psql < "$scripts/seed-proofs.sql"
helper upgrade /release/test-db.cjs before > "$out/before.json"
phase prepare-restricted-migration-ownership
psql < "$scripts/security-prepare.sql"
psql -d mr_migrator_fresh_ci < "$scripts/security-prepare.sql"

pgclient(){
 local target=$1;shift
 docker run --rm -i --name "$p-pgclient" "${common[@]}" --network "container:$p-db" \
  --env-file "$s/$target.env" -e PGHOST=127.0.0.1 -e PGPORT=5432 -e PGSSLMODE=verify-full \
  -e PGSSLROOTCERT=/ci-ca.pem --mount "type=bind,source=$s/tls/server.crt,target=/ci-ca.pem,readonly" \
  --entrypoint psql "$pg" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"
}
denied_connection(){
 local message=$1;shift
 local result
 if result=$(pgclient "$@" </dev/null 2>&1);then
  echo 'Connection unexpectedly succeeded' >&2;return 1
 fi
 printf '%s\n' "$result" | python3 "$scripts/sanitize.py" "$s/password" | grep -F "$message"
}

for target in upgrade fresh;do
 case "$target" in upgrade) other=mr_migrator_fresh_ci;; fresh) other=mr_migrator_upgrade_ci;; esac
 {
  for kind in migrate runtime;do
   login=mr_ci_${kind}_${target}
   denied_connection "password authentication failed" "$kind-$target" -d "postgresql://$login:invalid-ci-password@127.0.0.1/mr_migrator_${target}_ci"
   denied_connection "permission denied for database" "$kind-$target" -d "$other"
   denied_connection "permission denied for database" "$kind-$target" -d postgres
   # Session visibility in pg_stat_ssl belongs to the authenticated login.
   tls=$(pgclient "$kind-$target" -Atc 'SET ROLE NONE; SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()')
   if test "$tls" != t;then
    echo "Expected TLS for $login; pg_stat_ssl returned '${tls:-empty}'" >&2;exit 1
   fi
  done
  test "$(pgclient "migrate-$target" -Atc 'SELECT current_user')" = mr_ci_backend_owner
  test "$(pgclient "migrate-$target" -Atc 'SELECT session_user')" = "mr_ci_migrate_$target"
  test "$(pgclient "migrate-$target" -Atc \
   "SET ROLE NONE; SELECT has_schema_privilege(current_user,'public','CREATE'); SET ROLE mr_ci_backend_owner; SELECT has_schema_privilege(current_user,'public','CREATE')")" = "$(printf 'f\nt')"
  test "$(pgclient "runtime-$target" -Atc \
   "SELECT current_user = session_user AND pg_has_role(current_user,'mr_app','USAGE') AND NOT pg_has_role(current_user,'mr_ci_backend_owner','MEMBER')")" = t
  echo AUTHENTICATED_ROLE_TESTS_PASS
 } | tee "$out/auth-$target.log"
done

phase actual-default-migrate-deploy-two-pending-migrations
deploy migrate-upgrade upgrade
helper upgrade /release/test-db.cjs after > "$out/after.json"
phase fresh-all-34-migrations
deploy migrate-fresh fresh
helper fresh /release/test-db.cjs after > "$out/fresh.json"
phase explicit-runtime-model-delta-observation
helper upgrade /app/node_modules/prisma/build/index.js migrate diff \
 --from-config-datasource --to-schema /app/prisma/schema.prisma --script > "$out/runtime-model-delta.sql"
helper upgrade /app/node_modules/prisma/build/index.js migrate diff \
 --from-config-datasource --to-schema /ci-baseline.prisma --script > "$out/historical-model-drift.sql"
python3 "$scripts/verify-runtime-model-delta.py" "$out/runtime-model-delta.sql" \
 "$s/source/ops/ci/runtime-model-contract.sql" "$out/historical-model-drift.sql" \
 "$scripts/historical-model-drift.sql" > "$out/runtime-model-contract.json"
phase idempotence-and-TLS-negative-tests
deploy migrate-upgrade rerun
helper upgrade /release/test-db.cjs snapshot > "$out/rerun.json"
helper migrate-upgrade /release/tls-tests.cjs > "$out/TLS.json"
helper upgrade /release/test-db.cjs trigger-tests > "$out/triggers.json"
# ACL generator and rollback are exercised against synthetic fixtures only.
helper upgrade /release/acl.cjs ci-test > "$out/ACL.json"
helper upgrade /release/test-db.cjs snapshot > "$out/final.json"
python3 "$scripts/validate-results.py"

phase dedicated-owner-and-runtime-security

for target in upgrade fresh;do
  db=mr_migrator_${target}_ci
  {
    cat "$s/source/prisma/sql/03-function-hardening.sql" "$s/source/prisma/sql/02-app-grants.sql" |
      pgclient "migrate-$target"
    psql -d "$db" < "$scripts/security-verify.sql"
    pgclient "runtime-$target" < "$scripts/security-probes.sql"
  } 2>&1 | python3 "$scripts/sanitize.py" "$s/password" | tee "$out/security-$db.log"

  grep -Fx 'SECURITY_POLICY_TESTS_PASS' "$out/security-$db.log"
done

phase all-tests-passed
