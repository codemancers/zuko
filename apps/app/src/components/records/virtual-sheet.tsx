'use client';

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { RowData } from '@tanstack/react-table';
import {
  defaultSheetLabels,
  SheetAddRow,
  SheetEmpty,
  SheetHeader,
  SheetLabelsProvider,
  SheetLoading,
  SheetRow,
  type SheetLabels,
} from '@codemancers/sheets/ui';
import type { SheetInstance } from '@codemancers/sheets';

const ROW_NUMBER_WIDTH = 40;
const DEFAULT_ROW_HEIGHT = 32;
/** The sticky header's height, so a row scrolled to is not left underneath it. */
const HEADER_HEIGHT = 40;
/** Rows drawn beyond the visible ones, so a fast scroll does not show blanks. */
const OVERSCAN = 12;
/** The next page is asked for when this few rows are left below the visible ones. */
const LOAD_AHEAD = 30;

const sameLabels = (a?: Partial<SheetLabels>, b?: Partial<SheetLabels>) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a) as (keyof SheetLabels)[];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
};

export type VirtualSheetProps<TData extends RowData> = {
  instance: SheetInstance<TData>;
  className?: string;
  rowHeight?: number;
  isLoading?: boolean;
  emptyState?: ReactNode;
  onAddRow?: () => void;
  addRowDisabled?: boolean;
  highlightedRowId?: string;
  openRowId?: string | null;
  labels?: Partial<SheetLabels>;
  /** There are more rows on the server than the sheet holds. */
  hasMore?: boolean;
  /** The next page is on its way. */
  loadingMore?: boolean;
  /** Asked for when the person scrolls near the last row held. */
  onLoadMore?: () => void;
  /** The sheet goes back to the top when this changes (a different search, sort or filter). */
  resetKey?: string;
};

/**
 * `Sheet` from `@codemancers/sheets`, with only the rows on screen in the DOM, and a call for
 * the next page as the last row nears. The library renders every row it is given and has no body
 * to swap, so this is its shell (the scrolling root, header, empty and loading states, add row)
 * around a body that is windowed with `@tanstack/react-virtual`. Rows stay in normal flow
 * between two spacers, so they keep the library's layout, sticky header and column tracks.
 */
export function VirtualSheet<TData extends RowData>({
  instance,
  className,
  rowHeight = DEFAULT_ROW_HEIGHT,
  isLoading = false,
  emptyState,
  onAddRow,
  addRowDisabled,
  highlightedRowId,
  openRowId,
  labels,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  resetKey,
}: VirtualSheetProps<TData>) {
  const { table, cellStatus, rowChanges } = instance;

  // Inline labels are a new object every render; keep the merged ones while the values hold, or
  // everything reading the context re-renders on each frame of a column drag.
  const labelsRef = useRef<{ given?: Partial<SheetLabels>; merged: SheetLabels }>(undefined);
  if (!labelsRef.current || !sameLabels(labelsRef.current.given, labels)) {
    labelsRef.current = {
      given: labels,
      merged: labels ? { ...defaultSheetLabels, ...labels } : defaultSheetLabels,
    };
  }
  const text = labelsRef.current.merged;

  const leafColumns = table.getVisibleLeafColumns();
  const columns = {
    '--sheet-columns': `${ROW_NUMBER_WIDTH}px ${leafColumns
      .map((column) => `${column.getSize()}px`)
      .join(' ')} 1fr`,
  } as CSSProperties;

  // Rows pinned with TanStack's row pinning stay at the top or bottom whatever the sort.
  const top = table.getTopRows();
  const center = table.getCenterRows();
  const bottom = table.getBottomRows();
  const rows = useMemo(
    () => (top.length || bottom.length ? [...top, ...center, ...bottom] : center),
    [top, center, bottom],
  );

  const scroller = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line react/incompatible-library -- The virtualizer's functions are read in this component only.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: OVERSCAN,
    scrollPaddingStart: HEADER_HEIGHT,
    getItemKey: (index) => rows[index]?.id ?? index,
  });
  const items = virtualizer.getVirtualItems();
  const first = items[0];
  const last = items[items.length - 1];
  const before = first?.start ?? 0;
  const after = last ? virtualizer.getTotalSize() - last.end : 0;

  // Near the end of what is held: ask for more.
  const lastIndex = last?.index ?? -1;
  useEffect(() => {
    if (hasMore && !loadingMore && !isLoading && lastIndex >= rows.length - 1 - LOAD_AHEAD) {
      onLoadMore?.();
    }
  }, [hasMore, loadingMore, isLoading, lastIndex, rows.length, onLoadMore]);

  // A different result set starts at its top, not wherever the last one was scrolled to.
  const { scrollToOffset } = virtualizer;
  useEffect(() => {
    scrollToOffset(0);
  }, [resetKey, scrollToOffset]);

  // A row that is highlighted (just added) may be out of the window, so it is not mounted to
  // scroll itself into view.
  const { scrollToIndex } = virtualizer;
  useEffect(() => {
    if (!highlightedRowId) return;
    const index = rows.findIndex((row) => row.id === highlightedRowId);
    if (index >= 0) scrollToIndex(index, { align: 'center' });
  }, [highlightedRowId, rows, scrollToIndex]);

  return (
    <SheetLabelsProvider value={text}>
      <div
        ref={scroller}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The sheet is a CSS grid of divs, like the library's own, so it carries the table roles.
        role="table"
        style={columns}
        className={[
          'flex h-full w-full flex-col overflow-auto bg-sheet-bg text-sm text-sheet-fg dark:bg-sheet-bg-dark dark:text-sheet-fg-dark',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <SheetHeader table={table} />
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- As above. */}
        <div role="rowgroup" aria-busy={isLoading || undefined} className="flex flex-col">
          {isLoading ? (
            <SheetLoading columnCount={leafColumns.length} rowHeight={rowHeight} />
          ) : rows.length === 0 ? (
            <SheetEmpty>
              {table.getState().columnFilters.length > 0 ? (
                <>
                  {text.noMatches}{' '}
                  <button
                    type="button"
                    onClick={() => table.setColumnFilters([])}
                    className="text-sheet-link hover:text-sheet-link-hover dark:text-sheet-link-dark dark:hover:text-sheet-link-hover-dark"
                  >
                    {text.clearFilters}
                  </button>
                </>
              ) : (
                emptyState
              )}
            </SheetEmpty>
          ) : (
            <>
              <div aria-hidden style={{ height: before }} />
              {items.map((item) => {
                const row = rows[item.index];
                if (!row) return null;
                return (
                  <div key={item.key} data-index={item.index} ref={virtualizer.measureElement}>
                    <SheetRow
                      row={row}
                      rowIndex={item.index}
                      rowHeight={rowHeight}
                      highlight={highlightedRowId === row.id}
                      open={openRowId === row.id}
                      cellStatus={cellStatus}
                      rowChanges={rowChanges}
                    />
                  </div>
                );
              })}
              <div aria-hidden style={{ height: after }} />
              {loadingMore && (
                <SheetLoading columnCount={leafColumns.length} rowCount={2} rowHeight={rowHeight} />
              )}
            </>
          )}
        </div>
        {!isLoading && onAddRow && <SheetAddRow onClick={onAddRow} disabled={addRowDisabled} />}
      </div>
    </SheetLabelsProvider>
  );
}
