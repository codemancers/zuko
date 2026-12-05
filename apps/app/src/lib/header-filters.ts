import type { ColumnFiltersState } from '@tanstack/react-table';
import { PEOPLE_FILTERS, type ColumnFilter, type FieldDef } from '@/lib/records';

type Member = { value: string; label: string };
export type FacetEntry = { value: string | null; count: number; label?: string | null };
export type FieldFacets = Record<string, FacetEntry[]>;

export function headerFilterKind(field: FieldDef) {
  if (field.sensitive) return undefined;
  // A link is filtered by which records it reaches; only the side that holds the field can be.
  if (field.type === 'LINK') return field.config.link ? 'values' : undefined;
  // A file is asked whether there is one; and a list of members can always be ticked from, with no
  // need to switch searching on, as the server answers for both.
  if (field.type === 'FILE') return 'file';
  if (field.type === 'USER' && field.config.many) return 'values';
  if (!field.filterable) return undefined;
  // A number and a date are asked for a range, not ticked from a list of every value in use.
  if (field.type === 'NUMBER') return 'number';
  if (field.type === 'TIMESTAMP') return 'date';
  return field.type === 'TEXT' || field.type === 'EMAIL' ? 'text' : 'values';
}

/** What a number or date filter holds: a lowest and highest value, or whether it is empty. */
export type RangeFilterValue = { min?: string; max?: string; empty?: 'null' | 'notnull' };

const isRange = (kind: ReturnType<typeof headerFilterKind>) =>
  kind === 'number' || kind === 'date' || kind === 'file';

/** The range a field's filters ask for, as the header holds it. Other kinds of filter on it are not shown there. */
function rangeOf(current: ColumnFilter[]): RangeFilterValue | undefined {
  const min = current.find((filter) => filter.op === 'GREATER_THAN_OR_EQUAL_TO');
  const max = current.find((filter) => filter.op === 'LESS_THAN_OR_EQUAL_TO');
  const empty = current.find((filter) => filter.op === 'IS_NULL' || filter.op === 'IS_NOT_NULL');
  const range: RangeFilterValue = {
    ...(min ? { min: min.value } : {}),
    ...(max ? { max: max.value } : {}),
    ...(empty ? { empty: empty.op === 'IS_NULL' ? ('null' as const) : ('notnull' as const) } : {}),
  };
  return Object.keys(range).length > 0 ? range : undefined;
}

/** The filters a range stands for. Empty or not empty replaces a range, as the two cannot both hold. */
function rangeFilters(field: string, range: RangeFilterValue): ColumnFilter[] {
  if (range.empty)
    return [
      { field, op: range.empty === 'null' ? 'IS_NULL' : 'IS_NOT_NULL', value: '' },
    ];
  return [
    ...(range.min ? [{ field, op: 'GREATER_THAN_OR_EQUAL_TO' as const, value: range.min }] : []),
    ...(range.max ? [{ field, op: 'LESS_THAN_OR_EQUAL_TO' as const, value: range.max }] : []),
  ];
}

/** The people, or the linked records in use, a checklist can name for this field. */
export function optionsOf(field: FieldDef, members: Member[], facets: FieldFacets = {}): Member[] {
  if (field.type !== 'LINK') return members;
  return (facets[field.name] ?? []).flatMap((entry) =>
    entry.value === null ? [] : [{ value: entry.value, label: entry.label ?? `#${entry.value}` }],
  );
}

/** A checklist uses readable member names and yes/no labels rather than ids and booleans. */
export function headerValue(
  field: FieldDef,
  value: string | null,
  members: Member[],
): string | null {
  if (value === null) return null;
  if (field.type === 'BOOLEAN') return value === 'true' ? 'Yes' : 'No';
  if (field.type === 'USER' || field.type === 'LINK') {
    const member = members.find((entry) => entry.value === value);
    if (member)
      return members.some((entry) => entry.value !== value && entry.label === member.label)
        ? `${member.label} (${value})`
        : member.label;
    if (field.type === 'LINK') return `#${value}`;
  }
  return value;
}

export function toHeaderFilters(
  fields: FieldDef[],
  filters: ColumnFilter[],
  members: Member[],
  facets: FieldFacets = {},
): ColumnFiltersState {
  const people = PEOPLE_FILTERS.flatMap<ColumnFiltersState[number]>((p) => {
    const asked = filters.find((filter) => filter.field === p.field && filter.op === 'IN');
    return asked ? [{ id: p.column, value: JSON.parse(asked.value) as (string | null)[] }] : [];
  });
  const fieldEntries = fields.flatMap<ColumnFiltersState[number]>((field) => {
    const current = filters.filter((filter) => filter.field === field.name);
    if (headerFilterKind(field) === 'text') {
      const text = current.find((filter) => filter.op === 'CONTAINS');
      if (text) return [{ id: field.name, value: text.value }];
      const range = rangeOf(current);
      return range?.empty ? [{ id: field.name, value: range }] : [];
    }
    if (isRange(headerFilterKind(field))) {
      const range = rangeOf(current);
      return range ? [{ id: field.name, value: range }] : [];
    }
    if (headerFilterKind(field) !== 'values') return [];
    const picked = current.find(
      (filter) => filter.op === 'IN' || filter.op === 'EQUALS' || filter.op === 'IS_NULL',
    );
    if (!picked) return [];
    const values: (string | null)[] =
      picked.op === 'IN'
        ? JSON.parse(picked.value)
        : picked.op === 'IS_NULL'
          ? [null]
          : [picked.value];
    return [{ id: field.name, value: values.map((value) => headerValue(field, value, optionsOf(field, members, facets))) }];
  });
  return [...fieldEntries, ...people];
}

/** Replace only columns edited in the header; preserve older range/advanced filters in shared URLs. */
export function mergeHeaderFilters(
  fields: FieldDef[],
  previous: ColumnFiltersState,
  next: ColumnFiltersState,
  filters: ColumnFilter[],
  facets: FieldFacets,
  members: Member[],
): ColumnFilter[] {
  const changed = new Set(
    [...previous, ...next]
      .map((entry) => entry.id)
      .filter(
        (id) =>
          JSON.stringify(previous.find((entry) => entry.id === id)?.value) !==
          JSON.stringify(next.find((entry) => entry.id === id)?.value),
      ),
  );
  // A people column is named for the sheet column; its filters are named for the field they ask about.
  const fieldOf = (id: string) => PEOPLE_FILTERS.find((p) => p.column === id)?.field ?? id;
  const result = filters.filter(
    (filter) => ![...changed].some((id) => fieldOf(id) === filter.field),
  );
  for (const entry of next) {
    if (!changed.has(entry.id)) continue;
    const asked = PEOPLE_FILTERS.find((p) => p.column === entry.id);
    if (asked) {
      if (Array.isArray(entry.value) && entry.value.length)
        result.push({ field: asked.field, op: 'IN', value: JSON.stringify(entry.value) });
      continue;
    }
    const field = fields.find((candidate) => candidate.name === entry.id);
    if (!field) continue;
    if (headerFilterKind(field) === 'text') {
      if (typeof entry.value === 'string' && entry.value.trim())
        result.push({ field: field.name, op: 'CONTAINS', value: entry.value.trim() });
      else if (entry.value && typeof entry.value === 'object')
        result.push(...rangeFilters(field.name, entry.value as RangeFilterValue));
    } else if (isRange(headerFilterKind(field))) {
      if (entry.value && typeof entry.value === 'object')
        result.push(...rangeFilters(field.name, entry.value as RangeFilterValue));
    } else if (
      headerFilterKind(field) === 'values' &&
      Array.isArray(entry.value) &&
      entry.value.length
    ) {
      const existing = filters
        .filter((filter) => filter.field === field.name)
        .flatMap((filter): (string | null)[] =>
          filter.op === 'IN'
            ? JSON.parse(filter.value)
            : filter.op === 'IS_NULL'
              ? [null]
              : filter.op === 'EQUALS'
                ? [filter.value]
                : [],
        );
      const raw = [...(facets[field.name] ?? []).map((item) => item.value), ...existing];
      const values = entry.value.flatMap((picked): (string | null)[] => {
        const match = raw.find((value) => headerValue(field, value, optionsOf(field, members, facets)) === picked);
        return match === undefined ? [] : [match];
      });
      if (values.length)
        result.push({ field: field.name, op: 'IN', value: JSON.stringify([...new Set(values)]) });
    }
  }
  return result;
}
