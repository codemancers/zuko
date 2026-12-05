import { describe, expect, it } from 'vitest';
import { layoutBody, mergeLayouts, parseSheetKey } from './sheet-layouts';

describe('parseSheetKey', () => {
  it('knows the settings sheets and record sheets', () => {
    expect(parseSheetKey('members')).toEqual({ kind: 'fixed', key: 'members' });
    expect(parseSheetKey('account-connections')).toEqual({
      kind: 'fixed',
      key: 'account-connections',
    });
    expect(parseSheetKey('records:contact')).toEqual({
      kind: 'records',
      key: 'records:contact',
      object: 'contact',
    });
    expect(parseSheetKey('records:custom_thing_2')?.kind).toBe('records');
  });

  it.each([
    '',
    'records:',
    'records:Contact',
    'records:1abc',
    'records:a-b',
    'records:contact:x',
    'other',
    'Members',
    'records:' + 'a'.repeat(64),
  ])('rejects %j', (key) => expect(parseSheetKey(key)).toBeNull());
});

describe('layoutBody', () => {
  it('accepts a full layout and a partial one', () => {
    const full = {
      v: 1,
      columnOrder: ['a', 'b'],
      columnVisibility: { a: false },
      columnPinning: { start: ['a'], end: [] },
      columnSizing: { a: 240 },
    };
    expect(layoutBody.parse(full)).toEqual(full);
    expect(layoutBody.parse({ v: 1, columnSizing: { a: 100 } })).toEqual({
      v: 1,
      columnSizing: { a: 100 },
    });
  });

  it.each([
    ['an unknown key', { v: 1, sort: [] }],
    ['a missing version', { columnOrder: [] }],
    ['another version', { v: 2 }],
    ['a width too small', { v: 1, columnSizing: { a: 3 } }],
    ['a width too large', { v: 1, columnSizing: { a: 5000 } }],
    ['a fractional width', { v: 1, columnSizing: { a: 100.5 } }],
    ['a non-boolean visibility', { v: 1, columnVisibility: { a: 'no' } }],
    ['an empty column id', { v: 1, columnOrder: [''] }],
    ['a long column id', { v: 1, columnOrder: ['x'.repeat(101)] }],
    ['too many columns', { v: 1, columnOrder: Array.from({ length: 201 }, (_, i) => `c${i}`) }],
    ['an unknown pin side', { v: 1, columnPinning: { middle: [] } }],
  ])('rejects %s', (_name, body) => expect(layoutBody.safeParse(body).success).toBe(false));
});

describe('mergeLayouts', () => {
  it('is nothing when neither has a layout', () => expect(mergeLayouts(null, null)).toBeNull());

  it('is whichever exists', () => {
    expect(mergeLayouts(null, { v: 1, columnOrder: ['a'] })).toEqual({ v: 1, columnOrder: ['a'] });
    expect(mergeLayouts({ v: 1, columnOrder: ['a'] }, null)).toEqual({ v: 1, columnOrder: ['a'] });
  });

  it("puts a person's keys over the default's, key by key", () => {
    expect(
      mergeLayouts(
        { v: 1, columnOrder: ['a', 'b'], columnSizing: { a: 100 } },
        { v: 1, columnSizing: { a: 300 } },
      ),
    ).toEqual({
      v: 1,
      columnOrder: ['a', 'b'],
      columnSizing: { a: 300 },
    });
  });
});
