import { INVITE_FIELDS, parseInviteGroups } from 'contracts';
import type { InviteField, InviteVocabulary } from 'contracts';

/**
 * PROTOTYPE — turns whatever reached the invite draft into draft rows
 * (see CONTEXT.md and docs/adr/0001-draft-rows-vs-ready-rows.md).
 *
 * Runs on every way in (paste, Excel import, agent writes, cell edits) and is
 * idempotent. It never decides validity or status — that is
 * `checkReadyRows` — and it never guesses: a whole line in one cell is split
 * only when every column is clear; otherwise the text stays as typed and the
 * row needs review. It reads the vocabulary's `known` names only, so what the
 * inviter may assign never changes how a line splits.
 */

interface NameParser {
  roleByKey: ReadonlyMap<string, string>;
  groupByKey: ReadonlyMap<string, string>;
  phrases: ReadonlyArray<{
    value: string;
    kind: 'role' | 'group';
    pattern: RegExp;
  }>;
}

const byLowerCase = (values: ReadonlyArray<string>) =>
  new Map(values.map((v) => [v.toLowerCase(), v]));

function buildParser({ roles, groups }: InviteVocabulary['known']): NameParser {
  return {
    roleByKey: byLowerCase(roles),
    groupByKey: byLowerCase(groups),
    // Longest first, so "Account Admin" wins over any shorter overlapping name.
    phrases: [
      ...roles.map((value) => ({ value, kind: 'role' as const })),
      ...groups.map((value) => ({ value, kind: 'group' as const })),
    ]
      .sort((a, b) => b.value.length - a.value.length)
      .map(({ value, kind }) => ({
        value,
        kind,
        pattern: new RegExp(
          `(?<=\\s)${value
            .split(' ')
            .map((w) => w.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`))
            .join(String.raw`\s+`)}(?=\\s)`,
          'gi',
        ),
      })),
  };
}

// Every row is normalized and checked: build each vocabulary's parser once.
const parsers = new WeakMap<InviteVocabulary['known'], NameParser>();
function parserFor(vocabulary: InviteVocabulary): NameParser {
  let parser = parsers.get(vocabulary.known);
  if (!parser) {
    parser = buildParser(vocabulary.known);
    parsers.set(vocabulary.known, parser);
  }
  return parser;
}

type Fields = Record<InviteField, string | null>;

function text(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
}

function canonicalGroups(
  value: string | null,
  { groupByKey }: NameParser,
): string | null {
  const names = [
    ...new Set(
      parseInviteGroups(value).map((g) => groupByKey.get(g.toLowerCase()) ?? g),
    ),
  ];
  return names.length > 0 ? names.join('; ') : null;
}

function clean(fields: Fields, parser: NameParser): Fields {
  return {
    email: fields.email?.toLowerCase() ?? null,
    firstName: fields.firstName,
    lastName: fields.lastName,
    role: fields.role
      ? (parser.roleByKey.get(fields.role.toLowerCase()) ?? fields.role)
      : null,
    groups: canonicalGroups(fields.groups, parser),
  };
}

/** The one filled cell, when it holds more than one part. */
function lineText(fields: Fields): string | null {
  const filled = INVITE_FIELDS.map((f) => fields[f]).filter((v) => v !== null);
  if (filled.length !== 1) {
    return null;
  }
  return /[\t|,\s]/.test(filled[0]) ? filled[0] : null;
}

function parseSeparated(line: string, separator: string): Fields | null {
  const pieces = line.split(separator).map(text);
  if (
    pieces.length !== INVITE_FIELDS.length &&
    pieces.length !== INVITE_FIELDS.length - 1
  ) {
    return null;
  }
  const [email, firstName, lastName, role, groups = null] = pieces;
  return { email, firstName, lastName, role, groups };
}

function parseSpaced(line: string, { phrases }: NameParser): Fields | null {
  const roles: Array<string> = [];
  const groups: Array<{ value: string; at: number }> = [];
  let rest = ` ${line.replaceAll(';', ' ')} `;
  for (const { value, kind, pattern } of phrases) {
    // Blank the match out at equal length so offsets keep the typed order.
    rest = rest.replace(pattern, (match: string, at: number) => {
      if (kind === 'role') {
        roles.push(value);
      } else {
        groups.push({ value, at });
      }
      return ' '.repeat(match.length);
    });
  }
  const words = rest.split(/\s+/).filter(Boolean);
  const emails = words.filter((w) => w.includes('@'));
  const names = words.filter((w) => !w.includes('@'));
  if (emails.length !== 1 || roles.length !== 1 || names.length !== 2) {
    return null;
  }
  return {
    email: emails[0],
    firstName: names[0],
    lastName: names[1],
    role: roles[0],
    groups:
      groups.length > 0
        ? groups
            .sort((a, b) => a.at - b.at)
            .map((g) => g.value)
            .join('; ')
        : null,
  };
}

function parseLine(line: string, parser: NameParser): Fields | null {
  const separator = ['\t', '|', ','].find((s) => line.includes(s));
  return separator
    ? parseSeparated(line, separator)
    : parseSpaced(line, parser);
}

/** The template's columns of a row, trimmed, blank as null. */
export function draftFields(row: Record<string, unknown>): Fields {
  return Object.fromEntries(
    INVITE_FIELDS.map((f) => [f, text(row[f])]),
  ) as Fields;
}

/** Clean a row and split a whole line in one cell when that needs no guess. */
export function normalizeInviteRow(
  row: Record<string, unknown>,
  vocabulary: InviteVocabulary,
): Record<string, unknown> {
  const parser = parserFor(vocabulary);
  const fields = draftFields(row);
  const line = lineText(fields);
  if (line === null) {
    return { ...row, ...clean(fields, parser) };
  }
  const parsed = parseLine(line, parser);
  if (parsed) {
    return { ...row, ...clean(parsed, parser) };
  }
  // Needs review: keep the text as typed, in the cell it was typed in.
  const kept = Object.fromEntries(
    INVITE_FIELDS.filter((f) => fields[f] !== null).map((f) => [f, fields[f]]),
  );
  const others = Object.fromEntries(
    Object.entries(row).filter(
      ([k]) => !(INVITE_FIELDS as ReadonlyArray<string>).includes(k),
    ),
  );
  return { ...others, ...kept };
}

/** A whole line in one cell that cannot be split without guessing. */
export function needsReview(
  row: Record<string, unknown>,
  vocabulary: InviteVocabulary,
): boolean {
  const line = lineText(draftFields(row));
  return line !== null && parseLine(line, parserFor(vocabulary)) === null;
}
