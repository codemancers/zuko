import type { Spec } from '@json-render/core';

/**
 * A sample sales report: obviously fake numbers in the shape the metrics engine will return, so
 * the report components can be built and checked before there is any live data to read.
 */

/** Metric results by metric id, exactly as report state holds them. */
export const salesOverviewState = {
  results: {
    leads_total: [{ series: 'Leads', label: 'This month', value: 173, previous: 248 }],
    deals_created: [{ series: 'Deals created', label: 'This month', value: 62, previous: 54 }],
    deals_won: [{ series: 'Deals won', label: 'This month', value: 34, previous: 29 }],
    // Nothing to compare against: this one started being counted this month.
    deals_lost: [{ series: 'Deals lost', label: 'This month', value: 18 }],
    // Counted, but nothing came back for the period.
    meetings_booked: [{ series: 'Meetings booked', label: 'This month', value: null }],
    leads_by_month: [
      { series: 'Leads', label: '2026-07', value: 182, previous: 164 },
      { series: 'Leads', label: '2026-08', value: 204, previous: 182 },
      { series: 'Leads', label: '2026-09', value: 196, previous: 204 },
      { series: 'Leads', label: '2026-10', value: 231, previous: 196 },
      { series: 'Leads', label: '2026-11', value: 248, previous: 231 },
      { series: 'Leads', label: '2026-12', value: 173, previous: 248 },
    ],
    leads_by_owner: [
      { series: 'Leads', label: 'Priya Nair', value: 86, previous: 74 },
      { series: 'Leads', label: 'Sam Okonkwo', value: 71, previous: 78 },
      { series: 'Leads', label: 'Mei Tan', value: 64, previous: 52 },
      { series: 'Leads', label: 'Diego Ramos', value: 48, previous: 51 },
      { series: 'Leads', label: 'Unassigned', value: null },
    ],
  },
};

/** What the report is called. It belongs to the report, not to its content. */
export const salesOverviewHeader = {
  title: 'Sales overview',
  description: 'Sample data. Every number here is made up.',
};

export const salesOverviewSpec: Spec = {
  root: 'dashboard',
  elements: {
    dashboard: {
      type: 'Dashboard',
      props: {},
      children: ['pipeline', 'people'],
    },

    pipeline: {
      type: 'Section',
      props: { title: 'Pipeline', description: 'How work is coming in and moving through.' },
      children: ['pipeline-kpis', 'pipeline-row', 'pipeline-detail-row'],
    },
    'pipeline-kpis': {
      type: 'Kpis',
      props: {},
      children: ['kpi-leads', 'kpi-created', 'kpi-won', 'kpi-lost', 'kpi-meetings'],
    },
    'kpi-leads': {
      type: 'Kpi',
      props: {
        label: 'Leads',
        results: { $state: '/results/leads_total' },
        format: 'number',
        goodWhen: 'up',
      },
      children: [],
    },
    'kpi-created': {
      type: 'Kpi',
      props: {
        label: 'Deals created',
        results: { $state: '/results/deals_created' },
        format: 'number',
        goodWhen: 'up',
      },
      children: [],
    },
    'kpi-won': {
      type: 'Kpi',
      props: {
        label: 'Deals won',
        results: { $state: '/results/deals_won' },
        format: 'number',
        goodWhen: 'up',
      },
      children: [],
    },
    'kpi-lost': {
      type: 'Kpi',
      props: {
        label: 'Deals lost',
        results: { $state: '/results/deals_lost' },
        format: 'number',
        goodWhen: 'down',
      },
      children: [],
    },
    'kpi-meetings': {
      type: 'Kpi',
      props: {
        label: 'Meetings booked',
        results: { $state: '/results/meetings_booked' },
        format: 'number',
        goodWhen: 'up',
      },
      children: [],
    },

    'pipeline-row': {
      type: 'Row',
      props: { height: '320' },
      children: ['leads-over-time', 'deals-by-stage'],
    },
    'leads-over-time': {
      type: 'Card',
      props: { title: 'Leads over time', subtitle: 'Last six months', width: 'two-thirds' },
      children: [],
    },
    'deals-by-stage': {
      type: 'Card',
      props: { title: 'Deals by stage', subtitle: null, width: 'third' },
      children: [],
    },

    'pipeline-detail-row': {
      type: 'Row',
      props: { height: '400' },
      children: ['owner-table'],
    },
    'owner-table': {
      type: 'Card',
      props: { title: 'Owner details', subtitle: 'Every owner, in full', width: 'full' },
      children: [],
    },

    people: {
      type: 'Section',
      props: { title: 'People', description: null },
      children: ['people-row'],
    },
    'people-row': {
      type: 'Row',
      props: { height: '320' },
      children: ['leads-by-owner', 'sources', 'conversion', 'response-time'],
    },
    'leads-by-owner': {
      type: 'Card',
      props: { title: 'Leads by owner', subtitle: 'Against the month before', width: 'quarter' },
      children: [],
    },
    sources: {
      type: 'Card',
      props: { title: 'Where leads come from', subtitle: null, width: 'quarter' },
      children: [],
    },
    'response-time': {
      type: 'Card',
      props: { title: 'Time to first reply', subtitle: null, width: 'quarter' },
      children: [],
    },
    conversion: {
      type: 'Card',
      props: { title: 'Conversion by owner', subtitle: null, width: 'quarter' },
      children: [],
    },
  },
};
