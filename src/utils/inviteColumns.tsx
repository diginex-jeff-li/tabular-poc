import UButton from '@nuxt/ui/components/Button.vue';
import { INVITE_TITLES, InviteRowSchema } from 'contracts';
import { zodToColumnDefs } from 'utils/zodToColumnDefs';
import type { InviteField, InviteVocabulary } from 'contracts';
import type { GridColumn } from 'utils/gridApi';
import type { InviteDraft } from 'utils/inviteDraft';
import type { InviteRowStatus } from 'utils/readyRows';

const STATUS_CLASS: Record<InviteRowStatus, string> = {
  Ready: 'text-success',
  'Not ready': 'text-error',
  'Needs review': 'text-warning font-semibold',
  'Agent proposed': 'text-info font-semibold',
};

const STATUS_WIDTH = 215;
const ROLE: InviteField = 'role';
const GROUPS: InviteField = 'groups';

/**
 * The invite grid's columns: Status first and pinned, then the template's
 * fields. Role is a choice of the roles the inviter may assign; Groups is a
 * multi-choice of the groups they may assign, and offers none to a row whose
 * role can't be in a group (SC15-766). Both read the vocabulary when used,
 * so the columns stay the same objects when the profile changes. Returns the
 * list for the current vocabulary: without Groups when the inviter has no
 * group choice (`groupsColumn`).
 */
export function inviteColumns(
  draft: InviteDraft,
  vocabulary: () => InviteVocabulary,
): () => Array<GridColumn> {
  const all: Array<GridColumn> = [
    {
      id: 'status',
      title: 'Status',
      width: STATUS_WIDTH,
      pinned: true,
      editor: null,
      paste: false,
      export: false,
      validate: () => null,
      render: (row) => {
        const status = draft.status(row);
        return (
          <span class="flex items-center gap-2">
            <span class={STATUS_CLASS[status]}>{status}</span>
            {status === 'Agent proposed' && (
              <UButton
                label="Confirm"
                size="xs"
                color="info"
                variant="soft"
                onClick={() => draft.confirm(row.id)}
              />
            )}
          </span>
        );
      },
    },
    ...zodToColumnDefs(InviteRowSchema, { titles: INVITE_TITLES }).map(
      (column): GridColumn => {
        if (column.id === ROLE) {
          return {
            ...column,
            editor: 'choice',
            get options() {
              return vocabulary().assignable.roles;
            },
            validate: (value) => {
              const roles = vocabulary().assignable.roles;
              return (
                column.validate(value) ??
                (roles.includes(value as string)
                  ? null
                  : `Must be one of: ${roles.join(', ')}`)
              );
            },
          };
        }
        return column.id === GROUPS
          ? {
              ...column,
              editor: 'choices',
              choicesFor: (row) => {
                const { known, groupMemberRoles, assignable } = vocabulary();
                const role = String(row.role ?? '').trim();
                return known.roles.includes(role) &&
                  !groupMemberRoles.includes(role)
                  ? []
                  : assignable.groups;
              },
            }
          : column;
      },
    ),
  ];
  const withoutGroups = all.filter((column) => column.id !== GROUPS);
  return () => (vocabulary().groupsColumn ? all : withoutGroups);
}
