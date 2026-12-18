#!/usr/bin/env bash
# Fast gate for agents (run by the Claude Code Stop hook) and humans.
# Mirrors the quick part of .github/workflows/ci.yml: lint, typecheck, tests.
# Builds, the smoke test and the audit stay in CI because they are slow.
# Uses the same throwaway values as CI, never .env.local.
set -uo pipefail
cd "$(dirname "$0")/.."

export SESSION_SECRET="${SESSION_SECRET:-ci-session-secret-ci-session-secret-1234}"
export ENCRYPTION_KEY="${ENCRYPTION_KEY:-ci-encryption-key-ci-encryption-key-1234}"
export CRON_SECRET="${CRON_SECRET:-ci-cron-secret}"

[ -d node_modules ] || pnpm install --frozen-lockfile

failed=()
for step in lint typecheck test; do
  echo "== pnpm $step"
  pnpm "$step" || failed+=("$step")
done

if [ ${#failed[@]} -gt 0 ]; then
  echo
  echo "check.sh FAILED: ${failed[*]}"
  exit 1
fi
echo "check.sh passed: lint typecheck test"
