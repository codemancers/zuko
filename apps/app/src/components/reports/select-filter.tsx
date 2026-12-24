'use client';

import { useBoundProp } from '@json-render/react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFilterProps {
  label: string;
  options: SelectOption[];
  placeholder: string | null;
  value: string | null;
  /** Where the choice is written, when the spec bound this filter to state. */
  binding?: string;
}

/** One choice, written straight into report state. */
export function SelectFilter({ label, options, placeholder, value, binding }: SelectFilterProps) {
  const [chosen, choose] = useBoundProp<string>(value ?? undefined, binding);
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Select value={chosen ?? undefined} onValueChange={choose}>
        <SelectTrigger className="w-full min-w-40">
          <SelectValue placeholder={placeholder ?? 'Any'} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
