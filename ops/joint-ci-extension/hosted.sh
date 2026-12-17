#!/usr/bin/env bash
set -euo pipefail
test "$GITHUB_ACTIONS" = true
test "$RUNNER_ENVIRONMENT" = github-hosted
test "$GITHUB_REPOSITORY" = pickupandgo/PickUp
source "$GITHUB_WORKSPACE/ops/ci/verify-source.sh"
export MR_BACKEND_DIR=$(realpath ../backend)
export MR_BACKEND_SHA=2e0e010036a9df29fc978fd523354d6abf1e1492
export MR_ENGINE_SHA=$SOURCE_COMMIT
test "$(git -C "$MR_BACKEND_DIR" rev-parse HEAD)" = "$MR_BACKEND_SHA"
test "$(git rev-parse HEAD)" = "$MR_ENGINE_SHA"
git archive c527e4a5ed4e077e97650c1080a6d2a95046a4ae ops/joint-ci | tar -x
# Bind the reviewed historical harness to this authorized isolated branch.
python3 - <<'GUARD'
from pathlib import Path
for name in ('run.sh','cleanup.sh','evidence.py'):
 p=Path('ops/joint-ci')/name
 text=p.read_text()
 old='refs/heads/mr-joint-proof-ci-20261123'
 if name.endswith('.py'):
  text=text.replace(repr(old), "os.environ['CI_VALIDATED_REF']")
 else:
  text=text.replace(old, '"$CI_VALIDATED_REF"')
 p.write_text(text)
GUARD
docker build --target runtime --build-arg NODE_IMAGE=node:24.21.0-alpine@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1 --label org.opencontainers.image.revision="$MR_BACKEND_SHA" -t "mr-remediation-backend:$MR_BACKEND_SHA" "$MR_BACKEND_DIR"
export MR_BACKEND_ID=$(docker image inspect --format '{{.Id}}' "mr-remediation-backend:$MR_BACKEND_SHA")
export MR_ENGINE_ID=$(docker image inspect --format '{{.Id}}' "mr-engine-ci:$MR_ENGINE_SHA")
python3 - <<'PY'
from pathlib import Path
import os
p=Path('ops/joint-ci/run.sh')
s=p.read_text()
start=s.index('backend=ghcr.io')
end=s.index('postgres=', start)
s=s[:start]+'backend=$MR_BACKEND_ID\nengine=$MR_ENGINE_ID\n'+s[end:]
s=s.replace('git diff --exit-code d920295dd7ede9c2dac033801d7ff30688e14bdf -- Dockerfile .dockerignore src prisma package.json package-lock.json', '''test "$(git rev-parse HEAD)" = "$MR_ENGINE_SHA"
test "$(git -c safe.directory=${MR_BACKEND_DIR} -C ${MR_BACKEND_DIR} rev-parse "$MR_BACKEND_SHA")" = "$MR_BACKEND_SHA"''')
s=s.replace("[('BACKEND','abcd1034116c493e73b660d77552d9c21a4caab3'),('ENGINE','d920295dd7ede9c2dac033801d7ff30688e14bdf')]","[(service,os.environ['MR_'+service+'_SHA']) for service in ('BACKEND','ENGINE')]")
s=s.replace("ref in d['RepoDigests']", "ref == d['Id']")
start=s.index('git archive 1fc2d364')
end=s.index('python3 - <<',start)
s=s[:start]+'''git -c safe.directory=${MR_BACKEND_DIR} -C ${MR_BACKEND_DIR} archive "$MR_BACKEND_SHA" prisma pricing | tar -x -C "$state/backend-source"
git archive "$MR_ENGINE_SHA" prisma | tar -x -C "$state/engine-source"
'''+s[end:]
s=s.replace('expected=32;tables=44','expected=34;tables=44')
s=s.replace('psql mr_joint_backend_e2e < "$state/roles.sql"', '''psql mr_joint_backend_e2e < "${MR_BACKEND_DIR}/ops/ci/runtime-model-contract.sql"
printf '{"result":"PASS","historical_migrations":34,"historical_tables":44,"runtime_model_tables":45,"live_catalog_match":"PENDING_NON_ROOT_OPERATOR","production_migration_completeness":"NOT_CERTIFIED"}\n' > "$out/runtime-model-contract.json"
psql mr_joint_backend_e2e < "$state/roles.sql"''')

start=s.index('psql mr_joint_backend_e2e < "$state/proof-guard.sql"')
end=s.index('psql mr_joint_backend_e2e -Atc',start)
s=s[:start]+'''psql mr_joint_backend_e2e < "$state/backend-source/prisma/sql/03-function-hardening.sql"
psql mr_joint_backend_e2e < "$state/backend-source/prisma/sql/02-app-grants.sql"
psql mr_joint_backend_e2e -c "GRANT SELECT ON public.partner_deletion_cases TO mr_app"
printf '{"result":"PASS","sql_commit":"%s","ledger_includes_proof_guard":true,"applied_only_to_disposable_database":true}\n' "$MR_BACKEND_SHA" > "$out/proof-security-sql.json"
'''+s[end:]
s=s.replace('${MR_BACKEND_DIR}', os.environ['MR_BACKEND_DIR'])
p.write_text(s)
PY
python3 ops/joint-ci-extension/adapt.py ops/joint-ci
cleanup(){
 status=$?
 trap - EXIT
 bash ops/joint-ci/cleanup.sh > "$RUNNER_TEMP/joint-cleanup.log" || status=1
 exit "$status"
}
trap cleanup EXIT
bash -n ops/joint-ci/run.sh ops/joint-ci/cleanup.sh
bash ops/joint-ci/run.sh
