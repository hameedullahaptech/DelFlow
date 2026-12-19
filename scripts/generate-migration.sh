#!/usr/bin/env bash
set -euo pipefail

name="${1:-}"
if [[ -z "$name" ]]; then
  echo "Usage: scripts/generate-migration.sh <migration_name>" >&2
  exit 1
fi

cd "$(dirname "$0")/.."
pnpm --filter @delflow/backend exec prisma migrate dev --name "$name" --create-only
pnpm --filter @delflow/backend db:generate
