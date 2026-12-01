import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';

// Table names follow the real models in sc-backend (apps/api/src).
export default Effect.gen(function* () {
  const sql = yield* SqlClient;
  yield* sql`CREATE TABLE Role (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  )`;
  yield* sql`CREATE TABLE RolePermission (
    roleId INTEGER NOT NULL REFERENCES Role(id),
    permission TEXT NOT NULL,
    PRIMARY KEY (roleId, permission)
  )`;
  yield* sql`CREATE TABLE "Group" (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  )`;
  yield* sql`CREATE TABLE Profile (
    id TEXT PRIMARY KEY,
    firstName TEXT NOT NULL,
    lastName TEXT NOT NULL,
    roleId INTEGER NOT NULL REFERENCES Role(id)
  )`;
  yield* sql`CREATE TABLE ProfileGroupMembership (
    profileId TEXT NOT NULL REFERENCES Profile(id),
    groupId INTEGER NOT NULL REFERENCES "Group"(id),
    PRIMARY KEY (profileId, groupId)
  )`;
  yield* sql`CREATE TABLE GrantableRole (
    profileId TEXT NOT NULL REFERENCES Profile(id),
    roleId INTEGER NOT NULL REFERENCES Role(id),
    PRIMARY KEY (profileId, roleId)
  )`;
  yield* sql`CREATE TABLE Invitation (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    firstName TEXT NOT NULL,
    lastName TEXT NOT NULL,
    roleId INTEGER NOT NULL REFERENCES Role(id),
    status TEXT NOT NULL,
    invitedById TEXT NOT NULL REFERENCES Profile(id),
    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`;
});
