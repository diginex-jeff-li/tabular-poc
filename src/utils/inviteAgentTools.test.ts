import { useDataGrid } from 'composables/useDataGrid';
import { normalizeInviteRow } from 'utils/draftRow';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { effectScope, nextTick, shallowRef } from 'vue';
import { z } from 'zod';
import { createInviteTools } from './inviteAgentTools';
import { createInviteDraft } from './inviteDraft';
import { TEST_VOCABULARY } from './testVocabulary';
import type { LookupTaken } from './inviteDraft';
import type { InviteVocabulary } from 'contracts';
import type { EffectScope } from 'vue';

// Tool contract only: names, schemas, argument handling and output shapes.
// The rules behind each tool are tested on the invite draft module. Each
// grid runs headless in its own scope, stopped after the test.
const scopes: Array<EffectScope> = [];

/** The server's lookup, answering on a later task: jane.doe has an account. */
const fakeLookup: LookupTaken = async (emails) => {
  await new Promise((resolve) => {
    setTimeout(resolve);
  });
  return emails
    .filter((email) => email === 'jane.doe@acme.com')
    .map((email) => ({ email, reason: 'member' as const }));
};

function setup(lookupTaken = fakeLookup) {
  const scope = effectScope();
  scopes.push(scope);
  // The signed-in profile's vocabulary; a test switches profile by setting it.
  const vocabulary = shallowRef(TEST_VOCABULARY);
  const { grid, draft } = scope.run(() => {
    const grid = useDataGrid({
      data: [],
      columns: [],
      onSave: vi.fn(),
      normalizeRow: (row) => normalizeInviteRow(row, vocabulary.value),
      onUserEdit: (ids) => draft.edited(ids),
    });
    const draft = createInviteDraft(() => grid.api, {
      vocabulary: () => vocabulary.value,
      lookupTaken,
    });
    return { grid, draft };
  });
  const tools = createInviteTools(draft, () => vocabulary.value);
  const call = (name: string, args: Record<string, unknown> = {}) =>
    tools.find((t) => t.name === name).execute(args) as Promise<
      Record<string, unknown>
    >;
  return { grid, draft, tools, call, vocabulary };
}

const person = {
  email: 'a@acme.com',
  firstName: 'Ann',
  lastName: 'Lee',
  role: 'Viewer',
};

describe('invite agent tools', () => {
  afterEach(() => {
    for (const scope of scopes.splice(0)) {
      scope.stop();
    }
  });

  it('offers no tool that sends invites, confirms a row or applies a column mapping', () => {
    expect(setup().tools.map((t) => t.name)).toEqual([
      'get_invite_form',
      'read_rows',
      'add_rows',
      'update_rows',
      'delete_rows',
      'validate',
      'read_pasted_table',
      'propose_column_mapping',
    ]);
  });

  it('add_rows accepts draft rows: any text per column, no extra keys, rules as hints', () => {
    const addRows = setup().tools.find((t) => t.name === 'add_rows');
    const item = (
      addRows.inputSchema as {
        properties: { rows: { items: Record<string, any> } };
      }
    ).properties.rows.items;

    expect(item.additionalProperties).toBe(false);
    expect(item.required ?? []).toEqual([]);
    expect(item.properties.email).not.toHaveProperty('format');
    expect(item.properties.role).not.toHaveProperty('enum');
    expect(item.properties.role.description).toContain('get_invite_form');
    expect(item.properties.groups.description).toContain('get_invite_form');
  });

  it('names no role or group in any tool contract: WebMCP fixes it at registration', () => {
    const contracts = JSON.stringify(
      setup().tools.map(({ execute: _execute, ...contract }) => contract),
    );
    const names = [
      ...TEST_VOCABULARY.known.roles,
      ...TEST_VOCABULARY.known.groups,
    ];
    expect(names.filter((name) => contracts.includes(name))).toEqual([]);
  });

  it('get_invite_form and the errors follow the vocabulary the getter returns now', async () => {
    const { call, vocabulary } = setup();
    await call('add_rows', { rows: [{ ...person, groups: 'Electronics' }] });
    expect(await call('get_invite_form')).toMatchObject({
      roles: TEST_VOCABULARY.assignable.roles,
      groups: TEST_VOCABULARY.assignable.groups,
    });
    expect(await call('validate')).toEqual({ totalErrors: 0, errors: [] });

    const scoped: InviteVocabulary = {
      ...TEST_VOCABULARY,
      assignable: {
        roles: ['Assessment Manager', 'Responder', 'Viewer'],
        groups: ['Apparel', 'Vietnam Suppliers'],
      },
    };
    vocabulary.value = scoped;
    await nextTick();

    expect(await call('get_invite_form')).toMatchObject({
      roles: ['Assessment Manager', 'Responder', 'Viewer'],
      groups: ['Apparel', 'Vietnam Suppliers'],
    });
    expect(await call('validate')).toMatchObject({
      totalErrors: 1,
      errors: [{ field: 'groups', message: "You can't assign Electronics" }],
    });
  });

  it('results match their outputSchema even when rows hold invalid data', async () => {
    const { tools, call } = setup();
    const added = await call('add_rows', {
      rows: [
        person,
        { email: 'bad', role: 'Owner', groups: 'Mars' },
        { firstName: 42 },
      ],
    });
    const [first, second] = (added as { added: Array<string> }).added;
    const updated = await call('update_rows', {
      rows: [
        { id: first, role: 'Owner' },
        { id: 'nope', role: 'Viewer' },
      ],
    });
    const deleted = await call('delete_rows', { ids: [second, 'gone'] });
    const read = await call('read_rows');

    expect(updated).toMatchObject({ updated: [first], missingIds: ['nope'] });
    expect(deleted).toMatchObject({ deleted: [second], missingIds: ['gone'] });
    const advertised = tools.filter((t) => t.outputSchema);
    expect(advertised.map((t) => t.name)).toEqual([
      'read_rows',
      'add_rows',
      'update_rows',
      'delete_rows',
    ]);
    const results: Record<string, unknown> = {
      read_rows: read,
      add_rows: added,
      update_rows: updated,
      delete_rows: deleted,
    };
    const matches = Object.fromEntries(
      advertised.map((tool) => [
        tool.name,
        z.fromJSONSchema(tool.outputSchema).safeParse(results[tool.name])
          .success,
      ]),
    );
    expect(matches).toEqual({
      read_rows: true,
      add_rows: true,
      update_rows: true,
      delete_rows: true,
    });
  });

  it("add_rows ignores agent-supplied ids and unknown fields, and returns the new rows' errors", async () => {
    const { grid, call } = setup();
    const result = await call('add_rows', {
      rows: [
        person,
        { ...person, id: 'forged', isAdmin: true, email: 'jane.doe@acme.com' },
      ],
    });

    const added = grid.rows.value[1];
    expect(added).not.toHaveProperty('isAdmin');
    expect(added.id).not.toBe('forged');
    expect(result.errors).toEqual([
      {
        id: added.id,
        field: 'email',
        message: 'jane.doe@acme.com already has an account',
      },
    ]);
  });

  it.each(['validate', 'read_rows'])(
    '%s waits for the lookup still running after a person pastes',
    async (tool) => {
      const { grid, call } = setup();
      grid.api.importRows([person, { ...person, email: 'jane.doe@acme.com' }]);
      const result = await call(tool);
      expect(result.errors).toEqual([
        {
          id: grid.rows.value[1].id,
          field: 'email',
          message: 'jane.doe@acme.com already has an account',
        },
      ]);
    },
  );

  it('add_rows still adds when the lookup fails, and says the account check did not run', async () => {
    const { grid, call, draft } = setup(async () => {
      throw new Error('offline');
    });
    const result = await call('add_rows', { rows: [person] });
    expect(grid.rows.value).toHaveLength(1);
    expect(result.errors).toEqual([
      {
        id: grid.rows.value[0].id,
        field: 'email',
        message: "Couldn't check whether a@acme.com already has an account",
      },
    ]);
    expect(draft.rows()[0].status).toBe('Not ready');
  });

  it('acts as the agent: update_rows marks a resolved line, delete_rows is refused for it', async () => {
    const { grid, call } = setup();
    await call('add_rows', { rows: [{ email: 'Tom Lee tom@acme.com Owner' }] });
    const tom = grid.rows.value[0].id;
    await call('update_rows', {
      rows: [{ id: tom, ...person, email: 'tom@acme.com', firstName: 'Tom' }],
    });

    const { rows } = await call('read_rows');
    expect(rows).toEqual([
      expect.objectContaining({ id: tom, status: 'Agent proposed' }),
    ]);
    await expect(call('delete_rows', { ids: [tom] })).rejects.toThrow(
      /agent proposed/i,
    );
  });

  it('rejects a call whose array argument is not an array', async () => {
    const { call } = setup();
    await expect(call('add_rows', { rows: 'Ann' })).rejects.toThrow(
      '"rows" must be an array',
    );
    await expect(
      call('propose_column_mapping', { mapping: 'email' }),
    ).rejects.toThrow('"mapping" must be an array');
  });

  it('read_pasted_table and propose_column_mapping expose the held table and fill its mapping', async () => {
    const { draft, call } = setup();
    expect(await call('read_pasted_table')).toEqual({ pending: false });

    const header = ['Employee ID', 'Work Email', 'Nom', 'Apellido', 'Access'];
    const body = Array.from({ length: 8 }, (_, i) => [
      `E${i}`,
      `p${i}@acme.com`,
      'Ann',
      'Lee',
      'Viewer',
    ]);
    draft.paste([header, ...body].map((r) => r.join('\t')).join('\n'), {
      autoMatch: true,
    });

    const read = await call('read_pasted_table');
    expect(read).toMatchObject({ pending: true, headers: header, rowCount: 8 });
    expect(read.sampleRows).toHaveLength(5);
    expect(read.problems).toContain('No column for Role');

    const mapping = [null, 'email', 'firstName', 'lastName', 'role'];
    expect(await call('propose_column_mapping', { mapping })).toEqual({
      mapping,
      problems: [],
      applied: false,
    });
    expect(draft.held.value?.mapping).toEqual(mapping);
    expect(await call('read_pasted_table')).toMatchObject({ problems: [] });
  });
});
