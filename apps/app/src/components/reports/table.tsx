'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, UserRound } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table as UiTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow as UiTableRow,
} from '@/components/ui/table';
import {
  firstDirection,
  initials,
  isSomebody,
  page,
  pageCount,
  recordTableRows,
  sortColumn,
  sortRows,
  tableRows,
  type Cell,
  type Column,
  type RecordRow,
} from '@/lib/reports/table';

// The app writes dates this way elsewhere (see components/records/record-files.tsx).
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export interface TableProps {
  columns: Column[];
  /** Records to draw, each column reading its own field. Left out, the columns' metrics are. */
  records?: RecordRow[] | null;
  /** How many rows a page holds. Left out, ten. */
  pageSize: number | null;
  /** Which column the table opens sorted by, named by its field or its label. */
  defaultSort?: { field: string; direction: 'asc' | 'desc' } | null;
}

/** A cell reads the way its column says it should. */
function CellText({ cell, kind }: { cell: Cell; kind: Column['kind'] }) {
  if (cell.text === '—') return <span className="text-muted-foreground">—</span>;
  if (kind === 'badge') return <Badge variant="secondary">{cell.text}</Badge>;
  if (kind === 'primary') return <span className="font-medium">{cell.text}</span>;
  if (kind === 'person') {
    const somebody = isSomebody(cell.text);
    return (
      <span className="flex items-center gap-2">
        <Avatar className="size-6">
          <AvatarFallback className={somebody ? 'text-[10px]' : 'text-muted-foreground'}>
            {somebody ? (
              initials(cell.text)
            ) : (
              <UserRound className="size-3.5" aria-hidden />
            )}
          </AvatarFallback>
        </Avatar>
        <span className={`truncate ${somebody ? '' : 'text-muted-foreground'}`}>{cell.text}</span>
      </span>
    );
  }
  if (kind === 'date') {
    const when = new Date(cell.text);
    return (
      <time dateTime={cell.text}>
        {Number.isNaN(when.getTime()) ? cell.text : day.format(when)}
      </time>
    );
  }
  return <span>{cell.text}</span>;
}

/**
 * A table of records, or a metric in full: sortable by any column and read a page at a time.
 * Sorting and paging happen here because a report holds what it was given; a table too long to
 * hold will be paged by the data layer instead.
 */
export function Table({ columns, records, pageSize, defaultSort }: TableProps) {
  const size = pageSize ?? 10;
  const opening = useMemo(() => {
    const column = sortColumn(columns, defaultSort?.field);
    return column === null || !defaultSort ? null : { column, direction: defaultSort.direction };
  }, [columns, defaultSort]);
  const [sort, setSort] = useState<{ column: number; direction: 'asc' | 'desc' } | null>(opening);
  const [index, setIndex] = useState(0);

  const rows = useMemo(
    () => (records ? recordTableRows(records, columns) : tableRows(columns)),
    [records, columns],
  );
  const sorted = useMemo(
    () => (sort ? sortRows(rows, sort.column, sort.direction, columns[sort.column].kind) : rows),
    [rows, sort, columns],
  );
  const pages = pageCount(sorted.length, size);
  const here = Math.min(index, pages - 1);
  const shown = page(sorted, here, size);

  if (columns.length === 0 || rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No data</p>;
  }

  const sortBy = (column: number) => {
    setIndex(0);
    setSort((was) =>
      was?.column === column
        ? { column, direction: was.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: firstDirection(columns[column].kind) },
    );
  };

  const numeric = (kind: Column['kind']) => kind === 'number';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="min-w-0 overflow-x-auto">
        <UiTable>
          <TableHeader>
            <UiTableRow>
              {columns.map((column, position) => (
                <TableHead
                  key={column.label}
                  aria-sort={
                    sort?.column === position
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                  className={numeric(column.kind) ? 'text-right' : 'text-left'}
                >
                  <button
                    type="button"
                    onClick={() => sortBy(position)}
                    className={`flex w-full items-center gap-1 text-xs font-medium tracking-wide uppercase hover:text-foreground ${
                      numeric(column.kind) ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {column.label}
                    {sort?.column === position &&
                      (sort.direction === 'asc' ? (
                        <ArrowUp className="size-3" aria-hidden />
                      ) : (
                        <ArrowDown className="size-3" aria-hidden />
                      ))}
                  </button>
                </TableHead>
              ))}
            </UiTableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row, position) => (
              <UiTableRow key={`${row[0]?.text}-${position}`}>
                {row.map((cell, column) => (
                  <TableCell
                    key={columns[column].label}
                    className={numeric(columns[column].kind) ? 'text-right tabular-nums' : ''}
                  >
                    <CellText cell={cell} kind={columns[column].kind} />
                  </TableCell>
                ))}
              </UiTableRow>
            ))}
          </TableBody>
        </UiTable>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Page {here + 1} of {pages}
          </span>
          <span className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={here === 0}
              onClick={() => setIndex(here - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={here >= pages - 1}
              onClick={() => setIndex(here + 1)}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
