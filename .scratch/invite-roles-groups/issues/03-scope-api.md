# 03 Scope API: invite options and existing-account lookup

Status: resolved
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

- [x] Depends on: 01 and 02 merged (02 defines `InviteVocabulary`, which `invite-options` returns).
- [x] Files: `server/**` and a new `src/contracts/user-invite/api.ts` for the request and response schemas.
- [x] Change: three endpoints over two services.
- [x] Result: `curl -H 'x-profile-id: vn.lead@acme.com' $URL/api/me/invite-options` returns groups `["Apparel","Vietnam Suppliers"]` and roles `["Assessment Manager","Responder","Viewer"]`; `ops@acme.com` returns no groups and `groupsColumn: false`; `nobody@acme.com` returns 404; `/api/dev/profiles` lists the three seeded profiles.
- [x] Unit: `Scope.test.ts` on `:memory:` covers each tier, the SC15-766 `groupMemberRoles`, and `UnknownProfile`. `Accounts.test.ts` covers case-insensitive matching, the `member` reason and an empty list.
- [x] Live: with a launched run, the three `curl` calls above, plus `POST /api/profiles/lookup` with `["JANE.DOE@acme.com","new@acme.com"]` returning `[{"email":"jane.doe@acme.com","reason":"member"}]`. Pass: each response body matches exactly.
- [x] Perf: M4. Fails above 20 ms p50.
- [x] `pnpm validate` passes.

## Result

Files: `server/services/Scope.ts`, `server/services/Accounts.ts` (+ `.test.ts` each), `server/routes/api/me/invite-options.get.ts`, `server/routes/api/profiles/lookup.post.ts`, `server/routes/api/dev/profiles.get.ts`, `server/errors.ts` (`UnknownProfile` 404, `InvalidRequest` 400), `server/http.ts` (status map, generic 500 + `Effect.logError` of the cause, `readBody`/`profileIdOf`, `runApi` env = `ManagedRuntime.ManagedRuntime.Services<typeof runtime>`), `server/runtime.ts` (`servicesLayer(filename)` = Scope + Accounts over `databaseLayer`; the runtime and the tests both use it), `server/http.test.ts`, new `src/contracts/user-invite/api.ts` (re-exported by the user-invite barrel), and `InviteVocabularySchema` exported from `schemas/index.ts`.

- Names are sorted by name. `/api/dev/profiles` labels read `First Last (Role)`. A missing `x-profile-id` answers 400. A non-JSON body, a wrong shape and more than 2,000 emails each answer 400 with the Zod message (checked with curl on the build).
- Live (`verify-sc-grid` run `20261201-135745-4037026`, dev server; evidence `reports/verify-sc-grid/<RUN_ID>/03-scope-api/curls.txt`, run stopped):
  - vn.lead: `assignable` `{"roles":["Assessment Manager","Responder","Viewer"],"groups":["Apparel","Vietnam Suppliers"]}`, `groupsColumn:true`
  - ops: `assignable` `{"roles":["Responder","Viewer"],"groups":[]}`, `groupsColumn:false`
  - nobody@: 404 `No profile nobody@acme.com`
  - dev/profiles: admin@, ops@, vn.lead@ only
  - lookup `["JANE.DOE@acme.com","new@acme.com"]` → `[{"email":"jane.doe@acme.com","reason":"member"}]`
  - The production build (port 4791) gave the same bodies.
- Forced SqlError on the production build: dropping `GrantableRole` in the data dir's database made `invite-options` answer 500 `{"message":"Internal error"}` with no table text in the body. The server log has `ERROR … Internal error effect/sql/SqlError … no such table: GrantableRole`. A unit test in `http.test.ts` covers the same case.
- Unit: `Scope.test.ts` (each tier, SC15-766 `groupMemberRoles`, `UnknownProfile`, inviters) and `Accounts.test.ts` (case-insensitive, `member`, empty list) pass on `:memory:`.
- Perf M4 (production build, fresh data dir, probe command): 3 runs of 50 gave p50 0.8, 0.7 and 0.7 ms (per-request range 0.5–1.6 ms). Budget is 20 ms. All 50 correctness responses were 200 with an identical body, the admin vocabulary (all five roles and all four groups assignable). Trunk has no such route, so there is no A/B.
- `pnpm validate`: exit 0 (lint, typecheck, 27 files / 292 tests, knip). `jscpd`: 0 clones.
