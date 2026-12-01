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
- Switching refetches the vocabulary, passes it to the draft, re-runs the ready-row check and never edits rows (spec decision 9).
- The Groups column is hidden when `groupsColumn` is false, through the existing column visibility layout. A row with groups is then "not ready".
- `inviteApi.ts` sends `x-profile-id` on every call.
- Feature map: a new `invite-profile-scope.md` recipe.

## Done when

- [ ] Depends on: 04 and 05 merged.
- [ ] Files: only those listed for 06 in the spec's Delivery table.
- [ ] Change: the switcher and the re-check on switch.
- [ ] Result: as `vn.lead@acme.com`, the Groups dropdown lists only Apparel and Vietnam Suppliers, and the Role choices only Assessment Manager, Responder and Viewer. As `ops@acme.com`, the Groups column is gone.
- [ ] Unit: `inviteDraft.test.ts`: switching vocabulary turns rows outside scope "not ready" with `You can't assign <name>` and leaves their values unchanged; switching back makes them `Ready`.
- [ ] Live: as `admin@acme.com`, paste rows with `Electronics` and with `Viewer`/`Apparel`; switch to `vn.lead@acme.com`; then reload. Pass: the `Electronics` row reads `Not ready` with `You can't assign Electronics`, its cell still reads `Electronics`, the other row reads `Ready`, and after reload the switcher still shows `vn.lead@acme.com`.
- [ ] Perf: M3. Fails above 150 ms median.
- [ ] Review: the operator tries all three profiles before merge.
- [ ] `pnpm validate` passes.
