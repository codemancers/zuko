import { describe, expect, it } from 'vitest';
import {
  headerFilterKind,
  headerValue,
  mergeHeaderFilters,
  toHeaderFilters,
} from './header-filters';
import type { FieldDef, ColumnFilter } from './records';

const field = (name: string, type: FieldDef['type'], extra: Partial<FieldDef> = {}): FieldDef => ({
  name,
  label: name,
  type,
  required: false,
  unique: false,
  filterable: true,
  read_only: false,
  sensitive: false,
  max_length: null,
  config: {},
  ...extra,
});
const fields = [
  field('name', 'TEXT'),
  field('amount', 'NUMBER'),
  field('active', 'BOOLEAN'),
  field('owner', 'USER'),
];

describe('sheet header filters', () => {
  it('offers filters only for fields supported by the backend', () => {
    expect(headerFilterKind(fields[0])).toBe('text');
    expect(headerFilterKind(fields[1])).toBe('number');
    expect(headerFilterKind(field('due', 'TIMESTAMP'))).toBe('date');
    expect(headerFilterKind(fields[2])).toBe('values');
    // A list of members and a file need no switch: the server answers for both.
    expect(headerFilterKind(field('users', 'USER', { filterable: false, config: { many: true } }))).toBe('values');
    expect(headerFilterKind(field('contract', 'FILE', { filterable: false }))).toBe('file');
    for (const unsupported of [
      field('private', 'TEXT', { sensitive: true }),
      field('link', 'LINK'),
      field('private_file', 'FILE', { sensitive: true }),
      field('disabled', 'TEXT', { filterable: false }),
    ])
      expect(headerFilterKind(unsupported)).toBeUndefined();
  });

  it('preserves blank and boolean selections when translating between the URL and sheet', () => {
    const filters: ColumnFilter[] = [{ field: 'active', op: 'IN', value: '[null,"true"]' }];
    const previous = toHeaderFilters(fields, filters, []);
    expect(previous).toEqual([{ id: 'active', value: [null, 'Yes'] }]);
    expect(
      mergeHeaderFilters(
        fields,
        previous,
        [{ id: 'active', value: [null, 'No'] }],
        filters,
        { active: [{ value: 'false', count: 2 }] },
        [],
      ),
    ).toEqual([{ field: 'active', op: 'IN', value: '[null,"false"]' }]);
  });

  it('keeps advanced filters on untouched columns and replaces edited columns', () => {
    const filters: ColumnFilter[] = [
      { field: 'amount', op: 'GREATER_THAN', value: '10' },
      { field: 'name', op: 'CONTAINS', value: 'Ada' },
    ];
    expect(
      mergeHeaderFilters(
        fields,
        toHeaderFilters(fields, filters, []),
        [{ id: 'name', value: 'Grace' }],
        filters,
        {},
        [],
      ),
    ).toEqual([
      { field: 'amount', op: 'GREATER_THAN', value: '10' },
      { field: 'name', op: 'CONTAINS', value: 'Grace' },
    ]);
  });

  it('distinguishes members sharing a display name and retains selected values absent from facets', () => {
    const members = [
      { value: '1', label: 'Sam' },
      { value: '2', label: 'Sam' },
    ];
    expect(headerValue(fields[3], '1', members)).toBe('Sam (1)');
    const filters: ColumnFilter[] = [{ field: 'owner', op: 'IN', value: '["1","2"]' }];
    expect(
      mergeHeaderFilters(
        fields,
        toHeaderFilters(fields, filters, members),
        [{ id: 'owner', value: ['Sam (2)'] }],
        filters,
        {},
        members,
      ),
    ).toEqual([{ field: 'owner', op: 'IN', value: '["2"]' }]);
  });
});

describe('filtering by a link column', () => {
  const campaigns = field('campaigns', 'LINK', {
    filterable: false,
    config: { link: 'prospect_campaign', target: 'campaign', many: true },
  });
  const all = [...fields, campaigns];
  const facets = {
    campaigns: [
      { value: '7', label: 'Spring', count: 2 },
      { value: '8', label: 'Summit', count: 1 },
      { value: null, label: null, count: 4 },
    ],
  };

  it('offers a checklist for the side that holds the link, not for the reverse side', () => {
    expect(headerFilterKind(campaigns)).toBe('values');
    expect(headerFilterKind(field('prospects', 'LINK', { filterable: false }))).toBeUndefined();
  });

  it('shows the picked records by name and sends their ids', () => {
    const picked = [{ id: 'campaigns', value: ['Summit'] }];
    expect(mergeHeaderFilters(all, [], picked, [], facets, [])).toEqual([
      { field: 'campaigns', op: 'IN', value: '["8"]' },
    ]);
    const filters: ColumnFilter[] = [{ field: 'campaigns', op: 'IN', value: '["7",null]' }];
    expect(toHeaderFilters(all, filters, [], facets)).toEqual([
      { id: 'campaigns', value: ['Spring', null] },
    ]);
  });

  it('keeps a picked record that is not in the checklist, by its id', () => {
    const filters: ColumnFilter[] = [{ field: 'campaigns', op: 'IN', value: '["9"]' }];
    const shown = toHeaderFilters(all, filters, [], facets);
    expect(shown).toEqual([{ id: 'campaigns', value: ['#9'] }]);
    expect(mergeHeaderFilters(all, [], [{ id: 'campaigns', value: ['#9', 'Spring'] }], filters, facets, [])).toEqual([
      { field: 'campaigns', op: 'IN', value: '["9","7"]' },
    ]);
  });

  it('turns a number range into at-least and at-most filters, and back', () => {
    const range = { min: '3', max: '8' };
    expect(
      mergeHeaderFilters(fields, [], [{ id: 'amount', value: range }], [], {}, []),
    ).toEqual([
      { field: 'amount', op: 'GREATER_THAN_OR_EQUAL_TO', value: '3' },
      { field: 'amount', op: 'LESS_THAN_OR_EQUAL_TO', value: '8' },
    ]);
    expect(
      toHeaderFilters(
        fields,
        [
          { field: 'amount', op: 'GREATER_THAN_OR_EQUAL_TO', value: '3' },
          { field: 'amount', op: 'LESS_THAN_OR_EQUAL_TO', value: '8' },
        ],
        [],
      ),
    ).toEqual([{ id: 'amount', value: range }]);
  });

  it('lets empty replace a range, and drops a range that was cleared', () => {
    const filters: ColumnFilter[] = [{ field: 'amount', op: 'GREATER_THAN_OR_EQUAL_TO', value: '3' }];
    const previous = toHeaderFilters(fields, filters, []);
    expect(
      mergeHeaderFilters(fields, previous, [{ id: 'amount', value: { empty: 'null' } }], filters, {}, []),
    ).toEqual([{ field: 'amount', op: 'IS_NULL', value: '' }]);
    expect(mergeHeaderFilters(fields, previous, [], filters, {}, [])).toEqual([]);
  });

  it('maps the owner, team and assigned columns to their own filters', () => {
    const filters: ColumnFilter[] = [{ field: 'assignee', op: 'IN', value: '["4",null]' }];
    const previous = toHeaderFilters(fields, filters, []);
    expect(previous).toEqual([{ id: 'assignees', value: ['4', null] }]);
    expect(
      mergeHeaderFilters(fields, previous, [{ id: 'assignees', value: ['5'] }], filters, {}, []),
    ).toEqual([{ field: 'assignee', op: 'IN', value: '["5"]' }]);
    expect(mergeHeaderFilters(fields, previous, [], filters, {}, [])).toEqual([]);
  });

  it('holds a file as has-a-file or has-none, and text as contains or empty', () => {
    const withFile = [...fields, field('contract', 'FILE', { filterable: false })];
    const filters: ColumnFilter[] = [{ field: 'contract', op: 'IS_NOT_NULL', value: '' }];
    const previous = toHeaderFilters(withFile, filters, []);
    expect(previous).toEqual([{ id: 'contract', value: { empty: 'notnull' } }]);
    expect(
      mergeHeaderFilters(withFile, previous, [{ id: 'contract', value: { empty: 'null' } }], filters, {}, []),
    ).toEqual([{ field: 'contract', op: 'IS_NULL', value: '' }]);

    const empty: ColumnFilter[] = [{ field: 'name', op: 'IS_NULL', value: '' }];
    expect(toHeaderFilters(fields, empty, [])).toEqual([{ id: 'name', value: { empty: 'null' } }]);
    expect(
      mergeHeaderFilters(fields, [], [{ id: 'name', value: { empty: 'notnull' } }], [], {}, []),
    ).toEqual([{ field: 'name', op: 'IS_NOT_NULL', value: '' }]);
    // Words win over empty: typing replaces it.
    expect(
      mergeHeaderFilters(fields, toHeaderFilters(fields, empty, []), [{ id: 'name', value: 'ada' }], empty, {}, []),
    ).toEqual([{ field: 'name', op: 'CONTAINS', value: 'ada' }]);
  });
});
