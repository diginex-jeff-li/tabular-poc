# 04 The invite page loads its vocabulary and existing accounts from the server

Status: ready-for-agent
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

- [ ] Depends on: 02 and 03 merged.
- [ ] Files: only those listed for 04 in the spec's Delivery table.
- [ ] Change: the page reads roles, groups and existing accounts from the API; the constants are gone (`rg 'INVITE_ROLES|INVITE_GROUPS|EXISTING_EMAILS' src` is empty).
- [ ] Result: for `admin@acme.com` the page behaves as on trunk, plus the fifth role `User Admin` appears in the Role choices.
- [ ] Unit: `inviteDraft.test.ts` with a fake lookup: a `member` email turns "not ready" with `already has an account` and a `pending` one with `already has a pending invitation` once the answer arrives; an email already looked up is not asked again.
- [ ] Live: [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md) passes (its `jane.doe@acme.com already has an account` now comes from the server). Then, in `tab.run`, call `page.setRequestInterception(true)` and abort requests to `/api/me/invite-options`, and reload. Pass: recipe texts match; after the reload the load error is visible and no `[role=grid]` renders.
- [ ] Perf: M1 (one more request before the grid) and M2, whose timer now stops only when the lookup's answer for the existing-account row shows on the chip (`1 error`). Fresh emails per run keep the cache from answering. Fails above 250 ms and 150 ms medians.
- [ ] `pnpm validate` passes.
