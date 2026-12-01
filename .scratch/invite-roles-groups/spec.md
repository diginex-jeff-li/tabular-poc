# Invite roles and groups from a database, scoped by who is signed in

Status: ready-for-agent

## Goal

Make the bulk invite page (`/invite-users`) behave like the real product's user administration, as described in SC15-56, SC15-38 and SC15-766:

- Roles, groups, profiles and existing accounts live in a SQLite database behind a small API, not in hard-coded lists.
- A "Signed in as" switcher picks one of three seeded profiles. The roles and groups a person may assign depend on that profile's permissions.
- Groups get a dropdown. Its choices change with the signed-in profile and with the row's role.
- `Send invites` posts to the server, which re-checks every rule and stores the invitations. No email is sent.

The page keeps every way in that works today (typing, paste, Excel, column mapping, agent tools), and the draft-row rules in `docs/adr/0001-draft-rows-vs-ready-rows.md` still hold: a value outside scope makes its row "not ready", and nothing is cleared silently.

## Product rules (from sc-search)

| Source | Rule |
|---|---|
| Glossary "Grantable role", SC15-56 §3, SC15-1002 | The Role choices are the roles the inviter may grant (`GrantableRole`: profile → role) |
| SC15-56 §5, SC15-38 | Groups the inviter may assign: `ADMINISTER_USERS + ADMINISTER_GROUPS` all groups; `ADMINISTER_USERS + EDIT_GROUP` the groups they belong to; `ADMINISTER_USERS` only, ungrouped: no group choice (invitees stay ungrouped) |
| SC15-766 | A profile whose role has `ADMINISTER_GROUPS` cannot be a group member |
| SC15-882 | Group membership writes must be enforced on the server, or a restricted user can widen visibility |
| SC15-706 | Nothing is sent until the person confirms; existing members are skipped |

Real model names (`sc-backend/apps/api/src/...`): `Role`, `RolePermission`, `GrantableRole`, `Group`, `Profile`, `ProfileGroupMembership`, `Invitation`.

## Scope

In scope: the server (`server/`), the invite page and its modules (`src/pages/BulkInviteUsers.tsx`, `src/utils/{draftRow,readyRows,inviteDraft,inviteAgentTools,inviteWorkbook}.ts`, `src/contracts/user-invite/`), the `DataGrid` engine's editor and column types, the build and test configuration, the deployment at `sc-grid.dev.dgnx.org`, and the `verify-sc-grid` skill.

Out of scope:
- Grantable roles for invitees who can themselves invite (SC15-56 §4), packages, features and supplier visibility.
- SC15-706's row limits, daily cap, resend and delivery statuses.
- Real authentication. The switcher stands in for login.
- The compliance library page. It keeps its in-memory fake backend.

## Decisions

1. **Nitro hosts, Effect runs the server logic, Zod guards the boundary.** Nitro `3.0.261103-rc` runs as a Vite plugin (`nitro()` in `vite.config.ts`, `serverDir: './server'`). It serves the routes and the SPA, in dev and from one `.output/` build. Effect `4.1.7` holds the services, the database client, migrations and typed errors. Request and response bodies are parsed with Zod from `src/contracts`, the same schemas the grid uses. No Effect `HttpApi` (it would need a second schema language), no `db0`, no `experimental.database`. Prototyped twice in throwaway copies: the build, dev server, Node server and existing tests all work with the plugin added.
2. **SQLite through `@effect/sql-sqlite-node` `4.1.7`** (Node's built-in `node:sqlite`, no native module). File `.data/sc-grid.sqlite`, created on first start. Migrations run at startup through `Migrator.fromRecord`. The seed is part of the migrations, so a fresh data directory is usable. Effect 4.1 import paths are `effect/sql/*`, `effect/http`, `effect/http-api`. DeepWiki's `Effect-TS/effect` answers with v3 or pre-release `effect/unstable/*` paths, so trust the installed `.d.ts` files.
3. **One error map.** Every route runs its Effect through `runApi`, which maps each tagged error to a status through a `{ [K in ApiError['_tag']]: number }` record. Prototyped: a tag missing from the record and an unhandled typed error are both compile errors, even with this repo's `strictNullChecks: false`.
4. **The gates cover `server/`.** `tsconfig.json` includes `server/**/*.ts`. The vitest `include` in `vite.config.ts` adds `server/**/*.test.ts` (AGENTS.md: change `frontend/vitest.config.ts` too if it still exists). knip treats `server/routes/**` as entries. Service tests run on `SqliteClient.layer({ filename: ':memory:' })` with `// @vitest-environment node`. Prototyped: 24 files and 278 tests pass, including the server test. Because `strictNullChecks` is off, discriminating a `GridColumn` on `editor === 'choices'` does not narrow, so code narrows with `'choicesFor' in column`, as the existing `'options' in column` does.
5. **Identity is a header.** The switcher sends `x-profile-id` on every API call; a profile's id is its seeded email. The server derives roles and groups from that profile only, never from the request body. An unknown id is a 404 (`UnknownProfile`). The choice persists in localStorage (`sc.invite-users.profile`). Seeded profiles, one per SC15-56 tier:

   | Profile | Role | Permissions | Groups | May grant |
   |---|---|---|---|---|
   | `admin@acme.com` (default) | Account Admin | `ADMINISTER_USERS`, `ADMINISTER_GROUPS`, `INVITE_USER` | none (cannot be a member, SC15-766) | all five roles |
   | `vn.lead@acme.com` | Assessment Manager | `ADMINISTER_USERS`, `EDIT_GROUP`, `INVITE_USER` | Vietnam Suppliers, Apparel | Assessment Manager, Responder, Viewer |
   | `ops@acme.com` | User Admin | `ADMINISTER_USERS`, `INVITE_USER` | none | Responder, Viewer |

   Groups: Vietnam Suppliers, Bangladesh Suppliers, Apparel, Electronics. Existing accounts: the three profiles plus `jane.doe@acme.com` and `tom.lee@acme.com`.
6. **Known names and assignable choices are two lists.** Today `INVITE_ROLES` and `INVITE_GROUPS` feed the line parser (`draftRow.ts`), the Excel template (`inviteWorkbook.ts`), the agent tools (`inviteAgentTools.ts`), the ready-row check (`readyRows.ts`) and the Role column's choices. They become one value passed in:

   ```ts
   type InviteVocabulary = {
     known: { roles: ReadonlyArray<string>; groups: ReadonlyArray<string> };      // every role and group in the database
     assignable: { roles: ReadonlyArray<string>; groups: ReadonlyArray<string> }; // what this profile may grant
     groupMemberRoles: ReadonlyArray<string>; // roles that may hold groups (no ADMINISTER_GROUPS)
     groupsColumn: boolean;                   // false for an ungrouped ADMINISTER_USERS-only profile
   };
   ```

   The parser and header matching use `known`, so switching profile never changes how a pasted line splits. The grid's choices, the Excel template's lists, `get_invite_form` and the ready-row check use `assignable`. `InviteRowSchema` checks structure only (`role: z.string().min(1)`). The constants and `EXISTING_EMAILS` are deleted once the page loads the vocabulary from the server.
7. **Groups get a multi-select editor.** `GridColumn` gains `{ editor: 'choices'; choicesFor: (row) => ReadonlyArray<string> }`. The editor is Nuxt UI `USelectMenu` with `multiple`. The menu stays open between picks, and closing it commits the picks joined with `"; "`. An empty list opens no editor. Prototyped in a throwaway copy: two picks committed as `Apparel; Electronics`, and a row with an empty list opened no editor. The cell reads the list inside `GridCell`'s own `computed`, so it re-renders when the profile or the row's role changes. **For review:** Escape commits here, but cancels in the single-choice editor.
8. **SC15-766 is a ready-row rule, not only a disabled cell.** A row whose role is not in `groupMemberRoles` gets no groups editor, and if it has groups it is "not ready" with `<Role> can't be in a group`. Prototyped: changing a row's role to Account Admin leaves its groups in place and the row still reads `Ready`, so the editor alone is not enough.
9. **Switching profile re-checks the draft and never clears it.** A role or group outside the new scope makes its row "not ready" with `You can't assign <name>`. When `groupsColumn` is false, the Groups column hides and any row with groups is "not ready".
10. **Existing accounts come from the server.** The draft asks `POST /api/profiles/lookup { emails }` for the emails it has not checked yet. The answer is `Array<{ email: string; reason: 'member' | 'pending' }>`, one entry per email that is taken, and the draft caches the reason per email, so the ready-row check stays synchronous and can say which kind of taken it is: `<email> already has an account` or `<email> already has a pending invitation`. Until ticket 08 stores invitations, every entry is `member`. The server checks again at send.
11. **Send is all or nothing.** `POST /api/invitations { rows }` re-checks every row against the profile's scope, SC15-766 and existing accounts. On any failure it returns per-row errors (`rowId`, `field`, `message`) and stores nothing. On success it stores one `Invitation` row each (`status: 'PENDING'`, `invitedById`) and returns the count. The badge reads `Stored N invitations — no email sent`.
12. **Deployment moves to a Node container.** `/opt/sc-grid` runs `node:26-alpine` with `node .output/server/index.mjs`, `.data/` on a volume, and the same Traefik labels with the new port. Redeploying needs `sudo docker compose up -d`, so the operator runs it.

## Delivery

Ten PRs. Each lands on its own and ends in checks that pass or fail. Tickets are in `issues/`.

```mermaid
graph LR
  01[01 server scaffold] --> 03[03 scope API]
  02[02 vocabulary seam] --> 03
  02 --> 04[04 page loads vocabulary]
  03 --> 04
  02 --> 05[05 groups multi-select]
  04 --> 06[06 signed-in-as switcher]
  05 --> 06
  04 --> 07[07 SC15-766 row rule]
  05 --> 07
  06 --> 08[08 send to server]
  07 --> 08
  08 --> 09[09 deploy Node container]
  10[10 Vitest Browser Mode]
```

| PR | Branches from | Files it may touch | Review-gated |
|---|---|---|---|
| 01 | trunk | `vite.config.ts`, `tsconfig.json`, `knip.json`, `package.json`, `pnpm-lock.yaml`, `.gitignore`, `server/**`, `AGENTS.md`, `.omp/skills/verify-sc-grid/{SKILL.md,scripts/control.sh}` | no |
| 02 | trunk | `src/contracts/user-invite/**`, `src/utils/{draftRow,readyRows,inviteDraft,inviteAgentTools,inviteWorkbook}.ts` and their tests, new `src/utils/inviteColumns.tsx`, `src/pages/BulkInviteUsers.tsx` | no |
| 03 | 01 + 02 | `server/**`, new `src/contracts/user-invite/api.ts` (request and response schemas, built on 02's `InviteVocabulary`) | no |
| 04 | 02 + 03 | `src/pages/BulkInviteUsers.tsx`, new `src/utils/inviteApi.ts`, `src/utils/inviteDraft.ts`, `src/contracts/user-invite/**`, tests, `CONTEXT.md` | no |
| 05 | 02 | `src/utils/gridApi.ts`, `src/components/DataGrid/{GridCell,HeaderCell}.tsx`, `src/utils/inviteColumns.tsx`, tests | yes |
| 06 | 04 + 05 | `src/pages/BulkInviteUsers.tsx`, new `src/components/ProfileSwitcher/`, `src/utils/{inviteApi,inviteDraft,readyRows,inviteAgentTools}.ts`, `src/utils/inviteColumns.tsx`, tests, `.omp/skills/verify-sc-grid/features/**` | yes |
| 07 | 04 + 05 | `src/utils/readyRows.ts`, `src/utils/inviteColumns.tsx`, tests, `.omp/skills/verify-sc-grid/features/**` | yes |
| 08 | 06 + 07 | `server/**`, `src/utils/{inviteApi,inviteDraft}.ts`, `src/pages/BulkInviteUsers.tsx`, tests, `.omp/skills/verify-sc-grid/features/**`, `CONTEXT.md` | yes |
| 09 | 08 | `/opt/sc-grid/**` on the VM, `.omp/skills/verify-sc-grid/SKILL.md`, `AGENTS.md` | operator runs the restart |
| 10 | trunk | `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `knip.json`, `AGENTS.md`, six component/composable test files (not `src/pages/BulkInviteUsers.test.ts`) | no |

01 and 02 are independent and can run at once. So can 03 and 05, and 04 and 10 (10 leaves the page test to 04 and moves it to the browser afterwards). 06 and 07 both edit the ready-row check, so whichever lands second rebases.

## Verification

Every PR checks three boxes: **unit** (the named tests), **live** (a `verify-sc-grid` recipe with a concrete scenario and pass predicate; `.omp/skills/verify-sc-grid/`), and **perf** (a metric measured with the probe in [`perf-probe.md`](perf-probe.md) against the trunk baseline below). After the last edit of each PR, run `pnpm validate`.

Trunk baselines, commit `30aec10`, production build served by `vp preview`, omp headless Chromium, load average 0.12 on 4 cores, 5 runs each, measured with [`perf-probe.md`](perf-probe.md) as written:

| Metric | What it times | Median | Range | Fails above |
|---|---|---|---|---|
| M1 time to usable | Navigation to the `0 rows` status chip on `/invite-users` | 109 ms | 86–171 ms | 250 ms |
| M2 paste 2,000 rows | Ctrl+V of 2,000 rows with fresh emails, the last an existing account, until the chip reads `2000 rows` and `1 error` (from ticket 04, the server lookup's answer has reached the grid) | 101 ms | 90–111 ms | 150 ms |
| M3 profile switch | Switching profile with 2,000 rows until every status is re-checked | new | — | 150 ms |
| M4 options API | `GET /api/me/invite-options`, 50 sequential requests, p50 | new | — | 20 ms |
| M5 send API | `POST /api/invitations` with 100 valid rows, p50 of 10 | new | — | 200 ms |

The limiter behind M1 and M2 has not been profiled. M1 includes the polling interval of `waitForText`, so differences under about 30 ms are noise. Before a PR claims a perf change, apply the **benchmark-checklist** skill. Every run counted here was checked for doing the work: the chip read `2000 rows 2000 changes 1 error`.

## Unproven

- Nitro is a release candidate. It is pinned exactly, and its unknown-path behavior (`/api/*` falling through to `index.html`) is covered by ticket 01's catch-all.
- Effect services inside the Nitro production bundle ran once in a prototype (752 KB server bundle), on the host's glibc Node. Ticket 09's preflight is the first run in `node:26-alpine`, on loopback with a throwaway volume, before the live container changes.
- The multi-select editor's keyboard path (arrow keys, Enter, typing to filter) was not driven in the prototype, only mouse picks and Escape.
- M3–M5 have no trunk baseline because the behavior is new. Their fail numbers are absolute.
