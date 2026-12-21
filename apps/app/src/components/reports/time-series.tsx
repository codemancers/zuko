'use client';

import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  chartColor,
  highest,
  niceTicks,
  periodFormatter,
  pivot,
  seriesKey,
  type Series,
} from '@/lib/reports/series';

export interface TimeSeriesProps {
  series: Series[];
  /** A line for a shape over time, bars for periods read one against another. */
  type: 'line' | 'bar';
}

/** One or more measures over time, a line or a bar per measure. */
export function TimeSeries({ series, type }: TimeSeriesProps) {
  const rows = pivot(series);
  const keys = series.map((one) => seriesKey(one.name));
  const config: ChartConfig = Object.fromEntries(
    series.map((one, index) => [seriesKey(one.name), { label: one.name, color: chartColor(index) }]),
  );
  const { ticks, top } = niceTicks(highest(rows, keys));
  const period = periodFormatter(rows.map((row) => row.label));

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No data</p>;

  const Chart = type === 'bar' ? BarChart : LineChart;
  return (
    <ChartContainer config={config} className="aspect-auto h-full min-h-40 w-full">
      <Chart data={rows} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={period}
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
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(label) => (typeof label === 'string' ? period(label) : label)}
            />
          }
        />
        {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
        {series.map((one) => {
          const key = seriesKey(one.name);
          return type === 'bar' ? (
            <Bar key={key} dataKey={key} fill={`var(--color-${key})`} radius={4} />
          ) : (
            <Line
              key={key}
              dataKey={key}
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              dot={false}
              // A label with no value is a gap in the line, not a drop to zero.
              connectNulls={false}
            />
          );
        })}
      </Chart>
    </ChartContainer>
  );
}
