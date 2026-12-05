'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ColumnOrderState,
  ColumnPinningState,
  ColumnVisibilityState,
  Updater,
} from '@tanstack/react-table';
import {
  fromLayout,
  resetSheetLayout,
  saveSheetLayout,
  sheetLayoutQuery,
  toLayout,
  withoutFixed,
  type SheetLayoutReply,
} from '@/lib/sheet-layout';

/** Columns a sheet never hides, pins or sizes: kept out of what is loaded and saved. */
const NO_FIXED: readonly string[] = [];

/** A change is sent this long after the last one, so a drag is one save, not one per frame. */
const SAVE_AFTER_MS = 800;

// The slice of the sheet's table this uses, so any sheet's table fits.
type LayoutTable = {
  getAllLeafColumns: () => { id: string }[];
  setColumnSizing: (sizing: Record<string, number>) => void;
  atoms: {
    columnSizing: {
      get: () => Record<string, number>;
      subscribe: (listener: () => void) => { unsubscribe: () => void };
    };
  };
};

const resolve = <T>(updater: Updater<T>, current: T) =>
  typeof updater === 'function' ? (updater as (old: T) => T)(current) : updater;

/**
 * Keeps how a person laid out a sheet (column order, hidden and pinned columns, widths) and puts
 * it back the next time they open it.
 *
 *   const layout = useSheetLayout('records:contact');
 *   const sheet = useSheet({ ..., ...layout.options });
 *   useEffect(() => layout.bind(sheet.table), [layout.bind, sheet.table]);
 *
 * `hidden` are columns that start out hidden, such as ones there to be turned on when wanted.
 *
 * `ready` is false until the saved layout has arrived; show the sheet's loading state meanwhile.
 * A layout that cannot be loaded or saved never gets in the way: the sheet carries on with the
 * layout it has.
 */
export function useSheetLayout(
  sheetKey: string,
  fixed: readonly string[] = NO_FIXED,
  hidden: readonly string[] = NO_FIXED,
) {
  const client = useQueryClient();
  const query = useQuery(sheetLayoutQuery(sheetKey));
  const ready = !query.isPending;

  const [order, setOrder] = useState<ColumnOrderState>([]);
  const [visibility, setVisibility] = useState<ColumnVisibilityState>({});
  const [pinning, setPinning] = useState<ColumnPinningState>({ start: [], end: [] });
  const [own, setOwn] = useState(false);
  const [seeded, setSeeded] = useState<string | null>(null);

  // The sheet's table is held in a ref, not state: it can be a new object on any render, and
  // setting state from an effect that re-runs for it would never settle.
  const tableRef = useRef<LayoutTable | null>(null);
  const sizingFor = useRef<string | null>(null);
  const seeding = useRef(false);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Start from what was saved, once it has arrived (or failed to): adjusted while rendering, so
  // the sheet's first frame already has the layout.
  if (ready && seeded !== sheetKey) {
    const start = fromLayout(query.data?.layout, fixed, hidden);
    setSeeded(sheetKey);
    setOrder(start.columnOrder);
    setVisibility(start.columnVisibility);
    setPinning(start.columnPinning);
    setOwn(query.data?.own ?? false);
  }

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const table = tableRef.current;
    const ids = table ? new Set(table.getAllLeafColumns().map((c) => c.id)) : null;
    const layout = withoutFixed(
      toLayout(
        {
          columnOrder: order,
          columnVisibility: visibility,
          columnPinning: pinning,
          columnSizing: table?.atoms.columnSizing.get() ?? {},
        },
        ids && ids.size > 0 ? ids : null,
      ),
      fixed,
    );
    const saved: SheetLayoutReply = { sheet_key: sheetKey, layout, own: true };
    // The cache first: leaving the page and coming back must show this layout, saved or not.
    client.setQueryData(sheetLayoutQuery(sheetKey).queryKey, saved);
    setOwn(true);
    // A layout that cannot be saved is not worth interrupting anyone for: the next change tries again.
    saveSheetLayout(sheetKey, layout).catch(() => {
      dirty.current = true;
    });
  }, [client, sheetKey, fixed, order, visibility, pinning]);

  // The save that runs after a wait uses whatever the latest render knew.
  const flushLatest = useRef(flush);
  useEffect(() => {
    flushLatest.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    if (seeding.current) return;
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushLatest.current(), SAVE_AFTER_MS);
  }, []);

  // A change made at the last moment still gets saved.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushLatest.current();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, []);
  // ...and so does one made just before the sheet closes or changes to another. This goes through
  // the ref, and depends only on the sheet: `flush` changes with every change made, and running
  // an older one on each of those would save the layout as it was before the change.
  useEffect(() => () => flushLatest.current(), [sheetKey]);

  const options = useMemo(
    () => ({
      state: { columnOrder: order, columnVisibility: visibility, columnPinning: pinning },
      onColumnOrderChange: (updater: Updater<ColumnOrderState>) => {
        setOrder(resolve(updater, order));
        schedule();
      },
      onColumnVisibilityChange: (updater: Updater<ColumnVisibilityState>) => {
        setVisibility(resolve(updater, visibility));
        schedule();
      },
      onColumnPinningChange: (updater: Updater<ColumnPinningState>) => {
        setPinning(resolve(updater, pinning));
        schedule();
      },
    }),
    [order, visibility, pinning, schedule],
  );

  // Widths are not part of the table's state (a drag would re-render the sheet on every frame), so
  // they are read from the table's own store: put back once, then watched. Call this from an
  // effect, as in the example above; it returns what undoes it.
  const saved = query.data?.layout;
  const bind = useCallback(
    (next: LayoutTable) => {
      tableRef.current = next;
      if (ready && sizingFor.current !== sheetKey) {
        sizingFor.current = sheetKey;
        const sizing = fromLayout(saved, fixed).columnSizing;
        if (Object.keys(sizing).length > 0) {
          seeding.current = true;
          next.setColumnSizing(sizing);
          seeding.current = false;
        }
      }
      const { unsubscribe } = next.atoms.columnSizing.subscribe(schedule);
      return () => {
        unsubscribe();
        if (tableRef.current === next) tableRef.current = null;
      };
    },
    [ready, sheetKey, saved, fixed, schedule],
  );

  /** Back to the organization's layout, or the app's own when there is none. */
  const reset = useCallback(async () => {
    clearTimeout(timer.current);
    dirty.current = false;
    await resetSheetLayout(sheetKey).catch(() => undefined);
    const fresh = await client
      .fetchQuery({ ...sheetLayoutQuery(sheetKey), staleTime: 0 })
      .catch(() => null);
    const start = fromLayout(fresh?.layout, fixed, hidden);
    seeding.current = true;
    setOrder(start.columnOrder);
    setVisibility(start.columnVisibility);
    setPinning(start.columnPinning);
    tableRef.current?.setColumnSizing(start.columnSizing);
    seeding.current = false;
    setOwn(false);
  }, [client, sheetKey, fixed, hidden]);

  return { ready, own, options, bind, reset };
}
