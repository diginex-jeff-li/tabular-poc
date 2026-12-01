# Invite: a send the server refuses

`POST /api/invitations` checks every row again as the profile in `x-profile-id`, with the same rules and wording as the grid's row checks: email format and names, a role and groups that profile may assign, SC15-766 (a role with `ADMINISTER_GROUPS` can't be in a group), a duplicate email in the batch, an existing account or a pending invitation. One failing row refuses the whole batch with `422` and every row's error, and nothing is stored. The page never posts a row it has not checked, so a refusal is what a forged request (or a stale browser) gets.

## Sub-features

- `refuse-scope` a group outside the profile's scope (vn.lead with `Electronics`) refuses the batch with `You can't assign Electronics` on that row.
- `refuse-766` an `Account Admin` row with groups refuses with `Account Admin can't be in a group`.
- `nothing-stored` a refused batch stores none of its rows, the valid ones included.
- `refuse-pending` a second send of a stored email refuses with `<email> already has a pending invitation`.

## How to get to it (user POV)

- Not through the page: its Send runs the same check first and does not post a failing row. Use `curl` against the run's `URL`, as a crafted request would.

## Driving it with omp browser

Preconditions:

- A run launched by `control.sh launch` (its `URL` and `RUN_ID`). No tab is needed. `DB=/tmp/verify-sc-grid/<RUN_ID>/data/sc-grid.sqlite`.
- Row ids must be UUIDs (the template's `id`), or the row is refused on `id`.

- **Count first.** `sqlite3 $DB 'select count(*) from Invitation'`. Note the number (`0` on a fresh run).
- **Forged scope.** Post one valid row and one with group `Electronics` as vn.lead:

  ```bash
  curl -s -w '\nHTTP %{http_code}\n' -X POST "$URL/api/invitations" \
    -H 'content-type: application/json' -H 'x-profile-id: vn.lead@acme.com' \
    --data '{"rows":[{"id":"0b6f3f0e-5c1a-4a57-9d55-2f1f0c2b1a01","email":"forged.one@acme.com","firstName":"Fo","lastName":"Rged","role":"Viewer","groups":"Apparel"},{"id":"0b6f3f0e-5c1a-4a57-9d55-2f1f0c2b1a02","email":"forged.two@acme.com","firstName":"Fo","lastName":"Rged","role":"Viewer","groups":"Electronics"}]}'
  ```

  `HTTP 422`, `message` `1 problem(s) in the rows; nothing was stored`, and `data.errors` is exactly `[{"rowId":"0b6f3f0e-5c1a-4a57-9d55-2f1f0c2b1a02","field":"groups","message":"You can't assign Electronics"}]`.
- **Nothing stored.** The count is unchanged, and `sqlite3 $DB "select count(*) from Invitation where email like 'forged%'"` reads `0`.
- **SC15-766.** As `admin@acme.com`, post one row with `"role":"Account Admin","groups":"Apparel"`. `HTTP 422` with `Account Admin can't be in a group` on `groups`.
- **Pending.** Post a valid row (`"role":"Viewer","groups":null`, a fresh email) as `admin@acme.com`: `HTTP 200` `{"stored":1}`. Post it again with a new id: `HTTP 422` with `<email> already has a pending invitation` on `email`. The count rose by one.
- **Proof.** Save each response to `$EVIDENCE/invite-send-refused/<step>.txt` and the counts to `counts.txt`.

## Gotchas

- Error bodies also carry `"error": true`; `pnpm dev` (the launched run) adds a `stack` as well, the production build does not.
- An unknown `x-profile-id` is `404`, a missing one or a body the contract rejects (no rows, more than 2,000, an extra field) is `400`, before any row is checked.
- A refused send's `rowId`s are the ids you posted, and `Duplicate of row N` counts rows in the posted batch.
