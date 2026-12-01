# 08 Send invites posts to the server, which re-checks and stores

Status: resolved
Type: task
Spec: `../spec.md` (decisions 3, 11)
Blocked by: 06, 07
Branches from: 06 + 07

## Why

SC15-882: the server must enforce scope, or a crafted request widens what a restricted user can do. Today Send only runs the browser's check and sends nothing.

## Change

- `server/services/Invitations.ts`: `send(profileId, rows)` re-checks every row with `Scope` and `Accounts` (format, assignable role and groups, SC15-766, duplicate emails in the batch, existing accounts). Any failure returns all row errors and stores nothing (one transaction). Success inserts one `Invitation` per row (`status 'PENDING'`, `invitedById`, `roleId`, groups) and returns `{ stored: n }`. New tagged errors are added to `STATUS`.
- `POST /api/invitations` with `x-profile-id`, body parsed by a contract schema (at most 2,000 rows).
- The draft's `send()` posts the rows and maps returned errors onto rows with the existing save-error path. The badge reads `Stored N invitations — no email sent`.
- `Accounts.taken` also returns `{ email, reason: 'pending' }` for emails with a `PENDING` invitation (SC15-706). The lookup contract already carries the reason (03), and the draft already words it (04), so after a reload a repeat paste shows `<email> already has a pending invitation` with no client change.
- `CONTEXT.md`: **Ready row** now says the server re-checks at send.

## Done when

- [x] Depends on: 06 and 07 merged.
- [x] Files: only those listed for 08 in the spec's Delivery table.
- [x] Change: the endpoint, the service and the page's send path.
- [x] Result: sending stores invitations; a forged request outside scope is refused and stores nothing.
- [x] Unit: `Invitations.test.ts` on `:memory:`: a valid batch stores n rows; one out-of-scope row stores none and returns that row's error; a second send of the same emails returns `already has a pending invitation`; an `ops@acme.com` batch with groups is refused.
- [x] Live: as `vn.lead@acme.com`, paste two valid rows and send, then reload and paste the same two again. Separately, `curl -X POST -H 'x-profile-id: vn.lead@acme.com'` a row with group `Electronics`. Pass: the first send shows `Stored 2 invitations — no email sent`; the repeat shows both rows `Not ready` with the pending-invitation message; the curl returns 403 or 422 with the row error; `sqlite3 .data/sc-grid.sqlite 'select count(*) from Invitation'` reads 2.
- [x] Perf: M5. Fails above 200 ms p50.
- [x] Review: the operator tries a send and a refused send before merge (approved 2026-12-01 with option (a): sent rows leave the draft; a row edited mid-send stays as a change still to send).
- [x] `pnpm validate` passes.

## Result

Waiting on Review: the operator tries a send and a refused send before merge.

**Shape.** `POST /api/invitations` (`server/routes/api/invitations.post.ts`) reads `x-profile-id` and parses `{ rows }` with `SendInvitationsRequestSchema` (1 to 2,000 `InviteDraftRowSchema` rows). `Invitations.send(profileId, rows)` runs inside one `sql.withTransaction`: `Scope.vocabularyFor(profileId)`, `Accounts.taken(emails)`, then the grid's own `checkReadyRows` (`utils/readyRows`) over the posted rows, with lookups answered from the database (`taken` reason, else `free`) and no agent-proposed rows. So format, names, assignable role and groups, SC15-766, batch duplicates (case-insensitive), accounts and pending invitations use the grid's rules and words, from one source. Any error fails with `InvitationsRefused { message, errors }` (`STATUS` 422; `runApi` puts `errors` under `data`). Success inserts one `Invitation` per row (trimmed values, `roleId`, `status 'PENDING'`, `invitedById`) plus one `InvitationGroup` row per group, and returns `{ stored: n }`. Migration `0003_invitation_groups` adds `InvitationGroup (invitationId, groupId)` and an index on `lower(Invitation.email)`. The 422 body is `{ status: 422, message, data: { errors: [{ rowId, field, message }] } }` (`SendInvitationsRefusedSchema` in `api.ts`). `Accounts.taken` adds `{ email (lower case), reason: 'pending' }` for `PENDING` invitations (UNION with members).

**Client: one fixed batch (Main's requirement).** The page's `onSave` takes the grid's payload: `draft.send(payload.upserts, post)`, where `post` is bound to the profile id read at that moment. `payload.upserts` is the snapshot the grid took when Send started (its unsent rows), and on success the grid marks exactly that snapshot sent. `send` reads the vocabulary once, builds `{ id, ...draftFields(row) }` per row, waits for the lookups of those rows' emails directly (`lookUp(emailsOf(batch))`, not `settle()` over the live rows), and runs `checkReadyRows` on the batch. If any row fails, it returns those errors and posts nothing. Otherwise it posts exactly the checked batch. So a row that changed meanwhile is never posted: the batch holds the snapshot's rows, and the edit stays a change in the grid. Rows unchanged since the last successful send are not in `upserts`, so they are neither posted nor counted. A 422 comes back as `{ errors, saved: 0 }`, which is the grid's existing save-error path (`errorList` by `rowId`). A failed request throws, and the grid shows its `network`/`Save failed` error. After any answer, the batch's emails leave the lookup cache, so the next check asks the server again. The badge reads `Stored N invitation(s) — no email sent`.

**Unit** (`pnpm validate`: lint, typecheck, 32 files / 340 tests, knip, all pass. `vp fmt --check` is clean on the 17 changed TS files. `pnpm jscpd` finds 0 clones. `pnpm agents:check` passes.)

- `server/services/Invitations.test.ts` (7 tests, `:memory:`). vn.lead stores 2 rows; the database reads `Ann@acme.com`/Viewer/PENDING/vn.lead with groups `Apparel; Vietnam Suppliers`, plus `bo@acme.com`. A batch with one `Electronics` row as vn.lead is refused with only `{rowId, groups, "You can't assign Electronics"}`, and 0 rows are stored. A second send of `ANN@acme.com` and `bo@acme.com` gives `… already has a pending invitation` on each row, and 2 rows are stored. ops@ with `Apparel` gives `You can't assign Apparel`. `Account Admin` with groups gives `Account Admin can't be in a group`. Format, existing account and duplicate errors read `Invalid email address`, `jane.doe@acme.com already has an account` and `Duplicate of row 3`. An unknown inviter gives `UnknownProfile`.
- `Accounts.test.ts`: a `PENDING` invitation `Ann@acme.com` answers `{ann@acme.com, pending}`, an `ACCEPTED` one answers nothing, and members still answer `member`. `http.test.ts`: `InvitationsRefused` maps to 422, and its `toJSON()` parses with `SendInvitationsRefusedSchema` and carries the row errors.
- `inviteDraft.test.ts` (browser). The tests send through the grid's `save()`, as the page does. (a) Main's test: a lookup is held back, Send starts, a person edits ann's email to `jane.doe@acme.com`, then the lookups are released. The POST body is exactly the snapshot's two rows (`ann@acme.com`, `cy@acme.com`), `dirtyCount` is 1 (the edited row), and that row now reads `Not ready` with `jane.doe@acme.com already has an account`. (b) The server's row error lands on the row it names: `grid.errorList` equals it, and `dirtyCount` stays 2. (c) A failed post is `{rowId:'', field:'network', message:'Save failed'}`, and nothing is marked sent. (d) After a send, a repeat of the email is looked up again (`lookupTaken` calls `[[ann],[ann]]`) and reads `ann@acme.com already has a pending invitation`. (e) A second send posts and counts only the new row. A blocked send never calls `post`.
- `BulkInviteUsers.test.ts` (browser). The badges read `Stored 1 invitation — no email sent` and `Stored 2 invitations — no email sent`. A new test sends as admin@ while the server answers 422: the POST carries `x-profile-id: admin@acme.com` and both rows, `Refused by server` shows, `2 changes` remain, and no badge appears.
- Checked that the tests catch the bugs. Keeping the cache after a send fails (d). Posting the live rows instead of the batch fails (a). Both were restored.

**Live** (`verify-sc-grid` run `20261201-153834-191624`, dev server, final code; evidence in `reports/verify-sc-grid/20261201-153834-191624/invite-send-server/`; run stopped, tab closed):

- As vn.lead, a paste of `mai.tran@acme.com` (Viewer, Vietnam Suppliers) and `hoa.le@acme.com` (Responder, Apparel) gives `Ready, Ready`. After Send, the chip reads `2 rows Stored 2 invitations — no email sent`. `sqlite3` lists both as `PENDING|vn.lead@acme.com` with their role and group.
- Reload: the restored rows read `Not ready, Not ready`, and the drawer lists `Row 1: email mai.tran@acme.com already has a pending invitation` and the same for hoa.le. `Clear All` and a repaste of the same two give the same two `Not ready` rows with the same messages. Send stores nothing, and `select count(*) from Invitation` reads **2**.
- Without a reload (the cache invalidation): send `lan.vo@acme.com` (badge `Stored 1 invitation — no email sent`), `Clear All`, and repaste it. It reads `Not ready`, `lan.vo@acme.com already has a pending invitation` (count 3 after this extra check).
- Forged curl as vn.lead, one `Apparel` row plus one `Electronics` row: `HTTP 422`, `data.errors` = `[{rowId …1a02, field groups, "You can't assign Electronics"}]`. The count is unchanged (3), and no `forged%` rows exist (`forged-curl.txt`). As admin@, `Account Admin` with `Apparel` gives 422 `Account Admin can't be in a group`. An unknown profile gives 404. `{"rows":[]}` gives 400.
- Production build (port 4791): a pending repeat gives 422 `pend.ing@acme.com already has a pending invitation`, and the vn.lead `Electronics` row gives 422. The body has no `stack`.

**Perf** (production build, `node .output/server/index.mjs`, fresh data dir, port 4791; server stopped and data dir deleted).

- **M5 passes.** Each post sends 100 valid rows with fresh emails as admin@, half of them with a group. 3 batches of 10 posts: p50 **16.4, 13.7, 14.2 ms** (range 11.0–52.9 ms), against a 200 ms limit. All 30 responses were `200 {"stored":100}`. The database then held 3,000 invitations (3,000 distinct emails) and 1,500 group rows, so the work happened. Load average 11 on 4 cores. The limiter is inferred, not profiled: the per-row INSERTs in one transaction. One unreported 2,000-row post took 64 ms (about 0.03 ms per row on top of a fixed cost).
- **M2 shows no measurable difference.** Six alternating batches of 5 runs (trunk, branch, branch, trunk, trunk, branch). Trunk `c5b797d` came from a temp worktree, since removed. Trunk median **213 ms** (137–6074), branch median **187 ms** (152–338), n=15 each, every chip `2000 rows 2000 changes 1 error`. Both are above the 150 ms limit because load average was 15.6–19.0 on 4 cores during the batches (four `sc-search` Python workers at about 20% CPU each, plus other agents); trunk is above it too. The branch does not touch the paste path. M1 (same runs): trunk 197 ms, branch 167 ms. One trunk M1 run took 6,300 ms (an outlier under that load).

**Deviations.**

- `Invitations` reuses `checkReadyRows` from `src/utils/readyRows.ts` (the server imports the `utils` alias). That gives one source for the rules and their wording. `readyRows.ts` is unchanged.
- The badge is singular for one row: `Stored 1 invitation — no email sent`.
- `InviteWorkspace` takes a `profileId` getter instead of a `lookupTaken` prop. Both the lookup and the send derive from it.
- The refusal `message` is `<n> problem(s) in the rows; nothing was stored`. `SendInvitationsRequestSchema` needs at least 1 row (an empty batch is a 400). The draft never posts an empty batch.
- Main approved these files outside 08's list, changing only the simulated-send wording: `.omp/skills/verify-sc-grid/SKILL.md` (the proof is now the `Stored N invitations` badge plus the `Invitation` rows), `AGENTS.md` (Key Files row) and `README.md` (the "Send invites" bullet).
- New recipe `features/invite-send-refused.md`, indexed in `features/README.md`. `invite-paste-send.md` covers the stored send, the database check, the reload and the repeat paste.
- No `useDataGrid.ts` change.

**Not proven.**

- ~~Sent rows stay in the grid~~ Resolved at review: the operator chose (a), so sent rows leave the draft and the grid's saved state (`GridSaveResponse.consumed`). A row edited mid-send stays as a change still to send, and a sent row deleted mid-send no longer leaves a phantom delete (commit `0c6dc4b`).
- `Duplicate of row N` counts rows in the posted batch, which is the grid order only when every unsent row is new. After a sent row is edited, the batch order is added rows, then modified rows.
- When an edit lands during a save, the grid's existing watcher clears the badge, so a send that stored rows shows no `Stored` badge if a row changed meanwhile.
- Concurrent sends rely on the single serialized SQLite connection for the transaction. Checked on a disposable production build (2026-12-01): 5 rounds of two simultaneous sends of the same email gave 5 × 200 and 5 × 422 (`<email> already has a pending invitation`), exactly one stored invitation per email, no server errors. Not an automated test.
