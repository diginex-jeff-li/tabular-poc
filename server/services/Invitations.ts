import { parseInviteGroups } from 'contracts';
import { Array as Arr, Context, Effect, Layer } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { checkReadyRows, emailKey } from 'utils/readyRows';
import { Accounts } from './Accounts';
import { Scope } from './Scope';
import { InvitationsRefused } from '../errors';
import type { UnknownProfile } from '../errors';
import type { InviteDraftRow } from 'contracts';
import type { SqlError } from 'effect/sql/SqlError';

const NO_AGENT_PROPOSED: ReadonlySet<string> = new Set();

interface InvitationsShape {
  /**
   * Checks every row again as `profileId` would (the grid's ready-row check,
   * with this profile's scope and the accounts and pending invitations in
   * the database), then stores one pending invitation per row. Any failing
   * row refuses the whole batch with every row's error, and nothing is
   * stored. No email is sent.
   */
  readonly send: (
    profileId: string,
    rows: ReadonlyArray<InviteDraftRow>,
  ) => Effect.Effect<
    { stored: number },
    InvitationsRefused | SqlError | UnknownProfile
  >;
}

export class Invitations extends Context.Service<
  Invitations,
  InvitationsShape
>()('Invitations') {
  static readonly layer = Layer.effect(
    Invitations,
    Effect.gen(function* () {
      const sql = yield* SqlClient;
      const scope = yield* Scope;
      const accounts = yield* Accounts;

      /** Inserts rows that passed the check: names are trimmed, as checked. */
      const store = Effect.fn('Invitations.store')(function* (
        profileId: string,
        rows: ReadonlyArray<InviteDraftRow>,
      ) {
        const roleIds = new Map(
          (yield* sql<{ id: number; name: string }>`
            SELECT id, name FROM Role`).map((r) => [r.name, r.id]),
        );
        const groupIds = new Map(
          (yield* sql<{ id: number; name: string }>`
            SELECT id, name FROM "Group"`).map((g) => [g.name, g.id]),
        );
        for (const row of rows) {
          const [{ id }] = yield* sql<{ id: number }>`
            INSERT INTO Invitation ${sql.insert({
              email: row.email.trim(),
              firstName: row.firstName.trim(),
              lastName: row.lastName.trim(),
              roleId: roleIds.get(row.role.trim()),
              status: 'PENDING',
              invitedById: profileId,
            })} RETURNING id`;
          // A cell may name a group twice; membership is a set.
          const memberships = [...new Set(parseInviteGroups(row.groups))].map(
            (group) => ({ invitationId: id, groupId: groupIds.get(group) }),
          );
          if (Arr.isArrayNonEmpty(memberships)) {
            yield* sql`INSERT INTO InvitationGroup ${sql.insert(memberships)}`;
          }
        }
      });

      const send = Effect.fn('Invitations.send')(function* (
        profileId: string,
        rows: ReadonlyArray<InviteDraftRow>,
      ) {
        // Check and store in one transaction: the connection is serialized,
        // so a concurrent send cannot store the same email in between.
        return yield* sql.withTransaction(
          Effect.gen(function* () {
            const vocabulary = yield* scope.vocabularyFor(profileId);
            const emails = [
              ...new Set(rows.map((row) => emailKey(row.email))),
            ].filter(Boolean);
            const taken = new Map(
              (yield* accounts.taken(emails)).map(({ email, reason }) => [
                emailKey(email),
                reason,
              ]),
            );
            const { errors } = checkReadyRows(
              rows,
              vocabulary,
              { get: (email) => taken.get(email) ?? 'free' },
              NO_AGENT_PROPOSED,
            );
            if (errors.length > 0) {
              return yield* new InvitationsRefused({
                message: `${errors.length} problem(s) in the rows; nothing was stored`,
                errors,
              });
            }
            yield* store(profileId, rows);
            return { stored: rows.length };
          }),
        );
      });

      return { send };
    }),
  );
}
