import { describe, expect, it } from 'vitest';
import { fromLayout, toLayout, withoutFixed } from './sheet-layout';

const state = {
  columnOrder: ['b', 'gone', 'a'],
  columnVisibility: { a: false, gone: false },
  columnPinning: { start: ['gone', 'b'], end: [] },
  columnSizing: { a: 300, gone: 120 },
};

describe('toLayout', () => {
  it('keeps what the sheet holds and drops ids it no longer has', () => {
    expect(toLayout(state, new Set(['a', 'b', 'c']))).toEqual({
      v: 1,
      columnOrder: ['b', 'a'],
      columnVisibility: { a: false },
      columnPinning: { start: ['b'], end: [] },
      columnSizing: { a: 300 },
    });
  });

  it('keeps everything while the columns are not loaded, since none can be told to be gone', () => {
    expect(toLayout(state, null)).toEqual({
      v: 1,
      ...state,
      columnPinning: { start: ['gone', 'b'], end: [] },
    });
  });

  it('is empty for a sheet nobody touched', () => {
    expect(
      toLayout(
        { columnOrder: [], columnVisibility: {}, columnPinning: {}, columnSizing: {} },
        new Set(['a']),
      ),
    ).toEqual({
      v: 1,
      columnOrder: [],
      columnVisibility: {},
      columnPinning: { start: [], end: [] },
      columnSizing: {},
    });
  });
});

describe('fromLayout', () => {
  it('starts a sheet with nothing changed when there is no layout', () => {
    const empty = {
      columnOrder: [],
      columnVisibility: {},
      columnPinning: { start: [], end: [] },
      columnSizing: {},
    };
    expect(fromLayout(null)).toEqual(empty);
    expect(fromLayout(undefined)).toEqual(empty);
    expect(fromLayout({ v: 1 })).toEqual(empty);
  });

  it('fills in what a partial layout leaves out', () => {
    expect(fromLayout({ v: 1, columnSizing: { a: 200 }, columnPinning: { start: ['a'] } })).toEqual(
      {
        columnOrder: [],
        columnVisibility: {},
        columnPinning: { start: ['a'], end: [] },
        columnSizing: { a: 200 },
      },
    );
  });

  it('round-trips a layout', () => {
    const layout = toLayout(state, null);
    expect(toLayout(fromLayout(layout), null)).toEqual(layout);
  });
});

describe('withoutFixed', () => {
  const layout = {
    v: 1 as const,
    columnOrder: ['a', 'add_field'],
    columnVisibility: { a: false, add_field: false },
    columnPinning: { start: ['add_field', 'a'], end: [] },
    columnSizing: { a: 100, add_field: 300 },
  };

  it('drops what a layout says of a fixed column, keeping the rest', () => {
    expect(withoutFixed(layout, ['add_field'])).toEqual({
      v: 1,
      columnOrder: ['a', 'add_field'], // where it sits is the sheet's own business
      columnVisibility: { a: false },
      columnPinning: { start: ['a'], end: [] },
      columnSizing: { a: 100 },
    });
  });

  it('is the layout itself when nothing is fixed', () =>
    expect(withoutFixed(layout, [])).toBe(layout));

  it('does not invent keys a partial layout leaves out', () => {
    expect(withoutFixed({ v: 1, columnSizing: { add_field: 5, a: 90 } }, ['add_field'])).toEqual({
      v: 1,
      columnSizing: { a: 90 },
    });
  });

  it('is applied when a layout is read back', () => {
    expect(fromLayout(layout, ['add_field']).columnVisibility).toEqual({ a: false });
  });
});

describe('fromLayout with columns hidden by default', () => {
  it('starts them hidden, and lets what was saved say otherwise', () => {
    expect(fromLayout(null, [], ['created_at']).columnVisibility).toEqual({ created_at: false });
    expect(
      fromLayout({ v: 1, columnVisibility: { created_at: true } }, [], ['created_at']).columnVisibility,
    ).toEqual({ created_at: true });
    expect(
      fromLayout({ v: 1, columnVisibility: { name: false } }, [], ['created_at']).columnVisibility,
    ).toEqual({ created_at: false, name: false });
  });
});
