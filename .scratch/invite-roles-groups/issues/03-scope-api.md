# 03 Scope API: invite options and existing-account lookup

Status: ready-for-agent
Type: task
Spec: `../spec.md` (decisions 5, 6, 10)
Blocked by: 01, 02
Branches from: 01 + 02

## Why

The page needs the signed-in profile's vocabulary and a way to ask which emails already have accounts. Both rules live on the server, in one `Scope` service, so the send check in ticket 08 reuses them.

## Change

- `server/services/Scope.ts` (`Context.Service`, layer over `SqlClient`): `vocabularyFor(profileId)` returning `InviteVocabulary`, with the SC15-56 tiers: `ADMINISTER_GROUPS` → all groups; `EDIT_GROUP` → own groups; neither → no groups and `groupsColumn: false`. `assignable.roles` from `GrantableRole`. `groupMemberRoles` = roles without `ADMINISTER_GROUPS`. Fails with `UnknownProfile`.
- `server/services/Accounts.ts`: `taken(emails)` returning `Array<{ email, reason: 'member' | 'pending' }>` for the emails that have a `Profile` (`member`), compared case-insensitively. Ticket 08 adds `pending` for emails with a `PENDING` invitation; the contract carries the reason from the start so 04 never has to change shape.
- `GET /api/me/invite-options` (header `x-profile-id`) and `POST /api/profiles/lookup { emails: string[] }` (at most 2,000 emails) answering with `Accounts.taken`, bodies parsed and answered with Zod schemas in `src/contracts/user-invite/api.ts`.
- `GET /api/dev/profiles`: the seeded profiles as `{ id, label }` for ticket 06's switcher. Prototype-only scaffolding standing in for login; the real product has no such route.
- `server/http.ts`: a 500 (`SqlError`, `MigrationError`) answers a generic `Internal error` and logs the cause on the server. Ticket 01's `runApi` passes the error's own message to the client, which would expose database text once routes take user input. 4xx errors keep their messages.
- `server/runtime.ts` and `server/http.ts`: add the `Scope` and `Accounts` layers to the one `ManagedRuntime` (over `databaseLayer`), and type `runApi`'s environment from the runtime (`ManagedRuntime.ManagedRuntime.Context<typeof runtime>`, or the equivalent in the installed `.d.ts`) instead of the fixed `SqlClient` it takes today. Routes then `yield*` services and never provide layers themselves. Tests build the same services over `databaseLayer(':memory:')`.

## Done when

- [ ] Depends on: 01 and 02 merged (02 defines `InviteVocabulary`, which `invite-options` returns).
- [ ] Files: `server/**` and a new `src/contracts/user-invite/api.ts` for the request and response schemas.
- [ ] Change: three endpoints over two services.
- [ ] Result: `curl -H 'x-profile-id: vn.lead@acme.com' $URL/api/me/invite-options` returns groups `["Apparel","Vietnam Suppliers"]` and roles `["Assessment Manager","Responder","Viewer"]`; `ops@acme.com` returns no groups and `groupsColumn: false`; `nobody@acme.com` returns 404; `/api/dev/profiles` lists the three seeded profiles.
- [ ] Unit: `Scope.test.ts` on `:memory:` covers each tier, the SC15-766 `groupMemberRoles`, and `UnknownProfile`. `Accounts.test.ts` covers case-insensitive matching, the `member` reason and an empty list.
- [ ] Live: with a launched run, the three `curl` calls above, plus `POST /api/profiles/lookup` with `["JANE.DOE@acme.com","new@acme.com"]` returning `[{"email":"jane.doe@acme.com","reason":"member"}]`. Pass: each response body matches exactly.
- [ ] Perf: M4. Fails above 20 ms p50.
- [ ] `pnpm validate` passes.
