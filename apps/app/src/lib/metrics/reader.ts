import { api } from '@/lib/api';
import type { FieldInfo, Json, Reader } from './engine';

type Counted = { metadata?: { total_elements?: number } };
type Faceted = {
  results: { value: string | null; label?: string | null; count: number }[];
  truncated?: boolean;
};

const records = (object: string) => `/api/v1/objects/${encodeURIComponent(object)}/records`;

export function reader(as: { headers?: HeadersInit } = {}): Reader {
  const groups = (value: Json[]) => (value.length ? { filter_groups: value } : {});
  // A report is read for its numbers now, so nothing here is cached: say so rather
  // than leaning on whichever default the framework happens to ship with.
  const fresh = { ...as, cache: 'no-store' } as const;

  return {
    async count(object, filter_groups, signal) {
      const page = await api<Counted>(`${records(object)}/filter`, {
        ...fresh,
        signal,
        method: 'POST',
        json: { ...groups(filter_groups), pagination: { page: 1, page_size: 1 } },
      });
      const total = page.metadata?.total_elements;
      if (typeof total !== 'number') {
        throw new Error(`${object}: the filter reply carried no metadata.total_elements`);
      }
      return total;
    },

    facets(object, field, filter_groups, signal) {
      return api<Faceted>(`${records(object)}/facets`, {
        ...fresh,
        signal,
        method: 'POST',
        json: { field, ...groups(filter_groups) },
      });
    },

    describe(object, signal) {
      return api<{ fields?: FieldInfo[] }>(`/api/v1/objects/${encodeURIComponent(object)}`, {
        ...fresh,
        signal,
      });
    },
  };
}
