'use client';

import { defineRegistry } from '@json-render/react';
import { ReportCard } from '@/components/reports/card';
import { Dashboard } from '@/components/reports/dashboard';
import { Row } from '@/components/reports/row';
import { Section } from '@/components/reports/section';
import { reportCatalog } from './catalog';

export const { registry } = defineRegistry(reportCatalog, {
  components: {
    Dashboard: ({ props, children, slots }) => (
      <Dashboard {...props} filters={slots?.filters}>
        {children}
      </Dashboard>
    ),

    Section: ({ props, children }) => <Section {...props}>{children}</Section>,

    Row: ({ children }) => <Row>{children}</Row>,

    Card: ({ props, children }) => <ReportCard {...props}>{children}</ReportCard>,
  },
});
