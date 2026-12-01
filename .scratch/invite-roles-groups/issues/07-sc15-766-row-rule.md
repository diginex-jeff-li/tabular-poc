# 07 SC15-766: a role that administers groups can't be in a group

Status: resolved
Type: task
Spec: `../spec.md` (decision 8)
Blocked by: 04, 05
Branches from: 04 + 05

## Why

SC15-766: a profile whose role has `ADMINISTER_GROUPS` cannot be a group member. The prototype showed that a disabled editor alone is not enough: changing a row's role to Account Admin left its groups in place and the row still read `Ready`.

## Change

- `inviteColumns.tsx`: the Groups column's `choicesFor(row)` returns `[]` when the row's role is not in `vocabulary.groupMemberRoles`, so no editor opens. The cell shows a muted `—` when empty for such a row.
- `readyRows.ts`: a row whose role is not in `groupMemberRoles` and whose groups are not empty is "not ready" with `<Role> can't be in a group` on the `groups` field. The values stay.

## Done when

- [x] Depends on: 04 and 05 merged.
- [x] Files: only those listed for 07 in the spec's Delivery table. (Plus `GridCell.tsx` and its test, approved by Main, and the page-test move Main assigned with this ticket; see Deviations.)
- [x] Change: the role-dependent choices and the ready-row rule.
- [x] Result: an Account Admin row has no groups editor; giving a grouped row the Account Admin role makes it `Not ready`.
- [x] Unit: `readyRows.test.ts`: Account Admin with groups is "not ready" with the message; Account Admin without groups is ready; Viewer with groups is ready. Column test: `choicesFor` is empty for Account Admin.
- [x] Live: paste `ana.silva@acme.com` as Viewer in `Apparel`, then change the role cell to `Account Admin`; double-click the Groups cell. Pass: the row reads `Not ready`, the drawer shows `Account Admin can't be in a group`, `Apparel` is still in the cell, and no editor opens. Add the journey to the feature map.
- [x] Perf: M2 (the probe's Account Admin rows are ungrouped, so all rows stay `Ready`). Fails above 150 ms median.
- [x] Review: the operator checks the empty-cell look and the message before merge (approved 2026-12-01).
- [x] `pnpm validate` passes.

## Result

**Change.**
- `readyRows.ts`: a row whose role is a known role outside `vocabulary.groupMemberRoles` and whose groups are not empty gets `{ field: 'groups', message: '<Role> can't be in a group' }`, so it is `Not ready`. The check never writes rows, so the groups stay. An unknown role (`Owner`) gets only its role error, not this one.
- `inviteColumns.tsx`: Groups `choicesFor(row)` returns `[]` for a known role outside `groupMemberRoles` (trimmed), so no editor opens. A row with no role yet still gets the assignable groups. Signature unchanged (`inviteColumns(draft, vocabulary)`).
- `GridCell.tsx` (engine): an empty cell whose `choicesFor` list is empty renders `<span class="text-muted">—</span>`. The `choices` column type has no `render`, so the look could not live in `inviteColumns.tsx`.
- Seed: `groupMemberRoles` already leaves out Account Admin (`server/services/Scope.ts` excludes roles with `ADMINISTER_GROUPS`; `Scope.test.ts` asserts it). No server change. `TEST_VOCABULARY` stays "every name allowed"; the new tests build a seeded-like vocabulary locally, so no existing assertion changed.

**Unit.** New: `readyRows.test.ts` › `SC15-766` (3 tests: Account Admin + Apparel is `Not ready` with exactly one error `groups: Account Admin can't be in a group`; Account Admin with `''` is `Ready`; Viewer + Apparel is `Ready`). New `inviteColumns.test.ts` (2 tests: `choicesFor` is `[]` for Account Admin; the four groups for Viewer and for an empty role). `GridCell.test.ts` +1 (the muted dash in an empty no-choices cell, an empty choices cell stays blank).

**Live** (`verify-sc-grid`, run `20261201-145424-4180714`, dev server on this worktree, tab `verify-sc-grid-<RUN_ID>`, cleaned up with `control.sh stop`). Real Ctrl+V of `ana.silva@acme.com\tAna\tSilva\tViewer\tApparel` → `Ready`, chip `1 rows 1 change`. Role dropdown → `Account Admin`: status `Not ready`, chip `1 rows 1 change 1 error`, drawer `Row 1: groups Account Admin can't be in a group`, groups `Apparel`. Double-click Groups (drawer hidden): `[role=option]` 0, `[data-grid-editor]` 0, cell `Apparel`. Reload: same state. Delete on Groups: cell `—` (`span.text-muted`), status `Ready`, double-click opens nothing. Evidence in `reports/verify-sc-grid/20261201-145424-4180714/sc15-766/` (steps.md, after.aria.txt, after.png, after-reload.aria.txt, empty-dash.png). Journey added to `features/invite-groups.md` as `groups-admin`.

**Perf M2** (probe as written, production builds on port 4792, tab `perf-probe-07`, trunk `d47049a` in a temp worktree, deleted after; fresh data dir per server start; each server start had one warm-up paste, not counted). Every counted run read `2000 rows 2000 changes 1 error` with rendered statuses `["Ready"]`.
- Session 1, 5 alternating rounds × 2 runs: trunk median 138.5 ms (130–154, n=10), branch 149.5 ms (120–247, n=10). The branch's first two rounds were noisy (247, 190 ms); load 2.2–2.7.
- Session 2, 10 alternating rounds × 3 runs: trunk median 132 ms (121–155, n=30), branch 134.5 ms (125–155, n=30), 0 invalid runs, load 2.1–2.6.
- Verdict: no measurable difference (2.5 ms gap inside a 30 ms spread), under the 150 ms limit on the larger session. The change adds one Set lookup per grouped row in the check and one `includes` per rendered Groups cell. The limiter was not profiled.

**Page test move.** `src/pages/BulkInviteUsers.test.ts` runs in `browser`. Gone: `useGridLayout()` (and `testLayout.ts`, now unused), the synthetic `ClipboardEvent` paste, and the `Object.defineProperty(input, 'files')` + synthetic `change`. Now: a sized mount (800 px grid track), `navigator.clipboard.writeText` + `userEvent.paste()`, `userEvent.upload()` on the hidden input, `fetch` still stubbed with `vi.stubGlobal`. `inviteDraft`, `inviteAgentTools` and `useGridInteraction` pass unchanged in `browser`, so the `happy-dom` project and the `happy-dom` devDependency are removed (it stays in the lockfile only as Vitest's optional peer).

Browser-only changes in the page test:
- `window.focus()` before `writeText`: an earlier file's frame kept the focus, and `writeText` threw `Document is not focused` (5 tests).
- The load-error test stubs `reportError` and asserts the page reported `Error('500 Internal error')`. VueUse's `useAsyncState` reports a failed load through `globalThis.reportError`, which Chromium turns into an uncaught error that fails the run.
- Two assertions on text that follows the server lookup now sit in `vi.waitFor` (the import notice, the `already has an account` message). The notice raced the row in 1 of 10 full runs.
- The `browser` project sets `fileParallelism: false`. Files share one clipboard: in parallel a DataGrid paste received `High\tFire` from another file, and 3 of 4 parallel runs of the project failed (serial: 4 of 4 green).

**Count.** JSON reporter, sorted `file::fullName::status`: trunk 308 tests, branch 314. The diff is exactly the 6 new tests; every trunk test is present and passing.

**`pnpm test` wall time** (alternating, first pair a warm-up). Load average 4–13 on 4 cores from other agents, so the numbers are noisy.
- Before the last test fix, load 2.7–8.3: trunk 10.33, 10.94, 9.43, 9.89, 14.45 s (median 10.33); branch 11.87, 11.44, 11.53, 11.86, 11.32 s (median 11.53). The 11.53 s run had 1 failure. Its log was overwritten; the import-notice race found later is the likely cause (inferred).
- After it, load 6–12: trunk 14.16, 67.81 (failed on trunk, an iframe timeout under load), 9.71, 9.70, 12.57 s; branch 18.36, 12.15, 17.66, 12.05, 11.45 s (median 12.15).
- Browser project alone: serial 10.73, 9.10, 9.22, 9.19 s; parallel 9.45, 7.21, 8.32, 9.01 s (3 of 4 failed).
- Verdict: about 1 s slower (measured, session 1). The cause is running browser files one at a time, plus four more files now in Chromium.

**Flakiness.** Before the `waitFor` fix: 10/10 browser-project runs green and 1 of 10 full `pnpm test` runs failed (the import notice). After it: 25 page-test runs with 1 failure, a `setInputFiles` timeout while the load average was 15. I attribute that one to load (inferred). Since the fix, 6 full branch runs and `pnpm validate` are green.

**`pnpm validate`.** Exit 0: lint, tsc, 314/314 tests in 30 files, knip (same two config hints as trunk). `vp fmt --check` on the changed TS files is clean. `agents:check` passes.

**Deviations.**
- `GridCell.tsx` + one `GridCell.test.ts` case (approved by Main): needed for the muted dash. The test data gains one row (`r4`); no existing assertion changed.
- `README.md`, `package.json`, `pnpm-lock.yaml`: the happy-dom removal would otherwise leave stale docs and an unused dependency.
- `fileParallelism: false` on the browser project, for the reason above.
- `inviteColumns.test.ts` runs in `browser`: importing Nuxt UI's `Button.vue` on Node fails with `#build/app.config`.
- The empty-role case: `choicesFor` returns `[]` only for a known role outside `groupMemberRoles`, so a new row can still get groups before its role is set.

**Waiting.** Review: the operator checks the muted `—` and the message wording (`empty-dash.png`, `after.png`).
