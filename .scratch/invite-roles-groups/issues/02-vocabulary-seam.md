# 02 Vocabulary seam: one value for known names and assignable choices

Status: ready-for-agent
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

- [ ] Depends on: nothing.
- [ ] Files: only those listed for 02 in the spec's Delivery table.
- [ ] Change: every vocabulary reader takes it as an argument; no behavior change.
- [ ] Result: the page, the Excel template and every agent tool behave exactly as on trunk.
- [ ] Unit: existing tests pass with only call-site changes (new argument). New: `draftRow.test.ts` case where `known` has a role that `assignable` lacks, and the line still splits on it; `readyRows.test.ts` case where that row is "not ready" with `You can't assign <role>`.
- [ ] Live: recipes [invite-paste-send](../../../.omp/skills/verify-sc-grid/features/invite-paste-send.md), [invite-excel](../../../.omp/skills/verify-sc-grid/features/invite-excel.md) and [invite-agent-tools](../../../.omp/skills/verify-sc-grid/features/invite-agent-tools.md) pass unchanged. Pass: every expected text in the three recipes matches.
- [ ] Perf: M2 (the per-row check now reads its lists from an argument). Fails above 150 ms median.
- [ ] `pnpm validate` passes.
