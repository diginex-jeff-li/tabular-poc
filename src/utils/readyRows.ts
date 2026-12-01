import { InviteRowSchema, parseInviteGroups } from 'contracts';
import { needsReview } from 'utils/draftRow';
import { fieldProblems } from 'utils/gridApi';
import { z } from 'zod';
import type { InviteVocabulary, TakenEmail } from 'contracts';
import type { FieldProblem, GridSaveError } from 'utils/gridApi';

export const INVITE_ROW_STATUSES = [
  'Ready',
  'Not ready',
  'Needs review',
  'Agent proposed',
] as const;
export type InviteRowStatus = (typeof INVITE_ROW_STATUSES)[number];

/**
 * What the server answered about an email: taken (as an account or a
 * pending invitation), free, or the lookup failed. An email with no entry
 * has no answer yet.
 */
export type EmailLookup = TakenEmail['reason'] | 'free' | 'failed';

/** The key an email is checked and looked up by: trimmed, lower case. */
export const emailKey = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

/**
 * Why an email blocks its row: taken, or its lookup failed. Null when it is
 * free or has no answer yet (that row is not ready, but has no error).
 */
function lookupProblem(email: string, lookup: EmailLookup | undefined) {
  switch (lookup) {
    case 'member': {
      return `${email} already has an account`;
    }
    case 'pending': {
      return `${email} already has a pending invitation`;
    }
    case 'failed': {
      return `Couldn't check whether ${email} already has an account`;
    }
    default: {
      return null;
    }
  }
}

export interface ReadyRowCheck {
  /**
   * Everything that blocks Send once every email has an answer; empty when
   * every row is ready.
   */
  errors: Array<GridSaveError>;
  /** A row id the check did not see has not passed it, so it is not ready. */
  statusOf: (rowId: string) => InviteRowStatus;
}

const AGENT_PROPOSED: FieldProblem = {
  field: 'status',
  message: 'Agent proposed: confirm or edit this row before sending',
};

const outOfScope = (names: ReadonlyArray<string>) =>
  `You can't assign ${names.join(', ')}`;

/**
 * PROTOTYPE — the "server" check for bulk invite (SC15-706).
 *
 * One check serves the Send button, the grid's status column and the agent
 * `validate` tool, so a human and an agent always see the same errors and
 * statuses. Each row gets the first status that applies:
 * - needs review: a whole line in one cell that cannot be split without
 *   guessing (reported once, instead of field errors)
 * - agent proposed: the agent resolved a needs-review row and no person has
 *   confirmed or edited it yet (`agentProposed`, owned by the invite draft module)
 * - not ready: the row fails `InviteRowSchema` (email format, names), names
 *   a role or a group not in the vocabulary, or one the inviter may not
 *   assign (`You can't assign <name>`), gives groups to a role not in
 *   `groupMemberRoles` (SC15-766: `<Role> can't be in a group`), repeats an
 *   email within the invite draft (case-insensitive), or uses an email the
 *   server has not cleared
 *   (`emailLookups`: taken as an account or a pending invitation, or the
 *   lookup failed; with no answer yet the row is not ready but has no error)
 * - ready
 *
 * Values are trimmed first, as a spreadsheet import would. Errors carry
 * `rowId` so the grid highlights the right row whatever its position after
 * sorting or filtering.
 */
export function checkReadyRows(
  rows: ReadonlyArray<Record<string, unknown>>,
  vocabulary: InviteVocabulary,
  emailLookups: Pick<ReadonlyMap<string, EmailLookup>, 'get'>,
  agentProposed: ReadonlySet<string>,
): ReadyRowCheck {
  const errors: Array<GridSaveError> = [];
  const statuses = new Map<string, InviteRowStatus>();
  const firstRowByEmail = new Map<string, number>();
  const { known, assignable } = vocabulary;
  const knownRoles: ReadonlySet<unknown> = new Set(known.roles);
  const groupMemberRoles: ReadonlySet<unknown> = new Set(
    vocabulary.groupMemberRoles,
  );
  const knownGroups: ReadonlySet<string> = new Set(known.groups);
  const assignableGroups: ReadonlySet<string> = new Set(assignable.groups);
  const RowSchema = InviteRowSchema.extend({
    role: z.enum(assignable.roles, {
      error: ({ input }) =>
        knownRoles.has(input) ? outOfScope([String(input)]) : undefined,
    }),
  });

  function groupProblems(role: unknown, groups: unknown): Array<FieldProblem> {
    const problems: Array<FieldProblem> = [];
    const names = parseInviteGroups(groups);
    const unknown = names.filter((g) => !knownGroups.has(g));
    if (unknown.length > 0) {
      problems.push({
        field: 'groups',
        message: `Unknown group(s): ${unknown.join(', ')}`,
      });
    }
    const unassignable = names.filter(
      (g) => knownGroups.has(g) && !assignableGroups.has(g),
    );
    if (unassignable.length > 0) {
      problems.push({ field: 'groups', message: outOfScope(unassignable) });
    }
    if (
      names.length > 0 &&
      knownRoles.has(role) &&
      !groupMemberRoles.has(role)
    ) {
      problems.push({
        field: 'groups',
        message: `${String(role)} can't be in a group`,
      });
    }
    return problems;
  }

  function sendProblems(
    raw: Record<string, unknown>,
    row: number,
  ): Array<FieldProblem> {
    const problems: Array<FieldProblem> = [];
    const trimmed = Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [
        k,
        typeof v === 'string' ? v.trim() : v,
      ]),
    );
    const candidate: Record<string, unknown> = {
      ...trimmed,
      groups:
        trimmed.groups === '' || trimmed.groups === undefined
          ? null
          : trimmed.groups,
    };
    const result = RowSchema.safeParse(candidate);
    if (!result.success) {
      problems.push(...fieldProblems(result.error));
    }
    const emailValid = !problems.some((p) => p.field === 'email');
    problems.push(...groupProblems(candidate.role, candidate.groups));

    const email = emailKey(candidate.email);
    if (!email) {
      return problems;
    }
    const taken = emailValid && lookupProblem(email, emailLookups.get(email));
    if (taken) {
      problems.push({ field: 'email', message: taken });
    }
    const first = firstRowByEmail.get(email);
    if (first === undefined) {
      firstRowByEmail.set(email, row);
    } else {
      problems.push({
        field: 'email',
        message: `Duplicate of row ${first + 1}`,
      });
    }
    return problems;
  }

  function checkRow(
    raw: Record<string, unknown>,
    rowId: string,
    row: number,
  ): { status: InviteRowStatus; problems: Array<FieldProblem> } {
    if (needsReview(raw, vocabulary)) {
      const field =
        Object.keys(raw).find(
          (k) => k !== 'id' && raw[k] !== null && raw[k] !== undefined,
        ) ?? 'email';
      return {
        status: 'Needs review',
        problems: [
          {
            field,
            message:
              'Needs review: this text could not be split into columns without guessing',
          },
        ],
      };
    }
    const problems = sendProblems(raw, row);
    if (agentProposed.has(rowId)) {
      return {
        status: 'Agent proposed',
        problems: [AGENT_PROPOSED, ...problems],
      };
    }
    // Until the server answers for its email a row is not ready, with no
    // error to show: the answer is on its way, and Send and the agent tools
    // wait for it.
    const answered = emailLookups.get(emailKey(raw.email)) !== undefined;
    return {
      status: problems.length > 0 || !answered ? 'Not ready' : 'Ready',
      problems,
    };
  }

  rows.forEach((raw, row) => {
    const rowId = String(raw.id ?? '');
    const { status, problems } = checkRow(raw, rowId, row);
    statuses.set(rowId, status);
    for (const problem of problems) {
      errors.push({ rowId, ...problem });
    }
  });

  return {
    errors,
    statusOf: (rowId) => statuses.get(rowId) ?? 'Not ready',
  };
}
