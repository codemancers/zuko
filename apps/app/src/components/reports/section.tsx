import type { ReactNode } from 'react';

export interface SectionProps {
  title: string;
  description: string | null;
  children?: ReactNode;
}

/** One part of a report: a heading, then the rows and headline numbers under it. */
export function Section({ title, description, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
