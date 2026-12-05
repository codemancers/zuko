'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  CHOICE_COLOR_NAMES,
  CHOICE_COLORS,
  isChoiceColor,
  startingColor,
} from '@/lib/choice-colors';
import type { Choice } from '@/lib/records';

/** A small round swatch of a choice's colour; an empty ring when it has none. */
export function ColorDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-3.5 shrink-0 rounded-full',
        isChoiceColor(color) ? CHOICE_COLORS[color].dot : 'border border-dashed border-muted-foreground/60',
        className,
      )}
    />
  );
}

function ColorPicker({
  name,
  color,
  onPick,
}: {
  name: string;
  color: string;
  onPick: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = isChoiceColor(color) ? CHOICE_COLORS[color].label : 'No colour';
  const pick = (next: string) => {
    onPick(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Colour of ${name || 'this choice'}: ${label}`}
          title={label}
        >
          <ColorDot color={color} className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-2">
        <fieldset className="m-0 grid min-w-0 grid-cols-5 gap-1 border-0 p-0">
          <legend className="sr-only">Colours</legend>
          {CHOICE_COLOR_NAMES.map((value) => (
            <Button
              key={value}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={CHOICE_COLORS[value].label}
              aria-pressed={color === value}
              title={CHOICE_COLORS[value].label}
              onClick={() => pick(value)}
              className={cn(color === value && 'bg-muted ring-2 ring-ring/60')}
            >
              <ColorDot color={value} className="size-4" />
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="No colour"
            aria-pressed={color === ''}
            title="No colour"
            onClick={() => pick('')}
            className={cn(color === '' && 'bg-muted ring-2 ring-ring/60')}
          >
            <ColorDot color="" className="size-4" />
          </Button>
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The choices of a choice field, one row each: its name, then its colour on the right, then a way
 * to take it out. Rows move up and down, so the order is the order the choices are offered in.
 */
export function ChoiceEditor({
  choices,
  onChange,
  invalid,
  id,
}: {
  choices: Choice[];
  onChange: (choices: Choice[]) => void;
  invalid?: boolean;
  id: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [added, setAdded] = useState(0);
  // A new row takes the cursor, so choices can be typed one after another.
  useEffect(() => {
    if (added > 0) list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus();
  }, [added]);

  const set = (index: number, changes: Partial<Choice>) =>
    onChange(choices.map((choice, at) => (at === index ? { ...choice, ...changes } : choice)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...choices];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  const add = () => {
    onChange([...choices, { name: '', color: startingColor(choices.length) }]);
    setAdded((count) => count + 1);
  };

  return (
    <div className="space-y-1">
      <ul ref={list} id={id} className="space-y-1.5">
        {choices.map((choice, index) => (
          <li key={index} className="flex items-center gap-1">
            <div className="flex flex-col">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Move ${choice.name || 'choice'} up`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Move ${choice.name || 'choice'} down`}
                disabled={index === choices.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden />
              </Button>
            </div>
            <Input
              aria-label={`Choice ${index + 1}`}
              placeholder="Type an option name"
              maxLength={100}
              value={choice.name}
              aria-invalid={invalid || undefined}
              onChange={(event) => set(index, { name: event.target.value })}
              onKeyDown={(event) => {
                // Enter adds the next choice instead of submitting the whole form.
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (index === choices.length - 1 && choice.name.trim() !== '') add();
                }
              }}
            />
            <ColorPicker
              name={choice.name}
              color={choice.color}
              onPick={(color) => set(index, { color })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${choice.name || `choice ${index + 1}`}`}
              onClick={() => onChange(choices.filter((_, at) => at !== index))}
            >
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="sm" onClick={add}>
        <Plus aria-hidden /> Add an option
      </Button>
    </div>
  );
}

/** The optional line saying what a field is for, always shown so it is there to fill in. */
export function DescriptionField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>
        Description <span className="font-normal text-muted-foreground">(optional)</span>
      </FieldLabel>
      <textarea
        id={id}
        rows={2}
        maxLength={500}
        placeholder="What is this field for?"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      />
    </Field>
  );
}
