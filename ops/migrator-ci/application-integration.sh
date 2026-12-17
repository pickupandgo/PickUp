#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$GITHUB_ACTIONS" = true
test "$RUNNER_ENVIRONMENT" = github-hosted
source "$GITHUB_WORKSPACE/ops/ci/verify-source.sh"
name=mr-app-integration-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT
state=$RUNNER_TEMP/$name
mkdir -m 700 "$state"
cleanup(){
 status=$?
 trap - EXIT
 if docker inspect "$name" >/dev/null 2>&1; then
  test "$(docker inspect --format '{{index .Config.Labels "io.multipleride.application-ci"}}' "$name")" = "$name"
  docker rm -f -v "$name" >/dev/null || status=1
 fi
 rm -f "$state/database.env" "$state/test.env"
 exit "$status"
}
trap cleanup EXIT
export MR_APPLICATION_STATE=$state
python3 - <<'PY'
import os,pathlib,secrets
p=pathlib.Path(os.environ['MR_APPLICATION_STATE'])
password='dummy_application_'+secrets.token_hex(24)
print('::add-mask::'+password)
(p/'database.env').write_text('POSTGRES_USER=ci_owner\nPOSTGRES_DB=multipleride_test\nPOSTGRES_PASSWORD='+password+'\n')
(p/'test.env').write_text('TEST_DATABASE_URL=postgresql://ci_owner:'+password+'@127.0.0.1:5432/multipleride_test\n')
PY
docker run -d --name "$name" --label io.multipleride.application-ci="$name" --network none --read-only --user postgres --cap-drop ALL --security-opt no-new-privileges --memory 512m --memory-swap 512m  --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,nodev,size=536870912,uid=70,gid=70,mode=700  --tmpfs /var/run/postgresql:rw,noexec,nosuid,nodev,size=8388608,uid=70,gid=70,mode=775  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16777216,mode=1777 --env-file "$state/database.env"  postgres:16.15-alpine@sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139 -c shared_buffers=32MB
for i in $(seq 1 45); do
 if docker exec "$name" pg_isready -q -h 127.0.0.1 -U ci_owner -d multipleride_test; then break; fi
 sleep 1
done
docker exec "$name" pg_isready -q -h 127.0.0.1 -U ci_owner -d multipleride_test
mkdir -p application-evidence
docker run --rm --network "container:$name" --memory 2g --memory-swap 2g --cpus 2 --pids-limit 256 --cap-drop ALL --security-opt no-new-privileges  --env-file "$state/test.env" --mount "type=bind,source=$GITHUB_WORKSPACE,target=/source,readonly" mr-reconciled-test-deps sh -ec '
 cp /source/tsconfig*.json /source/prisma.config.ts /source/nest-cli.json /app/
 cp -R /source/src /source/prisma /source/test /source/pricing /app/
 mkdir -p /app/ops
 cp -R /source/ops/ci /app/ops/
 npm run prisma:generate
 npm run test:int
 ' 2>&1 | tee application-evidence/integration.log
