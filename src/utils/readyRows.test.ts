import { describe, expect, it } from 'vite-plus/test';
import { checkReadyRows } from './readyRows';
import { TEST_VOCABULARY } from './testVocabulary';
import type { EmailLookup } from './readyRows';
import type { InviteVocabulary } from 'contracts';

// The server's answers; every other email is free.
const ANSWERS: Record<string, EmailLookup> = {
  'jane.doe@acme.com': 'member',
  'tom.lee@acme.com': 'pending',
  'cy@acme.com': 'failed',
};
const existing = {
  get: (email: string) =>
    email === 'bo@acme.com' ? undefined : (ANSWERS[email] ?? 'free'),
};
const noneProposed: ReadonlySet<string> = new Set();
const row = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  email: `${id}@acme.com`,
  firstName: 'Ann',
  lastName: 'Lee',
  role: 'Viewer',
  groups: null as string | null,
  ...overrides,
});
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const TOM_LINE = { id: ID(1), email: 'Tom Lee tom@acme.com Owner' };

describe('checkReadyRows', () => {
  it('accepts valid rows with blank or several "; "-separated groups', () => {
    const check = checkReadyRows(
      [
        row(ID(1), { groups: '' }),
        row(ID(2), {
          email: 'b@acme.com',
          groups: 'Apparel;Electronics ; Vietnam Suppliers',
        }),
      ],
      TEST_VOCABULARY,
      existing,
      noneProposed,
    );
    expect(check.errors).toEqual([]);
    expect([check.statusOf(ID(1)), check.statusOf(ID(2))]).toEqual([
      'Ready',
      'Ready',
    ]);
  });

  it('flags the later copy of a duplicate email, case-insensitively, by row id', () => {
    const check = checkReadyRows(
      [
        row(ID(1), { email: 'a@acme.com' }),
        row(ID(2), { email: ' A@ACME.com ' }),
      ],
      TEST_VOCABULARY,
      existing,
      noneProposed,
    );
    expect(check.errors).toEqual([
      expect.objectContaining({
        rowId: ID(2),
        field: 'email',
        message: 'Duplicate of row 1',
      }),
    ]);
    expect([check.statusOf(ID(1)), check.statusOf(ID(2))]).toEqual([
      'Ready',
      'Not ready',
    ]);
  });

  it('flags emails the server has not cleared, worded by its answer', () => {
    const check = checkReadyRows(
      [
        row(ID(1), { email: 'Jane.Doe@acme.com' }),
        row(ID(2), { email: 'tom.lee@acme.com' }),
        row(ID(3), { email: 'ann@acme.com' }),
        row(ID(4), { email: 'bo@acme.com' }),
        row(ID(5), { email: 'cy@acme.com' }),
      ],
      TEST_VOCABULARY,
      existing,
      noneProposed,
    );
    expect(check.errors.map((e) => [e.rowId, e.field, e.message])).toEqual([
      [ID(1), 'email', 'jane.doe@acme.com already has an account'],
      [ID(2), 'email', 'tom.lee@acme.com already has a pending invitation'],
      [
        ID(5),
        'email',
        "Couldn't check whether cy@acme.com already has an account",
      ],
    ]);
    expect(check.statusOf(ID(3))).toBe('Ready');
    // No answer yet: not ready, with no error to show.
    expect(check.statusOf(ID(4))).toBe('Not ready');
  });

  it('flags the role and each unknown group name', () => {
    const check = checkReadyRows(
      [
        row(ID(1), {
          email: 'x@acme.com',
          role: 'Owner',
          groups: 'Apparel; Mars; Moon',
        }),
      ],
      TEST_VOCABULARY,
      existing,
      noneProposed,
    );
    expect(
      check.errors.map((e) => [
        e.field,
        e.message.startsWith('Unknown') ? e.message : '',
      ]),
    ).toEqual([
      ['role', ''],
      ['groups', 'Unknown group(s): Mars, Moon'],
    ]);
  });

  it("a known role or group the inviter may not assign is not ready: You can't assign <name>", () => {
    const viewerOnly: InviteVocabulary = {
      ...TEST_VOCABULARY,
      assignable: { roles: ['Viewer'], groups: ['Electronics'] },
    };
    const check = checkReadyRows(
      [row(ID(1), { role: 'Account Admin', groups: 'Apparel; Electronics' })],
      viewerOnly,
      existing,
      noneProposed,
    );
    expect(check.statusOf(ID(1))).toBe('Not ready');
    expect(check.errors).toEqual([
      {
        rowId: ID(1),
        field: 'role',
        message: "You can't assign Account Admin",
      },
      { rowId: ID(1), field: 'groups', message: "You can't assign Apparel" },
    ]);
  });

  describe('SC15-766: a role that administers groups cannot be in a group', () => {
    // As seeded: Account Admin has ADMINISTER_GROUPS.
    const seeded: InviteVocabulary = {
      ...TEST_VOCABULARY,
      groupMemberRoles: ['Assessment Manager', 'Responder', 'Viewer'],
    };
    const check = checkReadyRows(
      [
        row(ID(1), { role: 'Account Admin', groups: 'Apparel' }),
        row(ID(2), {
          email: 'b@acme.com',
          role: 'Account Admin',
          groups: '',
        }),
        row(ID(3), { email: 'c@acme.com', groups: 'Apparel' }),
      ],
      seeded,
      existing,
      noneProposed,
    );

    it("an Account Admin with groups is not ready: Account Admin can't be in a group", () => {
      expect(check.statusOf(ID(1))).toBe('Not ready');
      expect(check.errors).toEqual([
        {
          rowId: ID(1),
          field: 'groups',
          message: "Account Admin can't be in a group",
        },
      ]);
    });

    it('an Account Admin without groups is ready', () => {
      expect(check.statusOf(ID(2))).toBe('Ready');
    });

    it('a Viewer with groups is ready', () => {
      expect(check.statusOf(ID(3))).toBe('Ready');
    });
  });

  it('reports a needs-review line once, on its cell, instead of field errors', () => {
    const check = checkReadyRows(
      [TOM_LINE],
      TEST_VOCABULARY,
      existing,
      noneProposed,
    );
    expect(check.errors).toEqual([
      expect.objectContaining({
        rowId: ID(1),
        field: 'email',
        message: expect.stringMatching(/^Needs review/),
      }),
    ]);
    expect(check.statusOf(ID(1))).toBe('Needs review');
  });

  it('a row that needs review shows that before agent proposed', () => {
    const check = checkReadyRows(
      [TOM_LINE],
      TEST_VOCABULARY,
      existing,
      new Set([ID(1)]),
    );
    expect(check.statusOf(ID(1))).toBe('Needs review');
    expect(check.errors).toEqual([
      expect.objectContaining({
        message: expect.stringMatching(/^Needs review/),
      }),
    ]);
  });

  it('an otherwise valid agent-proposed row is not ready and blocks Send', () => {
    const check = checkReadyRows(
      [row(ID(1))],
      TEST_VOCABULARY,
      existing,
      new Set([ID(1)]),
    );
    expect(check.statusOf(ID(1))).toBe('Agent proposed');
    expect(check.errors).toEqual([
      expect.objectContaining({
        rowId: ID(1),
        field: 'status',
        message: 'Agent proposed: confirm or edit this row before sending',
      }),
    ]);
  });

  it('an agent-proposed row still reports its field errors', () => {
    const check = checkReadyRows(
      [row(ID(1), { role: 'Owner' })],
      TEST_VOCABULARY,
      existing,
      new Set([ID(1)]),
    );
    expect(check.statusOf(ID(1))).toBe('Agent proposed');
    expect(check.errors.map((e) => e.field)).toEqual(['status', 'role']);
  });

  it('a row the check did not see is not ready', () => {
    const check = checkReadyRows([], TEST_VOCABULARY, existing, noneProposed);
    expect(check.statusOf(ID(1))).toBe('Not ready');
  });
});
