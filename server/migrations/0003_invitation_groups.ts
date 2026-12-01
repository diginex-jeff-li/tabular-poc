import { Effect } from 'effect';
import { SqlClient } from 'effect/sql/SqlClient';

// The groups an invitation puts its invitee in, as ProfileGroupMembership
// does for a profile; and the index the pending-invitation lookup reads.
export default Effect.gen(function* () {
  const sql = yield* SqlClient;
  yield* sql`CREATE TABLE InvitationGroup (
    invitationId INTEGER NOT NULL REFERENCES Invitation(id),
    groupId INTEGER NOT NULL REFERENCES "Group"(id),
    PRIMARY KEY (invitationId, groupId)
  )`;
  yield* sql`CREATE INDEX Invitation_email ON Invitation(lower(email))`;
});
