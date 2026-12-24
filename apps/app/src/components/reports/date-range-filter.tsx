'use client';

import { useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { CalendarDays } from 'lucide-react';
import { useBoundProp } from '@json-render/react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  dayOf,
  isPreset,
  momentOf,
  periodLabel,
  resolvePeriod,
  spanDays,
  REPORT_PRESETS,
  type DateSpan,
  type Period,
} from '@/lib/date-ranges';

export interface DateRangeFilterProps {
  label: string;
  /** The period being read: a span that follows time, or two days someone picked. */
  value: Period | null;
  /** Where the period is written, when the spec bound this filter to state. */
  binding?: string;
}

/** The whole of the days a reader picked on the calendar, as a span fixed to those days. */
export function spanOf(range: DateRange | undefined): DateSpan | null {
  const from = range?.from && momentOf(dayOf(range.from.toISOString()), 'start');
  const to = range?.to ?? range?.from;
  const max = to && momentOf(dayOf(to.toISOString()), 'end');
  return from && max ? { min: from, max } : null;
}

/** When a report is read over: a span picked by name, or from the calendar. */
export function DateRangeFilter({ label, value, binding }: DateRangeFilterProps) {
  const [period, setPeriod] = useBoundProp<Period>(value ?? undefined, binding);
  const [open, setOpen] = useState(false);
  // One reading of the clock for this filter: a named span and the days it offers must agree.
  const [today] = useState(() => new Date());

  const covered = resolvePeriod(period ?? null, { now: today });
  const days = spanDays(covered);
  const chosen = isPreset(period) ? period.preset : null;

  const picked: DateRange | undefined = covered?.min
    ? { from: new Date(covered.min), to: covered.max ? new Date(covered.max) : undefined }
    : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            // The days are on the button as a tooltip, for anyone who wants the exact span.
            title={days}
            className="h-auto justify-start gap-2 py-1.5 font-normal"
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex min-w-0 flex-col items-start">
              <span className="truncate">{periodLabel(period ?? null)}</span>
              {/* A named span says which days it came out as, since those move with time. */}
              {isPreset(period) && (
                <span className="truncate text-xs text-muted-foreground">{days}</span>
              )}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-auto gap-0 p-0">
          <ul className="flex w-40 shrink-0 flex-col gap-0.5 border-r p-2">
            {REPORT_PRESETS.map((preset) => (
              <li key={preset.key}>
                <Button
                  variant={chosen === preset.key ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={chosen === preset.key}
                  className="w-full justify-start font-normal"
                  onClick={() => {
                    setPeriod({ preset: preset.key });
                    setOpen(false);
                  }}
                >
                  {preset.label}
                </Button>
              </li>
            ))}
          </ul>
          <Calendar
            mode="range"
            numberOfMonths={2}
            // Weeks start on Monday, as a working week does.
            weekStartsOn={1}
            // A report has no data from the future.
            disabled={{ after: today }}
            defaultMonth={picked?.from}
            selected={picked}
            onSelect={(range) => {
              const span = spanOf(range);
              if (span) setPeriod(span);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
