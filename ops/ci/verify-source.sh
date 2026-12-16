#!/usr/bin/env bash
# Source this from a GitHub-hosted validation job. Never authorizes a deployment.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${GITHUB_REPOSITORY:-}" = pickupandgo/PickUp
base='aws/backend-reconciled-20261208'
review='codex/aws-backend-source-review-20261217'
case "${GITHUB_EVENT_NAME:-}" in
  push)
    [[ "$GITHUB_REF" = "refs/heads/$base" || "$GITHUB_REF" = "refs/heads/$review" ]]
    ;;
  pull_request)
    test "${GITHUB_BASE_REF:-}" = "$base"
    test "${GITHUB_HEAD_REF:-}" = "$review"
    test "${CI_HEAD_REPOSITORY:-}" = "$GITHUB_REPOSITORY"
    ;;
  *) echo 'Validation event is outside the approved scope' >&2; exit 1 ;;
esac
[[ "${SOURCE_COMMIT:-}" =~ ^[a-f0-9]{40}$ ]]
test "$(git rev-parse HEAD)" = "$SOURCE_COMMIT"
export CI_SCAN_BASE
CI_SCAN_BASE=$(git rev-parse "origin/$base")
[[ "$CI_SCAN_BASE" =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$CI_SCAN_BASE" "$SOURCE_COMMIT"
export CI_VALIDATED_REF="$GITHUB_REF"
