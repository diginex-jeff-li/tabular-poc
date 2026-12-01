import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';

// One profile per SC15-56 tier, plus two accounts that cannot invite.
// A profile's id is its email.
const ROLES = [
  {
    name: 'Account Admin',
    permissions: ['ADMINISTER_USERS', 'ADMINISTER_GROUPS', 'INVITE_USER'],
  },
  {
    name: 'Assessment Manager',
    permissions: ['ADMINISTER_USERS', 'EDIT_GROUP', 'INVITE_USER'],
  },
  { name: 'User Admin', permissions: ['ADMINISTER_USERS', 'INVITE_USER'] },
  { name: 'Responder', permissions: [] },
  { name: 'Viewer', permissions: [] },
];

const GROUPS = [
  'Vietnam Suppliers',
  'Bangladesh Suppliers',
  'Apparel',
  'Electronics',
];

const PROFILES = [
  {
    id: 'admin@acme.com',
    firstName: 'Avery',
    lastName: 'Admin',
    role: 'Account Admin',
    groups: [],
    grants: ROLES.map((role) => role.name),
  },
  {
    id: 'vn.lead@acme.com',
    firstName: 'Linh',
    lastName: 'Nguyen',
    role: 'Assessment Manager',
    groups: ['Vietnam Suppliers', 'Apparel'],
    grants: ['Assessment Manager', 'Responder', 'Viewer'],
  },
  {
    id: 'ops@acme.com',
    firstName: 'Omar',
    lastName: 'Ops',
    role: 'User Admin',
    groups: [],
    grants: ['Responder', 'Viewer'],
  },
  {
    id: 'jane.doe@acme.com',
    firstName: 'Jane',
    lastName: 'Doe',
    role: 'Responder',
    groups: [],
    grants: [],
  },
  {
    id: 'tom.lee@acme.com',
    firstName: 'Tom',
    lastName: 'Lee',
    role: 'Viewer',
    groups: [],
    grants: [],
  },
];

const roleId = (name: string) =>
  ROLES.findIndex((role) => role.name === name) + 1;
const groupId = (name: string) => GROUPS.indexOf(name) + 1;

export default Effect.gen(function* () {
  const sql = yield* SqlClient;
  const insert = (
    table: string,
    rows: ReadonlyArray<Record<string, unknown>>,
  ) =>
    Effect.forEach(
      rows,
      (row) => sql`INSERT INTO ${sql(table)} ${sql.insert(row)}`,
      { discard: true },
    );
  yield* insert(
    'Role',
    ROLES.map((role) => ({ id: roleId(role.name), name: role.name })),
  );
  yield* insert(
    'RolePermission',
    ROLES.flatMap((role) =>
      role.permissions.map((permission) => ({
        roleId: roleId(role.name),
        permission,
      })),
    ),
  );
  yield* insert(
    'Group',
    GROUPS.map((name) => ({ id: groupId(name), name })),
  );
  yield* insert(
    'Profile',
    PROFILES.map(({ id, firstName, lastName, role }) => ({
      id,
      firstName,
      lastName,
      roleId: roleId(role),
    })),
  );
  yield* insert(
    'ProfileGroupMembership',
    PROFILES.flatMap((profile) =>
      profile.groups.map((group) => ({
        profileId: profile.id,
        groupId: groupId(group),
      })),
    ),
  );
  yield* insert(
    'GrantableRole',
    PROFILES.flatMap((profile) =>
      profile.grants.map((role) => ({
        profileId: profile.id,
        roleId: roleId(role),
      })),
    ),
  );
});
