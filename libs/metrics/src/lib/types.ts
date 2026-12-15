export type Condition = { as?: string } & (
  | { field: string; op: 'present' }
  | { field: string; op: 'absent' }
  | { field: string; op: 'in'; values: string[] }
  | { field: string; op: 'not'; value: string }
);

export type Dimension = { kind: 'month'; field: string } | { kind: 'value'; field: string };

export type Metric = {
  name: string;
  object: string;
  needs: string[];
  scope?: Condition[];
  scopeLabel?: string;
  dimension: Dimension;
  series?: { field: string };
  period?: { field: string };
  measure: string;
  horizontal?: boolean;
  always?: string;
};
