# 06 "Signed in as" switcher scopes roles and groups

Status: ready-for-agent
Type: task
Spec: `../spec.md` (decisions 5, 9)
Blocked by: 04, 05
Branches from: 04 + 05

## Why

This is the feature: what a person may assign depends on who they are (SC15-56 §5, SC15-38). The switcher stands in for login so all three tiers can be tried on one page.

## Change

- `src/components/ProfileSwitcher/`: a select in the page header listing the profiles from `GET /api/dev/profiles` (added in 03). The choice persists in localStorage (`sc.invite-users.profile`); an unknown stored id falls back to `admin@acme.com`.
- Switching refetches the vocabulary, re-runs the ready-row check and never edits rows (spec decision 9).
- **One live vocabulary.** Ticket 02 passes the vocabulary as a value, so the draft, the columns and the agent tools each captured it once at setup. The page now holds it in one `shallowRef`, and every reader takes a getter (`() => InviteVocabulary`) and reads it when used:
  - the draft and `checkReadyRows` read it on each check;
  - the Role column's choices and the Groups column's `choicesFor` read it, so the open dropdown shows the current profile's choices (if `DataGrid` takes `columns` once, rebuild the column list on switch instead, and say which in the ticket);
  - `createInviteTools(draft, getVocabulary)`: `get_invite_form` and the `validate`/`read_rows` errors read it at call time. WebMCP tool schemas are fixed when `registerTool` runs, so field descriptions stop listing role and group names and point to `get_invite_form` instead (`Role name; call get_invite_form for the roles you may assign`). No re-registration on switch.
- The Groups column is hidden when `groupsColumn` is false, through the existing column visibility layout. A row with groups is then "not ready".
- `inviteApi.ts` sends `x-profile-id` on every call.
- Feature map: a new `invite-profile-scope.md` recipe.

## Done when

- [ ] Depends on: 04 and 05 merged.
- [ ] Files: only those listed for 06 in the spec's Delivery table.
- [ ] Change: the switcher and the re-check on switch.
- [ ] Result: as `vn.lead@acme.com`, the Groups dropdown lists only Apparel and Vietnam Suppliers, and the Role choices only Assessment Manager, Responder and Viewer. As `ops@acme.com`, the Groups column is gone.
- [ ] Unit: `inviteDraft.test.ts`: switching vocabulary turns rows outside scope "not ready" with `You can't assign <name>` and leaves their values unchanged; switching back makes them `Ready`. `inviteAgentTools.test.ts`: after the getter's vocabulary changes, `get_invite_form` returns the new `roles` and `groups`, and no tool description names a role or group.
- [ ] Live: as `admin@acme.com`, paste rows with `Electronics` and with `Viewer`/`Apparel`; switch to `vn.lead@acme.com`; call `window.scInvite.call('get_invite_form')`; open the Role dropdown; then reload. Pass: the `Electronics` row reads `Not ready` with `You can't assign Electronics`, its cell still reads `Electronics`, the other row reads `Ready`; `get_invite_form` returns roles `Assessment Manager, Responder, Viewer` and groups `Apparel, Vietnam Suppliers`; the Role dropdown offers the same three roles; after reload the switcher still shows `vn.lead@acme.com`.
- [ ] Perf: M3. Fails above 150 ms median.
- [ ] Review: the operator tries all three profiles before merge.
- [ ] `pnpm validate` passes.
