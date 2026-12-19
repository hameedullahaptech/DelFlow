#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" != "--force" ]]; then
  echo "This deletes all data in the target database. Re-run with --force to continue." >&2
  exit 1
fi

cd "$(dirname "$0")/.."
pnpm --filter @delflow/backend exec prisma migrate reset --force --skip-seed
pnpm --filter @delflow/backend db:seed
