// @vitest-environment node
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { describe, expect, it } from 'vite-plus/test';
import { Accounts } from './Accounts';
import { servicesLayer } from '../runtime';

const takenOf = (emails: ReadonlyArray<string>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const accounts = yield* Accounts;
      return yield* accounts.taken(emails);
    }).pipe(Effect.provide(servicesLayer(':memory:'))),
  );

describe('Accounts.taken', () => {
  it('matches existing accounts ignoring case, as members', async () => {
    expect(
      await takenOf(['JANE.DOE@acme.com', 'new@acme.com', 'Tom.Lee@ACME.com']),
    ).toEqual([
      { email: 'jane.doe@acme.com', reason: 'member' },
      { email: 'tom.lee@acme.com', reason: 'member' },
    ]);
  });

  it('answers an empty list with an empty list', async () => {
    expect(await takenOf([])).toEqual([]);
  });

  it('matches pending invitations ignoring case, and not other statuses', async () => {
    const taken = await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient;
        yield* sql`INSERT INTO Invitation ${sql.insert([
          {
            email: 'Ann@acme.com',
            firstName: 'Ann',
            lastName: 'Lee',
            roleId: 5,
            status: 'PENDING',
            invitedById: 'admin@acme.com',
          },
          {
            email: 'bo@acme.com',
            firstName: 'Bo',
            lastName: 'Lee',
            roleId: 5,
            status: 'ACCEPTED',
            invitedById: 'admin@acme.com',
          },
        ])}`;
        const accounts = yield* Accounts;
        return yield* accounts.taken([
          'ANN@acme.com',
          'bo@acme.com',
          'jane.doe@acme.com',
        ]);
      }).pipe(Effect.provide(servicesLayer(':memory:'))),
    );
    expect(taken).toEqual([
      { email: 'ann@acme.com', reason: 'pending' },
      { email: 'jane.doe@acme.com', reason: 'member' },
    ]);
  });
});
