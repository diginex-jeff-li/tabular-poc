import { useEventListener } from '@vueuse/core';
import { computed, ref, shallowRef, watch } from 'vue';
import type { ColumnDrag } from './HeaderCell';
import type { ColumnVisibilityItem } from 'components/ColumnVisibilityMenu';
import type { GridColumn } from 'utils/gridApi';
import type { ComputedRef, Ref } from 'vue';

/** The checkbox column's id. It sits right after the pinned columns. */
export const SELECT_ID = '__select';

/** How far the pointer must travel before a header press becomes a move. */
const MOVE_THRESHOLD = 4;

/** `UTable`'s controlled column state, in TanStack's shapes. */
interface ColumnLayout {
  /** Pinned columns stay at the left edge while the grid scrolls sideways. */
  pinning: ComputedRef<{ left: Array<string>; right: Array<string> }>;
  columnOrder: Ref<Array<string>>;
  columnVisibility: Ref<Record<string, boolean>>;
  columnSizing: Ref<Record<string, number>>;
  /** Visible data column ids in screen order (no checkbox column). */
  colIds: ComputedRef<ReadonlyArray<string>>;
  /** A column's place among the header cells (`th`s), checkbox included; -1 when hidden. */
  thIndex: (colId: string) => number;
  /** The "Columns" menu's entries; pinned columns can't be hidden. */
  menu: ComputedRef<Array<ColumnVisibilityItem>>;
  setVisible: (colId: string, visible: boolean) => void;
  drag: ColumnDrag;
}

/**
 * `order` with the columns it lacks added, each right after the column
 * before it in `columns`; an unpinned column never goes before the
 * checkbox column.
 */
function withColumns(
  order: ReadonlyArray<string>,
  columns: ReadonlyArray<GridColumn>,
): Array<string> {
  const next = [...order];
  let at = 0;
  for (const column of columns) {
    const found = next.indexOf(column.id);
    if (found === -1) {
      if (!column.pinned) {
        at = Math.max(at, next.indexOf(SELECT_ID) + 1);
      }
      next.splice(at, 0, column.id);
      at += 1;
    } else {
      at = found + 1;
    }
  }
  return next;
}

/**
 * Column order, visibility and widths for one grid, held here (not in the
 * table) and lost on reload. Pinned columns and the checkbox column stay
 * first: only unpinned data columns move, and only between each other.
 * A header press that travels past `MOVE_THRESHOLD` and is released over
 * another movable header moves the pressed column to that header's place.
 *
 * The column list may change: a column that leaves is gone from the screen
 * and the menu but keeps its place, width and visibility for when it comes
 * back; a new column goes after the column before it in the list.
 */
export function useColumnLayout(
  columns: () => ReadonlyArray<GridColumn>,
): ColumnLayout {
  const present = computed(() => new Set(columns().map((c) => c.id)));
  const movable = computed(
    () => new Set(columns().flatMap((c) => (c.pinned ? [] : [c.id]))),
  );
  const columnOrder = ref(withColumns([SELECT_ID], columns()));
  watch(columns, (next) => {
    columnOrder.value = withColumns(columnOrder.value, next);
  });
  const columnVisibility = ref<Record<string, boolean>>({});
  const columnSizing = ref<Record<string, number>>({});
  const screenIds = computed(() =>
    columnOrder.value.filter(
      (id) =>
        (id === SELECT_ID || present.value.has(id)) &&
        columnVisibility.value[id] !== false,
    ),
  );

  function moveColumn(from: string, to: string) {
    const order = columnOrder.value;
    const next = order.filter((id) => id !== from);
    next.splice(order.indexOf(to), 0, from);
    columnOrder.value = next;
  }

  const pressed = shallowRef<{ colId: string; x: number } | null>(null);
  const over = ref<string | null>(null);
  useEventListener(
    window,
    'pointermove',
    (e: PointerEvent) => {
      const press = pressed.value;
      if (press && (e.buttons & 1) === 0) {
        // The release was lost (let go outside the page): no move.
        pressed.value = null;
        over.value = null;
        return;
      }
      if (!press || Math.abs(e.clientX - press.x) < MOVE_THRESHOLD) {
        return;
      }
      const id = (e.target as Element)
        .closest?.('[data-header-id]')
        ?.getAttribute('data-header-id');
      over.value =
        id && id !== press.colId && movable.value.has(id) ? id : null;
    },
    { passive: true },
  );
  useEventListener(window, 'pointerup', () => {
    if (pressed.value && over.value) {
      moveColumn(pressed.value.colId, over.value);
    }
    pressed.value = null;
    over.value = null;
  });

  return {
    pinning: computed(() => ({
      left: columns().flatMap((c) => (c.pinned ? [c.id] : [])),
      right: [] as Array<string>,
    })),
    columnOrder,
    columnVisibility,
    columnSizing,
    colIds: computed(() => screenIds.value.filter((id) => id !== SELECT_ID)),
    thIndex: (colId) => screenIds.value.indexOf(colId),
    menu: computed(() =>
      columns().map((c) => ({
        id: c.id,
        title: c.title,
        visible: columnVisibility.value[c.id] !== false,
        locked: c.pinned === true,
      })),
    ),
    setVisible(colId, visible) {
      columnVisibility.value = { ...columnVisibility.value, [colId]: visible };
    },
    drag: {
      over,
      start(colId, x) {
        pressed.value = { colId, x };
      },
    },
  };
}
