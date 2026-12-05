'use client';

import { useState } from 'react';
import type { FilterControlProps } from '@/components/records/range-filter';

type Option = { value: string; label: string };

/**
 * A filter on people (or teams): tick any of them, or "none". The chosen ids are the filter's
 * value, with null standing for none, and every tick applies at once. The reader comes first as
 * "Me", the shortcut for the most common question.
 */
export function PeopleFilterControl({
  column,
  label,
  options,
  none,
  me,
}: FilterControlProps & {
  options: Option[];
  /** What a record with nobody is called here, such as "Nobody". */
  none: string;
  /** The signed-in person's id, to offer "Me" for; teams have none. */
  me?: string;
}) {
  const picked = (Array.isArray(column.getFilterValue()) ? column.getFilterValue() : []) as (
    | string
    | null
  )[];
  const [search, setSearch] = useState('');
  const toggle = (value: string | null) => {
    const next = picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value];
    column.setFilterValue(next.length ? next : undefined);
  };
  const mine = options.find((option) => option.value === me);
  const rest = options
    .filter((option) => option.value !== me)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const rows: { value: string | null; text: string }[] = [
    ...(mine ? [{ value: mine.value, text: 'Me' }] : []),
    { value: null, text: none },
    ...rest.map((option) => ({ value: option.value, text: option.label })),
  ];
  const needle = search.trim().toLowerCase();
  const shown = needle ? rows.filter((row) => row.text.toLowerCase().includes(needle)) : rows;
  return (
    <div>
      {rows.length > 8 && (
        <input
          type="search"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The panel has just opened for this; focus goes into it.
          autoFocus
          aria-label={`Search ${label}`}
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mb-1 w-full rounded border border-sheet-fg/15 bg-sheet-bg px-2 py-1 text-sm text-sheet-fg outline-none placeholder:text-sheet-faint focus:border-sheet-accent dark:border-sheet-fg-dark/15 dark:bg-sheet-bg-dark dark:text-sheet-fg-dark"
        />
      )}
      <ul className="-mx-2 max-h-64 overflow-y-auto">
        {shown.map((row, index) => (
          <li key={row.value ?? 'none'}>
            <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-sheet-fg/5 dark:hover:bg-sheet-fg-dark/5">
              <input
                type="checkbox"
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- As above.
                autoFocus={index === 0 && rows.length <= 8}
                checked={picked.includes(row.value)}
                onChange={() => toggle(row.value)}
                className="accent-sheet-accent"
              />
              <span className="min-w-0 flex-1 truncate">{row.text}</span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2 py-1 text-xs opacity-70">No match</li>}
      </ul>
    </div>
  );
}
