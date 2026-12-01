import { Context, Effect, Layer } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';
import { UnknownProfile } from '../errors';
import type { DevProfile, InviteVocabulary } from 'contracts';
import type { SqlError } from 'effect/sql/SqlError';

const names = (rows: ReadonlyArray<{ name: string }>) =>
  rows.map((row) => row.name);

interface ScopeShape {
  /** What `profileId` may invite with (SC15-56 tiers, SC15-766). */
  readonly vocabularyFor: (
    profileId: string,
  ) => Effect.Effect<InviteVocabulary, SqlError | UnknownProfile>;
  /** The profiles whose role has INVITE_USER, for the dev switcher. */
  readonly inviters: () => Effect.Effect<Array<DevProfile>, SqlError>;
}

export class Scope extends Context.Service<Scope, ScopeShape>()('Scope') {
  static readonly layer = Layer.effect(
    Scope,
    Effect.gen(function* () {
      const sql = yield* SqlClient;

      const vocabularyFor = Effect.fn('Scope.vocabularyFor')(function* (
        profileId: string,
      ) {
        const [profile] = yield* sql<{ roleId: number }>`
          SELECT roleId FROM Profile WHERE id = ${profileId}`;
        if (!profile) {
          return yield* new UnknownProfile({
            message: `No profile ${profileId}`,
          });
        }
        const permissions = new Set(
          (yield* sql<{ permission: string }>`
            SELECT permission FROM RolePermission
            WHERE roleId = ${profile.roleId}`).map((row) => row.permission),
        );
        const roles = names(
          yield* sql<{ name: string }>`
          SELECT name FROM Role ORDER BY name`,
        );
        const groups = names(
          yield* sql<{ name: string }>`
          SELECT name FROM "Group" ORDER BY name`,
        );
        const grantable = names(
          yield* sql<{ name: string }>`
          SELECT r.name FROM GrantableRole gr JOIN Role r ON r.id = gr.roleId
          WHERE gr.profileId = ${profileId} ORDER BY r.name`,
        );
        const groupMemberRoles = names(
          yield* sql<{ name: string }>`
          SELECT name FROM Role WHERE id NOT IN (
            SELECT roleId FROM RolePermission
            WHERE permission = 'ADMINISTER_GROUPS')
          ORDER BY name`,
        );
        const groupsColumn =
          permissions.has('ADMINISTER_GROUPS') || permissions.has('EDIT_GROUP');
        const assignableGroups = permissions.has('ADMINISTER_GROUPS')
          ? groups
          : groupsColumn
            ? names(
                yield* sql<{ name: string }>`
                SELECT g.name FROM ProfileGroupMembership m
                JOIN "Group" g ON g.id = m.groupId
                WHERE m.profileId = ${profileId} ORDER BY g.name`,
              )
            : [];
        return {
          known: { roles, groups },
          assignable: { roles: grantable, groups: assignableGroups },
          groupMemberRoles,
          groupsColumn,
        } satisfies InviteVocabulary;
      });

      const inviters = () =>
        sql<{ id: string; firstName: string; lastName: string; role: string }>`
          SELECT p.id, p.firstName, p.lastName, r.name AS role
          FROM Profile p JOIN Role r ON r.id = p.roleId
          WHERE p.roleId IN (
            SELECT roleId FROM RolePermission WHERE permission = 'INVITE_USER')
          ORDER BY p.id`.pipe(
          Effect.map((rows) =>
            rows.map((row) => ({
              id: row.id,
              label: `${row.firstName} ${row.lastName} (${row.role})`,
            })),
          ),
        );

      return { vocabularyFor, inviters };
    }),
  );
}
