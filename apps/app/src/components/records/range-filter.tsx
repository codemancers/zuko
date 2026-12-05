'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { datePresets, dayOf, momentOf } from '@/lib/date-ranges';
import type { RangeFilterValue } from '@/lib/header-filters';

/** What a header's filter control is given: the column's filter value, and a way to close the panel. */
export interface FilterControlProps {
  column: {
    getFilterValue(): unknown;
    setFilterValue(value: unknown): void;
    /** How many rows hold each value, with the other columns' filters applied. */
    getFacetedUniqueValues?(): Map<unknown, number>;
  };
  label: string;
  close: () => void;
}

const inputClass =
  'w-full rounded border border-sheet-fg/15 bg-sheet-bg px-2 py-1 text-sm text-sheet-fg outline-none placeholder:text-sheet-faint focus:border-sheet-accent dark:border-sheet-fg-dark/15 dark:bg-sheet-bg-dark dark:text-sheet-fg-dark';
const buttonClass =
  'block w-full rounded px-2 py-1 text-start hover:bg-sheet-fg/5 dark:hover:bg-sheet-fg-dark/5';

const rangeOf = (column: FilterControlProps['column']) =>
  (column.getFilterValue() ?? {}) as RangeFilterValue;

/** Whether a field is empty or has a value: two ways of asking that need no range. */
function EmptyChoices({ column, close }: Pick<FilterControlProps, 'column' | 'close'>) {
  const pick = (empty: 'null' | 'notnull') => {
    column.setFilterValue({ empty });
    close();
  };
  return (
    <div className="mt-2 border-t border-sheet-fg/10 pt-1 dark:border-sheet-fg-dark/10">
      <button type="button" className={buttonClass} onClick={() => pick('null')}>
        Is empty
      </button>
      <button type="button" className={buttonClass} onClick={() => pick('notnull')}>
        Has a value
      </button>
    </div>
  );
}

/** A file filter: whether a record has a file or not. */
export function FileFilterControl({ column, close }: FilterControlProps) {
  const pick = (empty: 'null' | 'notnull') => {
    column.setFilterValue({ empty });
    close();
  };
  return (
    <div>
      <button type="button" className={buttonClass} onClick={() => pick('notnull')}>
        Has a file
      </button>
      <button type="button" className={buttonClass} onClick={() => pick('null')}>
        No file
      </button>
    </div>
  );
}

/** A text filter: words the text contains, or whether it is empty. Typing applies as it goes. */
export function TextFilterControl({ column, label, close }: FilterControlProps) {
  const value = column.getFilterValue();
  return (
    <div>
      <input
        type="text"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The panel has just opened for this; focus goes into it.
        autoFocus
        aria-label={`${label} contains`}
        placeholder={`${label} contains`}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => column.setFilterValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          // Closing returns focus to the menu button, and the Enter would then press it.
          event.preventDefault();
          close();
        }}
        className={inputClass}
      />
      <EmptyChoices column={column} close={close} />
    </div>
  );
}

/** A number filter: the lowest and the highest value to show, either or both. */
export function NumberFilterControl({ column, label, close }: FilterControlProps) {
  const current = rangeOf(column);
  const [min, setMin] = useState(current.min ?? '');
  const [max, setMax] = useState(current.max ?? '');
  const backwards = min !== '' && max !== '' && Number(min) > Number(max);
  const apply = () => {
    if (backwards) return;
    column.setFilterValue(min === '' && max === '' ? undefined : { min, max });
    close();
  };
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    apply();
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          step="any"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The panel has just opened for this; focus goes into it.
          autoFocus
          aria-label={`Lowest ${label}`}
          placeholder="Min"
          value={min}
          onChange={(event) => setMin(event.target.value)}
          onKeyDown={onEnter}
          className={inputClass}
        />
        <span aria-hidden>–</span>
        <input
          type="number"
          step="any"
          aria-label={`Highest ${label}`}
          placeholder="Max"
          value={max}
          onChange={(event) => setMax(event.target.value)}
          onKeyDown={onEnter}
          className={inputClass}
        />
      </div>
      {backwards && (
        <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
          The lowest value is above the highest.
        </p>
      )}
      <Button type="button" size="sm" className="mt-2 w-full" disabled={backwards} onClick={apply}>
        Apply
      </Button>
      <EmptyChoices column={column} close={close} />
    </div>
  );
}

/** A date filter: a quick choice, or the first and last day to show. */
export function DateFilterControl({ column, label, close }: FilterControlProps) {
  const id = useId();
  const current = rangeOf(column);
  const [from, setFrom] = useState(dayOf(current.min));
  const [to, setTo] = useState(dayOf(current.max));
  const backwards = from !== '' && to !== '' && from > to;
  const apply = () => {
    if (backwards) return;
    const min = from ? momentOf(from, 'start') : undefined;
    const max = to ? momentOf(to, 'end') : undefined;
    column.setFilterValue(min || max ? { min, max } : undefined);
    close();
  };
  return (
    <div>
      <ul>
        {datePresets().map((preset) => (
          <li key={preset.label}>
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                column.setFilterValue(preset.span);
                close();
              }}
            >
              {preset.label}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 space-y-2 border-t border-sheet-fg/10 pt-2 dark:border-sheet-fg-dark/10">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs">
          <label htmlFor={`${id}-from`}>From</label>
          <input
            id={`${id}-from`}
            type="date"
            aria-label={`${label} from`}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={inputClass}
          />
          <label htmlFor={`${id}-to`}>To</label>
          <input
            id={`${id}-to`}
            type="date"
            aria-label={`${label} to`}
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className={inputClass}
          />
          <span aria-hidden />
          <Button type="button" size="sm" disabled={backwards} onClick={apply}>
            Apply
          </Button>
        </div>
        {backwards && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            The first day is after the last.
          </p>
        )}
      </div>
      <EmptyChoices column={column} close={close} />
    </div>
  );
}
