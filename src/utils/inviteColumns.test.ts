import { describe, expect, it } from 'vite-plus/test';
import { inviteColumns } from './inviteColumns';
import { TEST_VOCABULARY } from './testVocabulary';
import type { InviteVocabulary } from 'contracts';
import type { GridColumn } from 'utils/gridApi';
import type { InviteDraft } from 'utils/inviteDraft';

// As seeded: Account Admin has ADMINISTER_GROUPS (SC15-766).
const SEEDED: InviteVocabulary = {
  ...TEST_VOCABULARY,
  groupMemberRoles: ['Assessment Manager', 'Responder', 'Viewer'],
};

function groupsChoicesFor(role: string): ReadonlyArray<string> {
  const groups: GridColumn = inviteColumns(
    {} as InviteDraft,
    () => SEEDED,
  )().find((column) => column.id === 'groups');
  if (!('choicesFor' in groups)) {
    throw new Error('Groups is not a multi-choice column');
  }
  return groups.choicesFor({ id: 'r1', role, groups: 'Apparel' });
}

describe('inviteColumns Groups', () => {
  it('offers no group to an Account Admin, so no editor opens', () => {
    expect(groupsChoicesFor('Account Admin')).toEqual([]);
  });

  it('offers the assignable groups to a role that may be in a group, or before a role is set', () => {
    expect(groupsChoicesFor('Viewer')).toEqual(SEEDED.assignable.groups);
    expect(groupsChoicesFor('')).toEqual(SEEDED.assignable.groups);
  });
});
