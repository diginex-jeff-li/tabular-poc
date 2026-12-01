# 10 Component tests run in a real browser (Vitest Browser Mode)

Status: ready-for-agent
Type: task
Spec: `../spec.md` (Delivery, ticket 10)
Blocked by: none
Branches from: trunk

## Why

happy-dom has no layout, a `ClipboardEvent` that carries no data, and a `Blob` that `URL.createObjectURL` rejects, so the grid's tests carry workarounds and cannot test virtualization, real paste or Nuxt UI menu focus as a person meets them. Vitest Browser Mode runs the same tests in headless Chromium.

## Change

- Pin `@vitest/browser-playwright` to the Vitest version Vite+ ships (5.1.1 at `vite-plus` 1.8.0; check `node_modules/.pnpm/@vitest+browser@*`), and whatever it needs (`playwright`). Install Chromium with `pnpm exec playwright install chromium` and document that command in AGENTS.md.
- `vite.config.ts` `test`: Vitest projects.
  - `browser`: Playwright provider, headless Chromium, for exactly these files: `src/components/DataGrid/DataGrid.test.ts`, `src/components/DataGrid/GridCell.test.ts`, `src/composables/useDataGrid.test.ts`, `src/components/ColumnMappingPanel/ColumnMappingPanel.test.ts`, `src/components/Application/Application.test.ts`, `src/utils/test-infra.test.ts`.
  - `unit`: every other `src/**/*.test.ts` and `server/**/*.test.ts`. Node environment, except `src/pages/BulkInviteUsers.test.ts`, which stays on happy-dom in this ticket (ticket 04 changes it in parallel; it moves to the browser project in a follow-up once 04 has landed).
  - `pnpm test` still runs everything with one command.
- Remove the happy-dom workarounds in the moved files (the clipboard-event construction, the `URL.createObjectURL` stub, any layout fakes) where the browser makes them unnecessary. Keep each test's assertion; a test that passed only because of a fake is fixed, not deleted.
- Drop `happy-dom` from `package.json` only if no project still uses it (it is still needed for `BulkInviteUsers.test.ts` here).
- `AGENTS.md`: the Test config section (two projects, which files run where, the Chromium install).

Files: `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json` (types only, if needed), `knip.json` (only if it flags the new config), `AGENTS.md`, the six test files above, this ticket. No product code. Not `src/pages/BulkInviteUsers.test.ts`.

## Done when

- [ ] Depends on: nothing (runs beside 04; the two share no file).
- [ ] Files: only those listed above.
- [ ] Change: the two projects, the moved files, the workarounds removed.
- [ ] Result: `pnpm test` runs the six files in Chromium and the rest on Node/happy-dom, all passing; `vp test run --project browser` and `--project unit` each run alone.
- [ ] Unit: the same test names pass before and after (list both counts); the workarounds are gone (`rg -n "createObjectURL|new ClipboardEvent" src/components src/composables` shows none that exist only for happy-dom).
- [ ] Live: break one behavior the browser now sees and happy-dom did not (for example, make `DataGrid` paste ignore `clipboardData`) and show the browser test fails on it, then revert. Pass: a red run with the failing test named, then green.
- [ ] Perf: wall time of `pnpm test`, 5 runs on trunk and 5 on the branch, alternating, after one warm-up each. Report median and range; no hard limit, but call out anything over 2× trunk.
- [ ] `pnpm validate` passes.
