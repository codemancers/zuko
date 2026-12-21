'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { chartColor, highest, niceTicks, pivot, seriesKey, wrapLabel } from '@/lib/reports/series';
import type { MetricRow } from './kpi';

export interface BarsProps {
  results: MetricRow[];
  /**
   * Which way the bars run. Horizontal bars grow to the right with their labels down the side,
   * which is what long labels want; vertical bars grow upwards from labels along the bottom.
   */
  orientation: 'horizontal' | 'vertical';
}

/**
 * A category label under a bar, on as many lines as it needs. Every category keeps its tick
 * (`interval={0}`), long labels wrap instead of running into their neighbours, and the title
 * carries the whole label on hover for anything that still had to be cut.
 */
export function CategoryTick({
  x,
  y,
  payload,
  room,
}: {
  x?: string | number;
  y?: string | number;
  payload?: { value?: unknown };
  room: number;
}) {
  const label = String(payload?.value ?? '');
  const lines = wrapLabel(label, room);
  return (
    <text x={x} y={y} dy={12} textAnchor="middle" className="fill-muted-foreground">
      <title>{label}</title>
      {lines.map((line, index) => (
        <tspan key={line} x={x} dy={index === 0 ? 0 : 12}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** A metric broken down by a value, as bars. */
export function Bars({ results, orientation }: BarsProps) {
  const name = results[0]?.series ?? 'Value';
  const key = seriesKey(name);
  const rows = pivot([{ name, results }]);
  const config: ChartConfig = { [key]: { label: name, color: chartColor(0) } };
  const { ticks, top } = niceTicks(highest(rows, [key]));

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No data</p>;

  const sideways = orientation === 'horizontal';
  // How many characters fit under one bar: the narrower the card, the fewer each label gets.
  const room = Math.max(6, Math.round(28 / Math.max(rows.length, 1)) + 4);
  return (
    <ChartContainer config={config} className="aspect-auto h-full min-h-40 w-full">
      <BarChart
        data={rows}
        // Recharts calls a chart with its categories down the side "vertical" layout.
        layout={sideways ? 'vertical' : 'horizontal'}
        margin={{ left: 4, right: 8, top: 8 }}
      >
        <CartesianGrid horizontal={!sideways} vertical={sideways} />
        {sideways ? (
          <>
            <XAxis
              type="number"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              domain={[0, top]}
              ticks={ticks}
              allowDecimals={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              width={96}
              // Every category gets its label, however many there are.
              interval={0}
            />
          </>
        ) : (
          <>
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval={0}
              height={44}
              tick={(props) => <CategoryTick {...props} room={room} />}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              width={40}
              domain={[0, top]}
              ticks={ticks}
              allowDecimals={false}
            />
          </>
        )}
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey={key} fill={`var(--color-${key})`} radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
