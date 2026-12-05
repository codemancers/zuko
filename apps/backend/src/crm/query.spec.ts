import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client';
import { CrmError } from './errors';
import type { FieldDef } from './field-types';
import { filterSql, orderSql, type FilterGroup } from './query';

const field = (over: Partial<FieldDef> & Pick<FieldDef, 'name' | 'type'>): FieldDef => ({
  required: false,
  isUnique: false,
  filterable: true,
  readOnly: false,
  sensitive: false,
  maxLength: null,
  config: {},
  ...over,
});

const fields = [
  field({ name: 'name', type: 'TEXT' }),
  field({ name: 'amount', type: 'NUMBER' }),
  field({ name: 'closed_at', type: 'TIMESTAMP' }),
  field({ name: 'hidden', type: 'TEXT', filterable: false }),
];

const group = (...filters: FilterGroup['filters']): FilterGroup[] => [{ logical_operator: 'AND', filters }];

function errorsOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return (error as CrmError).errors.map((e) => `${e.field}:${e.code}`);
  }
  return [];
}

describe('filterSql', () => {
  it('matches everything with no filters', () => {
    expect(filterSql([], fields).sql).toBe('TRUE');
    expect(filterSql([{ logical_operator: 'AND', filters: [] }], fields).sql).toBe('TRUE');
  });

  it('binds property names and values instead of splicing them in', () => {
    const sql = filterSql(group({ field_path: 'amount', operator: 'GREATER_THAN', value: 100 }), fields);
    expect(sql.sql).toContain('->>');
    expect(sql.sql).not.toContain('amount');
    expect(sql.values).toContain('amount');
    expect(sql.values).toContain(100);
  });

  it('casts numbers and timestamps', () => {
    expect(filterSql(group({ field_path: 'amount', operator: 'EQUALS', value: 1 }), fields).sql).toContain('::numeric');
    expect(
      filterSql(group({ field_path: 'closed_at', operator: 'LESS_THAN', value: '2026-01-01' }), fields).values,
    ).toContain('2026-01-01T00:00:00.000Z');
  });

  it('escapes LIKE wildcards', () => {
    const sql = filterSql(group({ field_path: 'name', operator: 'CONTAINS', value: '50%_\\' }), fields);
    expect(sql.values).toContain('%50\\%\\_\\\\%');
  });

  it('ORs groups and uses each group operator inside', () => {
    const sql = filterSql(
      [
        { logical_operator: 'OR', filters: [{ field_path: 'name', operator: 'EQUALS', value: 'a' }, { field_path: 'name', operator: 'EQUALS', value: 'b' }] },
        { logical_operator: 'AND', filters: [{ field_path: 'amount', operator: 'IS_NULL' }] },
      ],
      fields,
    ).sql;
    expect(sql).toMatch(/\) OR \(/);
    expect(sql).toContain(' OR ');
  });

  it('only filters on filterable fields and known paths', () => {
    expect(errorsOf(() => filterSql(group({ field_path: 'hidden', operator: 'EQUALS', value: 'x' }), fields))).toEqual([
      'hidden:INVALID_FIELD',
    ]);
    expect(errorsOf(() => filterSql(group({ field_path: 'nope', operator: 'EQUALS', value: 'x' }), fields))).toEqual([
      'nope:INVALID_FIELD',
    ]);
  });

  it('allows system columns', () => {
    expect(() => filterSql(group({ field_path: 'created_at', operator: 'GREATER_THAN', value: '2026-01-01' }), fields)).not.toThrow();
    expect(() => filterSql(group({ field_path: 'owner_id', operator: 'EQUALS', value: '7' }), fields)).not.toThrow();
  });

  it('rejects operators that do not fit the field', () => {
    expect(errorsOf(() => filterSql(group({ field_path: 'name', operator: 'GREATER_THAN', value: 'a' }), fields))).toEqual(['name:INVALID_FIELD']);
    expect(errorsOf(() => filterSql(group({ field_path: 'amount', operator: 'CONTAINS', value: '1' }), fields))).toEqual(['amount:INVALID_FIELD']);
    expect(errorsOf(() => filterSql(group({ field_path: 'amount', operator: 'EQUALS', value: 'ten' }), fields))).toEqual(['amount:INVALID_FIELD']);
    expect(errorsOf(() => filterSql(group({ field_path: 'amount', operator: 'BETWEEN', values: [1] }), fields))).toEqual(['amount:INVALID_FIELD']);
    expect(errorsOf(() => filterSql(group({ field_path: 'amount', operator: 'IN', values: [] }), fields))).toEqual(['amount:INVALID_FIELD']);
  });
});

describe('orderSql', () => {
  it('defaults to newest first with id as tie-breaker', () => {
    const sql = orderSql(undefined, fields).sql;
    expect(sql).toContain('"created_at" DESC');
    expect(sql).toContain('r."id" DESC');
  });

  it('sorts by a filterable field', () => {
    expect(orderSql({ field: 'amount', direction: 'ASC' }, fields).sql).toContain('ASC NULLS LAST');
  });

  it('rejects fields that cannot be sorted', () => {
    expect(errorsOf(() => orderSql({ field: 'hidden', direction: 'ASC' }, fields))).toEqual(['hidden:INVALID_SORT_FIELD']);
    expect(errorsOf(() => orderSql({ field: 'nope', direction: 'ASC' }, fields))).toEqual(['nope:INVALID_SORT_FIELD']);
  });
});

describe('filterSql on a link', () => {
  const link = field({ name: 'campaigns', type: 'LINK', filterable: false, config: { link: 'prospect_campaign', target: 'campaign' } });
  const target = { definitionId: 12n, visible: Prisma.sql`TRUE` };
  const targets = new Map([['campaigns', target]]);

  it('asks whether any of the chosen records is linked, binding the ids', () => {
    const sql = filterSql(group({ field_path: 'campaigns', operator: 'IN', values: ['4', 5] }), [link], targets);
    expect(sql.sql).toContain('EXISTS');
    expect(sql.sql).not.toContain('4');
    expect(sql.values).toContain(12n);
  });

  it('refuses a link with no visible targets, bad ids or an operator that does not fit', () => {
    const asked = (f: FilterGroup['filters'][number], map = targets) => errorsOf(() => filterSql(group(f), [link], map));
    expect(asked({ field_path: 'campaigns', operator: 'IS_NULL' }, new Map())).toEqual(['campaigns:INVALID_FIELD']);
    expect(asked({ field_path: 'campaigns', operator: 'IN', values: ['x'] })).toEqual(['campaigns:INVALID_FIELD']);
    expect(asked({ field_path: 'campaigns', operator: 'CONTAINS', value: 'x' })).toEqual(['campaigns:INVALID_FIELD']);
    expect(asked({ field_path: 'campaigns', operator: 'IS_NULL' })).toEqual([]);
    const hidden = field({ name: 'secret', type: 'LINK', sensitive: true, config: { link: 'x', target: 'campaign' } });
    expect(
      errorsOf(() => filterSql(group({ field_path: 'secret', operator: 'IS_NULL' }), [hidden], new Map([['secret', target]]))),
    ).toEqual(['secret:INVALID_FIELD']);
  });
});

describe('on a field that holds several choices', () => {
  const tagged = [
    field({ name: 'tags', type: 'ENUM', config: { options: ['a', 'b'], many: true } }),
    field({ name: 'unlisted', type: 'ENUM', filterable: false, config: { options: ['a'], many: true } }),
  ];
  const sqlOf = (filter: FilterGroup['filters'][number]) => filterSql(group(filter), tagged);

  it('asks whether the list holds a choice, any of some, or none, binding the names', () => {
    const equals = sqlOf({ field_path: 'tags', operator: 'EQUALS', value: 'a' });
    expect(equals.sql).toContain('jsonb_exists_any');
    expect(equals.sql).not.toContain("'a'");
    expect(equals.values).toContain('tags');
    expect(equals.values).toContainEqual(['a']);

    expect(sqlOf({ field_path: 'tags', operator: 'IN', values: ['a', 'b'] }).values).toContainEqual(['a', 'b']);
    expect(sqlOf({ field_path: 'tags', operator: 'NOT_IN', values: ['a'] }).sql).toContain('NOT jsonb_exists_any');
    expect(sqlOf({ field_path: 'tags', operator: 'IS_NULL' }).sql).toContain('jsonb_array_length');
  });

  it('counts a null among the values as holding no choice at all', () => {
    const inOrEmpty = sqlOf({ field_path: 'tags', operator: 'IN', values: ['a', null] }).sql;
    expect(inOrEmpty).toContain(' OR ');
    expect(inOrEmpty).toContain('jsonb_array_length');
  });

  it('refuses operators that do not fit, values that are not text, and a field not marked filterable', () => {
    expect(errorsOf(() => sqlOf({ field_path: 'tags', operator: 'CONTAINS', value: 'a' }))).toEqual(['tags:INVALID_FIELD']);
    expect(errorsOf(() => sqlOf({ field_path: 'tags', operator: 'EQUALS', value: 3 }))).toEqual(['tags:INVALID_FIELD']);
    expect(errorsOf(() => sqlOf({ field_path: 'tags', operator: 'IN', values: [] }))).toEqual(['tags:INVALID_FIELD']);
    expect(errorsOf(() => sqlOf({ field_path: 'unlisted', operator: 'EQUALS', value: 'a' }))).toEqual(['unlisted:INVALID_FIELD']);
  });

  it('cannot be sorted', () => {
    expect(errorsOf(() => orderSql({ field: 'tags', direction: 'ASC' }, tagged))).toEqual(['tags:INVALID_SORT_FIELD']);
  });
});

describe('on who a record is assigned to, and who made it', () => {
  const sqlOf = (filter: FilterGroup['filters'][number]) => filterSql(group(filter), fields);

  it('asks whether anyone, any of some people, or nobody is assigned, binding the ids', () => {
    const some = sqlOf({ field_path: 'assignee', operator: 'IN', values: ['4', '5'] });
    expect(some.sql).toContain('record_assignment');
    expect(some.values).toContainEqual([4n, 5n]);
    expect(sqlOf({ field_path: 'assignee', operator: 'IS_NULL' }).sql).toContain('NOT EXISTS');
    expect(sqlOf({ field_path: 'assignee', operator: 'IS_NOT_NULL' }).sql).not.toContain('NOT EXISTS');
    // A null among the people is "nobody": records with no one, or with one of them.
    const orNone = sqlOf({ field_path: 'assignee', operator: 'IN', values: ['4', null] }).sql;
    expect(orNone).toContain('NOT EXISTS');
    expect(orNone).toContain(' OR ');
    expect(sqlOf({ field_path: 'assignee', operator: 'IN', values: [null] }).sql).toContain('NOT EXISTS');
  });

  it('refuses what does not fit an assignee', () => {
    expect(errorsOf(() => sqlOf({ field_path: 'assignee', operator: 'CONTAINS', value: 'a' }))).toEqual([
      'assignee:INVALID_FIELD',
    ]);
    expect(errorsOf(() => sqlOf({ field_path: 'assignee', operator: 'IN', values: ['x'] }))).toEqual([
      'assignee:INVALID_FIELD',
    ]);
    expect(errorsOf(() => sqlOf({ field_path: 'assignee', operator: 'IN', values: [] }))).toEqual([
      'assignee:INVALID_FIELD',
    ]);
  });

  it('filters by who created or last changed a record, as ids', () => {
    const made = sqlOf({ field_path: 'created_by', operator: 'IN', values: ['2'] });
    expect(made.sql).toContain('"created_by"');
    expect(made.values).toContainEqual([2n]);
    expect(sqlOf({ field_path: 'updated_by', operator: 'IS_NULL' }).sql).toContain('"updated_by" IS NULL');
  });
});

describe('on a list of members, and on a file', () => {
  // Neither needs searching switched on: the server can always answer for them.
  const held = [
    field({ name: 'team', type: 'USER', filterable: false, config: { many: true } }),
    field({ name: 'contract', type: 'FILE', filterable: false }),
    field({ name: 'scans', type: 'FILE', filterable: false, config: { many: true } }),
    field({ name: 'secret', type: 'FILE', sensitive: true, filterable: false }),
  ];
  const sqlOf = (filter: FilterGroup['filters'][number]) => filterSql(group(filter), held);

  it('asks a list of members as it asks a list of choices, binding the ids', () => {
    const some = sqlOf({ field_path: 'team', operator: 'IN', values: ['4', '5'] });
    expect(some.sql).toContain('jsonb_exists_any');
    expect(some.values).toContainEqual(['4', '5']);
    expect(sqlOf({ field_path: 'team', operator: 'IS_NULL' }).sql).toContain('jsonb_array_length');
    expect(sqlOf({ field_path: 'team', operator: 'IN', values: ['4', null] }).sql).toContain(' OR ');
  });

  it('asks whether a file field holds a file, from the table files are kept in', () => {
    const none = sqlOf({ field_path: 'contract', operator: 'IS_NULL' });
    expect(none.sql).toContain('NOT EXISTS');
    expect(none.sql).toContain('record_file');
    expect(none.values).toContain('contract');
    const some = sqlOf({ field_path: 'scans', operator: 'IS_NOT_NULL' });
    expect(some.sql).not.toContain('NOT EXISTS');
    expect(some.values).toContain('scans');
  });

  it('refuses what does not fit a file, and a file marked sensitive', () => {
    expect(errorsOf(() => sqlOf({ field_path: 'contract', operator: 'EQUALS', value: '1' }))).toEqual([
      'contract:INVALID_FIELD',
    ]);
    expect(errorsOf(() => sqlOf({ field_path: 'secret', operator: 'IS_NULL' }))).toEqual([
      'secret:INVALID_FIELD',
    ]);
  });
});

describe('filterSql on the other side of a link', () => {
  const targets = new Map([
    ['reverse:deal_contact', { definitionId: 7n, visible: Prisma.sql`TRUE`, reverse: true }],
  ]);
  const asked = (f: FilterGroup['filters'][number], map = targets) => filterSql(group(f), fields, map);

  it('reads the links the other way round: the records that link to this one', () => {
    const some = asked({ field_path: 'reverse:deal_contact', operator: 'IN', values: ['4', '5'] });
    expect(some.sql).toContain('EXISTS');
    // This record is the link's target, and the ids asked for are its sources.
    expect(some.sql).toContain('a."target_id" = r."id"');
    expect(some.sql).toContain('a."source_id" = ANY(');
    expect(some.values).toContain(7n);
    expect(asked({ field_path: 'reverse:deal_contact', operator: 'IS_NULL' }).sql).toContain('NOT EXISTS');
  });

  it('refuses a kind of link the caller cannot reach, and what does not fit', () => {
    expect(errorsOf(() => asked({ field_path: 'reverse:deal_contact', operator: 'IS_NULL' }, new Map()))).toEqual([
      'reverse:deal_contact:INVALID_FIELD',
    ]);
    expect(errorsOf(() => asked({ field_path: 'reverse:deal_contact', operator: 'CONTAINS', value: 'x' }))).toEqual([
      'reverse:deal_contact:INVALID_FIELD',
    ]);
  });

  it('still reads a link field from the side that holds it', () => {
    const link = field({ name: 'contact', type: 'LINK', filterable: false, config: { link: 'deal_contact', target: 'contact' } });
    const forward = filterSql(
      group({ field_path: 'contact', operator: 'IN', values: ['4'] }),
      [link],
      new Map([['contact', { definitionId: 7n, visible: Prisma.sql`TRUE` }]]),
    );
    expect(forward.sql).toContain('a."source_id" = r."id"');
    expect(forward.sql).toContain('a."target_id" = ANY(');
  });
});
