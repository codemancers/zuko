'use client';

import { defineRegistry } from '@json-render/react';
import { ReportCard } from '@/components/reports/card';
import { Dashboard } from '@/components/reports/dashboard';
import { DateRangeFilter } from '@/components/reports/date-range-filter';
import { FilterBar } from '@/components/reports/filter-bar';
import { Kpi } from '@/components/reports/kpi';
import { Kpis } from '@/components/reports/kpis';
import { Bars } from '@/components/reports/bars';
import { Leaderboard } from '@/components/reports/leaderboard';
import { Table } from '@/components/reports/table';
import { TimeSeries } from '@/components/reports/time-series';
import { Row } from '@/components/reports/row';
import { Section } from '@/components/reports/section';
import { SelectFilter } from '@/components/reports/select-filter';
import { reportCatalog } from './catalog';

export const { registry } = defineRegistry(reportCatalog, {
  components: {
    Dashboard: ({ children, slots }) => <Dashboard filters={slots?.filters}>{children}</Dashboard>,

    FilterBar: ({ children }) => <FilterBar>{children}</FilterBar>,

    DateRangeFilter: ({ props, bindings }) => (
      <DateRangeFilter {...props} binding={bindings?.value} />
    ),

    SelectFilter: ({ props, bindings }) => <SelectFilter {...props} binding={bindings?.value} />,

    Section: ({ props, children }) => <Section {...props}>{children}</Section>,

    Kpis: ({ children }) => <Kpis>{children}</Kpis>,

    Kpi: ({ props }) => <Kpi {...props} />,

    TimeSeries: ({ props }) => <TimeSeries {...props} />,

    Bars: ({ props }) => <Bars {...props} orientation={props.orientation ?? 'horizontal'} />,

    Leaderboard: ({ props }) => <Leaderboard {...props} />,

    Table: ({ props }) => <Table {...props} />,

    Row: ({ props, children }) => <Row height={props.height}>{children}</Row>,

    Card: ({ props, children, slots }) => (
      <ReportCard {...props} controls={slots?.controls}>
        {children}
      </ReportCard>
    ),
  },
});
