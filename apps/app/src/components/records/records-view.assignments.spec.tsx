import { fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/test/render';
import type { FieldDef, ObjectDef, RecordRow } from '@/lib/records';
import { RecordsView } from './records-view';

const api = vi.hoisted(() => vi.fn<(path: string, init?: { method?: string; json?: unknown }) => Promise<unknown>>());
vi.mock('next/navigation', async () => (await import('@/test/navigation-mock')).navigationModule);
vi.mock('@/lib/api', async () => ({ ...(await vi.importActual<typeof import('@/lib/api')>('@/lib/api')), api }));

const title: FieldDef = {
  name: 'title',
  label: 'Title',
  type: 'TEXT',
  required: true,
  unique: false,
  filterable: true,
  read_only: false,
  sensitive: false,
  max_length: 200,
  config: {},
};
const definition = (name: string, label: string): ObjectDef => ({
  id: '1',
  name,
  label,
  plural_label: `${label}s`,
  object_kind: 'STANDARD',
  version: 1,
  fields: [title],
  associations: [],
});
const row = (object: string, assignments?: RecordRow['assignments']): RecordRow => ({
  id: '5',
  object,
  properties: { title: 'Prepare the brief' },
  owner_id: '1',
  team_id: null,
  created_at: '2026-11-30T00:00:00.000Z',
  updated_at: '2026-11-30T00:00:00.000Z',
  ...(assignments ? { assignments } : {}),
});

function backend(object: string, label: string, rows: RecordRow[]) {
  api.mockImplementation(async (path) => {
    if (path === `/api/v1/objects/${object}`) return definition(object, label);
    if (path === '/api/v1/me') return { can_manage_objects: false };
    if (path === '/api/v1/members')
      return {
        results: [
          { user_id: '1', name: 'Maya' },
          { user_id: '2', name: 'Priya' },
        ],
      };
    if (path === '/api/v1/teams') return { results: [] };
    if (path.startsWith(`/api/v1/objects/${object}/records`))
      return { results: rows, metadata: { page: 1, page_size: 100, total_elements: rows.length, total_pages: 1, has_next: false, has_previous: false } };
    return { results: [] };
  });
}
const listed = () => api.mock.calls.map(([path]) => path).find((path) => path.includes('/records?'));

beforeEach(() => {
  api.mockReset();
});

describe('the Assigned column', () => {
  it('asks for who is assigned and shows it in an Assigned column, whatever the object', async () => {
    backend('task', 'Task', [
      row('task', [
        { user_id: '1', name: 'Maya', role: 'ASSIGNEE' },
        { user_id: '2', name: 'Priya', role: 'COLLABORATOR' },
      ]),
    ]);
    render(<RecordsView object="task" />);
    expect(await screen.findByText('Prepare the brief')).toBeTruthy();
    expect(decodeURIComponent(listed() ?? '')).toContain('include=associations,assignments');
    const cell = await screen.findByRole('button', { name: 'Assigned to Prepare the brief' });
    expect(cell.textContent).toContain('Maya');
    expect(cell.textContent).toContain('Priya');
    expect(screen.getByTitle('Collaborator')).toBeTruthy();
  });

  it('shows only the + for a record nobody is assigned to', async () => {
    backend('task', 'Task', [row('task', [])]);
    render(<RecordsView object="task" />);
    const cell = await screen.findByRole('button', { name: 'Assigned to Prepare the brief' });
    expect(cell.textContent).toBe('');
  });

  it('does the same for objects other than tasks', async () => {
    backend('deal', 'Deal', [row('deal', [{ user_id: '1', name: 'Maya', role: 'REVIEWER' }])]);
    render(<RecordsView object="deal" />);
    const cell = await screen.findByRole('button', { name: 'Assigned to Prepare the brief' });
    expect(cell.textContent).toContain('Maya');
    expect(decodeURIComponent(listed() ?? '')).toContain('include=associations,assignments');
  });

  it('fetches the rows again after assigning from the cell, so the cell shows who is on it', async () => {
    backend('task', 'Task', [row('task', [])]);
    const delegate = api.getMockImplementation()!;
    api.mockImplementation(async (path, init) => {
      if (path.endsWith('/assignments')) return init?.method === 'POST' ? {} : { results: [] };
      return delegate(path, init);
    });
    render(<RecordsView object="task" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Assigned to Prepare the brief' }));
    const lists = () => api.mock.calls.filter(([path]) => path.includes('/records?')).length;
    const before = lists();
    fireEvent.change(await screen.findByLabelText('Assign a member'), { target: { value: '2' } });
    await waitFor(() => expect(lists()).toBe(before + 1));
  });
});
