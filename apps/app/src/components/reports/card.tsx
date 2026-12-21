import { Children, type ReactNode } from 'react';
import {
  Card as UiCard,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** How much of a row's twelve columns a card takes on a wide screen. */
export type CardWidth = 'quarter' | 'third' | 'half' | 'two-thirds' | 'three-quarters' | 'full';

const spans: Record<CardWidth, string> = {
  quarter: 'col-span-12 md:col-span-3',
  third: 'col-span-12 md:col-span-4',
  half: 'col-span-12 md:col-span-6',
  'two-thirds': 'col-span-12 md:col-span-8',
  'three-quarters': 'col-span-12 md:col-span-9',
  full: 'col-span-12',
};

export interface ReportCardProps {
  title: string;
  subtitle: string | null;
  /** Left out, a card takes half its row. */
  width: CardWidth | null;
  /** A filter for this card alone, shown in the header. */
  controls?: ReactNode;
  children?: ReactNode;
}

/** A titled frame around one visual, with an optional summary above it. */
export function ReportCard({ title, subtitle, width, controls, children }: ReportCardProps) {
  return (
    <UiCard className={`${spans[width ?? 'half']} min-w-0`}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
        {controls && <CardAction>{controls}</CardAction>}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        {Children.count(children) === 0 ? (
          <p className="text-sm text-muted-foreground">No content yet</p>
        ) : (
          children
        )}
      </CardContent>
    </UiCard>
  );
}
