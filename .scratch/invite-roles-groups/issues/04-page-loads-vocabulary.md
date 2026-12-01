# 04 The invite page loads its vocabulary and existing accounts from the server

Status: resolved
Type: task
Spec: `../spec.md` (decisions 6, 10)
Blocked by: 02, 03
Branches from: 02 + 03

## Why

With the seam (02) and the API (03) in place, the page can drop its hard-coded lists. After this ticket the database is the only source of roles, groups and existing accounts.

## Change

- `src/utils/inviteApi.ts`: `fetchInviteOptions(profileId)` and `lookupTaken(profileId, emails)`, parsing responses with the contract schemas.
- The page fetches the vocabulary for the default profile (`admin@acme.com`) before mounting the grid, and shows a load error in place of the grid if the request fails.
- `inviteDraft.ts` keeps a cache of looked-up emails with their reason (`member`, `pending`, or free), asks `lookupTaken` for unseen ones after each change, and re-runs the check when the answer arrives. `checkReadyRows` takes the cache in place of today's `existingEmails` set and words the error by reason.
- Delete `INVITE_ROLES`, `INVITE_GROUPS`, `EXISTING_EMAILS` and the constant-built vocabulary from 02. The intro alert's "Existing users for testing" text comes from the seed list in the spec.
- `CONTEXT.md`: add **Vocabulary** (known names vs assignable choices).

## Done when

- [x] Depends on: 02 and 03 merged.
- [x] Files: only those listed for 04 in the spec's Delivery table.
- [x] Change: the page reads roles, groups and existing accounts from the API; the constants are gone (`rg 'INVITE_ROLES|INVITE_GROUPS|EXISTING_EMAILS' src` is empty).
- [x] Result: for `admin@acme.com` the page behaves as on trunk, plus the fifth role `User Admin` appears in the Role choices.
- [x] Unit: `inviteDraft.test.ts` with a fake lookup: a `member` email turns "not ready" with `already has an account` and a `pending` one with `already has a pending invitation` once the answer arrives; an email already looked up is not asked again.
- [x] Live: [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) passes (its `jane.doe@acme.com already has an account` now comes from the server). Then, in `tab.run`, call `page.setRequestInterception(true)` and abort requests to `/api/me/invite-options`, and reload. Pass: recipe texts match; after the reload the load error is visible and no `[role=grid]` renders.
- [x] Perf: M1 (one more request before the grid) and M2, whose timer now stops only when the lookup's answer for the existing-account row shows on the chip (`1 error`). Fresh emails per run keep the cache from answering. Fails above 250 ms and 150 ms medians.
- [x] `pnpm validate` passes.

## Result

Shape: `utils/inviteApi.ts` has `fetchInviteOptions(profileId)` and `lookupTaken(profileId, emails)`. Both send `x-profile-id`, parse with the `api.ts` schemas and throw `<status> <server message>` on a non-2xx answer. The page is two components. `BulkInviteUsers` loads the vocabulary for `admin@acme.com` with VueUse `useAsyncState`. Until it arrives the page shows `Loading invite options…`. If the load fails it shows `Couldn't load the invite options` and no grid. Once loaded it mounts `InviteWorkspace`, which is the old page body with the vocabulary as a prop. The draft takes `lookupTaken` in place of `existingEmails` and keeps `emailLookups: Map<email, 'member' | 'pending' | 'free' | 'failed'>`. Emails in flight are tracked in a second map (email → request promise). A row whose email has no answer yet is `Not ready` with no error, so the 2,000-row paste never paints 2,000 errors. `checkReadyRows(rows, vocabulary, emailLookups, agentProposed)` words a taken email by its reason. A failed lookup gives `Couldn't check whether <email> already has an account`. Lookups go out in batches of at most 2,000 emails, the server's limit.

When the draft waits for answers:
- A person's write (paste, edit, delete, restore) is checked at once. Its unseen emails are then looked up, and the rows are checked again when the answer arrives. `pasteParser` stays synchronous.
- The agent's `add` and `update`, `importTable` and `applyMapping` look up the incoming emails first, then write. So the tool result and the import notice count the account errors.
- `settle()` waits for every lookup still running, asks again for emails whose lookup failed, then checks. `send`, and the `validate` and `read_rows` tools, go through it.

`INVITE_ROLES`, `INVITE_GROUPS`, `INVITE_VOCABULARY` and `EXISTING_EMAILS` are deleted. Tests share `src/utils/testVocabulary.ts`, which holds trunk's four roles and four groups, all assignable. The intro alert still lists jane.doe@, tom.lee@ and admin@, which are all seeded accounts. `CONTEXT.md` gains **Vocabulary**, and **Ready row** now says assignable and pending invitation.

Evidence is in `reports/verify-sc-grid/20261201-143230-4119993/` (gitignored).

- `rg 'INVITE_ROLES|INVITE_GROUPS|INVITE_VOCABULARY|EXISTING_EMAILS' src`: no output, exit 1.
- Unit tests:
  - `inviteDraft.test.ts` runs a fake lookup that answers on a later task. A person's write first reads `Not ready` with no errors, then `jane.doe@acme.com already has an account` (member) and `bo@acme.com already has a pending invitation` (pending). An email already looked up, including a different case or spacing, is not asked again: two calls, `[['jane.doe@acme.com']]` and `[['ann@acme.com']]`. `send` right after a paste waits and reports jane.doe. After a failed lookup the row reads `Couldn't check…` and stays not ready, and the next send asks again and passes.
  - `inviteAgentTools.test.ts`: `validate` and `read_rows`, called right after a person's paste, include jane.doe's error. `add_rows` with a failing lookup still adds the row, reports `Couldn't check whether a@acme.com already has an account`, and the row is `Not ready`.
  - `readyRows.test.ts` covers the wording for each answer and the no-answer state.
  - `BulkInviteUsers.test.ts` fakes `fetch`. It checks the vocabulary request carries `x-profile-id: admin@acme.com`, that a pasted jane.doe row is `Not ready` with the server's message, and that a 500 from `invite-options` shows the load error with no `[role="grid"]`.
- Live check (dev server via `control.sh launch`, tab `verify-sc-grid-20261201-143230-4119993`, run stopped):
  - invite-paste-send passed. `3 rows 3 changes 2 errors`. Notice `Added 3 rows from the paste.` Statuses `Ready, Not ready, Not ready`. Drawer `Row 2: email Invalid email address`, `Row 3: email jane.doe@acme.com already has an account`. Send blocked. After the fix, `1 error`. After the delete, `2 rows 2 changes`, `Ready, Ready`. Then `2 rows Simulated — no invitations sent (2 valid)`. After a reload, `2 rows 2 changes`, `ana.silva@acme.com`, `bo.lee@acme.com`, Send enabled.
  - Role editor options: `Account Admin, Assessment Manager, Responder, User Admin, Viewer`. The server sorts names, so `User Admin` sits before `Viewer`.
  - Load error: the run aborted one request to `/api/me/invite-options` and reloaded the page. It showed `Couldn't load the invite options … (TypeError: Failed to fetch)` and `[role=grid]` count 0 (`load-error.json`, `.png`, `.aria.txt`).
- Perf: production builds (`pnpm build`, `node .output/server/index.mjs`, fresh data dir, `PORT=4791`, tab `perf-probe-04`), with trunk `93e534c` built in a temp worktree. The probe ran exactly as written. Four batches of 5 runs per side, alternating trunk/branch then branch/trunk, load average 1.2–1.3 on 4 cores. Every run's chip read `2000 rows 2000 changes 1 error` (`perf-04-final.txt`).
  - M1: trunk median 85 ms (81–136), branch 95 ms (80–155), n=20 each. Limit 250.
  - M2: trunk median 108 ms (90–127), branch 135 ms (125–208), n=20 each. Limit 150.
  - Limiter of the +27 ms M2 gap (inferred, not profiled on the final code): the branch checks all 2,000 rows twice (once on the paste, once on the answer) and makes a lookup round trip. Curl times the server's 2,000-email lookup at about 3 ms warm.
  - A first version painted a `Checking whether …` error for every unanswered row. Its M2 median was 370 ms (287–562, n=15, load about 4). A CDP profile put the time in rendering 2,000 errors (`offsetHeight` layout), so an unanswered row now has no error. Runs at load 4–6 were too noisy to use: trunk's own M2 median was 183 there.
- `pnpm validate`: exit 0. Lint, typecheck, 29 files / 306 tests, knip.

Deviations (agreed with Main):
- `src/utils/inviteAgentTools.ts` is not in 04's Delivery row. It now awaits `draft.add` and `draft.update`, and `read_rows` and `validate` call `await draft.settle()` in place of `draft.check()`. `draft.check` is no longer exported. Without this, the agent's results would miss existing-account errors, and the `add_rows` contract test asserts them.
- `draft.add`, `update`, `importTable`, `applyMapping` and `send` are now async. `applyMapping` still throws synchronously on an incomplete mapping.
- A row whose lookup failed is never `Ready`. It reads `Couldn't check…` until a later write, a `settle` or a send asks again and gets an answer.
- New test helper `src/utils/testVocabulary.ts`. It sits beside the tests that use it, like `components/DataGrid/testLayout.ts`.

Not proven, or left out:
- `.omp/skills/verify-sc-grid/features/README.md` still calls the existing accounts a "mock directory" and lists four roles. That file is not 04's, so it is left for 06, 07 or 08.
- `pnpm test` sometimes prints a happy-dom `AbortError` stack from an environment teardown. Trunk prints it too (3 of 3 runs on trunk, 2 of 3 on the branch), and every test passes on both.
- Changing a row's email in the grid makes it `Not ready` for one server round trip until the answer arrives.
