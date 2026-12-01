// @vitest-environment node
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { describe, expect, it } from 'vite-plus/test';
import { Invitations } from './Invitations';
import { servicesLayer } from '../runtime';
import type { InviteDraftRow } from 'contracts';

/** Runs `effect` on a fresh seeded database. */
const onFreshDatabase = <A, E>(
  effect: Effect.Effect<A, E, Invitations | SqlClient>,
) => Effect.runPromise(effect.pipe(Effect.provide(servicesLayer(':memory:'))));

const row = (fields: Partial<InviteDraftRow>): InviteDraftRow => ({
  id: crypto.randomUUID(),
  email: 'ann@acme.com',
  firstName: 'Ann',
  lastName: 'Lee',
  role: 'Viewer',
  groups: null,
  ...fields,
});

const send = (profileId: string, rows: ReadonlyArray<InviteDraftRow>) =>
  Effect.gen(function* () {
    const invitations = yield* Invitations;
    return yield* invitations.send(profileId, rows);
  });

/** What the database holds: one line per invitation, with its groups. */
const stored = Effect.gen(function* () {
  const sql = yield* SqlClient;
  return yield* sql<{
    email: string;
    role: string;
    status: string;
    invitedById: string;
    groups: string | null;
  }>`
    SELECT i.email, r.name AS role, i.status, i.invitedById,
      (SELECT group_concat(name, '; ') FROM (
        SELECT g.name FROM InvitationGroup ig JOIN "Group" g ON g.id = ig.groupId
        WHERE ig.invitationId = i.id ORDER BY g.name)) AS groups
    FROM Invitation i JOIN Role r ON r.id = i.roleId ORDER BY i.id`;
});

describe('Invitations.send', () => {
  it('stores a valid batch: one pending invitation per row, with its role and groups', async () => {
    const result = await onFreshDatabase(
      Effect.gen(function* () {
        const outcome = yield* send('vn.lead@acme.com', [
          row({
            email: ' Ann@acme.com ',
            groups: 'Apparel; Vietnam Suppliers',
          }),
          row({ email: 'bo@acme.com', role: 'Assessment Manager' }),
        ]);
        return { outcome, rows: yield* stored };
      }),
    );

    expect(result.outcome).toEqual({ stored: 2 });
    expect(result.rows).toEqual([
      {
        email: 'Ann@acme.com',
        role: 'Viewer',
        status: 'PENDING',
        invitedById: 'vn.lead@acme.com',
        groups: 'Apparel; Vietnam Suppliers',
      },
      {
        email: 'bo@acme.com',
        role: 'Assessment Manager',
        status: 'PENDING',
        invitedById: 'vn.lead@acme.com',
        groups: null,
      },
    ]);
  });

  it('stores a group named twice in one cell once', async () => {
    const result = await onFreshDatabase(
      Effect.gen(function* () {
        const outcome = yield* send('vn.lead@acme.com', [
          row({ groups: 'Apparel; Apparel' }),
        ]);
        return { outcome, rows: yield* stored };
      }),
    );

    expect(result.outcome).toEqual({ stored: 1 });
    expect(result.rows.map((r) => r.groups)).toEqual(['Apparel']);
  });

  it('refuses the whole batch for one row out of scope, with that row error, and stores nothing', async () => {
    const outside = row({ email: 'bo@acme.com', groups: 'Electronics' });
    const result = await onFreshDatabase(
      Effect.gen(function* () {
        const refused = yield* Effect.flip(
          send('vn.lead@acme.com', [row({}), outside]),
        );
        return { refused, rows: yield* stored };
      }),
    );

    expect(result.refused).toMatchObject({
      _tag: 'InvitationsRefused',
      errors: [
        {
          rowId: outside.id,
          field: 'groups',
          message: "You can't assign Electronics",
        },
      ],
    });
    expect(result.rows).toEqual([]);
  });

  it('refuses a second send of the same emails as pending invitations', async () => {
    const result = await onFreshDatabase(
      Effect.gen(function* () {
        yield* send('admin@acme.com', [row({}), row({ email: 'bo@acme.com' })]);
        const again = [
          row({ email: 'ANN@acme.com' }),
          row({ email: 'bo@acme.com' }),
        ];
        const refused = yield* Effect.flip(send('admin@acme.com', again));
        return { again, refused, rows: yield* stored };
      }),
    );

    expect(result.refused).toMatchObject({
      _tag: 'InvitationsRefused',
      errors: [
        {
          rowId: result.again[0].id,
          field: 'email',
          message: 'ann@acme.com already has a pending invitation',
        },
        {
          rowId: result.again[1].id,
          field: 'email',
          message: 'bo@acme.com already has a pending invitation',
        },
      ],
    });
    expect(result.rows).toHaveLength(2);
  });

  it('refuses groups from a profile that may assign none (ops@acme.com)', async () => {
    const grouped = row({ groups: 'Apparel' });
    await expect(
      onFreshDatabase(send('ops@acme.com', [grouped])),
    ).rejects.toMatchObject({
      _tag: 'InvitationsRefused',
      errors: [
        {
          rowId: grouped.id,
          field: 'groups',
          message: "You can't assign Apparel",
        },
      ],
    });
  });

  it('refuses groups for a role that cannot be in one (SC15-766)', async () => {
    const admin = row({ role: 'Account Admin', groups: 'Apparel' });
    await expect(
      onFreshDatabase(send('admin@acme.com', [admin])),
    ).rejects.toMatchObject({
      errors: [
        {
          rowId: admin.id,
          field: 'groups',
          message: "Account Admin can't be in a group",
        },
      ],
    });
  });

  it('words format, existing-account and duplicate errors as the grid does', async () => {
    const rows = [
      row({ email: 'bad' }),
      row({ email: 'jane.doe@acme.com', role: 'Owner' }),
      row({}),
      row({ email: 'ANN@acme.com' }),
    ];
    await expect(
      onFreshDatabase(send('admin@acme.com', rows)),
    ).rejects.toMatchObject({
      errors: [
        { rowId: rows[0].id, field: 'email', message: 'Invalid email address' },
        { rowId: rows[1].id, field: 'role' },
        {
          rowId: rows[1].id,
          field: 'email',
          message: 'jane.doe@acme.com already has an account',
        },
        { rowId: rows[3].id, field: 'email', message: 'Duplicate of row 3' },
      ],
    });
  });

  it('fails with UnknownProfile for an unknown inviter', async () => {
    await expect(
      onFreshDatabase(send('nobody@acme.com', [row({})])),
    ).rejects.toMatchObject({ _tag: 'UnknownProfile' });
  });
});
