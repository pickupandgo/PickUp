#!/usr/bin/env bash
set -euo pipefail

# Run only after the approved tester file is installed root-owned with mode 0600.
if [[ $EUID != 0 || $(stat -c '%u:%a' /etc/multipleride-test/identities.json) != 0:600 ]]; then
  printf '%s\n' 'Approved root-only tester configuration is required.'
  exit 1
fi

site=/etc/nginx/sites-available/multipleride-test-ssl
production=/etc/nginx/sites-available/multipleride
candidate=/opt/multipleride-test/nginx-site.candidate
service=multipleride-test-gate.service
grep -qF 'return 503' "$site"
test "$(readlink -f /etc/nginx/sites-enabled/multipleride-test-ssl)" = "$site"
production_checksum=$(sha256sum "$production")

systemctl daemon-reload
systemctl start "$service"
gate_status() {
  curl --noproxy '*' --max-time 3 -so /dev/null -w '%{http_code}' \
    -H 'X-Test-Service: backend' -H 'X-Test-Method: GET' -H "X-Test-URI: $1" \
    http://127.0.0.1:23112/authorize
}
gate_ready=false
for _ in {1..8}; do
  if [[ $(gate_status /v1/drivers/me) = 401 && $(gate_status /v1/admin/onboarding) = 403 ]]; then
    gate_ready=true
    break
  fi
  sleep 0.5
done
[[ $gate_ready = true ]]

rollback=$(mktemp /opt/multipleride-test/nginx-maintenance.XXXXXXXX)
cp -p "$site" "$rollback"
rollback_on_error() {
  status=$?
  if [[ $status != 0 ]]; then
    install -m 0644 "$rollback" "$site"
    nginx -t -q && systemctl reload nginx
  fi
}
trap rollback_on_error EXIT

install -m 0644 "$candidate" "$site"
nginx -t -q
[[ $(sha256sum "$production") = "$production_checksum" ]]
systemctl reload nginx
public_status() {
  curl --noproxy '*' --max-time 8 -so /dev/null -w '%{http_code}' \
    --resolve "$1:443:127.0.0.1" "https://$1$2"
}
active=false
for _ in {1..10}; do
  backend=$(public_status api-test.multipleride.com /v1/drivers/me || true)
  engine=$(public_status engine-test.multipleride.com /rides/recovery || true)
  if [[ $backend = 401 && $engine = 401 ]]; then
    active=true
    break
  fi
  sleep 0.5
done
admin=$(public_status api-test.multipleride.com /v1/admin/onboarding || true)
internal=$(public_status api-test.multipleride.com /v1/internal/drivers || true)
printf 'Loopback HTTPS checks for Backend, Engine, admin and internal routes: %s %s %s %s\n' \
  "$backend" "$engine" "$admin" "$internal"
[[ $active = true && $admin = 403 && $internal = 403 ]]
systemctl enable "$service"
trap - EXIT
printf 'Test ingress active. Maintenance rollback: %s\n' "$rollback"
