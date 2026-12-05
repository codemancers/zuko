import type { FieldError } from './errors';
import { parseId } from './ids';

/**
 * LINK fields point at records of another object and are stored as associations, not in the
 * record's properties; USER fields hold the id of an organization member (or a list of them).
 * FILE fields name files (by id, or a list of ids) but, like LINK, are stored in their own table, never in properties.
 */
export const FIELD_TYPES = ['TEXT', 'EMAIL', 'NUMBER', 'BOOLEAN', 'TIMESTAMP', 'ENUM', 'LINK', 'USER', 'FILE'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** The colours a choice can take, by name; the app decides how each looks. */
export const CHOICE_COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const;

export interface FieldDef {
  name: string;
  type: string;
  required: boolean;
  isUnique: boolean;
  filterable: boolean;
  readOnly: boolean;
  sensitive: boolean;
  maxLength: number | null;
  config: unknown;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


/** The most files one field may hold. */
export const MAX_FILES_PER_FIELD = 20;

/** Whether a LINK, USER or FILE field holds several values. */
export const holdsMany = (field: Pick<FieldDef, 'config'>): boolean => (field.config as { many?: unknown } | null)?.many === true;
/** A choice field that holds several choices at once, stored as a list. */
export const holdsSeveralChoices = (field: Pick<FieldDef, 'type' | 'config'>): boolean =>
  field.type === 'ENUM' && holdsMany(field);

/** A member field that holds several members, stored as a list of ids. */
export const holdsSeveralMembers = (field: Pick<FieldDef, 'type' | 'config'>): boolean =>
  field.type === 'USER' && holdsMany(field);

export const enumOptions = (field: Pick<FieldDef, 'config'>): string[] => {
  const options = (field.config as { options?: unknown } | null)?.options;
  return Array.isArray(options) ? options.filter((o): o is string => typeof o === 'string') : [];
};

/** Check one value against its field. Returns the normalized value, or an error. */
function checkValue(field: FieldDef, value: unknown): { value: unknown } | { error: FieldError } {
  const fail = (code: string, message: string) => ({ error: { field: field.name, code, message } });
  switch (field.type) {
    case 'TEXT':
    case 'EMAIL':
      if (typeof value !== 'string') {
        return fail('INVALID_FIELD', `Field '${field.name}' must be text`);
      }
      if (field.type === 'EMAIL' && !EMAIL.test(value)) {
        return fail('INVALID_FIELD', `Field '${field.name}' must be a valid email address`);
      }
      if (field.maxLength !== null && value.length > field.maxLength) {
        return fail('MAX_LENGTH_EXCEEDED', `Field '${field.name}' must be at most ${field.maxLength} characters`);
      }
      return { value };
    case 'NUMBER':
      return typeof value === 'number' && Number.isFinite(value)
        ? { value }
        : fail('INVALID_FIELD', `Field '${field.name}' must be a number`);
    case 'BOOLEAN':
      return typeof value === 'boolean' ? { value } : fail('INVALID_FIELD', `Field '${field.name}' must be true or false`);
    case 'TIMESTAMP': {
      const time = typeof value === 'string' ? new Date(value) : null;
      return time && !Number.isNaN(time.getTime())
        ? { value: time.toISOString() }
        : fail('INVALID_FIELD', `Field '${field.name}' must be an ISO 8601 timestamp`);
    }
    case 'ENUM':
      if (holdsMany(field)) {
        const options = enumOptions(field);
        return Array.isArray(value) &&
          value.length > 0 &&
          value.every((v) => typeof v === 'string' && options.includes(v))
          ? { value: [...new Set(value as string[])] }
          : fail('INVALID_FIELD', `Field '${field.name}' must be a list of choices from: ${options.join(', ')}`);
      }
      return typeof value === 'string' && enumOptions(field).includes(value)
        ? { value }
        : fail('INVALID_FIELD', `Field '${field.name}' must be one of: ${enumOptions(field).join(', ')}`);
    case 'LINK':
      return fail('INVALID_FIELD', `Field '${field.name}' is a link; set it through the associations API`);
    case 'USER': {
      const ok = (v: unknown): v is string => typeof v === 'string' && parseId(v) !== undefined;
      if (holdsMany(field)) {
        return Array.isArray(value) && value.length > 0 && value.every(ok)
          ? { value: [...new Set(value as string[])] }
          : fail('INVALID_FIELD', `Field '${field.name}' must be a list of member ids`);
      }
      return ok(value) ? { value } : fail('INVALID_FIELD', `Field '${field.name}' must be a member id`);
    }
    case 'FILE': {
      // A file id, or the `{ id }` a read returns, so a value read back can be written back.
      const idOf = (v: unknown): string | undefined => {
        const raw = typeof v === 'object' && v !== null && 'id' in v ? (v as { id: unknown }).id : v;
        return typeof raw === 'string' && parseId(raw) !== undefined ? raw : undefined;
      };
      if (holdsMany(field)) {
        const ids = Array.isArray(value) ? value.map(idOf) : [];
        if (!Array.isArray(value) || value.length === 0 || ids.some((id) => id === undefined)) {
          return fail('INVALID_FIELD', `Field '${field.name}' must be a list of file ids`);
        }
        const unique = [...new Set(ids as string[])];
        return unique.length <= MAX_FILES_PER_FIELD
          ? { value: unique }
          : fail('INVALID_FIELD', `Field '${field.name}' holds at most ${MAX_FILES_PER_FIELD} files`);
      }
      const id = idOf(value);
      return id !== undefined ? { value: id } : fail('INVALID_FIELD', `Field '${field.name}' must be a file id`);
    }
    default:
      return fail('INVALID_FIELD', `Field '${field.name}' has an unsupported type`);
  }
}

/**
 * Validate the properties of a create or update against the object's fields.
 * `null` clears an optional field on update. Returns the normalized values to set
 * and the names to clear.
 */
export function validateProperties(
  fields: readonly FieldDef[],
  input: Record<string, unknown>,
  mode: 'create' | 'update',
): { set: Record<string, unknown>; clear: string[]; errors: FieldError[] } {
  const byName = new Map(fields.map((field) => [field.name, field]));
  const set: Record<string, unknown> = {};
  const clear: string[] = [];
  const errors: FieldError[] = [];

  for (const [name, raw] of Object.entries(input)) {
    const field = byName.get(name);
    if (!field) {
      errors.push({ field: name, code: 'UNKNOWN_FIELD', message: `Field '${name}' does not exist on this object` });
      continue;
    }
    if (field.readOnly) {
      errors.push({ field: name, code: 'INVALID_FIELD', message: `Field '${name}' is read-only` });
      continue;
    }
    if (raw === null) {
      if (field.required) {
        errors.push({ field: name, code: 'REQUIRED_FIELD_MISSING', message: `Field '${name}' is required` });
      } else {
        clear.push(name);
      }
      continue;
    }
    const checked = checkValue(field, raw);
    if ('error' in checked) {
      errors.push(checked.error);
    } else {
      set[name] = checked.value;
    }
  }

  if (mode === 'create') {
    for (const field of fields) {
      if (field.required && !field.readOnly && set[field.name] === undefined && !errors.some((e) => e.field === field.name)) {
        errors.push({ field: field.name, code: 'REQUIRED_FIELD_MISSING', message: `Field '${field.name}' is required` });
      }
    }
  }
  return { set, clear, errors };
}
