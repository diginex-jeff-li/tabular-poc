import { flushPromises, mount } from '@vue/test-utils';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser/context';
import BulkInviteUsers from './BulkInviteUsers';
import type { VueWrapper } from '@vue/test-utils';
import type { DevProfile, InviteVocabulary } from 'contracts';

// The "Signed in as" switcher on the page, in a real browser: what each
// seeded profile may assign comes from a fake API shaped like the server's.

type Bridge = {
  call: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
};
type RowView = { id: string; groups: string | null; status: string };

const KNOWN = {
  roles: [
    'Account Admin',
    'Assessment Manager',
    'Responder',
    'User Admin',
    'Viewer',
  ],
  groups: [
    'Apparel',
    'Bangladesh Suppliers',
    'Electronics',
    'Vietnam Suppliers',
  ],
};
const GROUP_MEMBER_ROLES = KNOWN.roles.filter((r) => r !== 'Account Admin');
const VOCABULARIES: Record<string, InviteVocabulary> = {
  'admin@acme.com': {
    known: KNOWN,
    assignable: KNOWN,
    groupMemberRoles: GROUP_MEMBER_ROLES,
    groupsColumn: true,
  },
  'vn.lead@acme.com': {
    known: KNOWN,
    assignable: {
      roles: ['Assessment Manager', 'Responder', 'Viewer'],
      groups: ['Apparel', 'Vietnam Suppliers'],
    },
    groupMemberRoles: GROUP_MEMBER_ROLES,
    groupsColumn: true,
  },
  'ops@acme.com': {
    known: KNOWN,
    assignable: { roles: ['Responder', 'Viewer'], groups: [] },
    groupMemberRoles: GROUP_MEMBER_ROLES,
    groupsColumn: false,
  },
};
const PROFILES: Array<DevProfile> = [
  { id: 'admin@acme.com', label: 'Ada Admin (Account Admin)' },
  { id: 'ops@acme.com', label: 'Olu Ops (User Admin)' },
  { id: 'vn.lead@acme.com', label: 'Vu Lead (Assessment Manager)' },
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** The API; every email is free. Records who asked. */
const server = vi.fn(async (input: unknown, init?: RequestInit) => {
  const url = String(input);
  const profile = new Headers(init?.headers).get('x-profile-id') ?? '';
  if (url === '/api/dev/profiles') {
    return json(PROFILES);
  }
  if (url === '/api/me/invite-options') {
    return profile in VOCABULARIES
      ? json(VOCABULARIES[profile])
      : json({ message: `No profile ${profile}` }, 404);
  }
  if (url === '/api/profiles/lookup') {
    return json([]);
  }
  return json({ message: 'Not found' }, 404);
});

const PROFILE_KEY = 'sc.invite-users.profile';
let wrapper: VueWrapper | null = null;

beforeEach(() => {
  vi.stubGlobal('fetch', server);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  localStorage.clear();
  vi.unstubAllGlobals();
  server.mockClear();
});

async function mountPage(signedInAs?: string) {
  if (signedInAs) {
    localStorage.setItem(PROFILE_KEY, signedInAs);
  }
  // A one-row grid track sizes the div `mount` adds, so `h-full` resolves.
  const viewport = document.createElement('div');
  viewport.style.display = 'grid';
  viewport.style.gridTemplateRows = '100%';
  viewport.style.height = '720px';
  document.body.append(viewport);
  wrapper = mount(BulkInviteUsers, { attachTo: viewport });
  const agent = await vi.waitFor(() => {
    if (!('scInvite' in window)) {
      throw new Error('Agent tools are not registered on window');
    }
    return window.scInvite as Bridge;
  });
  await vi.waitFor(() => wrapper.get('[data-testid="profile-switcher"]'));
  await flushPromises();
  return { w: wrapper, agent };
}

const switcher = (w: VueWrapper) =>
  w.get<HTMLSelectElement>('[data-testid="profile-switcher"]');

/** Picks a profile and waits until its vocabulary has reached the grid. */
async function signInAs(w: VueWrapper, profileId: string) {
  await switcher(w).setValue(profileId);
  await flushPromises();
}

/** Ctrl/Cmd+V of `text` with the grid's root focused. */
async function paste(w: VueWrapper, text: string) {
  // Only a focused document may write the clipboard.
  window.focus();
  (w.get('[data-slot="root"][tabindex]').element as HTMLElement).focus();
  await navigator.clipboard.writeText(text);
  await userEvent.paste();
  await flushPromises();
}

async function rows(agent: Bridge): Promise<Array<RowView>> {
  return (await agent.call('read_rows')).rows as Array<RowView>;
}

const cell = (w: VueWrapper, rowId: string, colId: string) =>
  w.get(`[data-row-id="${rowId}"][data-col-id="${colId}"]`);
const shownEmails = (w: VueWrapper) =>
  w.findAll('[data-row-id][data-col-id="email"]').map((c) => c.text());
const hasGroupsColumn = (w: VueWrapper) =>
  w.find('[data-header-id="groups"]').exists();
/** The open editor menu's options, in the portal at the end of the body. */
const menuOptions = () =>
  [...document.body.querySelectorAll('[role="option"]')].map((o) =>
    o.textContent?.trim(),
  );

async function pressEscape() {
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );
  await flushPromises();
}

/** A press and release on a cell: selects it. */
async function select(w: VueWrapper, rowId: string, colId: string) {
  cell(w, rowId, colId).element.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
    }),
  );
  window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
  await flushPromises();
}

/** The "Columns" menu's entries. */
async function columnsMenu(w: VueWrapper): Promise<Array<string>> {
  const button = w.findAll('button').find((b) => b.text() === 'Columns');
  await userEvent.click(button.element);
  await flushPromises();
  const entries = await vi.waitFor(() => {
    const items = [
      ...document.body.querySelectorAll('[role="menuitemcheckbox"]'),
    ];
    if (items.length === 0) {
      throw new Error('The Columns menu did not open');
    }
    return items.map((item) => item.textContent?.trim() ?? '');
  });
  await pressEscape();
  return entries;
}

const TWO_ROWS = [
  'Email\tFirst Name\tLast Name\tRole\tGroups',
  'ann@acme.com\tAnn\tLee\tViewer\tElectronics',
  'bo@acme.com\tBo\tKim\tViewer\tApparel',
].join('\n');

describe('BulkInviteUsers signed in as', () => {
  it('signs in as the stored profile, and falls back to admin@acme.com for one the server does not know', async () => {
    const first = await mountPage('vn.lead@acme.com');
    expect(switcher(first.w).element.value).toBe('vn.lead@acme.com');
    expect(server).toHaveBeenCalledWith('/api/me/invite-options', {
      headers: { 'x-profile-id': 'vn.lead@acme.com' },
    });
    first.w.unmount();
    wrapper = null;
    document.body.innerHTML = '';

    const { w } = await mountPage('nobody@acme.com');
    expect(switcher(w).element.value).toBe('admin@acme.com');
    expect(localStorage.getItem(PROFILE_KEY)).toBe('admin@acme.com');
  });

  it('a switch the server fails keeps the previous profile and says so', async () => {
    const { w, agent } = await mountPage();
    await paste(w, TWO_ROWS);
    server.mockResolvedValueOnce(json({ message: 'Internal error' }, 500));
    await signInAs(w, 'vn.lead@acme.com');

    expect(switcher(w).element.value).toBe('admin@acme.com');
    expect(localStorage.getItem(PROFILE_KEY)).toBe('admin@acme.com');
    expect(w.get('[role="alert"]').text()).toContain(
      "Couldn't sign in as vn.lead@acme.com",
    );
    expect((await rows(agent)).map((r) => r.status)).toEqual([
      'Ready',
      'Ready',
    ]);
  });

  it('after a first load fails, signing in as another profile shows the grid', async () => {
    server.mockResolvedValueOnce(json({ message: 'Internal error' }, 500));
    const viewport = document.createElement('div');
    viewport.style.height = '720px';
    document.body.append(viewport);
    wrapper = mount(BulkInviteUsers, { attachTo: viewport });
    await vi.waitFor(() =>
      expect(wrapper?.text()).toContain("Couldn't load the invite options"),
    );
    await vi.waitFor(() => wrapper.get('[data-testid="profile-switcher"]'));

    await signInAs(wrapper, 'vn.lead@acme.com');
    await vi.waitFor(() =>
      expect(wrapper?.find('[role="grid"]').exists()).toBe(true),
    );
    expect(wrapper.text()).not.toContain("Couldn't load the invite options");
  });

  it('keeps acting as the old profile until the new one has loaded', async () => {
    const { w, agent } = await mountPage();
    const { promise: answered, resolve: release } =
      Promise.withResolvers<void>();
    server.mockImplementationOnce(async () => {
      await answered;
      return json(VOCABULARIES['vn.lead@acme.com']);
    });
    await signInAs(w, 'vn.lead@acme.com');
    const lookupBy = async (email: string) => {
      server.mockClear();
      await agent.call('add_rows', {
        rows: [{ email, firstName: 'Cy', lastName: 'Ng', role: 'Viewer' }],
      });
      const [, init] = server.mock.calls.find(
        ([url]) => String(url) === '/api/profiles/lookup',
      );
      return new Headers(init?.headers).get('x-profile-id');
    };

    // In flight: still admin, for storage and for the server.
    expect(localStorage.getItem(PROFILE_KEY)).toBe('admin@acme.com');
    expect(await lookupBy('cy@acme.com')).toBe('admin@acme.com');

    release();
    await vi.waitFor(() =>
      expect(localStorage.getItem(PROFILE_KEY)).toBe('vn.lead@acme.com'),
    );
    expect(await lookupBy('dee@acme.com')).toBe('vn.lead@acme.com');
  });

  it('an older request for the same profile cannot undo the latest pick', async () => {
    const { w } = await mountPage();
    const held = () => {
      const gate = Promise.withResolvers<Response>();
      server.mockImplementationOnce(async () => gate.promise);
      return gate;
    };
    // vn.lead, then ops, then vn.lead again: three options requests in flight.
    const firstVn = held();
    const ops = held();
    const lastVn = held();
    await signInAs(w, 'vn.lead@acme.com');
    await signInAs(w, 'ops@acme.com');
    await signInAs(w, 'vn.lead@acme.com');

    // The first vn.lead request fails while the last one is still pending.
    firstVn.resolve(json({ message: 'Internal error' }, 500));
    await flushPromises();
    lastVn.resolve(json(VOCABULARIES['vn.lead@acme.com']));
    ops.resolve(json(VOCABULARIES['ops@acme.com']));

    await vi.waitFor(() =>
      expect(localStorage.getItem(PROFILE_KEY)).toBe('vn.lead@acme.com'),
    );
    expect(switcher(w).element.value).toBe('vn.lead@acme.com');
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });

  it('switching re-checks every row and changes none; the Role choices, the agent and the lookups follow', async () => {
    const { w, agent } = await mountPage();
    await paste(w, TWO_ROWS);
    const [ann, bo] = await rows(agent);
    expect([ann.status, bo.status]).toEqual(['Ready', 'Ready']);

    await signInAs(w, 'vn.lead@acme.com');
    expect(cell(w, ann.id, 'status').text()).toBe('Not ready');
    expect(cell(w, ann.id, 'groups').text()).toBe('Electronics');
    expect(cell(w, bo.id, 'status').text()).toBe('Ready');
    expect(await agent.call('validate')).toMatchObject({
      errors: [
        {
          id: ann.id,
          field: 'groups',
          message: "You can't assign Electronics",
        },
      ],
    });
    expect(await agent.call('get_invite_form')).toMatchObject({
      roles: ['Assessment Manager', 'Responder', 'Viewer'],
      groups: ['Apparel', 'Vietnam Suppliers'],
    });
    expect(localStorage.getItem(PROFILE_KEY)).toBe('vn.lead@acme.com');

    await cell(w, bo.id, 'role').trigger('dblclick');
    await flushPromises();
    expect(menuOptions()).toEqual([
      'Assessment Manager',
      'Responder',
      'Viewer',
    ]);
    await pressEscape();

    await cell(w, bo.id, 'groups').trigger('dblclick');
    await flushPromises();
    expect(menuOptions()).toEqual(['Apparel', 'Vietnam Suppliers']);
    await pressEscape();

    server.mockClear();
    await agent.call('add_rows', {
      rows: [
        {
          email: 'cy@acme.com',
          firstName: 'Cy',
          lastName: 'Ng',
          role: 'Viewer',
        },
      ],
    });
    expect(server).toHaveBeenCalledWith(
      '/api/profiles/lookup',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-profile-id': 'vn.lead@acme.com',
        }),
      }),
    );

    await signInAs(w, 'admin@acme.com');
    expect(cell(w, ann.id, 'status').text()).toBe('Ready');
  });

  it('without a group choice the Groups column goes, with its filter, and comes back without it', async () => {
    const { w, agent } = await mountPage();
    await paste(w, TWO_ROWS);
    const [ann, bo] = await rows(agent);
    await w.get('input[aria-label="Filter Groups"]').setValue('Elec');
    expect(shownEmails(w)).toEqual(['ann@acme.com']);

    await signInAs(w, 'ops@acme.com');
    expect(hasGroupsColumn(w)).toBe(false);
    expect(await columnsMenu(w)).not.toContain('Groups');
    expect(shownEmails(w)).toEqual(['ann@acme.com', 'bo@acme.com']);
    expect(cell(w, ann.id, 'status').text()).toBe('Not ready');
    expect(cell(w, bo.id, 'status').text()).toBe('Not ready');
    expect((await rows(agent)).map((r) => r.groups)).toEqual([
      'Electronics',
      'Apparel',
    ]);

    await signInAs(w, 'admin@acme.com');
    expect(hasGroupsColumn(w)).toBe(true);
    expect(await columnsMenu(w)).toContain('Groups');
    expect(
      w.get<HTMLInputElement>('input[aria-label="Filter Groups"]').element
        .value,
    ).toBe('');
    expect(shownEmails(w)).toEqual(['ann@acme.com', 'bo@acme.com']);
    expect(cell(w, ann.id, 'status').text()).toBe('Ready');
  });

  it('a grid that starts without Groups edits, pastes into and clears Groups once it appears', async () => {
    const { w, agent } = await mountPage('ops@acme.com');
    expect(hasGroupsColumn(w)).toBe(false);
    await paste(
      w,
      'Email\tFirst Name\tLast Name\tRole\nann@acme.com\tAnn\tLee\tViewer\nbo@acme.com\tBo\tKim\tViewer',
    );
    const [ann, bo] = await rows(agent);

    await signInAs(w, 'admin@acme.com');
    expect(hasGroupsColumn(w)).toBe(true);

    await cell(w, ann.id, 'groups').trigger('dblclick');
    await flushPromises();
    [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((o) => o.textContent?.trim() === 'Apparel')
      ?.click();
    await flushPromises();
    await pressEscape();
    expect(cell(w, ann.id, 'groups').text()).toBe('Apparel');

    await select(w, bo.id, 'groups');
    await paste(w, 'Electronics');
    expect(cell(w, bo.id, 'groups').text()).toBe('Electronics');

    await select(w, ann.id, 'groups');
    await w.get('[data-slot="root"][tabindex]').trigger('keydown', {
      key: 'Delete',
    });
    await flushPromises();
    expect((await rows(agent)).map((r) => r.groups)).toEqual([
      null,
      'Electronics',
    ]);
  });

  it('a paste without headers keeps its groups by the template, even with Groups not shown', async () => {
    const { w, agent } = await mountPage('ops@acme.com');
    await paste(w, 'x@acme.com\tXi\tLee\tViewer\tApparel');
    const [xi] = await rows(agent);
    expect(xi).toMatchObject({ groups: 'Apparel', status: 'Not ready' });

    await signInAs(w, 'admin@acme.com');
    expect(cell(w, xi.id, 'groups').text()).toBe('Apparel');
    expect(cell(w, xi.id, 'status').text()).toBe('Ready');
  });
});
