import { Children, type ReactNode } from 'react';
import {
  Card as UiCard,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** How much of a row's twelve columns a card takes on a wide screen. */
export type CardWidth = 'third' | 'half' | 'full';

const spans: Record<CardWidth, string> = {
  third: 'col-span-12 md:col-span-4',
  half: 'col-span-12 md:col-span-6',
  full: 'col-span-12',
};

export interface ReportCardProps {
  title: string;
  subtitle: string | null;
  width: CardWidth;
  children?: ReactNode;
}

/** A titled frame around one chart or table. */
export function ReportCard({ title, subtitle, width, children }: ReportCardProps) {
  return (
    <UiCard className={spans[width]}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
      </CardHeader>
      <CardContent>
        {Children.count(children) === 0 ? (
          <p className="text-sm text-muted-foreground">No content yet</p>
        ) : (
          children
        )}
      </CardContent>
    </UiCard>
  );
}
