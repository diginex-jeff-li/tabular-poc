import { Context, Effect, Layer } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import type { TakenEmail } from 'contracts';
import type { SqlError } from 'effect/sql/SqlError';

interface AccountsShape {
  /**
   * The emails that already have a profile (`member`) or a pending
   * invitation (`pending`, in lower case), matched ignoring case.
   */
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
      const taken = (emails: ReadonlyArray<string>) => {
        if (emails.length === 0) {
          return Effect.succeed([]);
        }
        const keys = emails.map((e) => e.toLowerCase());
        return sql<TakenEmail>`
          SELECT id AS email, 'member' AS reason FROM Profile
          WHERE lower(id) IN ${sql.in(keys)}
          UNION
          SELECT lower(email), 'pending' FROM Invitation
          WHERE status = 'PENDING' AND lower(email) IN ${sql.in(keys)}
          ORDER BY email`.pipe(Effect.map((rows) => [...rows]));
      };
      return { taken };
    }),
  );
}
