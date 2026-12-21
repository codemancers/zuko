import type { ReactNode } from 'react';

export interface DashboardProps {
  title: string;
  subtitle: string | null;
  filters?: ReactNode;
  children?: ReactNode;
}

/** The page frame of a report: its heading, the filters under it, then the sections. */
export function Dashboard({ title, subtitle, filters, children }: DashboardProps) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {filters}
      <div className="flex flex-col gap-10">{children}</div>
    </div>
  );
}
