import { Prisma } from '../generated/prisma/client';
import { validationFailed, type FieldError } from './errors';
import { parseId } from './ids';
import { holdsSeveralChoices, holdsSeveralMembers, type FieldDef } from './field-types';

export const OPERATORS = [
  'EQUALS',
  'NOT_EQUALS',
  'GREATER_THAN',
  'LESS_THAN',
  'GREATER_THAN_OR_EQUAL_TO',
  'LESS_THAN_OR_EQUAL_TO',
  'BETWEEN',
  'IN',
  'NOT_IN',
  'IS_NULL',
  'IS_NOT_NULL',
  'CONTAINS',
  'STARTS_WITH',
  'ENDS_WITH',
] as const;
export type Operator = (typeof OPERATORS)[number];

export interface Filter {
  field_path: string;
  operator: Operator;
  value?: unknown;
  values?: unknown[];
}
export interface FilterGroup {
  logical_operator: 'AND' | 'OR';
  filters: Filter[];
}

type Kind = 'text' | 'number' | 'boolean' | 'timestamp' | 'id';

interface Column {
  expr: Prisma.Sql;
  kind: Kind;
  /** Postgres type used to cast bound values and arrays. */
  pg: string;
}

const SYSTEM_COLUMNS: Record<string, Column> = {
  id: { expr: Prisma.raw('r."id"'), kind: 'id', pg: 'bigint' },
  owner_id: { expr: Prisma.raw('r."owner_id"'), kind: 'id', pg: 'bigint' },
  team_id: { expr: Prisma.raw('r."team_id"'), kind: 'id', pg: 'bigint' },
  created_by: { expr: Prisma.raw('r."created_by"'), kind: 'id', pg: 'bigint' },
  updated_by: { expr: Prisma.raw('r."updated_by"'), kind: 'id', pg: 'bigint' },
  // These columns are `timestamp` holding UTC, and the request values are UTC ISO strings, so the
  // values are cast to plain `timestamp` (a trailing Z is ignored) and compared as such. Casting to
  // timestamptz instead would convert the column using the session's timezone.
  created_at: { expr: Prisma.raw('r."created_at"'), kind: 'timestamp', pg: 'timestamp' },
  updated_at: { expr: Prisma.raw('r."updated_at"'), kind: 'timestamp', pg: 'timestamp' },
};

const KIND_BY_TYPE: Record<string, Kind> = {
  TEXT: 'text',
  EMAIL: 'text',
  ENUM: 'text',
  NUMBER: 'number',
  BOOLEAN: 'boolean',
  TIMESTAMP: 'timestamp',
};
const PG_BY_KIND: Record<Kind, string> = {
  text: 'text',
  number: 'numeric',
  boolean: 'boolean',
  timestamp: 'timestamptz',
  id: 'bigint',
};

/**
 * The SQL column for a field path: a system column, or a property whose field is
 * marked filterable. The property name is bound as a parameter, never spliced in.
 */
export function resolveColumn(
  path: string,
  fields: readonly FieldDef[],
  usage: 'filter' | 'sort',
): Column | FieldError {
  const system = SYSTEM_COLUMNS[path];
  if (system) {
    return system;
  }
  const field = fields.find((f) => f.name === path);
  if (!field) {
    return {
      field: path,
      code: usage === 'sort' ? 'INVALID_SORT_FIELD' : 'INVALID_FIELD',
      message: `'${path}' is not a field of this object`,
    };
  }
  if (!field.filterable) {
    return {
      field: path,
      code: usage === 'sort' ? 'INVALID_SORT_FIELD' : 'INVALID_FIELD',
      message: `Field '${path}' is not ${usage === 'sort' ? 'sortable' : 'filterable'}; mark it filterable first`,
    };
  }
  // A list of choices has no single value to put in order.
  if (usage === 'sort' && holdsSeveralChoices(field)) {
    return {
      field: path,
      code: 'INVALID_SORT_FIELD',
      message: `Field '${path}' holds several choices and cannot be sorted`,
    };
  }
  const kind = KIND_BY_TYPE[field.type] ?? 'text';
  const raw = Prisma.sql`(r."properties"->>${path})`;
  const expr = kind === 'text' ? raw : Prisma.sql`${raw}::${Prisma.raw(PG_BY_KIND[kind])}`;
  return { expr, kind, pg: PG_BY_KIND[kind] };
}

const isError = (c: Column | FieldError): c is FieldError => 'code' in c;

/** What a filter on a link field needs to know, worked out by the caller. */
export interface LinkTarget {
  /** The association definition the link is stored under. */
  definitionId: bigint;
  /** Which `object_record r` rows the caller may see; a link counts only if it reaches one. */
  visible: Prisma.Sql;
  /** The links run towards this record (it is their target), such as the deals that name this contact. */
  reverse?: boolean;
}
export type LinkTargets = ReadonlyMap<string, LinkTarget>;

/**
 * The condition on an `association a` row for it to be a link of this kind from the record `r` to
 * a record the caller may see. A filter never reveals who is linked to a record outside their scope.
 */
export const linksFrom = ({ definitionId, visible, reverse }: LinkTarget) => Prisma.sql`
  a."organization_id" = r."organization_id" AND a."definition_id" = ${definitionId}
  AND a.${Prisma.raw(reverse ? '"target_id"' : '"source_id"')} = r."id"
  AND a.${Prisma.raw(reverse ? '"source_id"' : '"target_id"')} IN (SELECT r."id" FROM object_record r WHERE r."deleted_at" IS NULL AND ${visible})`;

/** What a filter on the other side of a link is called: the records that link to this one, by link kind. */
export const REVERSE_PREFIX = 'reverse:';

/** The kinds of link, seen from the side that does not hold the field, a set of filter groups asks about. */
export const reverseKindsIn = (groups: readonly FilterGroup[]) => [
  ...new Set(
    groups.flatMap((group) =>
      group.filters
        .filter((filter) => filter.field_path.startsWith(REVERSE_PREFIX))
        .map((filter) => filter.field_path.slice(REVERSE_PREFIX.length)),
    ),
  ),
];

/** The link fields a set of filter groups asks about. */
export const linkFieldsIn = (groups: readonly FilterGroup[], fields: readonly FieldDef[]) =>
  fields.filter(
    (field) =>
      field.type === 'LINK' &&
      groups.some((group) => group.filters.some((filter) => filter.field_path === field.name)),
  );

/**
 * A filter on a link field: whether the record is linked to any of some records, or to none.
 * The side holding the field names it; the other side names the kind of link as `reverse:<name>`.
 */
function compileLink(
  filter: Filter,
  field: Pick<FieldDef, 'name' | 'sensitive'>,
  targets: LinkTargets,
  errors: FieldError[],
): Prisma.Sql {
  const bad = (message: string) => {
    errors.push({ field: filter.field_path, code: 'INVALID_FIELD', message });
    return Prisma.sql`FALSE`;
  };
  const target = targets.get(field.name);
  if (!target || field.sensitive) {
    return bad(`Field '${field.name}' cannot be filtered`);
  }
  const linked = (ids?: bigint[]) => Prisma.sql`EXISTS (
    SELECT 1 FROM association a WHERE ${linksFrom(target)}
      ${ids ? Prisma.sql`AND a.${Prisma.raw(target.reverse ? '"source_id"' : '"target_id"')} = ANY(${ids}::bigint[])` : Prisma.empty})`;
  const ids = (values: unknown[]) => values.map((value) => parseId(value));
  switch (filter.operator) {
    case 'IS_NULL':
      return Prisma.sql`NOT ${linked()}`;
    case 'IS_NOT_NULL':
      return linked();
    case 'EQUALS': {
      const [id] = ids([filter.value]);
      return id === undefined ? bad("'EQUALS' needs a record id") : linked([id]);
    }
    case 'IN': {
      const supplied = filter.values ?? [];
      const picked = ids(supplied.filter((value) => value !== null));
      if (
        supplied.length === 0 ||
        supplied.length > 1000 ||
        picked.some((id) => id === undefined)
      ) {
        return bad("'IN' needs between 1 and 1000 record ids");
      }
      const matches = picked.length === 0 ? Prisma.sql`FALSE` : linked(picked as bigint[]);
      return supplied.includes(null) ? Prisma.sql`(NOT ${linked()} OR ${matches})` : matches;
    }
    default:
      return bad(`'${String(filter.operator)}' does not apply to a link; use IN, EQUALS, IS_NULL or IS_NOT_NULL`);
  }
}

/** The choices a record holds in a field that holds several, as a jsonb list; none when it holds none. */
export const choicesOf = (path: string) => Prisma.sql`(CASE WHEN jsonb_typeof(r."properties"->${path}) = 'array'
  THEN r."properties"->${path} ELSE '[]'::jsonb END)`;

/**
 * A filter on a field that holds several choices: whether the record holds a choice, any of some,
 * or none at all. NOT_EQUALS and NOT_IN are the opposite of EQUALS and IN, so a record with no
 * choices is among them.
 */
function compileChoices(filter: Filter, path: string, errors: FieldError[]): Prisma.Sql {
  const bad = (message: string) => {
    errors.push({ field: filter.field_path, code: 'INVALID_FIELD', message });
    return Prisma.sql`FALSE`;
  };
  const list = choicesOf(path);
  const none = Prisma.sql`jsonb_array_length(${list}) = 0`;
  const holdsAny = (choices: string[]) => Prisma.sql`jsonb_exists_any(${list}, ${choices}::text[])`;
  switch (filter.operator) {
    case 'IS_NULL':
      return none;
    case 'IS_NOT_NULL':
      return Prisma.sql`NOT (${none})`;
    case 'EQUALS':
    case 'NOT_EQUALS': {
      if (typeof filter.value !== 'string') return bad(`'${filter.operator}' needs a text value`);
      return filter.operator === 'EQUALS'
        ? holdsAny([filter.value])
        : Prisma.sql`NOT ${holdsAny([filter.value])}`;
    }
    case 'IN':
    case 'NOT_IN': {
      const supplied = filter.values ?? [];
      const choices = supplied.filter((value) => value !== null);
      if (
        supplied.length === 0 ||
        supplied.length > 1000 ||
        choices.some((value) => typeof value !== 'string')
      ) {
        return bad(`'${filter.operator}' needs between 1 and 1000 text values`);
      }
      const matches = choices.length === 0 ? Prisma.sql`FALSE` : holdsAny(choices as string[]);
      // A null stands for "holds no choice at all".
      return filter.operator === 'IN'
        ? supplied.includes(null)
          ? Prisma.sql`(${none} OR ${matches})`
          : matches
        : supplied.includes(null)
          ? Prisma.sql`(NOT (${none}) AND NOT ${matches})`
          : Prisma.sql`NOT ${matches}`;
    }
    default:
      return bad(`'${String(filter.operator)}' does not apply to several choices; use IN, NOT_IN, EQUALS, NOT_EQUALS, IS_NULL or IS_NOT_NULL`);
  }
}

/**
 * A filter on a file field: whether the record has a file in it, or none. Files are not kept in the
 * record's properties but in their own table, one row for each file in each field.
 */
function compileFile(filter: Filter, field: FieldDef, errors: FieldError[]): Prisma.Sql {
  const holds = Prisma.sql`EXISTS (
    SELECT 1 FROM record_file rf
    WHERE rf."organization_id" = r."organization_id" AND rf."record_id" = r."id"
      AND rf."field_name" = ${field.name})`;
  switch (filter.operator) {
    case 'IS_NULL':
      return Prisma.sql`NOT ${holds}`;
    case 'IS_NOT_NULL':
      return holds;
    default:
      errors.push({
        field: filter.field_path,
        code: 'INVALID_FIELD',
        message: `'${String(filter.operator)}' does not apply to a file; use IS_NULL or IS_NOT_NULL`,
      });
      return Prisma.sql`FALSE`;
  }
}

/** Convert a request value to what the column compares against, or undefined if it does not fit. */
function coerce(kind: Kind, value: unknown): unknown {
  switch (kind) {
    case 'text':
      return typeof value === 'string' ? value : undefined;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'timestamp': {
      const time = typeof value === 'string' ? new Date(value) : null;
      return time && !Number.isNaN(time.getTime()) ? time.toISOString() : undefined;
    }
    case 'id':
      return parseId(value);
  }
}

/**
 * A filter on who a record is assigned to, in any role: whether it is assigned to any of some
 * people, or to nobody. A null among the values means "nobody".
 */
function compileAssignee(filter: Filter, errors: FieldError[]): Prisma.Sql {
  const bad = (message: string) => {
    errors.push({ field: filter.field_path, code: 'INVALID_FIELD', message });
    return Prisma.sql`FALSE`;
  };
  const assigned = (ids?: bigint[]) => Prisma.sql`EXISTS (
    SELECT 1 FROM record_assignment ra
    WHERE ra."organization_id" = r."organization_id" AND ra."record_id" = r."id"
      ${ids ? Prisma.sql`AND ra."user_id" = ANY(${ids}::bigint[])` : Prisma.empty})`;
  switch (filter.operator) {
    case 'IS_NULL':
      return Prisma.sql`NOT ${assigned()}`;
    case 'IS_NOT_NULL':
      return assigned();
    case 'EQUALS':
    case 'IN': {
      const supplied = filter.operator === 'EQUALS' ? [filter.value] : (filter.values ?? []);
      const none = supplied.includes(null);
      const ids = supplied.filter((value) => value !== null).map((value) => parseId(value));
      if (
        supplied.length === 0 ||
        supplied.length > 1000 ||
        ids.some((id) => id === undefined)
      ) {
        return bad(`'${filter.operator}' needs between 1 and 1000 member ids`);
      }
      const list = ids as bigint[];
      if (list.length === 0) return Prisma.sql`NOT ${assigned()}`;
      return none
        ? Prisma.sql`(NOT ${assigned()} OR ${assigned(list)})`
        : assigned(list);
    }
    default:
      return bad(
        `'${String(filter.operator)}' does not apply to assignees; use IN, EQUALS, IS_NULL or IS_NOT_NULL`,
      );
  }
}

const likeEscape = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

function compile(
  filter: Filter,
  fields: readonly FieldDef[],
  targets: LinkTargets,
  errors: FieldError[],
): Prisma.Sql {
  if (filter.field_path === 'assignee') {
    return compileAssignee(filter, errors);
  }
  if (filter.field_path.startsWith(REVERSE_PREFIX)) {
    return compileLink(filter, { name: filter.field_path, sensitive: false }, targets, errors);
  }
  const linkField = fields.find((f) => f.name === filter.field_path && f.type === 'LINK');
  if (linkField) {
    return compileLink(filter, linkField, targets, errors);
  }
  // A list of members, and a file, can always be asked about: no one has to switch searching on.
  const held = fields.find((f) => f.name === filter.field_path);
  if (held && !held.sensitive && holdsSeveralMembers(held)) {
    return compileChoices(filter, filter.field_path, errors);
  }
  if (held && !held.sensitive && held.type === 'FILE') {
    return compileFile(filter, held, errors);
  }
  const column = resolveColumn(filter.field_path, fields, 'filter');
  if (isError(column)) {
    errors.push(column);
    return Prisma.sql`FALSE`;
  }
  const bad = (message: string) => {
    errors.push({ field: filter.field_path, code: 'INVALID_FIELD', message });
    return Prisma.sql`FALSE`;
  };
  const named = fields.find((f) => f.name === filter.field_path);
  if (named && holdsSeveralChoices(named)) {
    return compileChoices(filter, filter.field_path, errors);
  }
  const { expr, kind, pg } = column;
  const one = () => coerce(kind, filter.value);
  const many = () => (filter.values ?? []).map((v) => coerce(kind, v));
  const cast = Prisma.raw(pg);
  const op = filter.operator;

  switch (op) {
    case 'IS_NULL':
      return Prisma.sql`${expr} IS NULL`;
    case 'IS_NOT_NULL':
      return Prisma.sql`${expr} IS NOT NULL`;
    case 'EQUALS':
    case 'NOT_EQUALS': {
      const v = one();
      if (v === undefined) {
        return bad(`'${op}' needs a ${kind} value`);
      }
      return op === 'EQUALS'
        ? Prisma.sql`${expr} = ${v}::${cast}`
        : Prisma.sql`${expr} IS DISTINCT FROM ${v}::${cast}`;
    }
    case 'GREATER_THAN':
    case 'LESS_THAN':
    case 'GREATER_THAN_OR_EQUAL_TO':
    case 'LESS_THAN_OR_EQUAL_TO': {
      if (kind === 'text' || kind === 'boolean') {
        return bad(`'${op}' only applies to numbers, dates and ids`);
      }
      const v = one();
      if (v === undefined) {
        return bad(`'${op}' needs a ${kind} value`);
      }
      const symbol = {
        GREATER_THAN: '>',
        LESS_THAN: '<',
        GREATER_THAN_OR_EQUAL_TO: '>=',
        LESS_THAN_OR_EQUAL_TO: '<=',
      }[op];
      return Prisma.sql`${expr} ${Prisma.raw(symbol)} ${v}::${cast}`;
    }
    case 'BETWEEN': {
      const [low, high] = many();
      if (
        kind === 'text' ||
        kind === 'boolean' ||
        (filter.values ?? []).length !== 2 ||
        low === undefined ||
        high === undefined
      ) {
        return bad("'BETWEEN' needs exactly two numeric, date or id values");
      }
      return Prisma.sql`${expr} BETWEEN ${low}::${cast} AND ${high}::${cast}`;
    }
    case 'IN':
    case 'NOT_IN': {
      const supplied = filter.values ?? [];
      const includesNull = supplied.includes(null);
      const list = supplied.filter((value) => value !== null).map((value) => coerce(kind, value));
      if (
        supplied.length === 0 ||
        supplied.length > 1000 ||
        list.some((value) => value === undefined)
      ) {
        return bad(`'${op}' needs between 1 and 1000 ${kind} values`);
      }
      if (list.length === 0)
        return op === 'IN' ? Prisma.sql`${expr} IS NULL` : Prisma.sql`${expr} IS NOT NULL`;
      if (op === 'IN')
        return includesNull
          ? Prisma.sql`(${expr} IS NULL OR ${expr} = ANY(${list}::${cast}[]))`
          : Prisma.sql`${expr} = ANY(${list}::${cast}[])`;
      return includesNull
        ? Prisma.sql`(${expr} IS NOT NULL AND ${expr} <> ALL(${list}::${cast}[]))`
        : Prisma.sql`(${expr} IS NULL OR ${expr} <> ALL(${list}::${cast}[]))`;
    }
    case 'CONTAINS':
    case 'STARTS_WITH':
    case 'ENDS_WITH': {
      const v = one();
      if (kind !== 'text' || typeof v !== 'string') {
        return bad(`'${op}' only applies to text values`);
      }
      const escaped = likeEscape(v);
      const pattern =
        op === 'CONTAINS' ? `%${escaped}%` : op === 'STARTS_WITH' ? `${escaped}%` : `%${escaped}`;
      return Prisma.sql`${expr} ILIKE ${pattern} ESCAPE '\\'`;
    }
    default:
      return bad(`Unknown operator '${String(op)}'`);
  }
}

/** Groups are ORed together; the filters inside a group use the group's operator. */
export function filterSql(
  groups: readonly FilterGroup[],
  fields: readonly FieldDef[],
  targets: LinkTargets = new Map(),
): Prisma.Sql {
  const errors: FieldError[] = [];
  const compiled = groups
    .filter((group) => group.filters.length > 0)
    .map((group) => {
      const parts = group.filters.map((filter) => compile(filter, fields, targets, errors));
      return Prisma.sql`(${Prisma.join(parts, group.logical_operator === 'OR' ? ' OR ' : ' AND ')})`;
    });
  if (errors.length > 0) {
    throw validationFailed(errors);
  }
  return compiled.length === 0 ? Prisma.sql`TRUE` : Prisma.sql`(${Prisma.join(compiled, ' OR ')})`;
}

/** ORDER BY clause: a system column or filterable field, with id as the tie-breaker. */
export function orderSql(
  sort: { field: string; direction: 'ASC' | 'DESC' } | undefined,
  fields: readonly FieldDef[],
): Prisma.Sql {
  const field = sort?.field ?? 'created_at';
  const direction = Prisma.raw((sort?.direction ?? 'DESC') === 'ASC' ? 'ASC' : 'DESC');
  const column = resolveColumn(field, fields, 'sort');
  if (isError(column)) {
    throw validationFailed([column]);
  }
  return Prisma.sql`${column.expr} ${direction} NULLS LAST, r."id" ${direction}`;
}
