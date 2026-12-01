import { flushPromises, mount } from '@vue/test-utils';
import { ROW_HEIGHT } from 'composables/useDataGrid';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { nextTick } from 'vue';
import DataGrid from './DataGrid';
import type { VueWrapper } from '@vue/test-utils';
import type { GridColumn } from 'utils/gridApi';

// A cell lives inside the grid that owns its selection and rows, so the
// multi-choice editor is driven through a mounted `DataGrid`.
const COLUMNS: Array<GridColumn> = [
  {
    id: 'name',
    title: 'Name',
    editor: 'text',
    paste: true,
    export: true,
    validate: () => null,
  },
  {
    id: 'groups',
    title: 'Groups',
    editor: 'choices',
    choicesFor: (row) =>
      row.name === 'Admin'
        ? []
        : ['Vietnam Suppliers', 'Apparel', 'Electronics'],
    paste: true,
    export: true,
    validate: () => null,
  },
];

const DATA = [
  { id: 'r1', name: 'Ana', groups: '' },
  { id: 'r2', name: 'Bo', groups: 'Electronics; Mars' },
  { id: 'r3', name: 'Admin', groups: 'Apparel' },
  { id: 'r4', name: 'Admin', groups: '' },
];

let wrapper: VueWrapper | null = null;

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
});

async function mountGrid() {
  const onUserEdit = vi.fn();
  // The page area the grid fills: 20 rows tall, toolbar and header included.
  // A one-row grid track sizes the div `mount` adds, so `h-full` resolves.
  const viewport = document.createElement('div');
  viewport.style.display = 'grid';
  viewport.style.gridTemplateRows = '100%';
  viewport.style.height = `${20 * ROW_HEIGHT}px`;
  document.body.append(viewport);
  wrapper = mount(DataGrid, {
    attachTo: viewport,
    props: {
      columns: COLUMNS,
      data: DATA,
      onSave: vi.fn(async () => ({ errors: [], saved: 0 })),
      onUserEdit,
      title: 'Grid',
      exportFilename: 'grid.csv',
    },
  });
  await nextTick();
  return { w: wrapper, onUserEdit };
}

function cell(w: VueWrapper, rowId: string) {
  return w.get(`[data-row-id="${rowId}"][data-col-id="groups"]`);
}

/** The open menu's options, in the portal at the end of the body. */
function options(): Array<HTMLElement> {
  return [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
}

async function open(w: VueWrapper, rowId: string): Promise<Array<HTMLElement>> {
  await cell(w, rowId).trigger('dblclick');
  await flushPromises();
  return options();
}

const labels = (list: Array<HTMLElement>) =>
  list.map((o) => o.textContent?.trim());
const picked = (list: Array<HTMLElement>) =>
  labels(list.filter((o) => o.getAttribute('aria-selected') === 'true'));

async function pick(label: string) {
  options()
    .find((o) => o.textContent?.trim() === label)
    ?.click();
  await flushPromises();
}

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

describe('GridCell multi-choice editor', () => {
  it('opens with the row’s choices and the cell’s current picks checked', async () => {
    const { w } = await mountGrid();
    const options = await open(w, 'r2');

    // "Mars" is no longer offered, so it is listed last, still checked, to be unpicked.
    expect(labels(options)).toEqual([
      'Vietnam Suppliers',
      'Apparel',
      'Electronics',
      'Mars',
    ]);
    expect(picked(options)).toEqual(['Electronics', 'Mars']);
  });

  it('keeps the menu open between picks and commits them joined when it closes', async () => {
    const { w, onUserEdit } = await mountGrid();
    await open(w, 'r1');
    await pick('Apparel');
    await pick('Electronics');

    expect(picked(options())).toEqual(['Apparel', 'Electronics']);
    expect(onUserEdit).not.toHaveBeenCalled();

    await pressEscape();
    expect(options()).toEqual([]);
    expect(w.find('[data-grid-editor]').exists()).toBe(false);
    expect(cell(w, 'r1').text()).toBe('Apparel; Electronics');
    expect(onUserEdit).toHaveBeenCalledTimes(1);
    expect(onUserEdit).toHaveBeenCalledWith(['r1']);
  });

  it('writes nothing when the menu closes with the picks unchanged', async () => {
    const { w, onUserEdit } = await mountGrid();
    await open(w, 'r2');
    await pressEscape();

    expect(w.find('[data-grid-editor]').exists()).toBe(false);
    expect(cell(w, 'r2').text()).toBe('Electronics; Mars');
    expect(onUserEdit).not.toHaveBeenCalled();
  });

  it('opens no editor on a row whose list is empty, and keeps its value', async () => {
    const { w, onUserEdit } = await mountGrid();
    const options = await open(w, 'r3');

    expect(options).toEqual([]);
    expect(w.find('[data-grid-editor]').exists()).toBe(false);
    expect(cell(w, 'r3').text()).toBe('Apparel');
    expect(onUserEdit).not.toHaveBeenCalled();

    // The grid is not stuck editing: the next row's editor opens.
    expect(labels(await open(w, 'r1'))).toHaveLength(3);
  });

  it('shows a muted dash in an empty cell whose row has nothing to pick', async () => {
    const { w } = await mountGrid();

    const dash = cell(w, 'r4').get('span');
    expect(dash.text()).toBe('—');
    expect(dash.classes()).toContain('text-muted');
    expect(cell(w, 'r1').text()).toBe('');
  });
});
