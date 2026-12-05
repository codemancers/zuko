'use client';

import { ColorDot } from '@/components/records/choice-editor';
import type { FilterControlProps } from '@/components/records/range-filter';

/**
 * A filter on a choice field: tick the choices to show, each in its colour with how many records
 * hold it, and "(Blank)" for the records with none. Every tick applies at once.
 */
export function ChoiceFilterControl({
  column,
  colors,
}: FilterControlProps & { colors: Record<string, string> | undefined }) {
  const value = column.getFilterValue();
  const picked = (Array.isArray(value) ? value : []) as (string | null)[];
  // Counted with every other column's filter applied, but not this one's. A choice that is ticked
  // but hidden by the other filters stays listed, or this filter could hide itself.
  const counts = new Map(column.getFacetedUniqueValues?.() ?? []);
  for (const item of picked) if (!counts.has(item)) counts.set(item, 0);
  const options = [...counts]
    .map(([item, count]) => ({
      item: (item === '' ? null : item) as string | null,
      count,
      text: item == null || item === '' ? '(Blank)' : String(item),
    }))
    .sort((a, b) => a.text.localeCompare(b.text, undefined, { numeric: true }));
  const toggle = (item: string | null) => {
    const next = picked.includes(item) ? picked.filter((v) => v !== item) : [...picked, item];
    column.setFilterValue(next.length ? next : undefined);
  };
  return (
    <ul className="-mx-2 max-h-64 overflow-y-auto">
      {options.map(({ item, count, text }, index) => (
        <li key={item ?? 'blank'}>
          <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-sheet-fg/5 dark:hover:bg-sheet-fg-dark/5">
            <input
              type="checkbox"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- The panel has just opened for this; focus goes into it.
              autoFocus={index === 0}
              checked={picked.includes(item)}
              onChange={() => toggle(item)}
              className="accent-sheet-accent"
            />
            {item !== null && <ColorDot color={colors?.[item] ?? ''} />}
            <span className="min-w-0 flex-1 truncate">{text}</span>
            <span className="text-xs tabular-nums opacity-60">{count}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
