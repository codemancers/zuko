import * as z from 'zod';

/** Sheets that are not record sheets. A record sheet is `records:<object slug>`. */
export const FIXED_SHEET_KEYS = [
  'members',
  'org-objects',
  'org-access',
  'org-integrations',
  'account-connections',
] as const;

const RECORD_SHEET = /^records:([a-z][a-z0-9_]{0,62})$/;

export type SheetKey =
  | { kind: 'fixed'; key: string }
  | { kind: 'records'; key: string; object: string };

/** Which sheet a key names, or null when it names none. */
export const parseSheetKey = (key: string): SheetKey | null => {
  if ((FIXED_SHEET_KEYS as readonly string[]).includes(key)) return { kind: 'fixed', key };
  const match = RECORD_SHEET.exec(key);
  return match?.[1] ? { kind: 'records', key, object: match[1] } : null;
};

const columnId = z.string().min(1).max(100);
const MAX_COLUMNS = 200;

/**
 * What is kept about how a sheet is laid out. Every key is optional: a layout only says what its
 * owner changed, so an organization default and a person's own layout can be merged key by key.
 * Columns are named by id; ids that no longer exist are ignored when the layout is applied.
 */
export const layoutBody = z
  .object({
    v: z.literal(1),
    columnOrder: z.array(columnId).max(MAX_COLUMNS).optional(),
    columnVisibility: z
      .record(columnId, z.boolean())
      .refine((o) => Object.keys(o).length <= MAX_COLUMNS, 'Too many columns')
      .optional(),
    columnPinning: z
      .object({
        start: z.array(columnId).max(MAX_COLUMNS).optional(),
        end: z.array(columnId).max(MAX_COLUMNS).optional(),
      })
      .strict()
      .optional(),
    columnSizing: z
      .record(columnId, z.number().int().min(24).max(2000))
      .refine((o) => Object.keys(o).length <= MAX_COLUMNS, 'Too many columns')
      .optional(),
  })
  .strict();

export type Layout = z.infer<typeof layoutBody>;

/** The default's keys, then the person's own over them: what a person sees. */
export const mergeLayouts = (base: Layout | null, own: Layout | null): Layout | null => {
  if (!base && !own) return null;
  return { ...base, ...own, v: 1 };
};
