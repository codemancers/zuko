import type { ReactNode } from 'react';

export interface DashboardProps {
  filters?: ReactNode;
  children?: ReactNode;
}

/**
 * The body of a report: the filters, then the sections. The report's own title and description
 * are the page header around this, not part of its content.
 */
export function Dashboard({ filters, children }: DashboardProps) {
  return (
    <div className="flex flex-col gap-6">
      {filters}
      <div className="flex flex-col gap-10">{children}</div>
    </div>
  );
}
