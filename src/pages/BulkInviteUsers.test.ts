import { flushPromises, mount } from '@vue/test-utils';
import ExcelJS from 'exceljs';
import { buildInviteWorkbook } from 'utils/inviteWorkbook';
import { TEST_VOCABULARY } from 'utils/testVocabulary';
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

type Bridge = {
  call: (name: string, args: Record<string, unknown>) => Promise<unknown>;
};

let wrapper: VueWrapper | null = null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/**
 * The API: the vocabulary, the switcher's profiles, jane.doe@acme.com has an
 * account, and every send is stored.
 */
const api = async (url: string, init?: RequestInit) => {
  if (url === '/api/me/invite-options') {
    return json(TEST_VOCABULARY);
  }
  if (url === '/api/dev/profiles') {
    return json([
      { id: 'admin@acme.com', label: 'Avery Admin (Account Admin)' },
    ]);
  }
  if (url === '/api/invitations') {
    const { rows } = JSON.parse(String(init?.body)) as { rows: Array<unknown> };
    return json({ stored: rows.length });
  }
  const { emails } = JSON.parse(String(init?.body)) as {
    emails: Array<string>;
  };
  return json(
    emails
      .filter((email) => email === 'jane.doe@acme.com')
      .map((email) => ({ email, reason: 'member' })),
  );
};
const server = vi.fn(api);

beforeEach(() => {
  vi.stubGlobal('fetch', server);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  // The page keeps its draft in localStorage; each test starts empty.
  localStorage.clear();
  vi.unstubAllGlobals();
  server.mockClear();
  server.mockImplementation(api);
});

/** Mounts the page in a sized area, as the app's layout gives it. */
function mountSized(): VueWrapper {
  // A one-row grid track sizes the div `mount` adds, so `h-full` resolves.
  const viewport = document.createElement('div');
  viewport.style.display = 'grid';
  viewport.style.gridTemplateRows = '100%';
  viewport.style.height = '800px';
  document.body.append(viewport);
  wrapper = mount(BulkInviteUsers, { attachTo: viewport });
  return wrapper;
}

async function mountPage() {
  mountSized();
  // The vocabulary loads, then the grid mounts; agent tools and the grid's
  // root listeners attach after that.
  const agent = await vi.waitFor(() => {
    if (!('scInvite' in window)) {
      throw new Error('Agent tools are not registered on window');
    }
    // Shape set by useAgentTools.
    return window.scInvite as Bridge;
  });
  await flushPromises();
  return { w: wrapper, agent };
}

const statusOf = (w: VueWrapper, rowId: string) =>
  w.get(`[data-row-id="${rowId}"][data-col-id="status"]`);
const button = (w: VueWrapper, label: string) =>
  w.findAll('button').find((b) => b.text() === label);
const emails = (w: VueWrapper) =>
  w.findAll('[data-col-id="email"]').map((cell) => cell.text());

/** Ctrl/Cmd+V of `text` with the grid focused. */
async function paste(w: VueWrapper, text: string) {
  // An earlier test file's frame may still hold the focus, and only the
  // focused document may write the clipboard.
  window.focus();
  (w.get('[data-slot="root"][tabindex]').element as HTMLElement).focus();
  await navigator.clipboard.writeText(text);
  await userEvent.paste();
  await flushPromises();
}

/** Picks `data` as people.xlsx in the hidden file input. */
async function importXlsx(w: VueWrapper, data: BlobPart) {
  await userEvent.upload(
    w.get('[data-testid="invite-import"]').element,
    new File([data], 'people.xlsx'),
  );
}

describe('BulkInviteUsers', () => {
  it('shows Status first, and an agent-resolved line waits for Confirm before Send passes', async () => {
    const { w, agent } = await mountPage();
    expect(w.findAll('th')[0].text()).toBe('Status');

    const { added } = (await agent.call('add_rows', {
      rows: [{ email: 'Tom Lee tom@acme.com Owner' }],
    })) as { added: Array<string> };
    await flushPromises();
    const [tom] = added;
    expect(statusOf(w, tom).text()).toBe('Needs review');

    await agent.call('update_rows', {
      rows: [
        {
          id: tom,
          email: 'tom@acme.com',
          firstName: 'Tom',
          lastName: 'Lee',
          role: 'Viewer',
        },
      ],
    });
    await flushPromises();
    expect(statusOf(w, tom).text()).toContain('Agent proposed');
    expect(statusOf(w, tom).get('button').text()).toBe('Confirm');

    await button(w, 'Send invites')?.trigger('click');
    await flushPromises();
    expect(w.text()).not.toContain('Stored');

    await statusOf(w, tom).get('button').trigger('click');
    expect(statusOf(w, tom).text()).toBe('Ready');

    await button(w, 'Send invites')?.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('Stored 1 invitation — no email sent');
  });

  it('pastes by header name, positionally past Status, or holds an unmapped table', async () => {
    const { w } = await mountPage();

    await paste(
      w,
      'E-mail\tGiven name\tSurname\tPermission\nann@acme.com\tAnn\tLee\tViewer',
    );
    await paste(w, 'bo@acme.com\tBo\tKim\tViewer');
    expect(emails(w)).toEqual(['ann@acme.com', 'bo@acme.com']);
    expect(w.findAll('[data-col-id="status"]').map((c) => c.text())).toEqual([
      'Ready',
      'Ready',
    ]);

    await paste(w, 'Email\tNotes\nzed@acme.com\thello');
    expect(button(w, 'Apply mapping')).toBeDefined();
    expect(emails(w)).toHaveLength(2);
  });

  it('imports an .xlsx through the hidden file input', async () => {
    const { w } = await mountPage();
    const data = await buildInviteWorkbook(TEST_VOCABULARY, [
      {
        email: 'cy@acme.com',
        firstName: 'Cy',
        lastName: 'Ng',
        role: 'Viewer',
        groups: null,
      },
    ]);
    await importXlsx(w, data);
    // ExcelJS reads the file over several macrotasks.
    await vi.waitFor(() => expect(emails(w)).toEqual(['cy@acme.com']));
    // The notice follows the server's answer for the new email.
    await vi.waitFor(() =>
      expect(w.text()).toContain(
        'Added 1 row from people.xlsx; 0 errors to fix.',
      ),
    );
  });

  it('holds an .xlsx whose columns don’t match the template for a column mapping, like a paste', async () => {
    const { w } = await mountPage();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('People');
    sheet.addRow(['Email', 'Given name', 'Surname', 'Access']);
    sheet.addRow(['cy@acme.com', 'Cy', 'Ng', 'Viewer']);
    const data = await workbook.xlsx.writeBuffer();
    await importXlsx(w, data);

    await vi.waitFor(() => expect(button(w, 'Apply mapping')).toBeDefined());
    expect(emails(w)).toEqual([]);
    expect(w.text()).toContain(
      'people.xlsx needs a column mapping before it enters the draft.',
    );
  });
});

describe('BulkInviteUsers undo', () => {
  /** ⌘Z on the grid root. */
  async function undo(w: VueWrapper) {
    w.get('[data-slot="root"][tabindex]').element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'z',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await flushPromises();
  }
  const firstName = (w: VueWrapper, rowId: string) =>
    w.get(`[data-row-id="${rowId}"][data-col-id="firstName"]`);

  it('never undoes an agent write or a Confirm; a person edit after them still undoes', async () => {
    const { w, agent } = await mountPage();
    await paste(w, 'bo@acme.com\tBo\tKim\tViewer');
    const [bo] = w
      .findAll('[data-col-id="email"]')
      .map((c) => c.attributes('data-row-id') ?? '');
    const { added } = (await agent.call('add_rows', {
      rows: [{ email: 'Tom Lee tom@acme.com Owner' }],
    })) as { added: Array<string> };
    const [tom] = added;
    await agent.call('update_rows', {
      rows: [
        {
          id: tom,
          email: 'tom@acme.com',
          firstName: 'Tom',
          lastName: 'Lee',
          role: 'Viewer',
        },
      ],
    });
    await flushPromises();
    expect(statusOf(w, tom).text()).toContain('Agent proposed');

    // The agent's writes emptied the history: the person's paste stays too.
    await undo(w);
    expect(emails(w)).toEqual(['bo@acme.com', 'tom@acme.com']);
    expect(statusOf(w, tom).text()).toContain('Agent proposed');

    await firstName(w, bo).trigger('dblclick');
    const input = firstName(w, bo).get('[data-grid-editor] input');
    await input.setValue('Bob');
    await input.trigger('keydown', { key: 'Enter' });
    await statusOf(w, tom).get('button').trigger('click');
    expect(statusOf(w, tom).text()).toBe('Ready');

    await undo(w);
    expect(firstName(w, bo).text()).toBe('Bo');
    expect(statusOf(w, tom).text()).toBe('Ready');
    await button(w, 'Send invites')?.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('Stored 2 invitations — no email sent');
  });

  it('undoes an .xlsx import in one step and keeps the undo steps before it', async () => {
    const { w } = await mountPage();
    await paste(w, 'bo@acme.com\tBo\tKim\tViewer');
    const data = await buildInviteWorkbook(TEST_VOCABULARY, [
      {
        email: 'cy@acme.com',
        firstName: 'Cy',
        lastName: 'Ng',
        role: 'Viewer',
        groups: null,
      },
    ]);
    await importXlsx(w, data);
    await vi.waitFor(() =>
      expect(emails(w)).toEqual(['bo@acme.com', 'cy@acme.com']),
    );

    await undo(w);
    expect(emails(w)).toEqual(['bo@acme.com']);
    await undo(w);
    expect(emails(w)).toEqual([]);
  });

  it('undoes an applied column mapping in one step and keeps the undo steps before it', async () => {
    const { w } = await mountPage();
    await paste(w, 'bo@acme.com\tBo\tKim\tViewer');
    await paste(
      w,
      'Email\tGiven name\tSurname\tAccess\nzed@acme.com\tZed\tAo\tViewer',
    );
    await w
      .get('select[aria-label="Template column for Access"]')
      .setValue('role');
    await button(w, 'Apply mapping')?.trigger('click');
    await flushPromises();
    expect(emails(w)).toEqual(['bo@acme.com', 'zed@acme.com']);

    await undo(w);
    expect(emails(w)).toEqual(['bo@acme.com']);
    await undo(w);
    expect(emails(w)).toEqual([]);
  });
});

describe('BulkInviteUsers draft in localStorage', () => {
  it('brings an unsent draft back after a reload, still waiting for Confirm', async () => {
    const first = await mountPage();
    const { added } = (await first.agent.call('add_rows', {
      rows: [
        {
          email: 'ann@acme.com',
          firstName: 'Ann',
          lastName: 'Lee',
          role: 'Viewer',
        },
        { email: 'Tom Lee tom@acme.com Owner' },
      ],
    })) as { added: Array<string> };
    await first.agent.call('update_rows', {
      rows: [
        {
          id: added[1],
          email: 'tom@acme.com',
          firstName: 'Tom',
          lastName: 'Lee',
          role: 'Viewer',
        },
      ],
    });
    await flushPromises();
    wrapper?.unmount();

    const { w } = await mountPage();
    expect(emails(w)).toEqual(['ann@acme.com', 'tom@acme.com']);
    // Without the stored agent-proposed mark, Tom would pass the Send gate.
    const statuses = () =>
      w.findAll('[data-col-id="status"]').map((cell) => cell.text());
    expect(statuses()).toEqual(['Ready', 'Agent proposedConfirm']);

    // The restored rows are unsent: Send is available and the gate holds.
    const send = () => button(w, 'Send invites');
    expect(send()?.attributes('disabled')).toBeUndefined();
    await send()?.trigger('click');
    await flushPromises();
    expect(w.text()).not.toContain('Stored');

    await w.get('[data-col-id="status"] button').trigger('click');
    expect(statuses()).toEqual(['Ready', 'Ready']);
    await send()?.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('Stored 2 invitations — no email sent');
  });

  it.each([
    ['an old shape', '{"version":0,"rows":"x"}'],
    ['broken JSON', '{"version":1,"rows":['],
  ])('starts empty when the stored draft is %s', async (_, raw) => {
    localStorage.setItem('sc.invite-users.draft', raw);
    const { w } = await mountPage();
    expect(emails(w)).toEqual([]);
  });
});

describe('BulkInviteUsers and the server', () => {
  it("loads admin@acme.com's vocabulary, and the server says which emails are taken", async () => {
    const { w } = await mountPage();
    expect(server).toHaveBeenCalledWith('/api/me/invite-options', {
      headers: { 'x-profile-id': 'admin@acme.com' },
    });

    await paste(w, 'jane.doe@acme.com\tJane\tDoe\tViewer');
    expect(w.find('[data-col-id="status"]').text()).toBe('Not ready');
    await vi.waitFor(() =>
      expect(w.html()).toContain('jane.doe@acme.com already has an account'),
    );
  });

  it('posts the rows as the signed-in profile; a refused row shows its error and nothing is marked sent', async () => {
    const { w } = await mountPage();
    await paste(
      w,
      'ann@acme.com\tAnn\tLee\tViewer\nbo@acme.com\tBo\tLee\tViewer',
    );
    await vi.waitFor(() =>
      expect(
        w.findAll('[data-col-id="status"]').map((cell) => cell.text()),
      ).toEqual(['Ready', 'Ready']),
    );
    const bo = w.findAll('[data-col-id="email"]')[1].attributes('data-row-id');
    const refusal = {
      status: 422,
      message: '1 problem(s) in the rows; nothing was stored',
      data: {
        errors: [{ rowId: bo, field: 'email', message: 'Refused by server' }],
      },
    };
    server.mockImplementation(async (url, init) =>
      url === '/api/invitations' ? json(refusal, 422) : api(url, init),
    );

    await button(w, 'Send invites')?.trigger('click');
    await vi.waitFor(() => expect(w.html()).toContain('Refused by server'));
    const post = server.mock.calls.find(([url]) => url === '/api/invitations');
    expect(post?.[1]?.headers).toMatchObject({
      'x-profile-id': 'admin@acme.com',
    });
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      rows: [
        expect.objectContaining({ email: 'ann@acme.com', groups: null }),
        expect.objectContaining({ id: bo, email: 'bo@acme.com' }),
      ],
    });
    expect(w.get('[role=status]').text()).toContain('2 changes');
    expect(w.text()).not.toContain('Stored');
  });

  it('shows a load error in place of the grid when the vocabulary does not load', async () => {
    server.mockResolvedValueOnce(json({ message: 'Internal error' }, 500));
    mountSized();
    await vi.waitFor(() =>
      expect(wrapper?.text()).toContain("Couldn't load the invite options"),
    );
    expect(wrapper.text()).toContain('500 Internal error');
    expect(wrapper.find('[role="grid"]').exists()).toBe(false);
  });
});
