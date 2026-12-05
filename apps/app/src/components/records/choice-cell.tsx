'use client';

import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from 'cn';
import { useSheetCellEditing } from '@codemancers/sheets';
import { ColorDot } from '@/components/records/choice-editor';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CHOICE_COLORS, isChoiceColor } from '@/lib/choice-colors';
import type { FieldDef } from '@/lib/records';

/** A choice as a small pill in its colour; a choice without one is gray-on-secondary. */
export function ChoiceBadge({ name, color }: { name: string; color?: string }) {
  return (
    <Badge
      variant="secondary"
      className={cn('shrink-0', color && isChoiceColor(color) && CHOICE_COLORS[color].badge)}
    >
      {name}
    </Badge>
  );
}

/** What a choice field holds as a list, whether it holds one choice or several. */
export const choicesHeld = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map(String)
    : value === undefined || value === null || value === ''
      ? []
      : [String(value)];

/**
 * A choice field edited in place. The choices show in the cell in their colours, and clicking opens
 * the list to pick from: one choice for a single-choice field, any number for a multiple-choice
 * one. Each change is saved at once.
 */
export function ChoiceCell({
  field,
  rowLabel,
  value,
}: {
  field: FieldDef;
  rowLabel: string;
  value: string[];
}) {
  const cell = useSheetCellEditing();
  const [open, setOpen] = useState(false);
  const several = field.config.many === true;
  const staged = cell.stagedValue ?? cell.refusedValue;
  const current = staged === undefined || staged === null ? value : choicesHeld(staged);
  const options = field.config.options ?? [];
  const colorOf = (name: string) => field.config.colors?.[name];
  const clear = () => void cell.stage(several ? [] : '');

  const pick = (choice: string) => {
    if (several) {
      void cell.stage(
        current.includes(choice) ? current.filter((held) => held !== choice) : [...current, choice],
      );
      return;
    }
    void cell.stage(choice);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${field.label} of ${rowLabel}`}
          className="flex h-8 w-full items-center gap-1 overflow-hidden px-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {several && (
            <Plus
              data-slot="link-add"
              className="size-3.5 shrink-0 text-muted-foreground/60"
              aria-hidden
            />
          )}
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
            {current.length === 0 ? (
              <span className="text-muted-foreground/60" aria-hidden>
                {several ? '' : '—'}
              </span>
            ) : (
              current.map((name) => <ChoiceBadge key={name} name={name} color={colorOf(name)} />)
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1">
        <ul aria-label={`${field.label} of ${rowLabel}`} className="flex flex-col">
          {options.map((name) => {
            const chosen = current.includes(name);
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => pick(name)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted"
                >
                  <ColorDot color={colorOf(name) ?? ''} />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {chosen && <Check className="size-3.5 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
        {!field.required && current.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clear();
              setOpen(false);
            }}
            className="mt-1 w-full rounded-md border-t px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted"
          >
            Clear
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
