import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * How a sheet is laid out, as the API keeps it. Every key is optional: a layout only says what its
 * owner changed. Columns are named by id.
 */
export type SheetLayout = {
  v: 1;
  columnOrder?: string[];
  columnVisibility?: Record<string, boolean>;
  columnPinning?: { start?: string[]; end?: string[] };
  columnSizing?: Record<string, number>;
};

export type SheetLayoutReply = {
  sheet_key: string;
  layout: SheetLayout | null;
  /** The person has a layout of their own, which a reset removes. */
  own: boolean;
};

/**
 * For a sheet's `className`: columns that cannot be hidden are not offered in the columns
 * checklist. The library lists them, checked and greyed, and they are controls (an actions column),
 * not something to choose.
 */
export const HIDE_FIXED_IN_COLUMNS_MENU = '[&_[popover]_label:has(:disabled)]:hidden';

/** The actions column of a sheet: never hidden, pinned or moved. */
export const ACTIONS_COLUMN = ['actions'] as const;
export const actionsColumnOptions = {
  enableHiding: false,
  enablePinning: false,
  meta: { enableColumnOrdering: false },
} as const;

const url = (sheetKey: string) => `/api/v1/sheet-layouts/${encodeURIComponent(sheetKey)}`;

export const sheetLayoutQuery = (sheetKey: string) =>
  queryOptions({
    queryKey: ['sheet-layout', sheetKey],
    queryFn: ({ signal }) => api<SheetLayoutReply>(url(sheetKey), { signal }),
    // The page is what changes a layout, and it keeps the cache current when it does.
    staleTime: Infinity,
    retry: false,
  });

export const saveSheetLayout = (sheetKey: string, layout: SheetLayout) =>
  // `keepalive` lets the last change reach the server as the page closes.
  api<SheetLayoutReply>(url(sheetKey), { method: 'PUT', json: layout, keepalive: true });

export const resetSheetLayout = (sheetKey: string) =>
  api<void>(url(sheetKey), { method: 'DELETE' });

const pick = <T>(record: Record<string, T> | undefined, known: ReadonlySet<string> | null) =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([id]) => !known || known.has(id)));

/** A layout without the columns that are fixed (controls such as "add field"), whatever it says of them. */
export function withoutFixed(layout: SheetLayout, fixed: readonly string[]): SheetLayout {
  if (fixed.length === 0) return layout;
  const keep = (id: string) => !fixed.includes(id);
  const out: SheetLayout = { ...layout };
  if (layout.columnVisibility) {
    out.columnVisibility = Object.fromEntries(
      Object.entries(layout.columnVisibility).filter(([id]) => keep(id)),
    );
  }
  if (layout.columnPinning) {
    out.columnPinning = {
      ...(layout.columnPinning.start && { start: layout.columnPinning.start.filter(keep) }),
      ...(layout.columnPinning.end && { end: layout.columnPinning.end.filter(keep) }),
    };
  }
  if (layout.columnSizing) {
    out.columnSizing = Object.fromEntries(
      Object.entries(layout.columnSizing).filter(([id]) => keep(id)),
    );
  }
  return out;
}

/**
 * What is worth keeping of the sheet's state. Ids the sheet no longer has (a field that was
 * deleted) are dropped, so they do not pile up; `known` is null while the columns are not loaded
 * yet, when nothing can be told to be gone.
 */
export function toLayout(
  state: {
    columnOrder: string[];
    columnVisibility: Record<string, boolean>;
    columnPinning: { start?: string[]; end?: string[] };
    columnSizing: Record<string, number>;
  },
  known: ReadonlySet<string> | null,
): SheetLayout {
  const only = (ids: string[] | undefined) => (ids ?? []).filter((id) => !known || known.has(id));
  return {
    v: 1,
    columnOrder: only(state.columnOrder),
    columnVisibility: pick(state.columnVisibility, known),
    columnPinning: { start: only(state.columnPinning.start), end: only(state.columnPinning.end) },
    columnSizing: pick(state.columnSizing, known),
  };
}

/**
 * The sheet's state from a saved layout (or none): what it starts from. `hidden` are columns that
 * start out hidden, until the layout says otherwise, for those that are there to be turned on.
 */
export function fromLayout(
  layout: SheetLayout | null | undefined,
  fixed: readonly string[] = [],
  hidden: readonly string[] = [],
) {
  layout = layout && withoutFixed(layout, fixed);
  return {
    columnOrder: layout?.columnOrder ?? [],
    columnVisibility: {
      ...Object.fromEntries(hidden.map((id) => [id, false])),
      ...layout?.columnVisibility,
    },
    columnPinning: {
      start: layout?.columnPinning?.start ?? [],
      end: layout?.columnPinning?.end ?? [],
    },
    columnSizing: layout?.columnSizing ?? {},
  };
}
