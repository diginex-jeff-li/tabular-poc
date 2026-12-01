# 02 Vocabulary seam: one value for known names and assignable choices

Status: resolved
Type: task
Spec: `../spec.md` (decision 6)
Blocked by: none
Branches from: trunk

## Why

`INVITE_ROLES` and `INVITE_GROUPS` are read directly by five modules and baked into `InviteRowSchema` as a `z.enum`. Before the server can supply them, every reader has to take them as an argument. Doing that first, with no behavior change, keeps ticket 04 to "where the value comes from".

## Change

- Define `InviteVocabulary` (spec decision 6) next to the invite contract.
- `InviteRowSchema.role` becomes `z.string().min(1)`. Role and group membership checks move to `checkReadyRows`, which takes the vocabulary.
- `draftRow.ts` (line parser, `normalizeInviteRow`), `inviteWorkbook.ts` (template notes and the Roles list), `inviteAgentTools.ts` (`get_invite_form`, field descriptions) and `inviteDraft.ts` take the vocabulary as an argument. The parser uses `known`; the template, agent tools and ready-row check use `assignable`.
- Move the invite page's column list into `src/utils/inviteColumns.tsx` (`inviteColumns(draft, vocabulary)`), with the Role column's choices from `vocabulary.assignable.roles`.
- One value built from the current constants (`known` = `assignable` = today's lists, `groupMemberRoles` = all roles, `groupsColumn: true`) is the only reader of the constants.

## Done when

- [x] Depends on: nothing.
- [x] Files: only those listed for 02 in the spec's Delivery table.
- [x] Change: every vocabulary reader takes it as an argument; no behavior change.
- [x] Result: the page, the Excel template and every agent tool behave exactly as on trunk.
- [x] Unit: existing tests pass with only call-site changes (new argument). New: `draftRow.test.ts` case where `known` has a role that `assignable` lacks, and the line still splits on it; `readyRows.test.ts` case where that row is "not ready" with `You can't assign <role>`.
- [x] Live: recipes [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md), [invite-excel](../../../.omp/skills/verify-sc-grid/features/invite-excel.md) and [invite-agent-tools](../../../.omp/skills/verify-sc-grid/features/invite-agent-tools.md) pass unchanged. Pass: every expected text in the three recipes matches.
- [x] Perf: M2 (the per-row check now reads its lists from an argument). Fails above 150 ms median.
- [x] `pnpm validate` passes.

## Result

Shape: `InviteVocabulary` is `z.infer` of a Zod schema in `src/contracts/user-invite/schemas/index.ts` (schema not exported yet; ticket 03 exports it for `api.ts`). `INVITE_VOCABULARY` there is the only reader of `INVITE_ROLES`/`INVITE_GROUPS`, which are no longer exported. Every reader takes the whole vocabulary and picks its part. `normalizeInviteRow(row, vocabulary)` and `needsReview(row, vocabulary)` read `known`, with the parser built once per `known` object (WeakMap). `checkReadyRows(rows, vocabulary, existingEmails, agentProposed)`, `buildInviteWorkbook(vocabulary, rows?)`, `createInviteTools(draft, vocabulary)` and `inviteColumns(draft, vocabulary)` read `assignable`. `createInviteDraft` takes `vocabulary` in its options.

Role check: `checkReadyRows` parses with `InviteRowSchema.extend({ role: z.enum(assignable.roles, { error }) })`. The error map returns `You can't assign <role>` for a known role and falls back to zod's default otherwise, so an unknown or blank role keeps trunk's exact message. Groups: an unknown name keeps `Unknown group(s): …`. A known name outside `assignable` gives `You can't assign <names>`. The Role column comes from `zodToColumnDefs` on the same extended schema, so it stays a `choice` column with trunk's options and `Must be one of: …` rule.

Evidence (in `reports/verify-sc-grid/20261201-131839-3946440/`, gitignored):

- `pnpm validate`: lint, typecheck, 23 files / 278 tests (the 2 new ones included), knip. All green.
- `rg 'INVITE_ROLES|INVITE_GROUPS' src`: only `src/contracts/user-invite/schemas/index.ts`, the two private constants and the `INVITE_VOCABULARY` value.
- Live, dev server via `control.sh launch`, tab `verify-sc-grid-20261201-131839-3946440`:
  - invite-paste-send: `3 rows 3 changes 2 errors`. Statuses `Ready, Not ready, Not ready`. Drawer lists `Row 2: email Invalid email address` and `Row 3: email jane.doe@acme.com already has an account`. Send blocked with no badge. After the fix, `1 error`. After the delete, `2 rows 2 changes`, both `Ready`. Then `2 rows Simulated — no invitations sent (2 valid)`. After a reload, `2 rows 2 changes`, `ana.silva@acme.com`, `bo.lee@acme.com`, Send enabled.
  - invite-excel: template `invite-users-template.xlsx` (9358 bytes). Export `invite-users.xlsx` (9531 bytes). Clear, then `0 rows`. Import gives `3 rows 3 changes`, the same emails, and `Added 3 rows from invite-users.xlsx; 0 errors to fix.`
  - invite-agent-tools: banner `WebMCP: 8 agent tools registered on this page`. The eight tool names are in order. `add_rows` returns one id and `totalErrors: 0`. The grid shows `1 rows 1 change`, and the row reads `Ready`, `carl.ng@acme.com`, `Carl`, `Ng`, `Viewer`. `read_rows` returns `status: "Ready"`.
- Parity, production builds of trunk `e6c3e72` and this branch on port 4792: every tool's name, description, input and output JSON Schema; the `get_invite_form` output; the errors for a row with role `Owner` and groups `Mars; apparel` and for a row with no role; the invalid cells' messages; and the Role editor's options (`Account Admin, Assessment Manager, Responder, Viewer`). The JSON was identical on both builds (`perf-m2/parity-*.json`).
- Perf M2 (`perf-probe.md` as written, port 4792, tab `perf-probe-02`, `vp preview`). Three alternating batches of 5 runs per side: trunk, branch, trunk, branch, trunk, branch. Every run's chip read `2000 rows 2000 changes 1 error`.
  - Trunk: median 103 ms, range 83–125, n=15.
  - Branch: median 105 ms, range 80–150, n=15.
  - Verdict: no measurable difference, well under the 150 ms bar.
  - Branch batch 1 (median 132) ran while the load average was about 3 on 4 cores. M1 was high in the same batch too (146–198 ms). Batches 2 and 3, at a load below 2, gave medians of 103 and 102.
  - Limiter, from one CDP CPU profile of a branch paste (not counted): about 46% of samples are Chromium-native `(program)` time, plus layout (`offsetHeight`). No vocabulary or check function stands out in the profile.

Deviations:

- `src/pages/BulkInviteUsers.test.ts` (the page's test) gained the new argument at its two `buildInviteWorkbook` calls and one import. The Delivery row lists the page but not its test.
- `inviteWorkbook.test.ts` built its expected header notes from `INVITE_ROLES`/`INVITE_GROUPS`. Those constants are private now, so the expectations are the literal trunk strings. The asserted values are unchanged.
