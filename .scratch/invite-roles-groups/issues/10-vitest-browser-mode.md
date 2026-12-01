# 10 Component tests run in a real browser (Vitest Browser Mode)

Status: resolved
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

- [x] Depends on: nothing (runs beside 04; the two share no file).
- [x] Files: only those listed above.
- [x] Change: the two projects, the moved files, the workarounds removed.
- [x] Result: `pnpm test` runs the six files in Chromium and the rest on Node/happy-dom, all passing; `vp test run --project browser` and `--project unit` each run alone.
- [x] Unit: the same test names pass before and after (list both counts); the workarounds are gone (`rg -n "createObjectURL|new ClipboardEvent" src/components src/composables` shows none that exist only for happy-dom).
- [x] Live: break one behavior the browser now sees and happy-dom did not (for example, make `DataGrid` paste ignore `clipboardData`) and show the browser test fails on it, then revert. Pass: a red run with the failing test named, then green.
- [x] Perf: wall time of `pnpm test`, 5 runs on trunk and 5 on the branch, alternating, after one warm-up each. Report median and range; no hard limit, but call out anything over 2× trunk.
- [x] `pnpm validate` passes.

## Result

**Setup.** `@vitest/browser-playwright` 5.1.1 (matches the Vitest 5.1.1 that `vite-plus` 1.8.0 bundles) and `playwright` 1.65.1 are pinned devDependencies. The provider is imported from `vite-plus/test/browser-playwright`. `pnpm exec playwright install chromium` downloaded Chrome Headless Shell 159.0.8154.6 into `~/.cache/ms-playwright` without sudo, and no system libraries were missing.

**Config (`vite.config.ts` `test.projects`).**
- `browser`: the six files in `BROWSER_TESTS`, Playwright, headless Chromium. The context is granted `clipboard-read`/`clipboard-write`, and `setupFiles: ['src/styles/tailwind.css']` loads the app's CSS so the grid gets real layout.
- `unit`: every other `src/**` and `server/**` test, on `environment: 'node'`.
- `happy-dom`: `HAPPY_DOM_TESTS`. This project sets `server.deps.inline: ['@nuxt/ui']` itself, because Nuxt UI's plugin sets that option only at the root. Without it, `BulkInviteUsers.test.ts` failed with `#build/app.config is not defined`.

**Test changes (assertions kept).**
- `DataGrid.test.ts` and `GridCell.test.ts` no longer call `useGridLayout()`. They mount into a real 20-row-tall element instead (`display: grid; grid-template-rows: 100%`, so the div that `mount` adds fills it). `testLayout.ts` stays because `BulkInviteUsers.test.ts` (ticket 04) still uses it.
- Paste is a real Ctrl/Cmd+V: `navigator.clipboard.writeText` followed by `userEvent.paste()`. Copy is a real `userEvent.copy()` followed by `navigator.clipboard.readText()`. The `Object.defineProperty(event, 'clipboardData')` fakes are gone.
- CSV export no longer stubs `URL.createObjectURL`/`revokeObjectURL`. It checks that `href` starts with `blob:` and reads the CSV back with `fetch(href)`. The anchor `click` spy stays, because it observes the download.
- `trigger('pointerdown', { button: 0, … })` throws in Chromium: VTU assigns `button` onto a `PointerEvent`, where `button` is a getter only. These calls became a `pointerDown()` helper that dispatches a real `PointerEvent`.
- "leaves a paste into a header filter to the filter" passed under happy-dom only because the fake paste inserted nothing. A real paste puts `Noise\tLow` into the filter. The test now asserts that value, then clears the filter and keeps the original assertions (3 rows, no `onUserEdit`, not default-prevented).

**Unit.** Before (trunk config, JSON reporter): 297 tests in 29 files. After: 297 tests in 29 files. `diff` of the sorted `file::fullName::status` lists is identical, and every test passes. Each project alone gives browser 6 files/86 tests, unit 19/163 and happy-dom 4/48, all passing. `rg -n "createObjectURL|new ClipboardEvent" src/components src/composables` returns nothing.

**Live (deliberate breaks, browser project).**
1. In `DataGrid.tsx`, the paste handler passed `''` in place of `e.clipboardData.getData('text/plain')`. Result: red, 7 failed out of 86. Among them were `DataGrid paste > appends pasted lines as new rows, positionally, through normalizeRow` and `DataGrid paste over a range > writes a 2×2 block …`. Reverted, then 86/86 green.
2. Removed `class="h-full"` from the `UTable` scroller. Result: red, 1 failed, `DataGrid virtualization > commits an open edit when its row scrolls out of view`. Reverted, then 86/86 green. The same break on trunk 93e534c under happy-dom passed 35/35, so the layout fake hid it.

**Perf.** Wall time of `pnpm test`. Trunk 93e534c ran in a temporary worktree (`pnpm install`, removed afterwards). Runs alternated with one warm-up each, then 5 each. Every run exited 0 with 297 passed. The load average rose from 4.3 to 5.9 on 4 cores during the runs because other agents were working.
- Trunk: 10.36, 8.53, 9.44, 10.28, 10.39 s. Median 10.28 s, range 8.53–10.39.
- Branch: 8.89, 9.45, 9.51, 13.16, 12.39 s. Median 9.51 s, range 8.89–13.16.
- Verdict: no measurable difference. The gap is smaller than the run-to-run spread, and the two slow branch runs happened while the load was climbing. Nothing is near 2× trunk. The limiter was not profiled.

**`pnpm validate`.** Exit 0: lint, tsc, 297/297 tests, knip. knip prints the same two configuration hints as trunk, so `knip.json` is unchanged. `pnpm run agents:check` passes.

**Deviations.**
- There are three projects instead of two. Vitest 5 has no per-file environment option, and the page test cannot carry a docblock in this ticket. Running `unit` on Node also exposed three more tests that need a DOM: `useGridInteraction`, `inviteDraft` and `inviteAgentTools` (`useDataGrid` registers listeners on `window`). They join `BulkInviteUsers` in `happy-dom`.
- `.gitignore` gains `.vitest/`, approved by Main. That directory is where browser-mode failure screenshots go.
- `Application.test.ts` has a one-line comment change only (a stale happy-dom reason).
