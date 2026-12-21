import type { Spec } from '@json-render/core';

/**
 * Which component types each component may hold. json-render's own `validateSpec` checks that a
 * spec hangs together — no dangling children, no malformed conditions — but a catalog entry only
 * describes its own props and slots, and children are element ids in a flat map, so nothing there
 * can say which types belong in which slot. These are those rules, checked here instead.
 */
/** How many of a Row's twelve columns each card width takes. A card with no width takes half. */
const columns: Record<string, number> = {
  quarter: 3,
  third: 4,
  half: 6,
  'two-thirds': 8,
  'three-quarters': 9,
  full: 12,
};

/** The things a Card is a frame around: one of these is what a card shows. */
const visuals = ['TimeSeries', 'Bars', 'Leaderboard', 'Table'] as const;

const holds: Record<string, readonly string[]> = {
  Dashboard: ['Section'],
  Section: ['Kpis', 'Row'],
  Row: ['Card'],
  Card: ['Kpi', ...visuals],
  Kpis: ['Kpi'],
  FilterBar: ['DateRangeFilter', 'SelectFilter'],
};

/** Named slots, for the content that does not belong in a component's default children. */
const slots: Record<string, Record<string, readonly string[]>> = {
  Dashboard: { filters: ['FilterBar'] },
  Card: { controls: ['SelectFilter'] },
};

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
  const elements: Record<
    string,
    {
      type: string;
      props?: Record<string, unknown>;
      children?: string[];
      slots?: Record<string, string[]>;
    }
  > = spec.elements ?? {};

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
      // Only worth counting once the row holds cards: a row holding the wrong thing has been
      // complained about already, and its columns would be noise on top.
      if (element.type === 'Row' && children.every((child) => typeOf(child) === 'Card')) {
        const spanned = children.reduce(
          (total, child) => total + (columns[(elements[child]?.props?.width as string) ?? 'half'] ?? 0),
          0,
        );
        if (children.length > 0 && spanned !== 12) {
          issues.push({
            element: key,
            message: `The cards in this row span ${spanned} of the twelve columns, not all of them.`,
          });
        }
      }

      if (element.type === 'Card') {
        const types = children.map(typeOf);
        const shown = types.filter((type) => type && visuals.includes(type as never));
        if (shown.length !== 1) {
          issues.push({
            element: key,
            message: `Card shows one of ${visuals.join(', ')}, not ${shown.length}.`,
          });
        }
        const summaries = types.filter((type) => type === 'Kpi');
        if (summaries.length > 1) {
          issues.push({ element: key, message: `Card takes one Kpi, not ${summaries.length}.` });
        }
        if (summaries.length === 1 && types.indexOf('Kpi') !== 0) {
          issues.push({ element: key, message: 'A Kpi summarises the visual, so it comes first.' });
        }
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
