import type { MetricRow } from '@/components/reports/kpi';

/** What a column holds and how its cells should read. */
export type ColumnKind = 'text' | 'primary' | 'number' | 'date' | 'person' | 'badge';

/** One record as a report reads it: a flat row of fields. The data layer returns exactly this. */
export type RecordRow = Record<string, string | number | null>;

/** How a number column reads: a plain count, or an amount of money. */
export type NumberFormat = 'plain' | 'currency';

export interface Column {
  label: string;
  kind: ColumnKind;
  /** For a number column: plain by default, or an amount in `currency`. */
  format?: NumberFormat | null;
  /**
   * The ISO code an amount is in, e.g. INR or USD. It comes from the report, because Zuko has
   * no organisation-wide currency: there is no currency field on Organization. An amount with
   * no currency named is written as a plain number rather than guessed at, since the wrong
   * symbol is worse than none.
   */
  currency?: string | null;
  /**
   * A metric's rows, for a summary table: one column of what the metric is broken down by, and
   * a column per number. Bound to /results/<id>.
   */
  values?: MetricRow[] | null;
  /** The field this column reads, for a table of records bound to /records/<id>. */
  field?: string | null;
}

/** One cell: the number a column counted, or the value it is broken down by. */
export type Cell = { text: string; value: number | null };

/** A table row: one cell per column, in the columns' order. */
export type TableRow = Cell[];

/**
 * A column of numbers shows its values; every other kind shows what the metric is broken down
 * by, which is the row's label. So a table of "deals won by owner" is the owner column's labels
 * beside the number column's values, both coming from the same metric.
 */
function cellOf(column: Column, row: MetricRow | undefined): Cell {
  if (!row) return { text: '—', value: null };
  if (column.kind === 'number') {
    return { text: formatNumber(row.value, column), value: row.value };
  }
  return { text: row.label, value: row.value };
}

/**
 * A number as its column writes it: a plain count, or money in the currency the report named.
 * No currency named means a plain number — a report in rupees must never be drawn with dollars
 * because nobody said which, and Zuko holds no organisation-wide currency to fall back on.
 */
export function formatNumber(value: number | null, column: Column): string {
  if (value === null) return '—';
  if (column.format === 'currency' && column.currency) {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: column.currency,
      // Whole amounts, because a report is read at a glance, not reconciled.
      maximumFractionDigits: 0,
    }).format(value);
  }
  return new Intl.NumberFormat().format(value);
}

/**
 * The words a breakdown uses for the rows that belong to nobody. They are not people, so they
 * get no initials: "U" reads as someone called U.
 * ponytail: a list of words, because nothing in the row says whether it names a person; if the
 * data layer ever marks these rows, read that instead.
 */
const NOBODY = new Set(['unassigned', 'unknown', 'none', 'no owner', 'nobody', '']);

/** Whether a person column's cell names somebody at all. */
export function isSomebody(name: string): boolean {
  return !NOBODY.has(name.trim().toLowerCase());
}

/** Initials for someone with no picture: the first letter of their first and last names. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0][0] ?? '';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/** A field of a record as the cell it draws: a number keeps its value, anything else its text. */
function fieldCell(value: string | number | null | undefined, column: Column): Cell {
  if (value === null || value === undefined || value === '') return { text: '—', value: null };
  if (typeof value === 'number') return { text: formatNumber(value, column), value };
  return { text: value, value: null };
}

/**
 * Records are already a row each; a table is those rows with a cell per column, read from the
 * field each column names. This is where a person, a date, a badge or any other text comes from:
 * a metric only ever counts, so a summary table cannot carry them.
 */
export function recordTableRows(records: RecordRow[], columns: Column[]): TableRow[] {
  return records.map((record) =>
    columns.map((column) => fieldCell(column.field ? record[column.field] : undefined, column)),
  );
}

/**
 * Columns are each a metric's rows; a table is a row per label with a cell per column. Labels
 * keep the order of the first column that mentions them, so a table arrives in the order the
 * metric returned until someone sorts it.
 */
export function tableRows(columns: Column[]): TableRow[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const column of columns) {
    for (const row of column.values ?? []) {
      if (!seen.has(row.label)) {
        seen.add(row.label);
        labels.push(row.label);
      }
    }
  }
  return labels.map((label) =>
    columns.map((column) =>
      cellOf(column, (column.values ?? []).find((row) => row.label === label)),
    ),
  );
}

/**
 * Which way a column opens when it is first sorted: a number is most interesting at its largest,
 * a name reads from A.
 */
export function firstDirection(kind: ColumnKind): 'asc' | 'desc' {
  return kind === 'number' ? 'desc' : 'asc';
}

/**
 * Rows in the order a sorted column puts them. Numbers sort by their value and text by what it
 * says; either way a cell with nothing in it goes last, whichever way the sort runs, because an
 * empty cell is not a small one.
 */
export function sortRows(
  rows: TableRow[],
  column: number,
  direction: 'asc' | 'desc',
  kind: ColumnKind,
): TableRow[] {
  const way = direction === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = left[column];
    const b = right[column];
    if (kind === 'number') {
      if (a?.value === null || a?.value === undefined) return b?.value == null ? 0 : 1;
      if (b?.value === null || b?.value === undefined) return -1;
      return (a.value - b.value) * way;
    }
    // A date column sorts by the day it holds, which its text already reads in order.
    const first = a?.text ?? '';
    const second = b?.text ?? '';
    if (first === '—') return second === '—' ? 0 : 1;
    if (second === '—') return -1;
    return first.localeCompare(second) * way;
  });
}

/** Which column a spec's defaultSort names, or null when it names none or names one twice over. */
export function sortColumn(columns: Column[], field: string | null | undefined): number | null {
  if (!field) return null;
  const found = columns.findIndex((column) => column.field === field || column.label === field);
  return found === -1 ? null : found;
}

/** The rows on one page, counting pages from zero. */
export function page(rows: TableRow[], index: number, size: number): TableRow[] {
  return rows.slice(index * size, index * size + size);
}

/** How many pages a table has at this page size, never fewer than one. */
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}
