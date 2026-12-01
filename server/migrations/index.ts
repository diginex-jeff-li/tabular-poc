import { fromRecord } from 'effect/sql/Migrator';
import schema from './0001_schema';
import seed from './0002_seed';
import invitationGroups from './0003_invitation_groups';

// The seed is a migration, so a fresh data directory is usable at once.
export const migrations = fromRecord({
  '0001_schema': schema,
  '0002_seed': seed,
  '0003_invitation_groups': invitationGroups,
});
