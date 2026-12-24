import { Children, type ReactNode } from 'react';

// Written out so Tailwind sees every class: a row holds as many as there are, up to six.
const across: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
  6: 'sm:grid-cols-3 lg:grid-cols-6',
};

export interface KpisProps {
  children?: ReactNode;
}

/** A band of headline numbers, up to six across, wrapping on a narrow screen. */
export function Kpis({ children }: KpisProps) {
  const count = Math.min(Math.max(Children.count(children), 1), 6);
  return <div className={`grid grid-cols-2 gap-4 ${across[count]}`}>{children}</div>;
}
