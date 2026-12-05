'use client';

import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { describeFilter, type ColumnFilter, type FieldDef } from '@/lib/records';

/** The filters in force, each removable, and a way to clear them all. */
export function FilterChips({
  fields,
  people = {},
  teams = {},
  links = {},
  filters,
  onChange,
  className = 'px-4 pt-3 pb-3 sm:px-6',
}: {
  fields: FieldDef[];
  people?: Record<string, string>;
  /** What each team is called, by id. */
  teams?: Record<string, string>;
  /** What the records in each link field are called, by field then id. */
  links?: Record<string, Record<string, string>>;
  filters: ColumnFilter[];
  onChange: (filters: ColumnFilter[]) => void;
  /** Padding for a row of their own; pass an empty string to sit inline beside other controls. */
  className?: string;
}) {
  if (filters.length === 0) return null;
  return (
    <ul
      aria-label="Active filters"
      className={cn('flex flex-wrap items-center gap-1.5', className)}
    >
      {filters.map((f, index) => {
        const text = describeFilter(fields, f, people, links, teams);
        return (
          <li key={`${f.field}-${index}`}>
            <Badge variant="secondary" className="h-auto gap-1.5 border-0 py-1 pr-1.5 pl-3 text-[13px]">
              {text}
              <button
                type="button"
                aria-label={`Remove filter ${text}`}
                onClick={() => onChange(filters.filter((_, i) => i !== index))}
                className="cursor-pointer rounded-full p-0.5 hover:bg-foreground/10"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </Badge>
          </li>
        );
      })}
      {filters.length > 0 && (
        <li>
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            Clear all
          </Button>
        </li>
      )}
    </ul>
  );
}
