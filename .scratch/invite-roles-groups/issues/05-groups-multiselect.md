# 05 Groups get a multi-select dropdown whose choices depend on the row

Status: resolved
Type: task
Spec: `../spec.md` (decision 7)
Blocked by: 02
Branches from: 02

## Why

Groups is a free-text cell today. The product picks groups from a list, and the list depends on who is inviting and on the row's role. `GridColumn` only supports one fixed option list per column, so the engine needs a column kind whose choices come from the row.

## Change

- `src/utils/gridApi.ts`: add `{ editor: 'choices'; choicesFor: (row: Row) => ReadonlyArray<string> }` to `GridColumn`. Settle the type and its header-filter behavior with the **architect** skill before code.
- `GridCell.tsx`: a `MultiChoiceEditor` (`USelectMenu` with `multiple`, `defaultOpen`). Picks stay open; closing the menu commits the picks joined with `"; "`. An empty list opens no editor. Read `choicesFor(row)` inside the cell's own `computed`. Narrow with `'choicesFor' in column` (`strictNullChecks` is off, so `editor === 'choices'` does not narrow).
- `HeaderCell.tsx`: the Groups header keeps a text filter.
- `inviteColumns.tsx`: the Groups column uses `choicesFor: () => vocabulary.assignable.groups` (the role dependency arrives in 07).
- Paste, fill, clear and agent writes still accept any text in the cell; the ready-row check judges it.

## Done when

- [x] Depends on: 02 merged.
- [x] Files: only those listed for 05 in the spec's Delivery table.
- [x] Change: the new column kind and its editor; Groups uses it.
- [x] Result: double-clicking a Groups cell opens a list of groups; picking two and closing writes `Apparel; Electronics`.
- [x] Unit: `GridCell` test (happy-dom): the editor opens with the current picks selected; closing commits the joined picks; an empty `choicesFor` opens no editor.
- [x] Live: paste one row, double-click its Groups cell, pick `Apparel` and `Electronics` with clicks, press Escape. Then repeat with keyboard only: Enter to open, arrows and Enter to pick, Escape to close. Pass: the cell reads `Apparel; Electronics` both times and the row stays `Ready`. Add both journeys to `invite-paste-send.md` or a new `invite-groups.md` in the feature map.
- [x] Perf: M2. Fails above 150 ms median.
- [x] Review: the operator tries the editor before merge (interaction change), including the Escape-commits behavior.
- [x] `pnpm validate` passes.

## Result

Measured on 2026-12-01 in the ticket-05 worktree, base `88a161a`, uncommitted.

**Shape (architect).** Two shapes were weighed. (a) A new `GridColumn` variant `{ editor: 'choices'; choicesFor: (row: Row) => ReadonlyArray<string> }`. (b) Widen `'choice'` to `options: list | (row) => list` plus a `multiple` flag. (b) lets a fixed list carry `multiple: true` and a header select read a row function, two states nobody wants, so (a) it is. The header filter for `'choices'` is the text filter: the list depends on the row, so there is no column-wide list for a select, and a cell holds several names, so an `equals` match on one name would miss multi-pick rows. `DataGrid.tsx` already maps every non-`'choice'` kind to `includesString`, so it needed no change. Readers that branch on the kind: `GridCell` (`'choicesFor' in column` → `MultiChoiceEditor`), `HeaderCell` (options → select, `editor === null` → none, else text), `useGridInteraction` and `gridWrite` (any non-null editor is editable and writable, unchanged).

**Files.** `src/utils/gridApi.ts`, `src/components/DataGrid/{GridCell,HeaderCell}.tsx`, `src/utils/inviteColumns.tsx`, new `src/components/DataGrid/GridCell.test.ts`, new `.omp/skills/verify-sc-grid/features/invite-groups.md` and its line in `features/README.md`, this ticket.

**Editor behavior.** `MultiChoiceEditor` is `USelectMenu` with `multiple` and `defaultOpen`. The cell's value is split on `;` (trimmed, empties dropped) into the initial picks. Closing the menu commits the picks joined with `"; "`, or commits nothing when the picks are unchanged (so opening and closing never rewrites or reformats a cell). A pick the list does not offer (pasted `Mars`) is listed after the choices, checked, so it can be unpicked; it is never dropped. A row scrolled out of the virtualized window mid-edit commits its picks, as the text editor keeps its typing. `choicesFor(row)` is read in a `computed` in `GridCell`; an edit started on an empty list is ended by a pre-flush `watch` before the cell renders, so no editor appears and the grid is not left editing. A typed letter opens the menu with that letter as its search, as the Role dropdown does.

**Unit.** `src/components/DataGrid/GridCell.test.ts`, 4 tests, happy-dom, through a mounted `DataGrid`: opens with the row's choices and the current picks checked (`Electronics; Mars` → `Electronics`, `Mars` checked, `Mars` listed last); two clicked picks keep the menu open, Escape writes `Apparel; Electronics` and reports the row once to `onUserEdit`; closing unchanged writes nothing; an empty `choicesFor` opens no editor, keeps the value, and the next cell's editor still opens. All pass.

**Live.** `control.sh launch` → `RUN_ID=20261201-140039-4044448` (dev server, this worktree). Evidence in `reports/verify-sc-grid/20261201-140039-4044448/invite-groups/` (`steps.md`, `after.aria.txt`, `after.png`, `after-reload.aria.txt`, `replay.aria.txt`).

- Paste `Email\tFirst Name\tLast Name\tRole\tGroups\nana.silva@acme.com\tAna\tSilva\tViewer\t` → `1 rows 1 change`, `Ready`, Groups empty.
- Mouse: double-click → `Vietnam Suppliers, Bangladesh Suppliers, Apparel, Electronics`; click Apparel, then Electronics (menu stays open, both checked); Escape → no options left, cell `Apparel; Electronics`, status `Ready`, chip `1 rows 1 change`, focus back on the grid root.
- Delete on the active cell → empty, `Ready`.
- Keyboard: Enter → menu open, `Vietnam Suppliers` highlighted, focus in the search combobox; ArrowDown ×2, Enter (`Apparel` checked), ArrowDown, Enter (`Electronics` checked), menu still open; Escape → cell `Apparel; Electronics`, status `Ready`, focus back on the grid root.
- Reload → cell `Apparel; Electronics`, chip `1 rows 1 change`.
- Groups filter is a text input: `Elec` → 1 row, `Bangl` → 0.
- Paste `Mars` over the cell → `Not ready`, drawer `Row 1: groups Unknown group(s): Mars`; reopening lists `Mars` last, checked; Escape leaves `Mars` and the chip unchanged.
- The recipe in `invite-groups.md` was then replayed as written from `0 rows` (Clear All): mouse and keyboard journeys both ended `Ready | Apparel; Electronics`, `1 rows 1 change`.
- Tab closed, `control.sh stop` run.

**Perf M2.** `perf-probe.md` M1/M2 code as written, port 4792, tab `perf-probe-05`, production builds served by `node .output/server/index.mjs` from a fresh data dir per batch. Trunk is `88a161a` built in a temp worktree (removed afterwards). Six batches of 5 runs, alternating trunk, branch, trunk, branch, trunk, branch. Load average 0.97 rising to 1.56 on 4 cores. All 30 runs valid (chip `2000 rows 2000 changes 1 error`, rendered statuses `Ready`). Each side served its own bundle (`index-BScD-BOK.js` trunk, `index-kXpMusXI.js` branch; `choicesFor` only in the branch's assets).

| Side | M2 median (range), n=15 | Per-batch M2 medians | M1 median (range) |
|---|---|---|---|
| trunk | 105 ms (84–113) | 105, 107, 104 | 88 ms (80–125) |
| branch | 107 ms (87–144) | 113, 102, 105 | 90 ms (82–134) |

Verdict: no measurable difference; the 2 ms gap is inside the batch-to-batch spread, and 107 ms is under the 150 ms bar. Limiter not re-profiled here; ticket 02's profile of the same paste found Chromium-native time and layout dominant. The change adds one lazy `computed` and one `watch` per rendered cell; `choicesFor` runs only while a cell is editing.

**Gate.** `pnpm validate` exit 0: lint, typecheck, 26 files / 286 tests, knip (its two `.css`/`.vue` hints are on trunk too). `vp fmt --check` clean on the five changed TS files. `pnpm agents:check` passed. The new test file prints one `AbortError` from happy-dom's teardown aborting a pending fetch (inferred: the icon for a checked option's tick, which `DataGrid.test.ts` never renders); exit code and results are unaffected.

**Approved.** The operator tried the editor (2026-12-01) and approved it, including Escape committing here while it cancels in the Role dropdown.

**For review.**

- Closing with the picks unchanged writes nothing. The ticket says closing commits; committing the same picks would be a person edit that changes nothing.
- A pick the list does not offer stays listed and checked so a person can unpick it. With an empty list (ticket 07's Account Admin row) no editor opens at all, as the ticket says.
- Seen in the Role dropdown too, whose editor this ticket does not change: after a typed letter opens the menu, the next key replaces that letter in the search box instead of extending it.
- AGENTS.md's Key Files row for `inviteColumns.tsx` names only the Role choices. AGENTS.md is outside this ticket's files, so it is unchanged.
