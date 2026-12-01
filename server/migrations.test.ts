// @vitest-environment node
import { SqliteMigrator } from '@effect/sql-sqlite-node';
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { describe, expect, it } from 'vite-plus/test';
import { migrations } from './migrations';
import { databaseLayer } from './runtime';

const onFreshDatabase = <A>(effect: Effect.Effect<A, unknown, SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(databaseLayer(':memory:'))));

const names = (rows: ReadonlyArray<{ name: string }>) =>
  rows.map((row) => row.name);

describe('migrations', () => {
  it('seeds roles, groups, inviting profiles and memberships', async () => {
    const seed = await onFreshDatabase(
      Effect.gen(function* () {
        const sql = yield* SqlClient;
        return {
          roles: yield* sql<{ name: string }>`SELECT name FROM Role`,
          groups: yield* sql<{ name: string }>`SELECT name FROM "Group"`,
          inviters: yield* sql<{ id: string }>`
            SELECT DISTINCT p.id FROM Profile p
            JOIN RolePermission rp ON rp.roleId = p.roleId
            WHERE rp.permission = 'INVITE_USER' ORDER BY p.id`,
          accounts: yield* sql<{
            id: string;
          }>`SELECT id FROM Profile ORDER BY id`,
          vnLeadGroups: yield* sql<{ name: string }>`
            SELECT g.name FROM ProfileGroupMembership m
            JOIN "Group" g ON g.id = m.groupId
            WHERE m.profileId = 'vn.lead@acme.com' ORDER BY g.name`,
        };
      }),
    );

    expect(names(seed.roles).sort()).toEqual([
      'Account Admin',
      'Assessment Manager',
      'Responder',
      'User Admin',
      'Viewer',
    ]);
    expect(names(seed.groups).sort()).toEqual([
      'Apparel',
      'Bangladesh Suppliers',
      'Electronics',
      'Vietnam Suppliers',
    ]);
    expect(seed.inviters.map((p) => p.id)).toEqual([
      'admin@acme.com',
      'ops@acme.com',
      'vn.lead@acme.com',
    ]);
    expect(seed.accounts.map((p) => p.id)).toEqual([
      'admin@acme.com',
      'jane.doe@acme.com',
      'ops@acme.com',
      'tom.lee@acme.com',
      'vn.lead@acme.com',
    ]);
    expect(names(seed.vnLeadGroups)).toEqual(['Apparel', 'Vietnam Suppliers']);
  });

  it('applies nothing and changes nothing when run a second time', async () => {
    const result = await onFreshDatabase(
      Effect.gen(function* () {
        const sql = yield* SqlClient;
        const count = () =>
          sql<{ n: number }>`
            SELECT (SELECT COUNT(*) FROM Role) + (SELECT COUNT(*) FROM Profile)
              + (SELECT COUNT(*) FROM GrantableRole) AS n`;
        const before = yield* count();
        const applied = yield* SqliteMigrator.run({ loader: migrations });
        return { applied, before, after: yield* count() };
      }),
    );

    expect(result.applied).toEqual([]);
    expect(result.after).toEqual(result.before);
  });
});
