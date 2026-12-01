# 06 "Signed in as" switcher scopes roles and groups

Status: resolved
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

- [x] Depends on: 04 and 05 merged.
- [x] Files: only those listed for 06 in the spec's Delivery table. (Plus four `DataGrid` files, approved by Main; see Deviations.)
- [x] Change: the switcher and the re-check on switch.
- [x] Result: as `vn.lead@acme.com`, the Groups dropdown lists only Apparel and Vietnam Suppliers, and the Role choices only Assessment Manager, Responder and Viewer. As `ops@acme.com`, the Groups column is gone.
- [x] Unit: `inviteDraft.test.ts`: switching vocabulary turns rows outside scope "not ready" with `You can't assign <name>` and leaves their values unchanged; switching back makes them `Ready`. `inviteAgentTools.test.ts`: after the getter's vocabulary changes, `get_invite_form` returns the new `roles` and `groups`, and no tool description names a role or group.
- [x] Live: as `admin@acme.com`, paste rows with `Electronics` and with `Viewer`/`Apparel`; switch to `vn.lead@acme.com`; call `window.scInvite.call('get_invite_form')`; open the Role dropdown; then reload. Pass: the `Electronics` row reads `Not ready` with `You can't assign Electronics`, its cell still reads `Electronics`, the other row reads `Ready`; `get_invite_form` returns roles `Assessment Manager, Responder, Viewer` and groups `Apparel, Vietnam Suppliers`; the Role dropdown offers the same three roles; after reload the switcher still shows `vn.lead@acme.com`.
- [x] Perf: M3. Fails above 150 ms median.
- [x] Review: the operator tries all three profiles before merge (approved 2026-12-01, with the merge fixes: profile and vocabulary switch together; a failed first load clears on a later success).
- [x] `pnpm validate` passes.

## Result

Waiting on Review: the operator tries all three profiles before merge.

**Shape.** The page holds the signed-in profile's vocabulary in one `shallowRef`. Every reader takes `() => InviteVocabulary` and reads it when used: `createInviteDraft({ vocabulary })` (each check, `needsReview`), `createInviteTools(draft, vocabulary)` (`get_invite_form`; `validate`/`read_rows` errors come from the draft's check), `inviteColumns(draft, vocabulary)` and the page's `normalizeRow` and Excel template. The draft watches the getter and re-checks every row when it changes; it never writes a row. `checkReadyRows` still takes a value, which the draft passes on each check (`readyRows.ts` is unchanged).

**Columns: getters, not a rebuild.** `DataGrid` read `columns` once in setup. A first version rebuilt the column list on every switch, which cost about 70 ms per switch at 2,000 rows: every rendered cell and header re-rendered and the virtualizer re-measured its rows (`offsetHeight` was 46 ms of one profiled switch). So the columns are the same objects for every profile. Role's `options` is a getter and its `validate` reads the roles when called; Groups' `choicesFor` reads the groups. `inviteColumns` now returns `() => Array<GridColumn>`, which is the full list, or the same list without Groups when `groupsColumn` is false. The page wraps it in a `computed`, so `DataGrid` gets a new list only when Groups comes or goes.

**Groups hidden (Main's change).** When `groupsColumn` is false, Groups is left out of the column list (not hidden through column visibility, because the Columns menu would still list it and its filter would stay in force). `DataGrid` now accepts a changing `columns` prop. `useColumnLayout` takes a getter: the pinning, menu and screen ids follow the current list, and a column that leaves keeps its order, width and visibility for when it returns. A new column goes after the column before it. `DataGrid` drops the sort and filter of a column that leaves. `useDataGrid` (paste, fill, clear) and `useGridInteraction` (which cells open an editor) read the list when they use it, through `MaybeRefOrGetter` + `toValue`, so existing callers and tests are unchanged.

**Paste without headers (Main's change).** The draft splits a header-less paste by the template's fields (`INVITE_FIELDS`), not by the grid's visible columns. As ops, `x@acme.com\tXi\tLee\tViewer\tApparel` keeps `groups: 'Apparel'` (Not ready). Other grids keep the positional parse.

**Switcher.** `components/ProfileSwitcher` is a native `<select>` (the same style as the mapping panel's selects) labelled `Signed in as`, listing `id · label` from `GET /api/dev/profiles`. The page asks for the stored profile's options first, then the profile list. A 404 for a stored id falls back to `admin@acme.com` (`inviteApi` throws `RequestError` with the status). The last pick wins when picks overlap. A failed switch keeps the previous profile and shows `Couldn't sign in as …`. If the profile list fails to load, the header reads `Signed in as <id>` and the page still works. `lookupTaken` sends the current `x-profile-id`. The lookup cache stays.

**Unit** (`pnpm validate`: lint, typecheck, 30 files / 318 tests, knip; all pass. `vp fmt --check` clean, `pnpm jscpd` 0 clones):

- `inviteDraft.test.ts` "switching profile": three rows (Electronics; Viewer/Apparel; Account Admin) are `Ready`. Under vn.lead's vocabulary they read `Not ready, Ready, Not ready` with `groups: You can't assign Electronics` and `role: You can't assign Account Admin`, values unchanged. Switching back gives `Ready ×3`, values unchanged, and no new lookup. With `groupsColumn: false`, a row with groups is `Not ready` (`You can't assign Apparel`) and keeps `Apparel`. A header-less paste on a grid with no columns gives all five template fields.
- `inviteAgentTools.test.ts`: `get_invite_form` returns the new roles and groups after the getter changes, and `validate` reports `You can't assign Electronics`. The JSON of every tool's name, description and schemas contains no known role or group name. The row field descriptions point to `get_invite_form`.
- New `src/pages/BulkInviteUsers.profile.test.ts` (browser project, fake API with the three profiles), 6 tests. A stored profile signs in, and an unknown one falls back to admin. A switch the server fails (500) leaves the select and localStorage on admin, shows `Couldn't sign in as vn.lead@acme.com`, and changes no status. A switch re-checks without editing; the Role dropdown offers three roles and the Groups dropdown two; lookups send `x-profile-id: vn.lead@acme.com`. Filter Groups `Elec`, switch to ops: Groups is gone from the grid and the Columns menu, both rows show and read Not ready; back to admin, Groups returns with an empty filter. A grid that starts as ops, then switches to admin, edits (dropdown), pastes into and clears (Delete) a Groups cell. A header-less paste as ops keeps Apparel and shows it as admin.
- Checked that the tests catch the bugs. With `DataGrid` passing the first column list to `useDataGrid`/`useGridInteraction` (the old capture), the starts-as-ops test fails (`expected '' to be 'Apparel'`). Without the filter drop, the ops test fails (`[ann] vs [ann, bo]`). Both were restored.

**Live** (`verify-sc-grid`, dev server, run `20261201-151209-49025` on the final code; evidence in `reports/verify-sc-grid/20261201-151209-49025/invite-profile-scope/`, run stopped):

- Admin paste: both rows `Ready`. After switching to vn.lead: ana (`Electronics`) is `Not ready`, its cell still reads `Electronics`, and bo is `Ready`. `validate` gives `You can't assign Electronics`. `get_invite_form` gives roles `Assessment Manager, Responder, Viewer` and groups `Apparel, Vietnam Suppliers`. Role dropdown: `Assessment Manager, Responder, Viewer`. Groups dropdown: `Apparel, Vietnam Suppliers`.
- After a reload, the switcher reads `vn.lead@acme.com` (stored `vn.lead@acme.com`) with the same statuses.
- As admin with the Groups filter `Elec` (1 row), then as ops: headers `status, email, firstName, lastName, role`. The Columns menu reads `Status, Email, First Name, Last Name, Role`. Both rows show and are `Not ready`. `get_invite_form` gives roles `Responder, Viewer` and groups `[]`. Back to admin: Groups returns, the filter is `""`, and both rows are `Ready`.
- As ops, a header-less paste `x.lee@acme.com…Apparel` gives `read_rows` groups `Apparel`, `Not ready`. As admin its cell reads `Apparel`, `Ready`.
- An earlier run (`20261201-150107-11034`, the column-rebuild version) gave the same results.

**Perf** (production builds, `node .output/server/index.mjs`, fresh data dir per batch, port 4791, tab `perf-probe-06`, `perf-probe.md` M1/M2 code as written, plus M3 on the branch). Trunk `d47049a` ran from a temp worktree, since removed. Six batches of 5 runs: trunk, branch, branch, trunk, trunk, branch. Load average 5.6 to 9 on 4 cores, from other agents' test runs I could not stop. All 30 runs are valid: chip `2000 rows 2000 changes 1 error`. Every branch M3 run ended at chip `1500 errors`. `validate` gave `totalErrors: 1500`, with 1,499 `You can't assign …` plus jane.doe's account; 1,500 rows `Not ready`; 499 rows still read `Electronics`. That matches the rows outside vn.lead's scope (Account Admin, Bangladesh Suppliers, Electronics) plus the existing account. Raw runs are in `perf-06.json` in the same evidence folder.

| Metric | Trunk median (range), n=15 | Branch median (range), n=15 | Per-batch medians (trunk / branch) |
|---|---|---|---|
| M1 | 100 ms (85–139) | 112 ms (89–212) | 89, 107, 103 / 99, 106, 171 |
| M2 | 153 ms (129–194) | 155 ms (122–222) | 130, 164, 153 / 136, 134, 202 |
| M3 | — | **55 ms (42–74)** | — / 53, 51, 72 |

- M3 passes (55 ms against a 150 ms limit). Limiter (inferred from two A/B experiments of 6 runs each, not counted): with the error drawer hidden before the switch, M3 was about 28 ms. So about half of M3 is the drawer rendering 1,500 error entries. The rest is the full ready-row check, `validateRows` over 2,000 rows (Role's rule changed), and the store save. The column-rebuild version measured about 150 ms with the drawer and about 70 ms without it.
- M2 shows no measurable difference: 155 vs 153 ms, inside the batch-to-batch spread (130–202). At this load, trunk's own M2 median is also above 150. Ticket 04 measured 135 ms at load 1.2, so the M2 number here is load-bound and does not show a regression. The third branch batch (M2 202) ran as the load climbed. M1 shows the same jump in that batch (171).

**Deviations.**

- `src/components/DataGrid/{DataGrid.tsx,useColumnLayout.ts}` and `src/composables/{useDataGrid,useGridInteraction}.ts` changed so the grid accepts a changing column list. Main directed this, and approved the two composables.
- `inviteColumns` returns `() => Array<GridColumn>` and reads a getter. The Role column is now built from `InviteRowSchema`'s `role` (required) plus a live `options` getter and a live `Must be one of: …` rule, not `z.enum(assignable.roles)`. The messages are the same.
- `draft.paste(text, { autoMatch })` lost its `positional` argument; the page's `pasteParser` ignores the grid's.
- `inviteApi.ts` adds `RequestError` (the status, for the 404 fallback) and `fetchDevProfiles`.
- `.omp/skills/verify-sc-grid/features/README.md`: the baseline line now names the switcher. The index has the new recipe.

**Not proven.**

- Under the merge with ticket 07, the Groups `choicesFor` body will read `vocabulary()` (a getter) instead of `vocabulary` (a value).
- The error drawer can list a groups error as ops even though the column is not shown. Clicking it scrolls to the row and outlines nothing.
