# 08 Send invites posts to the server, which re-checks and stores

Status: ready-for-agent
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

- [ ] Depends on: 06 and 07 merged.
- [ ] Files: only those listed for 08 in the spec's Delivery table.
- [ ] Change: the endpoint, the service and the page's send path.
- [ ] Result: sending stores invitations; a forged request outside scope is refused and stores nothing.
- [ ] Unit: `Invitations.test.ts` on `:memory:`: a valid batch stores n rows; one out-of-scope row stores none and returns that row's error; a second send of the same emails returns `already has a pending invitation`; an `ops@acme.com` batch with groups is refused.
- [ ] Live: as `vn.lead@acme.com`, paste two valid rows and send, then reload and paste the same two again. Separately, `curl -X POST -H 'x-profile-id: vn.lead@acme.com'` a row with group `Electronics`. Pass: the first send shows `Stored 2 invitations — no email sent`; the repeat shows both rows `Not ready` with the pending-invitation message; the curl returns 403 or 422 with the row error; `sqlite3 .data/sc-grid.sqlite 'select count(*) from Invitation'` reads 2.
- [ ] Perf: M5. Fails above 200 ms p50.
- [ ] Review: the operator tries a send and a refused send before merge.
- [ ] `pnpm validate` passes.
