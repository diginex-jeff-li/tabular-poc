# 01 Server scaffold: Nitro, Effect runtime, SQLite with seed

Status: ready-for-agent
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

- [ ] Depends on: nothing.
- [ ] Files: only those listed for 01 in the spec's Delivery table.
- [ ] Change: the server above, with no change under `src/`.
- [ ] Result: `curl $URL/api/health` returns `{"ok":true,...}` with both migration ids; `curl $URL/api/nope` returns a JSON 404; `/invite-users` behaves exactly as on trunk.
- [ ] Unit: `server/migrations.test.ts` on `:memory:` asserts the seed (5 roles, 4 groups, 3 profiles, `vn.lead@acme.com` in exactly Vietnam Suppliers and Apparel) and that migrating twice is a no-op. `server/http.test.ts` asserts each tag's status. `pnpm test` lists the server test files; temporarily deleting one `STATUS` entry makes `pnpm typecheck` fail (revert after).
- [ ] Live: `control.sh launch` then `doctor` passes with the health check; then the [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) recipe passes unchanged. Pass: every expected status chip text in the recipe matches.
- [ ] Perf: M1 and M2 with [`../perf-probe.md`](../perf-probe.md) on the Nitro build, alternating with trunk. Fails if either median is above its spec limit (250 ms, 150 ms).
- [ ] `pnpm validate` passes.
