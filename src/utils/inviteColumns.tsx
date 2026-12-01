import UButton from '@nuxt/ui/components/Button.vue';
import { INVITE_TITLES, InviteRowSchema } from 'contracts';
import { zodToColumnDefs } from 'utils/zodToColumnDefs';
import { z } from 'zod';
import type { InviteVocabulary } from 'contracts';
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

/**
 * The invite grid's columns: Status first and pinned, then the template's
 * fields. Role is a choice of the roles the inviter may assign.
 */
export function inviteColumns(
  draft: InviteDraft,
  vocabulary: InviteVocabulary,
): Array<GridColumn> {
  return [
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
    ...zodToColumnDefs(
      InviteRowSchema.extend({ role: z.enum(vocabulary.assignable.roles) }),
      { titles: INVITE_TITLES },
    ),
  ];
}
