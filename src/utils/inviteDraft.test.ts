import { useDataGrid } from 'composables/useDataGrid';
import { normalizeInviteRow } from 'utils/draftRow';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { effectScope, nextTick, shallowRef } from 'vue';
import { createInviteDraft, describeOutcome } from './inviteDraft';
import { TEST_VOCABULARY } from './testVocabulary';
import type {
  InviteDraft,
  InviteDraftStore,
  LookupTaken,
  PostInvitations,
  StoredDraft,
} from './inviteDraft';
import type { InviteVocabulary, TakenEmail } from 'contracts';
import type { EffectScope } from 'vue';

// The draft runs on the page's grid adapter, headless: each grid in its own
// scope, stopped after the test, so window listeners never outlive it. As on
// the page, the grid reports a person's writes to the draft (`edited`).
const scopes: Array<EffectScope> = [];

const TAKEN: Record<string, TakenEmail['reason']> = {
  'jane.doe@acme.com': 'member',
  'bo@acme.com': 'pending',
};

/** The server's lookup, answering on a later task. */
const fakeLookup = () =>
  vi.fn<LookupTaken>(async (emails) => {
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    return emails.flatMap((email) =>
      email in TAKEN ? [{ email, reason: TAKEN[email] }] : [],
    );
  });

/** The server's send: stores every row it is given. */
const fakePost = () =>
  vi.fn<PostInvitations>(async (rows) => ({ stored: rows.length }));

function setup(
  store?: InviteDraftStore,
  lookupTaken = fakeLookup(),
  post = fakePost(),
) {
  const scope = effectScope();
  scopes.push(scope);
  // The signed-in profile's vocabulary; a test switches profile by setting it.
  const vocabulary = shallowRef(TEST_VOCABULARY);
  const { grid, draft } = scope.run(() => {
    // As on the page: Send is the grid's save, with the rows it took.
    const grid = useDataGrid({
      data: [],
      columns: [],
      onSave: async (payload) => draft.send(payload.upserts, post),
      normalizeRow: (row) => normalizeInviteRow(row, vocabulary.value),
      onUserEdit: (ids) => draft.edited(ids),
    });
    const draft = createInviteDraft(() => grid.api, {
      vocabulary: () => vocabulary.value,
      lookupTaken,
      store,
    });
    return { grid, draft };
  });
  /** A person ticks the rows and deletes them in the grid. */
  const personDeletes = (ids: Array<string>) => {
    for (const id of ids) {
      grid.setRowSelected(id, true);
    }
    grid.deleteSelected();
  };
  /** A person clicks Send invites; the grid's save result. */
  const send = async () => {
    await grid.save();
    return grid.saveResult.value;
  };
  return { grid, draft, personDeletes, send, post, lookupTaken, vocabulary };
}

/** The test adapter for the draft's store: a plain object. */
function memoryStore(restored: StoredDraft | null = null) {
  const store = {
    restored,
    saved: null as StoredDraft | null,
    save(rows: Array<Record<string, unknown>>, agentProposed: Array<string>) {
      store.saved = {
        rows: rows.map((row) => ({ ...row, id: String(row.id) })),
        agentProposed,
      };
    },
  };
  return store;
}

const ann = {
  email: 'ann@acme.com',
  firstName: 'Ann',
  lastName: 'Lee',
  role: 'Viewer',
};
const TOM_LINE = { email: 'Tom Lee tom@acme.com Owner' };
const tomFixed = {
  email: 'tom@acme.com',
  firstName: 'Tom',
  lastName: 'Lee',
  role: 'Viewer',
};
const statuses = (draft: InviteDraft) => draft.rows().map((r) => r.status);
const messages = (draft: InviteDraft) => draft.errors().map((e) => e.message);

describe('invite draft', () => {
  afterEach(() => {
    for (const scope of scopes.splice(0)) {
      scope.stop();
    }
  });

  it('normalizes what a person imports, checks every row and paints the errors', async () => {
    const { draft, grid } = setup();
    grid.api.importRows([
      { ...ann, email: ' ANN@acme.com ', role: 'viewer' },
      { ...ann, email: 'jane.doe@acme.com' },
      TOM_LINE,
    ]);
    await draft.settle();

    expect(draft.rows()[0]).toMatchObject({
      email: 'ann@acme.com',
      role: 'Viewer',
    });
    expect(statuses(draft)).toEqual(['Ready', 'Not ready', 'Needs review']);
    expect(grid.errorList.value).toEqual(draft.errors());
  });

  describe('existing accounts, from the server', () => {
    it("a person's write is not ready until the lookup answers, then is worded by reason", async () => {
      const { draft, grid } = setup();
      grid.api.importRows([
        ann,
        { ...ann, email: 'jane.doe@acme.com' },
        { ...ann, email: 'bo@acme.com' },
      ]);
      expect(statuses(draft)).toEqual(['Not ready', 'Not ready', 'Not ready']);
      expect(draft.errors()).toEqual([]);

      await vi.waitFor(() =>
        expect(statuses(draft)).toEqual(['Ready', 'Not ready', 'Not ready']),
      );
      expect(messages(draft)).toEqual([
        'jane.doe@acme.com already has an account',
        'bo@acme.com already has a pending invitation',
      ]);
      expect(grid.errorList.value).toEqual(draft.errors());
    });

    it('an email already looked up is not asked again', async () => {
      const { draft, grid, lookupTaken } = setup();
      grid.api.importRows([{ ...ann, email: 'jane.doe@acme.com' }]);
      await draft.settle();
      grid.api.importRows([{ ...ann, email: 'Jane.Doe@acme.com ' }, ann]);
      await draft.settle();
      await draft.add([{ ...ann, email: 'jane.doe@acme.com' }]);

      expect(lookupTaken.mock.calls).toEqual([
        [['jane.doe@acme.com']],
        [['ann@acme.com']],
      ]);
    });

    it('Send waits for a lookup still running after a paste', async () => {
      const { grid, send, post } = setup();
      grid.api.importRows([ann, { ...ann, email: 'jane.doe@acme.com' }]);
      const { errors, saved } = await send();
      expect(saved).toBe(0);
      expect(errors.map((e) => e.message)).toEqual([
        'jane.doe@acme.com already has an account',
      ]);
      expect(post).not.toHaveBeenCalled();
    });

    it('a failed lookup leaves the row not ready, says so, and the next check asks again', async () => {
      const lookupTaken = vi.fn<LookupTaken>(async () => {
        throw new Error('offline');
      });
      const { draft, grid, send } = setup(undefined, lookupTaken);
      grid.api.importRows([ann]);
      await draft.settle();
      expect(statuses(draft)).toEqual(['Not ready']);
      expect(messages(draft)).toEqual([
        "Couldn't check whether ann@acme.com already has an account",
      ]);

      lookupTaken.mockResolvedValue([]);
      expect(await send()).toMatchObject({ errors: [], saved: 1 });
      expect(draft.rows()).toEqual([]);
    });

    it('Send posts the rows it started with; an edit made while it waits stays unsent', async () => {
      // The server answers lookups only when the test lets it.
      const held: Array<() => void> = [];
      const lookupTaken = vi.fn<LookupTaken>(async (emails) => {
        const { promise, resolve } = Promise.withResolvers<void>();
        held.push(resolve);
        await promise;
        return emails.flatMap((email) =>
          email in TAKEN ? [{ email, reason: TAKEN[email] }] : [],
        );
      });
      const { draft, grid, send, post } = setup(undefined, lookupTaken);
      const [id, other] = grid.api.importRows([
        ann,
        { ...ann, email: 'cy@acme.com' },
      ]);
      const sending = send();
      // A person changes ann's email while Send waits for its lookup.
      grid.editCell({ rowId: id, colId: 'email' }, 'jane.doe@acme.com');
      expect(lookupTaken.mock.calls).toEqual([
        [['ann@acme.com', 'cy@acme.com']],
        [['jane.doe@acme.com']],
      ]);
      for (const release of held) {
        release();
      }

      await sending;
      expect(post.mock.calls).toEqual([
        [
          [
            { id, ...ann, groups: null },
            { id: other, ...ann, email: 'cy@acme.com', groups: null },
          ],
        ],
      ]);
      // Cy was sent as it is and leaves the draft. Ann was sent with her old
      // email; her edit is a change still to send, checked as it is now.
      expect(draft.rows().map((r) => r.id)).toEqual([id]);
      expect(grid.dirtyCount.value).toBe(1);
      expect(statuses(draft)).toEqual(['Not ready']);
      expect(messages(draft)).toEqual([
        'jane.doe@acme.com already has an account',
      ]);
    });

    it("Send puts the server's row errors on the rows they name, and marks nothing sent", async () => {
      const post = vi.fn<PostInvitations>(async (rows) => ({
        errors: [
          {
            rowId: rows[1].id,
            field: 'groups',
            message: "You can't assign Electronics",
          },
        ],
      }));
      const { grid, send } = setup(undefined, fakeLookup(), post);
      const [, bo] = grid.api.importRows([
        ann,
        { ...ann, email: 'cy@acme.com' },
      ]);

      const refused = [
        { rowId: bo, field: 'groups', message: "You can't assign Electronics" },
      ];
      expect(await send()).toEqual({ errors: refused, saved: 0 });
      expect(grid.errorList.value).toEqual(refused);
      expect(grid.dirtyCount.value).toBe(2);
    });

    it("a failed send is the grid's network error, and nothing is marked sent", async () => {
      const post = vi.fn<PostInvitations>(async () => {
        throw new TypeError('Failed to fetch');
      });
      const { grid, send } = setup(undefined, fakeLookup(), post);
      grid.api.importRows([ann]);

      expect(await send()).toEqual({
        errors: [{ rowId: '', field: 'network', message: 'Save failed' }],
        saved: 0,
      });
      expect(grid.dirtyCount.value).toBe(1);
    });

    it('after a send, its emails are looked up again: a repeat is a pending invitation', async () => {
      // The server: a sent email becomes a pending invitation.
      const pending = new Set<string>();
      const lookupTaken = vi.fn<LookupTaken>(async (emails) =>
        emails.flatMap((email) =>
          pending.has(email) ? [{ email, reason: 'pending' as const }] : [],
        ),
      );
      const post = vi.fn<PostInvitations>(async (rows) => {
        for (const row of rows) {
          pending.add(row.email);
        }
        return { stored: rows.length };
      });
      const { draft, grid, send } = setup(undefined, lookupTaken, post);
      grid.api.importRows([ann]);
      expect(await send()).toMatchObject({ errors: [], saved: 1 });
      expect(draft.rows()).toEqual([]);

      grid.api.importRows([ann]);
      await draft.settle();
      expect(statuses(draft)).toEqual(['Not ready']);
      expect(messages(draft)).toEqual([
        'ann@acme.com already has a pending invitation',
      ]);
      expect(lookupTaken.mock.calls).toEqual([
        [['ann@acme.com']],
        [['ann@acme.com']],
      ]);
    });

    it('a second send posts and counts only the rows added since the first', async () => {
      const { draft, grid, send, post } = setup();
      grid.api.importRows([ann]);
      expect(await send()).toEqual({
        errors: [],
        saved: 1,
        consumed: [expect.any(String)],
      });
      const [cy] = grid.api.importRows([{ ...ann, email: 'cy@acme.com' }]);

      expect(await send()).toEqual({ errors: [], saved: 1, consumed: [cy] });
      expect(post.mock.calls[1]).toEqual([
        [{ id: cy, ...ann, email: 'cy@acme.com', groups: null }],
      ]);
      expect(draft.rows()).toEqual([]);
      expect(grid.dirtyCount.value).toBe(0);
    });

    it('sent rows leave the draft for good: no unsent change, no undo, not stored', async () => {
      const store = memoryStore();
      const { draft, grid, send } = setup(store);
      grid.api.importRows([ann, { ...ann, email: 'cy@acme.com' }]);
      grid.editCell({ rowId: draft.rows()[1].id, colId: 'firstName' }, 'Cyrus');

      await send();
      expect(grid.saveResult.value).toMatchObject({ saved: 2 });
      expect(draft.rows()).toEqual([]);
      expect(grid.dirtyCount.value).toBe(0);
      expect(grid.undo()).toBe(false);
      expect(store.saved?.rows).toEqual([]);
    });

    it('a sent row deleted while Send waits for the server is not an unsent delete', async () => {
      const answered = Promise.withResolvers<void>();
      const post = vi.fn<PostInvitations>(async (rows) => {
        await answered.promise;
        return { stored: rows.length };
      });
      const { draft, grid, personDeletes, send } = setup(
        undefined,
        fakeLookup(),
        post,
      );
      const [id] = grid.api.importRows([ann]);
      const sending = send();
      await vi.waitFor(() => expect(post).toHaveBeenCalled());
      personDeletes([id]);
      answered.resolve();

      expect(await sending).toMatchObject({ saved: 1 });
      expect(draft.rows()).toEqual([]);
      expect(grid.dirtyCount.value).toBe(0);
    });

    it("an agent's whole-line row is looked up by the email it splits into", async () => {
      const { draft } = setup();
      await draft.add([{ email: 'jane.doe@acme.com Jane Doe Viewer' }]);

      expect(draft.rows()[0]).toMatchObject({ email: 'jane.doe@acme.com' });
      expect(messages(draft)).toEqual([
        'jane.doe@acme.com already has an account',
      ]);
    });
  });

  describe('agent proposed', () => {
    async function proposed() {
      const s = setup();
      const [tom] = s.grid.api.importRows([TOM_LINE]);
      await s.draft.update([{ id: tom, ...tomFixed }]);
      return { ...s, tom };
    }

    it('an agent resolving a needs-review row marks it and blocks Send', async () => {
      const { draft, send, post } = await proposed();
      expect(statuses(draft)).toEqual(['Agent proposed']);
      expect(await send()).toMatchObject({ saved: 0 });
      expect(post).not.toHaveBeenCalled();
    });

    it('a person confirming it unblocks Send', async () => {
      const { draft, send, tom } = await proposed();
      draft.confirm(tom);
      expect(statuses(draft)).toEqual(['Ready']);
      expect(await send()).toMatchObject({ errors: [], saved: 1 });
    });

    it('a person editing it in the grid clears the mark', async () => {
      const { draft, grid, tom } = await proposed();
      grid.editCell({ rowId: tom, colId: 'firstName' }, 'Thomas');
      expect(statuses(draft)).toEqual(['Ready']);
    });

    it('an agent editing a row that did not need review does not mark it', async () => {
      const { draft, grid } = setup();
      const [id] = grid.api.importRows([ann]);
      await draft.update([{ id, firstName: 'Anne' }]);
      expect(statuses(draft)).toEqual(['Ready']);
    });

    it('an agent cannot delete it and swap in an unmarked copy; a person can delete it', async () => {
      const { draft, tom, grid, personDeletes } = await proposed();
      expect(() => draft.remove([tom])).toThrow(/agent proposed/i);
      expect(grid.rows.value).toHaveLength(1);
      personDeletes([tom]);
      expect(grid.rows.value).toHaveLength(0);
    });
  });

  it('an agent cannot delete a row that needs review; nothing is deleted', async () => {
    const { draft, grid } = setup();
    const ids = await draft.add([ann, TOM_LINE]);
    expect(() => draft.remove(ids)).toThrow(/need review/i);
    expect(grid.rows.value).toHaveLength(2);
  });

  it('re-checks after a person deletes: the surviving duplicate becomes ready', async () => {
    const { draft, grid, personDeletes } = setup();
    const [, second] = grid.api.importRows([ann, ann]);
    await draft.settle();
    expect(statuses(draft)).toEqual(['Ready', 'Not ready']);
    personDeletes([second]);
    expect(statuses(draft)).toEqual(['Ready']);
  });

  describe('kept in its store', () => {
    it('saves the rows and the agent-proposed ids after every write', async () => {
      const store = memoryStore();
      const { draft, grid } = setup(store);
      const [annId, tom] = grid.api.importRows([ann, TOM_LINE]);
      expect(store.saved).toEqual({
        rows: [
          expect.objectContaining({ id: annId, email: 'ann@acme.com' }),
          expect.objectContaining({ id: tom }),
        ],
        agentProposed: [],
      });

      await draft.update([{ id: tom, ...tomFixed }]);
      expect(store.saved?.agentProposed).toEqual([tom]);

      draft.confirm(tom);
      expect(store.saved?.agentProposed).toEqual([]);
    });

    it('restores with fresh ids; an agent-proposed row still blocks Send', async () => {
      const store = memoryStore({
        rows: [
          { id: 'old-ann', ...ann },
          { id: 'old-tom', ...tomFixed },
        ],
        agentProposed: ['old-tom'],
      });
      const { draft, send } = setup(store);
      draft.resume();
      await draft.settle();

      const restored = draft.rows();
      expect(restored.map((r) => r.email)).toEqual([
        'ann@acme.com',
        'tom@acme.com',
      ]);
      expect(restored.map((r) => r.id)).not.toContain('old-ann');
      expect(restored.map((r) => r.id)).not.toContain('old-tom');
      expect(statuses(draft)).toEqual(['Ready', 'Agent proposed']);
      expect(await send()).toMatchObject({ saved: 0 });
      expect(store.saved?.agentProposed).toEqual([restored[1].id]);

      draft.confirm(restored[1].id);
      expect(await send()).toMatchObject({ errors: [], saved: 2 });
    });

    it('restores only once', () => {
      const store = memoryStore({
        rows: [{ id: 'old-ann', ...ann }],
        agentProposed: [],
      });
      const { draft } = setup(store);
      draft.resume();
      draft.resume();
      expect(draft.rows()).toHaveLength(1);
    });
  });

  describe('unmapped table', () => {
    // One known header (Work Email) makes the first line a header row; the
    // other three have no match, so the paste is held.
    const PASTE = [
      'Work Email\tNom\tApellido\tAccess',
      'ann@acme.com\tAnn\tLee\tViewer',
    ].join('\n');

    it('holds a paste it cannot match and inserts nothing', () => {
      const { draft } = setup();
      const { rows, outcome } = draft.paste(PASTE, { autoMatch: true });
      expect(rows).toEqual([]);
      expect(describeOutcome(outcome, 'paste')).toBe(
        'The paste needs a column mapping before it enters the draft.',
      );
      expect(draft.held.value?.table.headers).toEqual([
        'Work Email',
        'Nom',
        'Apellido',
        'Access',
      ]);
      expect(draft.held.value?.mapping).toEqual(['email', null, null, null]);
    });

    it('the agent proposes, a person applies, and the rows enter the draft', async () => {
      const { draft } = setup();
      draft.paste(PASTE, { autoMatch: true });

      expect(
        draft.proposeMapping(['email', 'firstName', 'lastName', 'role']),
      ).toEqual([]);
      expect(draft.held.value?.agentColumns).toEqual([0, 1, 2, 3]);
      draft.setMappingColumn(3, 'role');
      expect(draft.held.value?.agentColumns).toEqual([0, 1, 2]);

      const outcome = await draft.applyMapping();
      expect(outcome).toEqual({
        kind: 'added',
        added: 1,
        ignored: [],
        errors: 0,
      });
      expect(describeOutcome(outcome, 'mapping')).toBe(
        'Added 1 row from the mapped table; 0 errors to fix.',
      );
      expect(draft.held.value).toBeNull();
      expect(statuses(draft)).toEqual(['Ready']);
    });

    it('refuses to apply an incomplete mapping and rejects a mapping that does not fit', () => {
      const { draft } = setup();
      expect(() => draft.proposeMapping([])).toThrow(/no table waiting/i);
      draft.paste(PASTE, { autoMatch: true });
      expect(() => draft.applyMapping()).toThrow(/No column for First Name/);
      expect(() => draft.proposeMapping(['email'])).toThrow(/4 columns/);
      expect(() => draft.proposeMapping(['email', 'mail', null, null])).toThrow(
        /unknown template column "mail"/i,
      );
    });

    it('a template-shaped body pastes by the template’s columns, whatever the grid shows', () => {
      // This grid shows no columns at all.
      const { draft } = setup();
      expect(
        draft.paste('ann@acme.com\tAnn\tLee\tViewer\tApparel', {
          autoMatch: true,
        }).rows,
      ).toEqual([
        {
          email: 'ann@acme.com',
          firstName: 'Ann',
          lastName: 'Lee',
          role: 'Viewer',
          groups: 'Apparel',
        },
      ]);
    });

    it('a header paste goes back to the grid, naming the ignored columns', () => {
      const { draft, grid } = setup();
      const { rows, outcome } = draft.paste(
        'Email\tFirst name\tLast name\tRole\tNotes\nann@acme.com\tAnn\tLee\tViewer\tvip',
        { autoMatch: true },
      );
      expect(rows).toEqual([
        {
          email: 'ann@acme.com',
          firstName: 'Ann',
          lastName: 'Lee',
          role: 'Viewer',
        },
      ]);
      expect(grid.rows.value).toHaveLength(0);
      expect(describeOutcome(outcome, 'paste')).toBe(
        'Added 1 row from the paste. Ignored columns: Notes.',
      );
    });
  });

  describe('switching profile', () => {
    // As vn.lead@acme.com: three roles and two groups.
    const SCOPED: InviteVocabulary = {
      ...TEST_VOCABULARY,
      assignable: {
        roles: ['Assessment Manager', 'Responder', 'Viewer'],
        groups: ['Apparel', 'Vietnam Suppliers'],
      },
    };
    // As ops@acme.com: no group choice at all.
    const UNGROUPED: InviteVocabulary = {
      ...TEST_VOCABULARY,
      assignable: { roles: ['Responder', 'Viewer'], groups: [] },
      groupsColumn: false,
    };
    const values = (draft: InviteDraft) =>
      draft.rows().map(({ status: _status, ...row }) => row);

    it('turns rows outside the new scope not ready with their values unchanged, and ready again on the way back', async () => {
      const { draft, vocabulary, lookupTaken } = setup();
      await draft.add([
        { ...ann, groups: 'Electronics' },
        { ...ann, email: 'cy@acme.com', groups: 'Apparel' },
        { ...ann, email: 'di@acme.com', role: 'Account Admin' },
      ]);
      const before = values(draft);
      expect(statuses(draft)).toEqual(['Ready', 'Ready', 'Ready']);
      const asked = lookupTaken.mock.calls.length;

      vocabulary.value = SCOPED;
      await nextTick();
      expect(statuses(draft)).toEqual(['Not ready', 'Ready', 'Not ready']);
      expect(
        draft.errors().map(({ field, message }) => [field, message]),
      ).toEqual([
        ['groups', "You can't assign Electronics"],
        ['role', "You can't assign Account Admin"],
      ]);
      expect(values(draft)).toEqual(before);

      vocabulary.value = TEST_VOCABULARY;
      await nextTick();
      expect(statuses(draft)).toEqual(['Ready', 'Ready', 'Ready']);
      expect(values(draft)).toEqual(before);
      // Whether an email is taken does not depend on who asks.
      expect(lookupTaken.mock.calls.length).toBe(asked);
    });

    it('with no group choice, a row with groups is not ready', async () => {
      const { draft, vocabulary } = setup();
      await draft.add([
        { ...ann, groups: 'Apparel' },
        { ...ann, email: 'cy@acme.com' },
      ]);

      vocabulary.value = UNGROUPED;
      await nextTick();
      expect(statuses(draft)).toEqual(['Not ready', 'Ready']);
      expect(messages(draft)).toEqual(["You can't assign Apparel"]);
      expect(draft.rows()[0].groups).toBe('Apparel');
    });
  });

  describe('importing a table', () => {
    const FILE = { file: 'people.xlsx' };

    it('adds a table whose headers match, naming ignored columns and errors left', async () => {
      const { draft } = setup();
      const outcome = await draft.importTable(
        {
          headers: ['Email', 'First Name', 'Last Name', 'Role', 'Notes'],
          rows: [
            ['ann@acme.com', 'Ann', 'Lee', 'Viewer', 'vip'],
            ['jane.doe@acme.com', 'Jane', 'Doe', 'Viewer', ''],
          ],
        },
        { autoMatch: true },
      );
      expect(outcome).toEqual({
        kind: 'added',
        added: 2,
        ignored: ['Notes'],
        errors: 1,
      });
      expect(statuses(draft)).toEqual(['Ready', 'Not ready']);
      expect(describeOutcome(outcome, FILE)).toBe(
        'Added 2 rows from people.xlsx; 1 error to fix. Ignored columns: Notes.',
      );
    });

    it('holds a table missing a template column and adds nothing; Apply adds it', async () => {
      const { draft } = setup();
      const outcome = await draft.importTable(
        {
          headers: ['Email', 'Given name', 'Surname', 'Access'],
          rows: [['cy@acme.com', 'Cy', 'Ng', 'Viewer']],
        },
        { autoMatch: true },
      );
      expect(outcome).toEqual({ kind: 'held' });
      expect(draft.rows()).toEqual([]);
      expect(draft.held.value?.mapping).toEqual([
        'email',
        'firstName',
        'lastName',
        null,
      ]);
      expect(describeOutcome(outcome, FILE)).toBe(
        'people.xlsx needs a column mapping before it enters the draft.',
      );

      expect(draft.held.value?.problems).toEqual(['No column for Role']);
      expect(() => draft.applyMapping()).toThrow('No column for Role');

      draft.setMappingColumn(3, 'role');
      expect(draft.held.value?.problems).toEqual([]);
      expect(await draft.applyMapping()).toMatchObject({
        kind: 'added',
        added: 1,
      });
      expect(draft.rows().map((r) => r.email)).toEqual(['cy@acme.com']);
    });

    it('holds even a matching table, unmatched, when auto-match is off', async () => {
      const { draft } = setup();
      const outcome = await draft.importTable(
        {
          headers: ['Email', 'First Name', 'Last Name', 'Role'],
          rows: [['ann@acme.com', 'Ann', 'Lee', 'Viewer']],
        },
        { autoMatch: false },
      );
      expect(outcome).toEqual({ kind: 'held' });
      expect(draft.rows()).toEqual([]);
      expect(draft.held.value?.mapping).toEqual([null, null, null, null]);
    });
  });
});
