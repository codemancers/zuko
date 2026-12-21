import type { Spec } from '@json-render/core';

/**
 * Which component types each component may hold. json-render's own `validateSpec` checks that a
 * spec hangs together — no dangling children, no malformed conditions — but a catalog entry only
 * describes its own props and slots, and children are element ids in a flat map, so nothing there
 * can say which types belong in which slot. These are those rules, checked here instead.
 */
const holds: Record<string, readonly string[]> = {
  Dashboard: ['Section'],
  Section: ['Kpis', 'Row'],
  Row: ['Card'],
  Card: ['TimeSeries', 'Bars', 'Leaderboard', 'Table'],
  Kpis: ['Kpi'],
  FilterBar: ['DateRangeFilter', 'SelectFilter'],
};

/** Named slots, for the content that does not belong in a component's default children. */
const slots: Record<string, Record<string, readonly string[]>> = {
  Dashboard: { filters: ['FilterBar'] },
};

/** A component that may hold exactly one child, no more and no fewer. */
const exactlyOne = new Set(['Card']);

export interface ReportSpecIssue {
  /** The element the rule was broken in. */
  element: string;
  message: string;
}

/**
 * The nesting rules of the report catalog. Returns what is wrong with a spec, or an empty array
 * when it is sound. Run it alongside `validateSpec` from @json-render/core: that one catches a
 * broken spec, this one catches a spec that is whole but arranged wrongly.
 */
export function validateReportSpec(spec: Spec): ReportSpecIssue[] {
  const issues: ReportSpecIssue[] = [];
  const elements: Record<string, { type: string; children?: string[]; slots?: Record<string, string[]> }> =
    spec.elements ?? {};

  const typeOf = (key: string) => elements[key]?.type;

  const root = elements[spec.root];
  if (!root) {
    issues.push({ element: spec.root, message: 'The root element is not in the elements map.' });
    return issues;
  }
  if (root.type !== 'Dashboard') {
    issues.push({
      element: spec.root,
      message: `A report starts at a Dashboard, not a ${root.type}.`,
    });
  }

  for (const [key, element] of Object.entries(elements)) {
    const children = element.children ?? [];
    const allowed = holds[element.type];

    if (!allowed) {
      if (children.length > 0) {
        issues.push({ element: key, message: `${element.type} holds nothing, but has children.` });
      }
    } else {
      for (const child of children) {
        const childType = typeOf(child);
        // A child that is missing altogether is validateSpec's business, not ours.
        if (childType && !allowed.includes(childType)) {
          issues.push({
            element: key,
            message: `${element.type} cannot hold ${childType}; it holds ${allowed.join(', ')}.`,
          });
        }
      }
      if (exactlyOne.has(element.type) && children.length !== 1) {
        issues.push({
          element: key,
          message: `${element.type} holds exactly one child, not ${children.length}.`,
        });
      }
    }

    for (const [slot, keys] of Object.entries(element.slots ?? {})) {
      const allowedInSlot = slots[element.type]?.[slot];
      if (!allowedInSlot) {
        issues.push({ element: key, message: `${element.type} has no ${slot} slot.` });
        continue;
      }
      if (keys.length > 1) {
        issues.push({ element: key, message: `The ${slot} slot holds one element, not ${keys.length}.` });
      }
      for (const child of keys) {
        const childType = typeOf(child);
        if (childType && !allowedInSlot.includes(childType)) {
          issues.push({
            element: key,
            message: `The ${slot} slot cannot hold ${childType}; it holds ${allowedInSlot.join(', ')}.`,
          });
        }
      }
    }
  }

  return issues;
}
