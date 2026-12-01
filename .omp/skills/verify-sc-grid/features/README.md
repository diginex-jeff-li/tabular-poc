# sc-grid verification map

Recipes for each user-facing feature of sc-grid. Launch, doctor, evidence and cleanup are in [`../SKILL.md`](../SKILL.md). This map covers what to do once the tab is open.

## Baseline preconditions

- A run launched by `control.sh launch`, with doctor passing and the tab `verify-sc-grid-<RUN_ID>` open on its `URL`.
- `/invite-users` starts at `0 rows`. `/` starts at `10 rows` (the seeded compliance library).
- Accounts that already exist (seeded in the run's database, `server/migrations/0002_seed.ts`): `admin@acme.com`, `vn.lead@acme.com`, `ops@acme.com`, `jane.doe@acme.com`, `tom.lee@acme.com`. The page checks pasted emails against the server, so an existing-account error appears once the lookup answers.
- The page signs in as `admin@acme.com` (the "Signed in as" select; a fresh origin starts there). Roles: `Account Admin`, `Assessment Manager`, `Responder`, `User Admin`, `Viewer`. Groups: `Apparel`, `Bangladesh Suppliers`, `Electronics`, `Vietnam Suppliers`. Other profiles offer less; see the profile scope recipe.

## Driving conventions

- Start each recipe from the baseline unless its preconditions say otherwise. After a recipe that mutates the invite draft, use `Clear` → `Clear All` before the next one.
- Read state from `[role=status]` and the gridcells, never from the page's internals.
- Write each feature's artifacts to `$EVIDENCE/<feature-id>/`.

## Proof and skip reporting

- Record the feature ID and entry point with every artifact.
- A journey whose precondition is missing reports a failure with the unmet precondition. Do not substitute another entry point and report it as verified.

## Feature entry contract

Each file opens with an H1 and one paragraph on the user-visible behavior, then exactly four H2s in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with omp browser`, `Gotchas`. The driving section starts with `Preconditions:` and pairs each user action with an exact call and its observable result.

## Features

- [Invite: paste, fix and send](./invite-paste-send.md) covers pasting rows, the row checks, fixing and deleting rows, the send that stores pending invitations, and the draft surviving a reload.
- [Invite: a send the server refuses](./invite-send-refused.md) covers forged `POST /api/invitations` requests: a group outside scope, SC15-766 and a pending invitation each refuse the batch with a `422` and store nothing.
- [Invite: groups dropdown](./invite-groups.md) covers picking a row's groups with the mouse and the keyboard, a group the list doesn't offer, the Groups filter, and an Account Admin row that can't be in a group (SC15-766).
- [Invite: Excel template, export and import](./invite-excel.md) covers downloading the template, exporting the draft and importing a `.xlsx`.
- [Invite: column mapping](./invite-column-mapping.md) covers a pasted table held for mapping, applying and discarding the mapping.
- [Invite: agent tools](./invite-agent-tools.md) covers the WebMCP banner and the `window.scInvite` tool bridge.
- [Invite: signed in as (profile scope)](./invite-profile-scope.md) covers switching profile: the re-check that changes no row, the Role and Groups choices and `get_invite_form` per profile, the pick surviving a reload, and the Groups column gone as `ops@acme.com`.
- [Compliance library: edit and save](./compliance-edit-save.md) covers editing a seeded row, saving, and the in-memory store.
