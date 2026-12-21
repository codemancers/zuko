import type { ReactNode } from 'react';

/** How tall a row's cards are, in pixels. Left out, the row is as tall as what is in it. */
export type RowHeight = '240' | '320' | '400' | '480' | '560' | '640';

// Written out rather than built, so Tailwind sees every class it has to generate.
const heights: Record<RowHeight, string> = {
  '240': 'md:[&>*]:h-60',
  '320': 'md:[&>*]:h-80',
  '400': 'md:[&>*]:h-100',
  '480': 'md:[&>*]:h-120',
  '560': 'md:[&>*]:h-140',
  '640': 'md:[&>*]:h-160',
};

export interface RowProps {
  height: RowHeight | null;
  children?: ReactNode;
}

/**
 * Cards side by side on a twelve-column grid. Each card claims its own width; on a narrow screen
 * they all span the full width, stack, and keep their natural height.
 */
export function Row({ height, children }: RowProps) {
  return (
    <div className={`grid grid-cols-12 gap-4 ${height ? heights[height] : ''}`}>{children}</div>
  );
}
