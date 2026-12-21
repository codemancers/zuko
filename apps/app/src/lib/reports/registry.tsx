'use client';

import { defineRegistry } from '@json-render/react';
import { ReportCard } from '@/components/reports/card';
import { Dashboard } from '@/components/reports/dashboard';
import { Kpi } from '@/components/reports/kpi';
import { Kpis } from '@/components/reports/kpis';
import { Row } from '@/components/reports/row';
import { Section } from '@/components/reports/section';
import { reportCatalog } from './catalog';

export const { registry } = defineRegistry(reportCatalog, {
  components: {
    Dashboard: ({ children, slots }) => <Dashboard filters={slots?.filters}>{children}</Dashboard>,

    Section: ({ props, children }) => <Section {...props}>{children}</Section>,

    Kpis: ({ children }) => <Kpis>{children}</Kpis>,

    Kpi: ({ props }) => <Kpi {...props} />,

    Row: ({ props, children }) => <Row height={props.height}>{children}</Row>,

    Card: ({ props, children, slots }) => (
      <ReportCard {...props} controls={slots?.controls}>
        {children}
      </ReportCard>
    ),
  },
});
