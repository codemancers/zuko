import type { MetricRow } from '@/components/reports/kpi';

/** What a column holds and how its cells should read. */
export type ColumnKind = 'text' | 'primary' | 'number' | 'date' | 'person' | 'badge';

/** One record as a report reads it: a flat row of fields. The data layer returns exactly this. */
export type RecordRow = Record<string, string | number | null>;

export interface Column {
  label: string;
  kind: ColumnKind;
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
    return {
      text: row.value === null ? '—' : new Intl.NumberFormat().format(row.value),
      value: row.value,
    };
  }
  return { text: row.label, value: row.value };
}

/** A field of a record as the cell it draws: a number keeps its value, anything else its text. */
function fieldCell(value: string | number | null | undefined): Cell {
  if (value === null || value === undefined || value === '') return { text: '—', value: null };
  if (typeof value === 'number') {
    return { text: new Intl.NumberFormat().format(value), value };
  }
  return { text: value, value: null };
}

/**
 * Records are already a row each; a table is those rows with a cell per column, read from the
 * field each column names. This is where a person, a date, a badge or any other text comes from:
 * a metric only ever counts, so a summary table cannot carry them.
 */
export function recordTableRows(records: RecordRow[], columns: Column[]): TableRow[] {
  return records.map((record) =>
    columns.map((column) => fieldCell(column.field ? record[column.field] : undefined)),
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

/** The rows on one page, counting pages from zero. */
export function page(rows: TableRow[], index: number, size: number): TableRow[] {
  return rows.slice(index * size, index * size + size);
}

/** How many pages a table has at this page size, never fewer than one. */
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}
