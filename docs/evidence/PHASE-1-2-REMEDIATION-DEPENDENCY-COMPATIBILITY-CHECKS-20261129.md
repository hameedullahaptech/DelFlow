# Phase 1/2 dependency remediation compatibility checks

**Date:** 2026-11-29  
**Raw registry evidence:** `docs/evidence/PHASE-1-2-REMEDIATION-COMPATIBILITY-REGISTRY-20261129.log`  
**Install evidence:** `docs/evidence/PHASE-1-2-REMEDIATION-PNPM-INSTALL-20261129.log` (exit 0)  
**Regression evidence:** `docs/evidence/PHASE-1-2-REMEDIATION-TYPECHECK-RETRY-20261129.log`, `...UNIT-TESTS-20261129.log`, `...LINT-20261129.log`

## 1. Registry checks actually executed

Commands were run with the project-pinned `pnpm.cmd` (`pnpm@10.34.9`) from `E:\DelFlow`:

```text
pnpm view nodemailer@10.6.1 version engines peerDependencies --json
pnpm view zod@4.6.7 version engines peerDependencies --json
pnpm view @hookform/resolvers@5.9.2 version engines peerDependencies --json
pnpm view postcss@8.5.33 version engines peerDependencies --json
pnpm view effect@3.22.1 version engines peerDependencies --json
pnpm view deepmerge-ts@8.0.2 version engines peerDependencies --json
pnpm list -r --depth 0 --json
```

Key results:

| Package                     | Registry result used                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------- | --- | ----------------------------------------------------------------------------------- | --- | --------------------------------------------------------------- |
| `nodemailer@10.6.1`         | `engines.node >=20.0.0`, matching the repository `node >=20.0.0`; no peer constraints introduced. |
| `zod@4.6.7`                 | Published target version; advisory patched floor is `4.6.6`.                                      |
| `@hookform/resolvers@5.9.2` | Peer range includes `zod ^3.25.0                                                                  |     | ^4.0.0`and`react-hook-form ^7.55.0`; current `react-hook-form@7.92.0` satisfies it. |
| `postcss@8.5.33`            | `engines.node ^10                                                                                 |     | ^12                                                                                 |     | >=14`; same major line as the pinned `next@15.5.29` dependency. |
| `effect@3.22.1`             | Advisory minimum fixed 3.x release; repository Node engine satisfied.                             |
| `deepmerge-ts@8.0.2`        | `engines.node >=16.9.0`; advisory requires the 8.x major line.                                    |

Advisory release references reviewed from the raw baseline JSON included the GitHub advisory/commit links for each GHSA, plus the npm registry metadata above. No change was selected by “latest version” alone.

## 2. Why each fix is narrow

- **Nodemailer 7 → 10.** This is a major semantic version jump, but the only application call sites are `createTransport(...)` and `sendMail(...)` in `backend/src/modules/email/adapters/smtp-mail.adapter.ts`; no removed API is used. It fixes all 22 direct Nodemailer advisories, including every High. The full backend typecheck, lint, 342 unit tests and build were required before accepting it.
- **Zod 3 → 4 plus resolver 3 → 5.** `@hookform/resolvers@3.10.0` does not declare Zod 4 support; registry metadata for `5.9.2` explicitly accepts `zod ^4.0.0`. The only source-level incompatibility found was Zod 4’s two-argument `z.record(key, value)` signature in `frontend/src/schemas/common.schema.ts` and `health.schema.ts`; both were updated. Frontend typecheck and 60 unit tests pass.
- **PostCSS override.** `next@15.5.29` pins `postcss@8.4.31`. A targeted `pnpm.overrides.postcss=8.5.33` remains within PostCSS 8.x, clears every PostCSS advisory floor (`8.5.10`, `8.5.12`, `8.5.18`, `8.5.23`) and is compatible with the frontend build. No broad CSS-toolchain upgrade was attempted.
- **Effect override.** `@prisma/config@6.19.3` pins `effect@3.21.0`. The minimum patched 3.x release `3.22.1` was selected instead of the much newer 4.x line to stay within Prisma Config’s tested major. `@prisma/config` imports `effect` and `effect/Schema` in its compiled output; `prisma validate` (with the disposable DB URL), `prisma generate`, backend typecheck, unit tests and build verify the override.
- **deepmerge-ts override.** The advisory requires `>=8.0.0`; `@prisma/config` pins `7.1.5`. `8.0.2` is the newest 8.x patch and its Node engine is compatible. Prisma CLI/generation and backend gates verify it.

## 3. What was deliberately not done

- No `pnpm audit --fix`.
- No dependency downgrade.
- No override for packages without a verified advisory path.
- No rewrite of `next`, `@prisma/client`, `prisma` or `@prisma/config` versions.
- No claim that a transitive package is automatically safe; each transitive advisory was mapped to its actual local config/build path and then patched.
- No production secret, SMTP credential, S3 credential, migration, Phase 3 document or Git operation was introduced.

## 4. Result

The final production audit reports `0` advisories with exit code `0`. The lockfile was rewritten only by `pnpm install`, and all dependency-related regressions were exercised before the later mechanism changes were made.
