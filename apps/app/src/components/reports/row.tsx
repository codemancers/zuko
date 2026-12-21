import type { ReactNode } from 'react';

export interface RowProps {
  children?: ReactNode;
}

/**
 * Cards side by side on a twelve-column grid. Each card claims its own width; on a narrow screen
 * they all span the full width and stack.
 */
export function Row({ children }: RowProps) {
  return <div className="grid grid-cols-12 gap-4">{children}</div>;
}
