---
name: verify
description: Use after changing News Portal code and before calling the work done or committing - starts the app on the embedded local database, exercises the changed part, tries one case that must fail, and shows the output.
---

# Verify a News Portal change

## 1. Checks
- `scripts/check.sh` runs lint, typecheck and tests (the Stop hook runs it too). Builds, smoke test and audit run in CI.
- Tests use an in-memory database, never `.data/`.

## 2. Start the app (fresh clone works)
- `pnpm install --frozen-lockfile`, then `pnpm dev` (http://localhost:3000).
- Leave `DATABASE_URL` unset: the app then uses the embedded PGlite database under `.data/pglite`, never the Neon database in `.env.local`. Do not read `.env.local`.
- Never run `deploy:*`, `db:push` or `db:migrate` against a remote database without asking.

## 3. Exercise the change
- API or server change: `curl -s` the changed route (health: `/api/health`) and show status and body.
- Broad change: `BASE_URL=http://localhost:3000 pnpm smoke`.
- UI change: open the page in the browser pane, go through the changed flow, take a screenshot.

## 4. Try one thing that must fail
For example a protected route without a session, invalid input, or a cron route without `CRON_SECRET`. Show that it fails the right way.

## 5. Report
Show the output or screenshot for steps 3 and 4, and say plainly what you could not verify and why.
