'use client';

import type { Spec } from '@json-render/core';
import { ActionProvider, Renderer, StateProvider, VisibilityProvider } from '@json-render/react';
import { registry } from '@/lib/reports/registry';

export interface ReportViewProps {
  spec: Spec;
  /** Metric results by metric id, read by components through `/results/<id>` paths. */
  state: Record<string, unknown>;
}

/** Renders one report spec against the report catalog. */
export function ReportView({ spec, state }: ReportViewProps) {
  return (
    <StateProvider initialState={state}>
      <VisibilityProvider>
        <ActionProvider handlers={{}}>
          <Renderer spec={spec} registry={registry} />
        </ActionProvider>
      </VisibilityProvider>
    </StateProvider>
  );
}
