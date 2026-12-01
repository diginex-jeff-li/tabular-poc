// @vitest-environment node
import { Effect } from 'effect';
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
});
