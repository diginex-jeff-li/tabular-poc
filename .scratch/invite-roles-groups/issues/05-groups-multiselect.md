# 05 Groups get a multi-select dropdown whose choices depend on the row

Status: ready-for-agent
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

- [ ] Depends on: 02 merged.
- [ ] Files: only those listed for 05 in the spec's Delivery table.
- [ ] Change: the new column kind and its editor; Groups uses it.
- [ ] Result: double-clicking a Groups cell opens a list of groups; picking two and closing writes `Apparel; Electronics`.
- [ ] Unit: `GridCell` test (happy-dom): the editor opens with the current picks selected; closing commits the joined picks; an empty `choicesFor` opens no editor.
- [ ] Live: paste one row, double-click its Groups cell, pick `Apparel` and `Electronics` with clicks, press Escape. Then repeat with keyboard only: Enter to open, arrows and Enter to pick, Escape to close. Pass: the cell reads `Apparel; Electronics` both times and the row stays `Ready`. Add both journeys to `invite-paste-send.md` or a new `invite-groups.md` in the feature map.
- [ ] Perf: M2. Fails above 150 ms median.
- [ ] Review: the operator tries the editor before merge (interaction change), including the Escape-commits behavior.
- [ ] `pnpm validate` passes.
