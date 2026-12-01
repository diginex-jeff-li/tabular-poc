import { INVITE_FIELDS } from 'contracts';
import {
  applyColumnMapping,
  planPaste,
  planTable,
  tableMapping,
} from 'utils/columnMapping';
import { draftFields, needsReview } from 'utils/draftRow';
import { parseTsv } from 'utils/gridClipboard';
import { checkReadyRows, emailKey } from 'utils/readyRows';
import { shallowRef, watch } from 'vue';
import type {
  InviteDraftRow,
  InviteField,
  InviteVocabulary,
  TakenEmail,
} from 'contracts';
import type {
  ColumnMapping,
  TableMapping,
  UnmappedTable,
} from 'utils/columnMapping';
import type { GridApi, GridSaveError, GridSaveResponse } from 'utils/gridApi';
import type { SendOutcome } from 'utils/inviteApi';
import type { EmailLookup, InviteRowStatus } from 'utils/readyRows';
import type { ShallowRef } from 'vue';

/**
 * PROTOTYPE — the invite draft (CONTEXT.md): every rule about who may change
 * which rows, behind one interface. The page and the agent tools are thin
 * adapters over it; rows themselves live behind the `GridApi` seam
 * (`useDataGrid`'s `api`, whose `normalizeRow` runs `normalizeInviteRow` with
 * the page's vocabulary, so the grid normalizes every row the draft writes).
 *
 * Who writes:
 * - `add`, `update` and `remove` are the agent's writes (the grid's agent
 *   write: not undoable)
 * - a person writes in the grid, or brings a table through the grid's
 *   `importRows` (a person write: one undo step; `importTable` and
 *   `applyMapping` use it).
 *   Those writes reach the draft only through `edited`, so the grid's
 *   `onUserEdit` must call `edited`; that call runs the check after a
 *   person's write
 *
 * Rules it owns:
 * - every write is followed by a full check and repaint, then a save to the
 *   draft's store (if it has one)
 * - an agent resolving a needs-review row makes it agent proposed; a person
 *   confirming or editing the row clears that
 * - agent proposed travels with the rows: the store keeps it, and a restored
 *   row that was agent proposed still needs a person's Confirm
 * - an agent cannot delete a row that needs review or is agent proposed
 * - a paste or an imported table whose columns don't match is held as an
 *   unmapped table; the agent may propose a column mapping, only a person
 *   applies it
 * - every email in the draft is looked up on the server once
 *   (`lookupTaken`); until the answer arrives, or when the lookup fails,
 *   the row is not ready. A person's write is checked at once and again when
 *   the answer arrives; the agent's writes and a person's table wait for the
 *   answer first, and `settle` waits for every lookup still running
 * - the vocabulary is read on every check; when it changes (the person
 *   signs in as another profile) every row is checked again and none is
 *   changed: a value outside the new scope makes its row not ready
 * - a paste without headers is split by the template's columns, whatever
 *   columns the grid shows
 * - Send takes one fixed batch, the rows the grid hands over when it starts
 *   (its unsent rows): only that batch is checked and posted, and only when
 *   every row of it is ready, so edits made while it waits stay unsent; the
 *   server checks again and stores all of it or none
 */

export type DraftRowView = { id: string } & Record<
  InviteField,
  string | null
> & { status: InviteRowStatus };

/** An unmapped table waiting for a person to apply its column mapping. */
export interface HeldTable extends TableMapping {
  /** Columns whose mapping the agent proposed and no person has changed. */
  agentColumns: Array<number>;
}

/**
 * What a paste, an import or an applied column mapping did: rows added (with
 * the ignored columns and the errors left in the draft, null when the grid
 * has not written the rows yet), or the table held for a column mapping.
 */
export type TableOutcome =
  | { kind: 'held' }
  | {
      kind: 'added';
      added: number;
      ignored: Array<string>;
      errors: number | null;
    };

/** Where the table came from: a paste, an applied mapping, or a file. */
export type TableSource = 'paste' | 'mapping' | { file: string };

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function sourceName(source: TableSource, capital: boolean): string {
  if (typeof source !== 'string') {
    return source.file;
  }
  const noun = source === 'paste' ? 'paste' : 'mapped table';
  return `${capital ? 'The' : 'the'} ${noun}`;
}

/** The one sentence the page shows for an outcome. */
export function describeOutcome(
  outcome: TableOutcome,
  source: TableSource,
): string {
  if (outcome.kind === 'held') {
    return `${sourceName(source, true)} needs a column mapping before it enters the draft.`;
  }
  const { added, ignored, errors } = outcome;
  return (
    `Added ${count(added, 'row')} from ${sourceName(source, false)}` +
    (errors === null ? '.' : `; ${count(errors, 'error')} to fix.`) +
    (ignored.length > 0 ? ` Ignored columns: ${ignored.join(', ')}.` : '')
  );
}

type Row = Record<string, unknown>;

/** A saved draft: the grid's rows (with their ids) and which are agent proposed. */
export interface StoredDraft {
  rows: Array<{ id: string } & Row>;
  agentProposed: Array<string>;
}

/** Where the draft is kept between visits (localStorage on the page). */
export interface InviteDraftStore {
  restored: StoredDraft | null;
  save(rows: Array<Row>, agentProposed: Array<string>): void;
}

/** The server's lookup: which of these emails (at most 2,000) are taken. */
export type LookupTaken = (emails: Array<string>) => Promise<Array<TakenEmail>>;

/** Posts one batch of rows to the server, as the profile Send started with. */
export type PostInvitations = (
  rows: Array<InviteDraftRow>,
) => Promise<SendOutcome>;

const LOOKUP_LIMIT = 2000;

const emailsOf = (rows: ReadonlyArray<Row>) =>
  rows.map((row) => emailKey(row.email));

/** A paste without headers: cells by position onto the template's fields. */
function templateRows(text: string): Array<Row> {
  return parseTsv(text)
    .filter((cells) => cells.some((cell) => cell.trim()))
    .map((cells) =>
      Object.fromEntries(
        cells
          .slice(0, INVITE_FIELDS.length)
          .map((value, i) => [INVITE_FIELDS[i], value]),
      ),
    );
}

export function createInviteDraft(
  grid: () => GridApi | null,
  {
    vocabulary,
    lookupTaken,
    store,
  }: {
    /** Read on every check, so the draft follows the signed-in profile. */
    vocabulary: () => InviteVocabulary;
    lookupTaken: LookupTaken;
    store?: InviteDraftStore;
  },
) {
  let pending = store?.restored ?? null;
  const agentProposed = new Set<string>();
  const emailLookups = new Map<string, EmailLookup>();
  const lookups = new Map<string, Promise<void>>();
  let checked = checkReadyRows([], vocabulary(), emailLookups, agentProposed);
  const held: ShallowRef<HeldTable | null> = shallowRef(null);

  const api = (): GridApi => {
    const g = grid();
    if (!g) {
      throw new Error('Invite grid is not ready');
    }
    return g;
  };
  const rowById = (id: string) =>
    api()
      .getRows()
      .find((r) => r.id === id);

  /** Checks every row against what the server has answered so far, and repaints. */
  function paint(): Array<GridSaveError> {
    const g = grid();
    if (!g) {
      return checked.errors;
    }
    checked = checkReadyRows(
      g.getRows(),
      vocabulary(),
      emailLookups,
      agentProposed,
    );
    g.showErrors(checked.errors);
    store?.save(g.getRows(), [...agentProposed]);
    return checked.errors;
  }

  async function answer(emails: Array<string>): Promise<void> {
    try {
      const taken = await lookupTaken(emails);
      for (const email of emails) {
        emailLookups.set(email, 'free');
      }
      for (const { email, reason } of taken) {
        emailLookups.set(emailKey(email), reason);
      }
    } catch {
      for (const email of emails) {
        emailLookups.set(email, 'failed');
      }
    }
    for (const email of emails) {
      lookups.delete(email);
    }
    paint();
  }

  // Another profile: the same rows, checked against what it may assign.
  watch(vocabulary, () => {
    paint();
  });

  /**
   * Asks the server about the emails it has not answered (or whose lookup
   * failed), and resolves once every one of them has an answer or failed.
   */
  async function lookUp(emails: Iterable<string>): Promise<void> {
    const waits = new Set<Promise<void>>();
    const unseen = new Set<string>();
    for (const email of emails) {
      const running = lookups.get(email);
      if (running !== undefined) {
        waits.add(running);
      } else if (email) {
        const answered = emailLookups.get(email);
        if (answered === undefined || answered === 'failed') {
          unseen.add(email);
        }
      }
    }
    const asked = [...unseen];
    for (let i = 0; i < asked.length; i += LOOKUP_LIMIT) {
      const chunk = asked.slice(i, i + LOOKUP_LIMIT);
      for (const email of chunk) {
        emailLookups.delete(email);
      }
      const request = answer(chunk);
      for (const email of chunk) {
        lookups.set(email, request);
      }
      waits.add(request);
    }
    await Promise.all(waits);
  }

  /** Checks and repaints now; asks about new emails and checks again on the answer. */
  function check(): Array<GridSaveError> {
    const errors = paint();
    const g = grid();
    if (g) {
      void lookUp(emailsOf(g.getRows()));
    }
    return errors;
  }

  /** The draft's emails as they are now. */
  function draftEmails(): Array<string> {
    const g = grid();
    return g ? emailsOf(g.getRows()) : [];
  }

  /**
   * Waits until every email in the draft as it is now has an answer, then
   * checks. One pass asks again about emails whose lookup failed; then it
   * loops while a row's email has no answer yet, because a row can change
   * while a lookup runs and its new email must be answered too.
   */
  async function settle(): Promise<Array<GridSaveError>> {
    await lookUp(draftEmails());
    for (;;) {
      const emails = draftEmails();
      const unanswered = emails.some(
        (email) =>
          email !== '' && (lookups.has(email) || !emailLookups.has(email)),
      );
      if (!unanswered) {
        return paint();
      }
      await lookUp(emails);
    }
  }

  function status(row: Row): InviteRowStatus {
    return checked.statusOf(String(row.id));
  }

  function rows(): Array<DraftRowView> {
    return api()
      .getRows()
      .map((row) => ({
        id: row.id,
        ...draftFields(row),
        status: status(row),
      }));
  }

  /**
   * The agent appends rows. The grid normalizes them (a whole line splits
   * into its email), so the lookup waits until they are written.
   */
  async function add(newRows: Array<Row>): Promise<Array<string>> {
    const ids = api().addRows(newRows);
    await settle();
    return ids;
  }

  /**
   * The agent patches rows, then waits for their emails' answers; resolving
   * a needs-review row makes it agent proposed.
   */
  async function update(patches: Array<{ id: string } & Row>): Promise<{
    updated: Array<string>;
    missing: Array<string>;
  }> {
    const wasReview = new Set(
      patches.flatMap((p) => {
        const row = rowById(p.id);
        return row !== undefined && needsReview(row, vocabulary())
          ? [p.id]
          : [];
      }),
    );
    const result = api().updateRows(patches);
    for (const id of result.updated) {
      if (wasReview.has(id) && !needsReview(rowById(id) ?? {}, vocabulary())) {
        agentProposed.add(id);
      }
    }
    await settle();
    return result;
  }

  /** The agent deletes rows; it may not delete a row that waits on a person. */
  function remove(ids: Array<string>): {
    deleted: Array<string>;
    missing: Array<string>;
  } {
    // Either kind of row waits on a person; deleting it would let an agent
    // replace it with an unmarked copy.
    const refused = ids.filter((id) => {
      const row = rowById(id);
      return (
        row !== undefined &&
        (needsReview(row, vocabulary()) || agentProposed.has(id))
      );
    });
    if (refused.length > 0) {
      throw new Error(
        `Rows that need review or are agent proposed cannot be deleted by an agent: ${refused.join(', ')}. Split needs-review rows with update_rows; leave agent-proposed rows for the user to confirm or delete. Nothing was deleted.`,
      );
    }
    const result = api().deleteRows(ids);
    for (const id of result.deleted) {
      agentProposed.delete(id);
    }
    check();
    return result;
  }

  /** A person accepts an agent-proposed row as it is. */
  function confirm(id: string) {
    agentProposed.delete(id);
    check();
  }

  /** A person changed these rows directly in the grid (paste, edit, add, delete). */
  function edited(ids: Array<string>) {
    for (const id of ids) {
      agentProposed.delete(id);
    }
    check();
  }

  /**
   * The grid is ready: bring back the stored draft, once. The rows enter the
   * grid as new (so they count as unsent and Send stays available) and get
   * fresh ids; rows that were agent proposed stay agent proposed.
   */
  function resume() {
    if (!pending) {
      return;
    }
    const { rows: saved, agentProposed: proposed } = pending;
    pending = null;
    const ids = api().addRows(saved);
    const wasProposed = new Set(proposed);
    saved.forEach((row, i) => {
      if (wasProposed.has(row.id)) {
        agentProposed.add(ids[i]);
      }
    });
    check();
  }

  function hold({ table, mapping, problems }: TableMapping): TableOutcome {
    held.value = { table, mapping, problems, agentColumns: [] };
    return { kind: 'held' };
  }

  /**
   * A person's table enters the draft as one undo step; the outcome waits for
   * its emails' answers, so it counts every error.
   */
  async function insert(
    newRows: Array<Row>,
    ignored: Array<string>,
  ): Promise<TableOutcome> {
    api().importRows(newRows);
    const errors = await settle();
    return {
      kind: 'added',
      added: newRows.length,
      ignored,
      errors: errors.length,
    };
  }

  /**
   * A person pasted text into the grid. Returns the rows for the grid to
   * insert (empty when the paste is held as an unmapped table) and the
   * outcome.
   */
  function paste(
    text: string,
    { autoMatch }: { autoMatch: boolean },
  ): { rows: Array<Row>; outcome: TableOutcome } {
    const plan = planPaste(text, { autoMatch });
    if (plan.kind === 'hold') {
      return { rows: [], outcome: hold(plan) };
    }
    const {
      rows: pasted,
      ignored,
    }: { rows: Array<Row>; ignored: Array<string> } =
      plan.kind === 'insert' ? plan : { rows: templateRows(text), ignored: [] };
    // The grid writes the rows after this returns: their errors are not known yet.
    return {
      rows: pasted,
      outcome: { kind: 'added', added: pasted.length, ignored, errors: null },
    };
  }

  /** A person imports a table (an Excel file): it enters the draft, or is held. */
  async function importTable(
    table: UnmappedTable,
    { autoMatch }: { autoMatch: boolean },
  ): Promise<TableOutcome> {
    const plan = planTable(table, { autoMatch });
    return plan.kind === 'hold' ? hold(plan) : insert(plan.rows, plan.ignored);
  }

  function heldOrThrow(): HeldTable {
    if (!held.value) {
      throw new Error('There is no table waiting for a column mapping.');
    }
    return held.value;
  }

  /** The agent fills the mapping panel; nothing enters the draft. */
  function proposeMapping(mapping: Array<unknown>): Array<string> {
    const { table } = heldOrThrow();
    if (mapping.length !== table.headers.length) {
      throw new Error(
        `The held table has ${table.headers.length} columns; send one entry per column.`,
      );
    }
    const unknown = mapping.find(
      (f) => f !== null && !(INVITE_FIELDS as Array<unknown>).includes(f),
    );
    if (unknown !== undefined) {
      throw new Error(`Unknown template column "${String(unknown)}".`);
    }
    const proposed = mapping as ColumnMapping;
    const next: HeldTable = {
      ...tableMapping(table, proposed),
      agentColumns: proposed.map((_, i) => i),
    };
    held.value = next;
    return next.problems;
  }

  /** A person picks the template column for one column of the held table. */
  function setMappingColumn(column: number, field: InviteField | null) {
    const current = heldOrThrow();
    const mapping = [...current.mapping];
    mapping[column] = field;
    held.value = {
      ...tableMapping(current.table, mapping),
      agentColumns: current.agentColumns.filter((c) => c !== column),
    };
  }

  /**
   * A person applies the mapping: the held table's rows enter the draft.
   * An incomplete mapping throws at once.
   */
  function applyMapping(): Promise<TableOutcome> {
    const { table, mapping, problems } = heldOrThrow();
    if (problems.length > 0) {
      throw new Error(problems.join('; '));
    }
    const { rows: mapped, ignored } = applyColumnMapping(table, mapping);
    held.value = null;
    return insert(mapped, ignored);
  }

  function discardMapping() {
    held.value = null;
  }

  /**
   * Send: `rows` is the batch the grid took when Send started (its unsent
   * rows), `post` posts as the profile signed in then. Waits for the batch's
   * lookups and checks exactly those rows with the vocabulary of that
   * moment; edits made meanwhile are not in the batch. Posts only a batch
   * whose every row is ready; the server's row errors come back on the same
   * rows. A failed request throws (the grid's network error).
   */
  async function send(
    rows: ReadonlyArray<Row>,
    post: PostInvitations,
  ): Promise<GridSaveResponse> {
    const batch = rows.map((row) => ({
      id: String(row.id),
      ...draftFields(row),
    }));
    const scope = vocabulary();
    if (batch.length === 0) {
      return { errors: [], saved: 0 };
    }
    await lookUp(emailsOf(batch));
    const { errors } = checkReadyRows(
      batch,
      scope,
      emailLookups,
      agentProposed,
    );
    if (errors.length > 0) {
      return { errors, saved: 0 };
    }
    try {
      const outcome = await post(batch);
      if ('errors' in outcome) {
        return { errors: outcome.errors, saved: 0 };
      }
      return { errors: [], saved: outcome.stored, consumed: leave(batch) };
    } finally {
      // Whatever the server did, the cached answers for these emails may be
      // stale (stored as pending invitations, or taken meanwhile): the next
      // check asks again.
      for (const email of emailsOf(batch)) {
        emailLookups.delete(email);
      }
    }
  }

  /**
   * Sent rows leave the draft (it holds what has not been sent yet). A row
   * edited while Send was in flight was sent with its old values, so it
   * stays as a change still to send. A row a person deleted meanwhile has
   * left already. Returns every sent id that is no longer in the draft, so
   * the grid drops them from its saved state too.
   */
  function leave(batch: ReadonlyArray<Row & { id: string }>): Array<string> {
    const gone: Array<string> = [];
    const unchanged: Array<string> = [];
    for (const sent of batch) {
      const now = rowById(sent.id);
      if (now === undefined) {
        gone.push(sent.id);
      } else if (
        JSON.stringify(draftFields(now)) === JSON.stringify(draftFields(sent))
      ) {
        unchanged.push(sent.id);
      }
    }
    if (unchanged.length > 0) {
      api().deleteRows(unchanged);
    }
    for (const id of [...gone, ...unchanged]) {
      agentProposed.delete(id);
    }
    if (unchanged.length > 0) {
      paint();
    }
    return [...gone, ...unchanged];
  }

  return {
    held,
    errors: () => checked.errors,
    status,
    rows,
    settle,
    add,
    update,
    remove,
    confirm,
    edited,
    resume,
    paste,
    importTable,
    proposeMapping,
    setMappingColumn,
    applyMapping,
    discardMapping,
    send,
  };
}

export type InviteDraft = ReturnType<typeof createInviteDraft>;
