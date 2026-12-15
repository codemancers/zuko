import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMetrics } from './store';

type Call = { method: string; path: string; body: { properties?: Record<string, unknown> } };

function backend(rows: { id: string; properties: Record<string, unknown> }[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ method, path, body });

      if (path.endsWith('/records/filter')) return Response.json({ results: rows });
      if (method === 'POST' && path.endsWith('/records')) {
        rows.push({ id: String(rows.length + 1), properties: body.properties ?? {} });
        return Response.json({ id: String(rows.length) });
      }
      return Response.json({ id: '1', fields: [] });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const row = (name: string, definition: unknown, id = '1') => ({
  id,
  properties: {
    name,
    definition: typeof definition === 'string' ? definition : JSON.stringify(definition),
  },
});

const sector = {
  name: 'Prospects by sector',
  object: 'prospect',
  needs: ['domain'],
  dimension: { kind: 'value', field: 'domain' },
  measure: 'Prospects',
};

describe('loadMetrics', () => {
  it('reads a stored definition back as a runnable metric', async () => {
    backend([row('Prospects by sector', sector)]);

    const { metrics, broken } = await loadMetrics();

    expect(broken).toEqual([]);
    expect(metrics[0].metric.dimension).toEqual({ kind: 'value', field: 'domain' });
  });

  it('blocks only the bad definitions', async () => {
    backend([
      row('Broken', '{ not json', '1'),
      row('Wrong shape', { name: 'Wrong shape', object: 7 }, '2'),
      row('Fine', sector, '3'),
    ]);

    const { metrics, broken } = await loadMetrics();

    expect(metrics.map((stored) => stored.metric.name)).toEqual(['Fine']);
    expect(broken.map((bad) => bad.name)).toEqual(['Broken', 'Wrong shape']);
  });

  it('takes the name from the record, so a rename takes effect', async () => {
    backend([row('Renamed in zuko', sector)]);

    const { metrics } = await loadMetrics();

    expect(metrics[0].metric.name).toBe('Renamed in zuko');
  });
});
