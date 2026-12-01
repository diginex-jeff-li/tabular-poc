import type { InviteVocabulary } from 'contracts';

const ROLES = ['Account Admin', 'Assessment Manager', 'Responder', 'Viewer'];
const GROUPS = [
  'Vietnam Suppliers',
  'Bangladesh Suppliers',
  'Apparel',
  'Electronics',
];

/** A vocabulary for tests: every name known and assignable. */
export const TEST_VOCABULARY: InviteVocabulary = {
  known: { roles: ROLES, groups: GROUPS },
  assignable: { roles: ROLES, groups: GROUPS },
  groupMemberRoles: ROLES,
  groupsColumn: true,
};
