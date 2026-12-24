import type { Spec } from '@json-render/core';

/**
 * A sample sales report: obviously fake numbers in the shape the metrics engine will return, so
 * the report components can be built and checked before there is any live data to read.
 */

/** Metric results by metric id, and records by record set id, exactly as report state holds them. */
export const salesOverviewState = {
  // What the filters are set to. T10b is what makes the numbers follow them.
  filters: {
    // Named, not fixed: read next quarter, this shows next quarter.
    period: { preset: 'qtd' },
    owner: 'all',
    stage: 'all',
  },
  records: {
    // The fields a deal actually has: name, stage and expected close (see the standard objects
    // the backend provisions). Nothing here is money: Zuko has no currency to write it in.
    deals_won: [
      {
        name: 'Northwind renewal',
        owner: 'Priya Nair',
        stage: 'Closed won',
        expected_close_date: '2026-12-18',
      },
      {
        name: 'Acme expansion',
        owner: 'Sam Okonkwo',
        stage: 'Closed won',
        expected_close_date: '2026-12-11',
      },
      {
        name: 'Globex pilot',
        owner: 'Mei Tan',
        stage: 'Closed won',
        expected_close_date: '2026-12-19',
      },
      {
        name: 'Initech rollout',
        owner: 'Diego Ramos',
        stage: 'Closed won',
        expected_close_date: '2026-11-28',
      },
      {
        name: 'Umbrella upgrade',
        owner: 'Priya Nair',
        stage: 'Closed won',
        expected_close_date: '2026-12-02',
      },
      {
        name: 'Soylent refresh',
        // Nobody owns this one yet.
        owner: 'Unassigned',
        stage: 'Closed won',
        // Nothing came back for this one.
        expected_close_date: null,
      },
    ],
  },
  results: {
    leads_total: [{ series: 'Leads', label: 'This month', value: 173, previous: 248 }],
    deals_created: [{ series: 'Deals created', label: 'This month', value: 62, previous: 54 }],
    deals_won: [{ series: 'Deals won', label: 'This month', value: 34, previous: 29 }],
    // Nothing to compare against: this one started being counted this month.
    // Nothing was lost in the period before, so the change has no percentage to be: 0 to 18 is
    // a rise of 18, not a rise of any share of nothing.
    deals_lost: [{ series: 'Deals lost', label: 'This month', value: 18, previous: 0 }],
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
    deals_by_month: [
      { series: 'Deals won', label: '2026-07', value: 24, previous: 21 },
      { series: 'Deals won', label: '2026-08', value: 31, previous: 24 },
      { series: 'Deals won', label: '2026-09', value: 27, previous: 31 },
      { series: 'Deals won', label: '2026-10', value: 38, previous: 27 },
      { series: 'Deals won', label: '2026-11', value: 29, previous: 38 },
      { series: 'Deals won', label: '2026-12', value: 34, previous: 29 },
    ],
    deals_by_stage: [
      { series: 'Deals', label: 'Qualifying', value: 48 },
      { series: 'Deals', label: 'Discovery', value: 36 },
      { series: 'Deals', label: 'Proposal sent', value: 22 },
      { series: 'Deals', label: 'Negotiation', value: 14 },
      { series: 'Deals', label: 'Closing', value: 9 },
    ],
    leads_by_source: [
      { series: 'Leads', label: 'Referral', value: 74, previous: 61 },
      { series: 'Leads', label: 'Website', value: 52, previous: 58 },
      { series: 'Leads', label: 'Outbound', value: 31, previous: 44 },
      { series: 'Leads', label: 'Events', value: 16, previous: 9 },
    ],
    deals_won_by_owner: [
      { series: 'Deals won', key: '1', label: 'Priya Nair', value: 12, previous: 9 },
      { series: 'Deals won', key: '2', label: 'Sam Okonkwo', value: 9, previous: 11 },
      { series: 'Deals won', key: '3', label: 'Mei Tan', value: 8, previous: 5 },
      // Nothing last quarter, five this one: a rise with no percentage it could be.
      { series: 'Deals won', key: '4', label: 'Diego Ramos', value: 5, previous: 0 },
    ],
    meetings_by_owner: [
      { series: 'Meetings', key: '1', label: 'Priya Nair', value: 31, previous: 28 },
      { series: 'Meetings', key: '2', label: 'Sam Okonkwo', value: 24, previous: 30 },
      { series: 'Meetings', key: '3', label: 'Mei Tan', value: 22, previous: 17 },
      { series: 'Meetings', key: '4', label: 'Diego Ramos', value: 15, previous: 16 },
    ],
    // Rows come keyed by whoever they belong to; a null key is the data saying "nobody".
    leads_by_owner: [
      { series: 'Leads', key: '1', label: 'Priya Nair', value: 86, previous: 74 },
      { series: 'Leads', key: '2', label: 'Sam Okonkwo', value: 71, previous: 78 },
      { series: 'Leads', key: '3', label: 'Mei Tan', value: 64, previous: 52 },
      { series: 'Leads', key: '4', label: 'Diego Ramos', value: 48, previous: 51 },
      { series: 'Leads', key: null, label: '', value: 12, previous: 9 },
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
      slots: { filters: ['filter-bar'] },
    },
    'filter-bar': {
      type: 'FilterBar',
      props: {},
      children: ['period-filter', 'owner-filter', 'stage-filter'],
    },
    'period-filter': {
      type: 'DateRangeFilter',
      props: { label: 'Period', value: { $bindState: '/filters/period' } },
      children: [],
    },
    'owner-filter': {
      type: 'SelectFilter',
      props: {
        label: 'Owner',
        placeholder: 'Everyone',
        value: { $bindState: '/filters/owner' },
        options: [
          { value: 'all', label: 'Everyone' },
          { value: 'priya', label: 'Priya Nair' },
          { value: 'sam', label: 'Sam Okonkwo' },
          { value: 'mei', label: 'Mei Tan' },
          { value: 'diego', label: 'Diego Ramos' },
        ],
      },
      children: [],
    },
    'stage-filter': {
      type: 'SelectFilter',
      props: {
        label: 'Stage',
        placeholder: 'Any stage',
        value: { $bindState: '/filters/stage' },
        options: [
          { value: 'all', label: 'Any stage' },
          { value: 'qualifying', label: 'Qualifying' },
          { value: 'discovery', label: 'Discovery' },
          { value: 'proposal', label: 'Proposal sent' },
          { value: 'negotiation', label: 'Negotiation' },
          { value: 'closing', label: 'Closing' },
        ],
      },
      children: [],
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
      children: ['leads-trend'],
    },
    'leads-trend': {
      type: 'TimeSeries',
      props: {
        type: 'line',
        series: [
          { name: 'Leads', results: { $state: '/results/leads_by_month' } },
          { name: 'Deals won', results: { $state: '/results/deals_by_month' } },
        ],
      },
      children: [],
    },
    'deals-by-stage': {
      type: 'Card',
      props: { title: 'Deals by stage', subtitle: null, width: 'third' },
      children: ['stage-bars'],
    },
    'stage-bars': {
      type: 'Bars',
      props: { results: { $state: '/results/deals_by_stage' }, orientation: 'horizontal' },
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
      children: ['owner-rows'],
    },
    'owner-rows': {
      type: 'Table',
      props: {
        pageSize: 5,
        records: null,
        defaultSort: null,
        columns: [
          {
            label: 'Owner',
            kind: 'person',
            field: null,
            format: null,
            currency: null,
            values: { $state: '/results/leads_by_owner' },
          },
          {
            label: 'Leads',
            kind: 'number',
            field: null,
            format: null,
            currency: null,
            values: { $state: '/results/leads_by_owner' },
          },
          {
            label: 'Meetings',
            kind: 'number',
            field: null,
            format: null,
            currency: null,
            values: { $state: '/results/meetings_by_owner' },
          },
          {
            label: 'Deals won',
            kind: 'number',
            field: null,
            format: null,
            currency: null,
            values: { $state: '/results/deals_won_by_owner' },
          },
        ],
      },
      children: [],
    },

    people: {
      type: 'Section',
      props: { title: 'People', description: null },
      children: ['people-row', 'records-row'],
    },
    'people-row': {
      type: 'Row',
      props: { height: '320' },
      children: ['leads-by-owner', 'sources', 'conversion', 'response-time'],
    },
    'records-row': {
      type: 'Row',
      props: { height: null },
      children: ['won-deals'],
    },
    'won-deals': {
      type: 'Card',
      props: { title: 'Deals won', subtitle: 'Every deal closed this quarter', width: 'full' },
      children: ['won-deals-table'],
    },
    'won-deals-table': {
      type: 'Table',
      props: {
        pageSize: 5,
        records: { $state: '/records/deals_won' },
        defaultSort: { field: 'expected_close_date', direction: 'desc' },
        columns: [
          {
            label: 'Deal',
            kind: 'primary',
            field: 'name',
            values: null,
            format: null,
            currency: null,
          },
          {
            label: 'Owner',
            kind: 'person',
            field: 'owner',
            values: null,
            format: null,
            currency: null,
          },
          {
            label: 'Stage',
            kind: 'badge',
            field: 'stage',
            values: null,
            format: null,
            currency: null,
          },
          {
            label: 'Expected close',
            kind: 'date',
            field: 'expected_close_date',
            values: null,
            format: null,
            currency: null,
          },
        ],
      },
      children: [],
    },

    'leads-by-owner': {
      type: 'Card',
      props: { title: 'Leads by owner', subtitle: 'Against the month before', width: 'quarter' },
      children: ['owner-ranking'],
    },
    'owner-ranking': {
      type: 'Leaderboard',
      props: { results: { $state: '/results/leads_by_owner' }, limit: 5 },
      children: [],
    },
    sources: {
      type: 'Card',
      props: { title: 'Where leads come from', subtitle: null, width: 'quarter' },
      children: ['source-bars'],
    },
    'source-bars': {
      type: 'Bars',
      props: { results: { $state: '/results/leads_by_source' }, orientation: 'horizontal' },
      children: [],
    },
    'response-time': {
      type: 'Card',
      props: { title: 'Meetings by owner', subtitle: null, width: 'quarter' },
      children: ['meeting-bars'],
    },
    'meeting-bars': {
      type: 'Bars',
      props: { results: { $state: '/results/meetings_by_owner' }, orientation: 'horizontal' },
      children: [],
    },
    conversion: {
      type: 'Card',
      props: { title: 'Deals won by owner', subtitle: null, width: 'quarter' },
      children: ['won-ranking'],
    },
    'won-ranking': {
      type: 'Leaderboard',
      props: { results: { $state: '/results/deals_won_by_owner' }, limit: 4 },
      children: [],
    },
  },
};
