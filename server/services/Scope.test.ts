// @vitest-environment node
import { Effect } from 'effect';
import { describe, expect, it } from 'vite-plus/test';
import { Scope } from './Scope';
import { servicesLayer } from '../runtime';

const vocabularyOf = (profileId: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const scope = yield* Scope;
      return yield* scope.vocabularyFor(profileId);
    }).pipe(Effect.provide(servicesLayer(':memory:'))),
  );

const ALL_ROLES = [
  'Account Admin',
  'Assessment Manager',
  'Responder',
  'User Admin',
  'Viewer',
];
const ALL_GROUPS = [
  'Apparel',
  'Bangladesh Suppliers',
  'Electronics',
  'Vietnam Suppliers',
];

describe('Scope.vocabularyFor', () => {
  it('gives ADMINISTER_GROUPS every group', async () => {
    expect(await vocabularyOf('admin@acme.com')).toEqual({
      known: { roles: ALL_ROLES, groups: ALL_GROUPS },
      assignable: { roles: ALL_ROLES, groups: ALL_GROUPS },
      groupMemberRoles: [
        'Assessment Manager',
        'Responder',
        'User Admin',
        'Viewer',
      ],
      groupsColumn: true,
    });
  });

  it('gives EDIT_GROUP its own groups', async () => {
    const vocabulary = await vocabularyOf('vn.lead@acme.com');
    expect(vocabulary.assignable).toEqual({
      roles: ['Assessment Manager', 'Responder', 'Viewer'],
      groups: ['Apparel', 'Vietnam Suppliers'],
    });
    expect(vocabulary.known).toEqual({ roles: ALL_ROLES, groups: ALL_GROUPS });
    expect(vocabulary.groupsColumn).toBe(true);
  });

  it('gives a profile with neither no groups and no groups column', async () => {
    const vocabulary = await vocabularyOf('ops@acme.com');
    expect(vocabulary.assignable).toEqual({
      roles: ['Responder', 'Viewer'],
      groups: [],
    });
    expect(vocabulary.groupsColumn).toBe(false);
  });

  it('leaves roles with ADMINISTER_GROUPS out of groupMemberRoles (SC15-766)', async () => {
    const { groupMemberRoles } = await vocabularyOf('ops@acme.com');
    expect(groupMemberRoles).not.toContain('Account Admin');
    expect(groupMemberRoles).toHaveLength(ALL_ROLES.length - 1);
  });

  it('fails with UnknownProfile for an unknown id', async () => {
    await expect(vocabularyOf('nobody@acme.com')).rejects.toMatchObject({
      _tag: 'UnknownProfile',
    });
  });
});

describe('Scope.inviters', () => {
  it('lists only the profiles that can invite', async () => {
    const inviters = await Effect.runPromise(
      Effect.gen(function* () {
        const scope = yield* Scope;
        return yield* scope.inviters();
      }).pipe(Effect.provide(servicesLayer(':memory:'))),
    );
    expect(inviters.map((p) => p.id)).toEqual([
      'admin@acme.com',
      'ops@acme.com',
      'vn.lead@acme.com',
    ]);
  });
});
