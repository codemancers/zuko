'use client';

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import type { RowData, Table } from '@tanstack/react-table';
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
import type { SheetFeatures, SheetInstance } from '@codemancers/sheets';
import { HIDE_FIXED_IN_COLUMNS_MENU } from '@/lib/sheet-layout';

const ROW_NUMBER_WIDTH = 40;
const DEFAULT_ROW_HEIGHT = 32;
/** The sticky header's height, so a row scrolled to is not left underneath it. */
const HEADER_HEIGHT = 40;
/** Rows drawn beyond the visible ones, so a fast scroll does not show blanks. */
const OVERSCAN = 12;
/** The next page is asked for when this few rows are left below the visible ones. */
const LOAD_AHEAD = 30;

/**
 * The visible leaf columns in the order they are shown: pinned to the start, then the rest, then
 * pinned to the end. TanStack v9's `getVisibleLeafColumns` does not follow pinning.
 */
const shownLeafColumns = <TData extends RowData>(table: Table<SheetFeatures, TData>) => [
  ...table.getStartVisibleLeafColumns(),
  ...table.getCenterVisibleLeafColumns(),
  ...table.getEndVisibleLeafColumns(),
];

/**
 * What the rows lay out on: the column tracks, each start-pinned column's offset, and the widths
 * the sheet scrolls clear of. The library's own `Sheet` computes the same and does not export it.
 */
const sheetColumnVars = <TData extends RowData>(table: Table<SheetFeatures, TData>) => {
  const widths = shownLeafColumns(table)
    .map((column) => `${column.getSize()}px`)
    .join(' ');
  const vars: Record<string, string> = {
    '--sheet-columns': `${ROW_NUMBER_WIDTH}px ${widths} 1fr`,
    '--sheet-total': `${ROW_NUMBER_WIDTH + table.getTotalSize()}px`,
  };
  const pinned = table.getStartVisibleLeafColumns();
  pinned.forEach((column, index) => {
    vars[`--sheet-pin-${index}`] = `${ROW_NUMBER_WIDTH + column.getStart('start')}px`;
  });
  vars['--sheet-pinned-width'] = pinned.length
    ? `${ROW_NUMBER_WIDTH + table.getStartTotalSize()}px`
    : '0px';
  return vars;
};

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
  /** Lets people drag or move columns by a grip on each header. */
  enableColumnOrdering?: boolean;
  /** Adds "Pin column" to each header's menu. */
  enableColumnPinning?: boolean;
  /** Adds "Hide column" to each header's menu, and a columns button in the corner. */
  enableColumnHiding?: boolean;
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
  enableColumnOrdering,
  enableColumnPinning,
  enableColumnHiding,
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
  const columns = sheetColumnVars(table) as CSSProperties;

  // A drag changes no state this sheet renders from (see `useSheet`), so the new widths go
  // straight to the root's variables, which every row lays out on. The style below sets the same
  // values when the sheet renders, for columns being hidden, shown, moved or pinned.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const write = () => {
      const root = scroller.current;
      if (!root) return;
      for (const [name, value] of Object.entries(sheetColumnVars(table)))
        root.style.setProperty(name, value);
    };
    write();
    const { unsubscribe } = table.atoms.columnSizing.subscribe(write);
    return () => unsubscribe();
  }, [table]);

  // Rows pinned with TanStack's row pinning stay at the top or bottom whatever the sort.
  const top = table.getTopRows();
  const center = table.getCenterRows();
  const bottom = table.getBottomRows();
  const rows = useMemo(
    () => (top.length || bottom.length ? [...top, ...center, ...bottom] : center),
    [top, center, bottom],
  );

  // The row with the focus stays drawn wherever the scroll goes: a cell being edited is in it, and
  // drawing only what is on screen would unmount the editor, and the draft with it.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focusedIndex = focusedId === null ? -1 : rows.findIndex((row) => row.id === focusedId);
  const keepFocusedRow = (range: Range) => {
    const drawn = defaultRangeExtractor(range);
    if (focusedIndex < 0 || drawn.includes(focusedIndex)) return drawn;
    return [...drawn, focusedIndex].sort((a, b) => a - b);
  };
  const followFocus = (event: FocusEvent<HTMLDivElement>) => {
    const index = (event.target as HTMLElement).closest('[data-index]')?.getAttribute('data-index');
    setFocusedId(index === null || index === undefined ? null : (rows[Number(index)]?.id ?? null));
  };
  const dropFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedId(null);
  };

  // oxlint-disable-next-line react/incompatible-library -- The virtualizer's functions are read in this component only.
  const virtualizer = useVirtualizer({
    rangeExtractor: keepFocusedRow,
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: OVERSCAN,
    scrollPaddingStart: HEADER_HEIGHT,
    getItemKey: (index) => rows[index]?.id ?? index,
  });
  const items = virtualizer.getVirtualItems();
  const last = items[items.length - 1];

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
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Focus is only followed, to keep the focused row drawn; nothing is made interactive. */}
      <div
        ref={scroller}
        onFocus={followFocus}
        onBlur={dropFocus}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The sheet is a CSS grid of divs, like the library's own, so it carries the table roles.
        role="table"
        style={columns}
        className={[
          HIDE_FIXED_IN_COLUMNS_MENU,
          'flex h-full w-full scroll-ps-(--sheet-pinned-width) flex-col overflow-auto bg-sheet-bg has-[[data-pinned]:focus-within]:scroll-ps-0 text-sm text-sheet-fg dark:bg-sheet-bg-dark dark:text-sheet-fg-dark',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <SheetHeader
          table={table}
          enableColumnOrdering={enableColumnOrdering}
          enableColumnPinning={enableColumnPinning}
          enableColumnHiding={enableColumnHiding}
        />
        {/* oxlint-disable jsx-a11y/prefer-tag-over-role -- As above. */}
        <div
          role="rowgroup"
          aria-busy={isLoading || undefined}
          className="flex w-max min-w-full flex-col"
        >
          {/* oxlint-enable jsx-a11y/prefer-tag-over-role */}
          {isLoading ? (
            <SheetLoading columnCount={leafColumns.length} rowHeight={rowHeight} />
          ) : rows.length === 0 ? (
            <SheetEmpty>
              {table.state.columnFilters.length > 0 ? (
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
              {/* Rows sit at their place in the whole list, so the ones drawn need not be next to each other. */}
              <div
                style={{
                  height: virtualizer.getTotalSize(),
                  position: 'relative',
                  minWidth: 'var(--sheet-total)',
                }}
              >
                {items.map((item) => {
                  const row = rows[item.index];
                  if (!row) return null;
                  return (
                    <div
                      key={item.key}
                      data-index={item.index}
                      ref={virtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${item.start}px)`,
                      }}
                    >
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
              </div>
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
