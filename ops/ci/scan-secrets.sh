#!/usr/bin/env bash
set -euo pipefail
source "$GITHUB_WORKSPACE/ops/ci/verify-source.sh"
tools=$(mktemp -d "$RUNNER_TEMP/mr-gitleaks.XXXXXX")
trap 'rm -rf -- "$tools"' EXIT
version=8.30.1
asset=gitleaks_${version}_linux_x64.tar.gz
url=https://github.com/gitleaks/gitleaks/releases/download/v${version}
curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location "$url/$asset" -o "$tools/$asset"
curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location "$url/gitleaks_${version}_checksums.txt" -o "$tools/checksums"
(cd "$tools"; awk -v asset="$asset" '$2 == asset { print }' checksums | sha256sum --check --strict)
tar -xzf "$tools/$asset" -C "$tools" gitleaks
"$tools/gitleaks" git "$GITHUB_WORKSPACE" --log-opts "$CI_SCAN_BASE..$SOURCE_COMMIT" \
  --no-banner --redact --ignore-gitleaks-allow --report-format json --report-path "$RUNNER_TEMP/gitleaks-redacted.json"
