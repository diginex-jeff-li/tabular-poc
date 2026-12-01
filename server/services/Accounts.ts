import { Context, Effect, Layer } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import type { TakenEmail } from 'contracts';
import type { SqlError } from 'effect/sql/SqlError';

interface AccountsShape {
  /** The emails that already have a profile, matched ignoring case. */
  readonly taken: (
    emails: ReadonlyArray<string>,
  ) => Effect.Effect<Array<TakenEmail>, SqlError>;
}

export class Accounts extends Context.Service<Accounts, AccountsShape>()(
  'Accounts',
) {
  static readonly layer = Layer.effect(
    Accounts,
    Effect.gen(function* () {
      const sql = yield* SqlClient;
      const taken = (emails: ReadonlyArray<string>) =>
        emails.length === 0
          ? Effect.succeed([])
          : sql<{ id: string }>`
              SELECT id FROM Profile
              WHERE lower(id) IN ${sql.in(emails.map((e) => e.toLowerCase()))}
              ORDER BY id`.pipe(
              Effect.map((rows) =>
                rows.map((row) => ({
                  email: row.id,
                  reason: 'member' as const,
                })),
              ),
            );
      return { taken };
    }),
  );
}
