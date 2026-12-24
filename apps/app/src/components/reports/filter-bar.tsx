import type { ReactNode } from 'react';

export interface FilterBarProps {
  children?: ReactNode;
}

/**
 * The filters a report is read through, kept in view as it is scrolled: what a number covers
 * matters as much as the number, and a reader halfway down a long report should not have to
 * scroll back up to see it.
 */
export function FilterBar({ children }: FilterBarProps) {
  return (
    <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-end gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6">
      {children}
    </div>
  );
}
