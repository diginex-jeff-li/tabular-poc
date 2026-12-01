# 07 SC15-766: a role that administers groups can't be in a group

Status: ready-for-agent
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

- [ ] Depends on: 04 and 05 merged.
- [ ] Files: only those listed for 07 in the spec's Delivery table.
- [ ] Change: the role-dependent choices and the ready-row rule.
- [ ] Result: an Account Admin row has no groups editor; giving a grouped row the Account Admin role makes it `Not ready`.
- [ ] Unit: `readyRows.test.ts`: Account Admin with groups is "not ready" with the message; Account Admin without groups is ready; Viewer with groups is ready. Column test: `choicesFor` is empty for Account Admin.
- [ ] Live: paste `ana.silva@acme.com` as Viewer in `Apparel`, then change the role cell to `Account Admin`; double-click the Groups cell. Pass: the row reads `Not ready`, the drawer shows `Account Admin can't be in a group`, `Apparel` is still in the cell, and no editor opens. Add the journey to the feature map.
- [ ] Perf: M2 (the probe's Account Admin rows are ungrouped, so all rows stay `Ready`). Fails above 150 ms median.
- [ ] Review: the operator checks the empty-cell look and the message before merge.
- [ ] `pnpm validate` passes.
