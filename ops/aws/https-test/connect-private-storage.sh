#!/usr/bin/env bash
# Run as root on the rehearsal host. Verified workload credentials arrive only on stdin.
set -euo pipefail
umask 077
stage=$1
release=/home/ubuntu/multipleride-release-20261209
root=/opt/multipleride-test
private=/etc/multipleride-test
unit=multipleride-guardduty-relay.service
cd "$release"
dc() { docker compose -p multipleride-aws-rehearsal -f compose.rehearsal.yaml "$@"; }
test "$(stat -c %a backend.rehearsal.env)" = 600
for target in "$root/guardduty_relay.py" "/etc/systemd/system/$unit" "$private/guardduty-relay-aws.ini" "$private/guardduty-relay-token"; do
  [[ ! -e $target && ! -L $target ]]
done
backup=$(mktemp -d "$root/private-storage-rollback.XXXXXXXX")
cp -p backend.rehearsal.env compose.rehearsal.yaml "$backup/"
restore() {
  if [[ $? != 0 ]]; then
    systemctl disable --now "$unit" >/dev/null 2>&1 || true
    for target in "$root/guardduty_relay.py" "/etc/systemd/system/$unit" "$private/guardduty-relay-aws.ini" "$private/guardduty-relay-token"; do
      if [[ -f $target ]]; then mv -- "$target" "$backup/"; fi
    done
    systemctl daemon-reload
    cp -p "$backup/backend.rehearsal.env" backend.rehearsal.env
    cp -p "$backup/compose.rehearsal.yaml" compose.rehearsal.yaml
    dc up -d --no-deps --pull never backend
    printf 'Storage deployment rolled back. Backup %s\n' "$backup"
  fi
}
trap restore EXIT
python3 -c '
import json, os, re, secrets, sys, tempfile
from pathlib import Path
private=Path("/etc/multipleride-test")
env=Path("backend.rehearsal.env")
compose=Path("compose.rehearsal.yaml")
def replace_file(path, data, current=None):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
        if current is not None:
            os.fchown(f.fileno(),current.st_uid,current.st_gid)
            os.fchmod(f.fileno(),current.st_mode & 0o777)
    os.replace(f.name,path)
def validated_pair(config):
    key=config.get("access_key_id","")
    secret=config.get("secret_access_key","")
    if not re.fullmatch(r"AKIA[A-Z0-9]{16}",key) or not re.fullmatch(r"[A-Za-z0-9/+=]{40}",secret):
        raise ValueError("Invalid workload credentials")
    return key, secret
try:
    identities=json.load(sys.stdin)
    if set(identities)!={"backend","relay"}:
        raise ValueError("Expected both verified workload identities")
    backend_id, backend_secret=validated_pair(identities["backend"])
    relay_id, relay_secret=validated_pair(identities["relay"])
    if backend_id==relay_id:
        raise ValueError("Expected separate workload identities")
    initial=env.read_bytes()
    if not re.search(rb"^DATABASE_URL=.*@multipleride-[a-z0-9-]*restore-test[^/]+/mr_aws_smoke_backend\?",initial,re.M):
        raise ValueError("Expected isolated DB configuration")
    token=secrets.token_hex(32)
    settings={
      "DOCUMENT_STORAGE_PROVIDER":"s3",
      "DOCUMENT_STORAGE_REGION":"ap-south-1",
      "DOCUMENT_STORAGE_BUCKET":"multipleride-rehearsal-docs-332778515071-ap-south-1",
      "DOCUMENT_STORAGE_ACCESS_KEY_ID":backend_id,
      "DOCUMENT_STORAGE_SECRET_ACCESS_KEY":backend_secret,
      "DOCUMENT_STORAGE_FORCE_PATH_STYLE":"false",
      "DOCUMENT_SCANNER_PROVIDER":"guardduty",
      "GUARDDUTY_AWS_ACCOUNT_ID":"332778515071",
      "GUARDDUTY_REGION":"ap-south-1",
      "GUARDDUTY_EVENT_TOKEN":token
    }
    keys={name.encode() for name in settings}
    rows=[line for line in initial.splitlines() if line.split(b"=",1)[0].strip() not in keys]
    rows.extend((k+"="+v).encode() for k,v in settings.items())
    content=compose.read_text()
    for name,value in [("DOCUMENT_STORAGE_PROVIDER","s3"),("DOCUMENT_SCANNER_PROVIDER","guardduty")]:
        content,count=re.subn(r"(^      "+name+r": )(?:\"disabled\"|disabled)$",r"\g<1>"+value,content,flags=re.M)
        if count!=1: raise ValueError("Expected disabled storage and scanner overrides")
    if not re.search(r"^      MANUAL_KYC_ENABLED: \"false\"$",content,re.M):
        raise ValueError("Manual KYC must remain disabled")
    replace_file(env,b"\n".join(rows)+b"\n",env.stat())
    replace_file(compose,content.encode(),compose.stat())
    replace_file(private/"guardduty-relay-aws.ini",f"[default]\naws_access_key_id = {relay_id}\naws_secret_access_key = {relay_secret}\n".encode())
    replace_file(private/"guardduty-relay-token",(token+"\n").encode())
except Exception:
    print("Protected storage configuration was rejected",file=sys.stderr)
    sys.exit(2)
'
install -m 0644 "$stage/guardduty_relay.py" "$root/guardduty_relay.py"
install -m 0644 "$stage/$unit" "/etc/systemd/system/$unit"
systemd-analyze verify "/etc/systemd/system/$unit"
dc config --quiet
dc up -d --no-deps --pull never backend
for i in {1..25}; do
    readiness=$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:23110/health/ready) || true
    [[ $readiness == 200 ]] && break
    sleep 1
done
[[ $readiness == 200 ]]
callback=$(curl -s --max-time 4 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:23110/v1/onboarding/guardduty/events)
[[ $callback == 403 ]]
systemctl daemon-reload
systemctl enable --now "$unit"
systemctl is-active --quiet "$unit"
trap - EXIT
printf 'storage_rollback=%s backend_readiness=%s callback_without_token=%s relay=active\n' "$backup" "$readiness" "$callback"
