# 01 Server scaffold: Nitro, Effect runtime, SQLite with seed

Status: resolved
Type: task
Spec: `../spec.md` (decisions 1–4)
Blocked by: none
Branches from: trunk

## Why

Every later server ticket needs a running server, a seeded database, one error map and checks that cover `server/`. This ticket adds them with no product behavior change: the page still runs on its hard-coded lists.

## Change

- Pin `nitro@3.0.261103-rc`, `effect@4.1.7`, `@effect/sql-sqlite-node@4.1.7` (explicit versions, no catalog). Add `nitro()` to the `lazyPlugins` list in `vite.config.ts` with `nitro: { serverDir: './server' }`.
- `server/runtime.ts`: a `ManagedRuntime` over `SqliteClient.layer({ filename: <data dir>/sc-grid.sqlite })` and `SqliteMigrator.layer`. The data dir is `process.env.SC_GRID_DATA_DIR`, default `.data`, created if missing.
- `server/migrations/`: `Migrator.fromRecord` with `0001_schema` (tables `Role`, `RolePermission`, `GrantableRole`, `Group`, `Profile`, `ProfileGroupMembership`, `Invitation`) and `0002_seed` (the spec's decision 5 table).
- `server/errors.ts` and `server/http.ts`: tagged errors, the exhaustive `STATUS` record, and `runApi(effect)` turning a failure into Nitro's `HTTPError`.
- `server/routes/api/health.get.ts`: `{ ok: true, migrations: <ids> }`.
- `server/routes/api/[...].ts`: JSON 404 for any other `/api` path (otherwise Nitro serves `index.html` with a 200).
- Gates: `tsconfig.json` includes `server/**/*.ts`; the vitest `include` adds `server/**/*.test.ts`; knip entries add `server/routes/**/*.ts`; `.gitignore` adds `.data/`.
- `AGENTS.md`: a Server section (Nitro + Effect + Zod split, Effect 4.1 import paths, "trust the installed `.d.ts`, DeepWiki `Effect-TS/effect` is v3", `'choicesFor' in column` narrowing because `strictNullChecks` is off) and the new commands.
- `verify-sc-grid`: `control.sh launch` sets `SC_GRID_DATA_DIR=/tmp/verify-sc-grid/<RUN_ID>/data` so runs never share a database, and `stop` deletes it with the rest of the run state. Doctor also requires `GET /api/health` to return `ok: true`. Check that the variable reaches the Nitro dev worker; if it does not, record how the data path is passed instead.

## Done when

- [x] Depends on: nothing.
- [x] Files: only those listed for 01 in the spec's Delivery table.
- [x] Change: the server above, with no change under `src/`.
- [x] Result: `curl $URL/api/health` returns `{"ok":true,...}` with both migration ids; `curl $URL/api/nope` returns a JSON 404; `/invite-users` behaves exactly as on trunk.
- [x] Unit: `server/migrations.test.ts` on `:memory:` asserts the seed (5 roles, 4 groups, 3 profiles, `vn.lead@acme.com` in exactly Vietnam Suppliers and Apparel) and that migrating twice is a no-op. `server/http.test.ts` asserts each tag's status. `pnpm test` lists the server test files; temporarily deleting one `STATUS` entry makes `pnpm typecheck` fail (revert after).
- [x] Live: `control.sh launch` then `doctor` passes with the health check; then the [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) recipe passes unchanged. Pass: every expected status chip text in the recipe matches.
- [x] Perf: M1 and M2 with [`../perf-probe.md`](../perf-probe.md) on the Nitro build, alternating with trunk. Fails if either median is above its spec limit (250 ms, 150 ms).
- [x] `pnpm validate` passes.

## Result

Measured on 2026-12-01 in the ticket-01 worktree, base `e6c3e72`, uncommitted.

**Files.** `git status`: `.gitignore`, `.omp/skills/verify-sc-grid/{SKILL.md,scripts/control.sh}`, `AGENTS.md`, `knip.json`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`, new `server/`. Nothing under `src/`.

**Result (production build).** `pnpm build` writes `.output/` (no `dist/`). Served with `cd <fresh dir> && PORT=4791 node .output/server/index.mjs`:

- `curl /api/health` → `200 application/json` `{"ok":true,"migrations":[{"id":1,"name":"schema"},{"id":2,"name":"seed"}]}`.
- `curl /api/nope` → `404 application/json` `{"error":true,"status":404,"message":"No API route GET /api/nope"}`; `POST /api/x/y` → the same 404 shape.
- `/invite-users` → `200 text/html` (the SPA).
- Restarted on the same data dir: health still lists both ids, and the file holds 5 `Role`, 5 `Profile`, 10 `GrantableRole`, 2 migration rows (no second seed).

**Unit.** `pnpm test --reporter=verbose` lists `server/http.test.ts` (2 tests: success value; `MigrationError` → 500, `SqlError` → 500, keyed by `satisfies Record<ApiError['_tag'], unknown>` so a new tag without a test fails typecheck) and `server/migrations.test.ts` (2 tests: seed; second `SqliteMigrator.run` applies `[]` and counts are unchanged). Full suite: 25 files, 280 tests passed. Deleting `SqlError: 500` from `STATUS`: `pnpm typecheck` exit 1, `server/http.ts(9,7): error TS2741: Property 'SqlError' is missing in type '{ MigrationError: number; }'`. Reverted (file snapshot tag back to its pre-edit value).

**Live.** `control.sh launch` → `RUN_ID=20261201-131714-3943631`; `doctor` → `ok run=… commit=e6c3e72+dirty` with the health check in place. `SC_GRID_DATA_DIR` reaches the Nitro dev worker: `sc-grid.sqlite` appeared in `/tmp/verify-sc-grid/<RUN_ID>/data/` and no `.data/` in the repo. invite-paste-send, every chip text matched: `0 rows` → `3 rows 3 changes 2 errors` (notice `Added 3 rows from the paste.`, statuses `Ready, Not ready, Not ready`, drawer `Row 2: email Invalid email address`, `Row 3: email jane.doe@acme.com already has an account`) → send blocked, same chip, no badge → fix `1 error` → delete `2 rows 2 changes`, both `Ready` → `2 rows Simulated — no invitations sent (2 valid)` → reload `2 rows 2 changes`, emails `ana.silva@acme.com`, `bo.lee@acme.com`, Send enabled. Evidence in `reports/verify-sc-grid/20261201-131714-3943631/invite-paste-send/`. `stop` removed `/tmp/verify-sc-grid/<RUN_ID>/` with its database.

**Perf.** Probe code as written, port 4791, tab `perf-probe-01`. Trunk = `e6c3e72` copy, `pnpm build`, `vp preview`. Branch = `.output/server/index.mjs` from a fresh data dir per block. Four blocks of 5 runs, alternating trunk, branch, trunk, branch. All 20 runs valid (chip `2000 rows 2000 changes 1 error`). Load average 0.6 rising to 1.8 during the runs (another ticket's work on the VM); alternation spreads it over both sides.

| Side | M1 median (range), n=10 | M2 median (range), n=10 | Per-block M1 / M2 medians |
|---|---|---|---|
| trunk | 115.5 ms (79–189) | 113 ms (85–133) | 176 / 128, then 83 / 107 |
| branch (Nitro) | 83.5 ms (77–92) | 102.5 ms (83–135) | 83 / 102, then 84 / 103 |

Verdict: within limits (250 ms, 150 ms), no measurable difference. Trunk's higher M1 comes from its first block alone (warm-up); the second blocks read 83 vs 84 ms. M2 runs the same client code on both sides (01 adds no request to the page). Limiter not profiled (inferred: bundle parse and mount for M1, the paste pipeline for M2, plus `waitForText` polling).

**Gate.** `pnpm validate` exit 0 (lint, typecheck, 280 tests, knip; knip's two `.css`/`.vue` hints are on trunk too). `pnpm agents:check` passed. `vp fmt --check` clean on `server/**` and `vite.config.ts`.

**Choices for review.**

- "3 profiles": `Profile` holds 5 rows because ticket 03 reads existing accounts from `Profile`, and the spec lists 5 accounts. The test asserts the 3 profiles that can invite (role has `INVITE_USER`) and the 5 accounts. `jane.doe` is a Responder, `tom.lee` a Viewer, both ungrouped and with no grants.
- `ApiError` is `MigrationError | SqlError` (both 500), the only failures today. `UnknownProfile` arrives with ticket 03, its first user. The catch-all throws `HTTPError` directly so an unknown path is a 404 even when the database is down.
- `Invitation` has no groups column. Ticket 08 adds a migration for invitation groups.
- `.gitignore` also gets `.output/`, the new build folder.
