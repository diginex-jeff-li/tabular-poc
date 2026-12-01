/**
 * PROTOTYPE — Bulk invite internal users (SC15-706 Scenario A) at /invite-users.
 *
 * Shows three ways to fill the same invite draft, all checked by one
 * validator (vocabulary: CONTEXT.md):
 * - Excel: download a template whose header notes give each column's rules
 *   (Role is a dropdown), fill it, import it.
 * - Paste from Excel straight into the grid.
 * - An AI agent through WebMCP tools (or the `window.scInvite` bridge).
 *
 * "Signed in as" stands in for login: the roles and groups a person may
 * assign come from the server for the picked profile. Switching checks the
 * draft again and changes no row.
 *
 * The rules (normalizing every way in, Status, agent proposed, unmapped
 * tables, the Send gate) live in the invite draft module
 * (`utils/inviteDraft.ts`); this page renders it and adapts the grid to it.
 * Only a person can confirm an agent-proposed row (its Confirm button, or
 * editing it).
 *
 * "Send invites" posts the rows to the server, which checks them again as
 * the signed-in profile and stores them as pending invitations, all or
 * none. No email is sent.
 *
 * NOT PRODUCTION — throwaway prototype code.
 */
import UAlert from '@nuxt/ui/components/Alert.vue';
import UButton from '@nuxt/ui/components/Button.vue';
import {
  useAsyncState,
  useFileDialog,
  useLocalStorage,
  useObjectUrl,
} from '@vueuse/core';
import ColumnMappingPanel from 'components/ColumnMappingPanel';
import DataGrid from 'components/DataGrid';
import ProfileSwitcher from 'components/ProfileSwitcher';
import { useAgentTools } from 'composables/useAgentTools';
import { useInviteDraftStorage } from 'composables/useInviteDraftStorage';
import { normalizeInviteRow } from 'utils/draftRow';
import { createInviteTools } from 'utils/inviteAgentTools';
import {
  fetchDevProfiles,
  fetchInviteOptions,
  lookupTaken,
  RequestError,
  sendInvitations,
} from 'utils/inviteApi';
import { inviteColumns } from 'utils/inviteColumns';
import { createInviteDraft, describeOutcome } from 'utils/inviteDraft';
import { buildInviteWorkbook, readInviteWorkbook } from 'utils/inviteWorkbook';
import {
  computed,
  defineComponent,
  nextTick,
  ref,
  shallowRef,
  Transition,
} from 'vue';
import type { InviteVocabulary } from 'contracts';
import type { GridApi } from 'utils/gridApi';
import type { SavePayload } from 'utils/gridDiff';
import type { PropType, VNode } from 'vue';

// The signed-in profile, kept between visits; a profile the server does
// not know falls back to the default.
const DEFAULT_PROFILE = 'admin@acme.com';
const PROFILE_KEY = 'sc.invite-users.profile';

const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Hoisted: a new object each render is a changed prop.
const COMPACT_ALERT = {
  root: 'gap-2 rounded-md px-3 py-2',
  icon: 'mt-px size-4',
  title: 'text-xs font-medium',
  description: 'mt-0.5 text-xs text-muted',
} as const;

/**
 * The invite draft and its grid. The vocabulary and the profile are the
 * signed-in ones, read through the getters whenever they are used.
 */
const InviteWorkspace = defineComponent({
  name: 'InviteWorkspace',
  props: {
    vocabulary: {
      type: Function as PropType<() => InviteVocabulary>,
      required: true,
    },
    profileId: { type: Function as PropType<() => string>, required: true },
  },
  setup(props) {
    let grid: GridApi | null = null;
    const { vocabulary } = props;
    const fileInput = ref<HTMLInputElement | null>(null);
    const notice = ref<string | null>(null);
    const autoMatch = ref(true);
    // Notices and the mapping panel fade in after a pointer action; after a
    // paste (a keyboard shortcut) they appear without animation.
    const animatePanels = ref(true);

    const draft = createInviteDraft(() => grid, {
      vocabulary,
      lookupTaken: async (emails) => lookupTaken(props.profileId(), emails),
      // The draft survives a reload.
      store: useInviteDraftStorage(),
    });
    const tools = createInviteTools(draft, vocabulary);
    const { webmcp } = useAgentTools('scInvite', tools);

    function pasteParser(clipboard: string): Array<Record<string, unknown>> {
      const { rows, outcome } = draft.paste(clipboard, {
        autoMatch: autoMatch.value,
      });
      animatePanels.value = false;
      notice.value = describeOutcome(outcome, 'paste');
      return rows;
    }

    async function applyMapping() {
      const outcome = draft.applyMapping();
      animatePanels.value = true;
      notice.value = describeOutcome(await outcome, 'mapping');
    }

    function discardMapping() {
      animatePanels.value = true;
      draft.discardMapping();
    }

    // The hidden input below stays the dialog (and the test hook); `reset`
    // clears it before each pick, so the same file can be imported again.
    const importDialog = useFileDialog({
      accept: '.xlsx',
      multiple: false,
      reset: true,
      input: fileInput,
    });
    importDialog.onChange((files) => void importFile(files?.[0]));

    async function importFile(file: File | undefined) {
      if (!file) {
        return;
      }
      const table = await readInviteWorkbook(await file.arrayBuffer());
      animatePanels.value = true;
      notice.value = describeOutcome(
        await draft.importTable(table, { autoMatch: autoMatch.value }),
        { file: file.name },
      );
    }

    // The URL is made by useObjectUrl's watcher (hence the nextTick) and
    // revoked when the next download replaces the blob, or on unmount.
    const xlsx = shallowRef<Blob>();
    const xlsxUrl = useObjectUrl(xlsx);

    async function downloadXlsx(data: ArrayBuffer, filename: string) {
      xlsx.value = new Blob([data], { type: XLSX_TYPE });
      await nextTick();
      const link = document.createElement('a');
      link.href = xlsxUrl.value ?? '';
      link.download = filename;
      link.click();
    }

    const toolbarActions = (): Array<VNode> => [
      <div key="separator" class="mx-1 h-5 w-px shrink-0 bg-default" />,
      <UButton
        key="template"
        label="Download template"
        icon="i-lucide-file-spreadsheet"
        color="neutral"
        variant="ghost"
        size="xs"
        onClick={async () =>
          downloadXlsx(
            await buildInviteWorkbook(vocabulary()),
            'invite-users-template.xlsx',
          )
        }
      />,
      <UButton
        key="export"
        label="Download as Excel"
        icon="i-lucide-download"
        color="neutral"
        variant="ghost"
        size="xs"
        onClick={async () =>
          downloadXlsx(
            await buildInviteWorkbook(vocabulary(), grid?.getRows() ?? []),
            'invite-users.xlsx',
          )
        }
      />,
      <UButton
        key="import"
        label="Import .xlsx"
        icon="i-lucide-upload"
        color="neutral"
        variant="ghost"
        size="xs"
        onClick={() => importDialog.open()}
      />,
      <input
        key="file"
        ref={fileInput}
        type="file"
        class="hidden"
        data-testid="invite-import"
      />,
      <label
        key="auto-match"
        class="ml-2 flex shrink-0 cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap text-muted select-none"
      >
        <input
          type="checkbox"
          class="accent-(--ui-primary)"
          checked={autoMatch.value}
          onChange={(e: Event) => {
            autoMatch.value = (e.target as HTMLInputElement).checked;
          }}
        />
        Auto-match headers
      </label>,
    ];

    const gridProps = {
      data: [] as Array<Record<string, unknown>>,
      // One batch: the rows the grid took and the profile signed in when
      // Send started.
      onSave: async ({ upserts }: SavePayload) => {
        const profileId = props.profileId();
        return draft.send(upserts, async (rows) =>
          sendInvitations(profileId, rows),
        );
      },
      normalizeRow: (row: Record<string, unknown>) =>
        normalizeInviteRow(row, vocabulary()),
      onUserEdit: draft.edited,
      pasteParser,
      onReady: (api: GridApi) => {
        grid = api;
        draft.resume();
      },
      title: 'Bulk invite users',
      exportFilename: 'invite-users.csv',
      saveLabel: 'Send invites',
      savedLabel: (n: number) =>
        `Stored ${n} invitation${n === 1 ? '' : 's'} — no email sent`,
      toolbarActions,
    };

    // The same column objects for every profile (they read the vocabulary
    // when used); only a profile without a group choice gets a list
    // without Groups.
    const columns = computed(inviteColumns(draft, vocabulary));

    return (): VNode => (
      <div class="flex h-full flex-col">
        <div class="shrink-0 space-y-2 border-b border-default px-4 py-2.5">
          <UAlert
            color={webmcp.value ? 'success' : 'neutral'}
            variant="soft"
            icon={webmcp.value ? 'i-lucide-plug-zap' : 'i-lucide-plug'}
            ui={COMPACT_ALERT}
            title={
              webmcp.value
                ? `WebMCP: ${tools.length} agent tools registered on this page`
                : 'WebMCP not available in this browser — agent tools only via window.scInvite'
            }
            description="Agents can add, edit, delete and validate rows. Their adds, edits and deletes apply at once. Rows an agent splits out of a line that needs review wait for you to confirm them, and a column mapping an agent proposes waits for you to apply it. Only you can click Send invites. Existing users for testing: jane.doe@acme.com, tom.lee@acme.com, admin@acme.com."
          />
          <Transition name="rise" css={animatePanels.value}>
            {notice.value ? (
              <UAlert
                color="info"
                variant="soft"
                icon="i-lucide-info"
                ui={COMPACT_ALERT}
                title={notice.value}
                close
                onUpdate:open={() => {
                  animatePanels.value = true;
                  notice.value = null;
                }}
              />
            ) : null}
          </Transition>
          <Transition name="rise" css={animatePanels.value}>
            {draft.held.value ? (
              <ColumnMappingPanel
                held={draft.held.value}
                onChange={draft.setMappingColumn}
                onApply={applyMapping}
                onDiscard={discardMapping}
              />
            ) : null}
          </Transition>
        </div>
        <div class="min-h-0 flex-1">
          <DataGrid columns={columns.value} {...gridProps} />
        </div>
      </div>
    );
  },
});

export default defineComponent({
  name: 'BulkInviteUsers',
  setup() {
    // The profile the page acts as: saved, and sent as `x-profile-id`. It
    // changes only together with its vocabulary, once that has loaded.
    const profileId = useLocalStorage(PROFILE_KEY, DEFAULT_PROFILE);
    // The one vocabulary on the page: the draft and its check, the columns,
    // the agent tools and the row cleanup read it through a getter.
    const vocabulary = shallowRef<InviteVocabulary | null>(null);
    // The pick shown in the switcher while its vocabulary loads.
    const requested = shallowRef(profileId.value);
    const loadError = shallowRef<unknown>(null);
    const switchError = shallowRef<string | null>(null);
    // Counts sign-in requests; only the latest may change the page, even
    // when an older one asked for the same profile.
    let latestRequest = 0;

    /**
     * Signs in as `id`: loads what it may assign, then switches the profile
     * and the vocabulary at once. Until then the page keeps acting as the
     * previous profile. The last pick wins; an unknown profile (a stale
     * stored id) falls back to the default; a failed switch keeps the
     * previous profile.
     */
    async function signIn(id: string): Promise<void> {
      const request = ++latestRequest;
      requested.value = id;
      switchError.value = null;
      try {
        const next = await fetchInviteOptions(id);
        if (request === latestRequest) {
          profileId.value = id;
          vocabulary.value = next;
          loadError.value = null;
        }
      } catch (error) {
        if (request !== latestRequest) {
          return;
        }
        const unknown = error instanceof RequestError && error.status === 404;
        if (unknown && id !== DEFAULT_PROFILE) {
          await signIn(DEFAULT_PROFILE);
        } else if (vocabulary.value) {
          requested.value = profileId.value;
          switchError.value = `Couldn't sign in as ${id} (${String(error)})`;
        } else {
          loadError.value = error;
        }
      }
    }
    // The vocabulary is asked for first: the page needs it, the list only
    // feeds the switcher.
    void signIn(requested.value);
    const profiles = useAsyncState(fetchDevProfiles, []);

    const currentVocabulary = (): InviteVocabulary => vocabulary.value;
    const currentProfile = (): string => profileId.value;

    const body = (): VNode => {
      if (loadError.value) {
        return (
          <div class="p-4">
            <UAlert
              color="error"
              variant="soft"
              icon="i-lucide-circle-alert"
              title="Couldn't load the invite options"
              description={`Roles and groups for ${requested.value} did not load (${String(loadError.value)}). Pick another profile, or reload the page to try again.`}
            />
          </div>
        );
      }
      return vocabulary.value ? (
        <InviteWorkspace
          vocabulary={currentVocabulary}
          profileId={currentProfile}
        />
      ) : (
        <p class="p-4 text-sm text-muted">Loading invite options…</p>
      );
    };

    return (): VNode => (
      <div class="flex h-full flex-col">
        <div class="flex shrink-0 items-center justify-end gap-3 border-b border-default px-4 py-1.5">
          {switchError.value ? (
            <span class="text-xs text-error" role="alert">
              {switchError.value}
            </span>
          ) : null}
          {profiles.state.value.length > 0 ? (
            <ProfileSwitcher
              profiles={profiles.state.value}
              profileId={requested.value}
              onChange={(id: string) => void signIn(id)}
            />
          ) : (
            <span class="text-xs text-muted">{`Signed in as ${requested.value}`}</span>
          )}
        </div>
        <div class="min-h-0 flex-1">{body()}</div>
      </div>
    );
  },
});
