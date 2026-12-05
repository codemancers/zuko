import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/test/render';
import { AssigneesCell, RecordAssignees } from './record-assignees';

const api = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit & { json?: unknown }) => Promise<unknown>>());
vi.mock('@/lib/api', () => ({ api }));

const members = [
  { value: '1', label: 'Maya' },
  { value: '2', label: 'Priya' },
  { value: '3', label: 'Sam' },
];
const assignment = (user: string, name: string, role: string) => ({ id: `a${user}`, user_id: user, name, role });

beforeEach(() => {
  api.mockReset();
});

function listing(results: unknown[]) {
  api.mockImplementation(async (path, init) => {
    if (!init?.method) return { results };
    return {};
  });
}

describe('RecordAssignees', () => {
  it('lists everyone assigned and offers only members not yet assigned', async () => {
    listing([assignment('1', 'Maya', 'ASSIGNEE'), assignment('2', 'Priya', 'ASSIGNEE')]);
    render(<RecordAssignees object="task" recordId="9" members={members} onChanged={() => undefined} />);
    const list = await screen.findByRole('list', { name: 'Assigned members' });
    expect(within(list).getByText('Maya')).toBeTruthy();
    expect(within(list).getByText('Priya')).toBeTruthy();
    const options = within(screen.getByLabelText('Assign a member')).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Assign a member…', 'Sam']);
  });

  it('assigns with the chosen role and reports the change', async () => {
    listing([]);
    const onChanged = vi.fn<() => void>();
    render(<RecordAssignees object="task" recordId="9" members={members} onChanged={onChanged} />);
    fireEvent.change(await screen.findByLabelText('Role for the new assignee'), { target: { value: 'REVIEWER' } });
    fireEvent.change(screen.getByLabelText('Assign a member'), { target: { value: '3' } });
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/api/v1/objects/task/records/9/assignments',
        expect.objectContaining({ method: 'POST', json: { user_id: '3', role: 'REVIEWER' } }),
      ),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('changes a role and removes an assignee', async () => {
    listing([assignment('1', 'Maya', 'ASSIGNEE')]);
    render(<RecordAssignees object="deal" recordId="4" members={members} onChanged={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('Role of Maya'), { target: { value: 'OBSERVER' } });
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/api/v1/objects/deal/records/4/assignments',
        expect.objectContaining({ method: 'POST', json: { user_id: '1', role: 'OBSERVER' } }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove Maya' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/objects/deal/records/4/assignments/1', expect.objectContaining({ method: 'DELETE' })),
    );
  });

  it('shows the server’s reason when an assignment is refused', async () => {
    api.mockImplementation(async (_path, init) => {
      if (init?.method === 'POST') throw new Error('You are not allowed to change this record');
      return { results: [] };
    });
    render(<RecordAssignees object="task" recordId="9" members={members} onChanged={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('Assign a member'), { target: { value: '3' } });
    expect(await screen.findByText('You are not allowed to change this record')).toBeTruthy();
  });
});

describe('RecordAssignees when everyone is assigned', () => {
  it('says so instead of showing controls with nothing to pick', async () => {
    listing(members.map((m) => assignment(m.value, m.label, 'ASSIGNEE')));
    render(<RecordAssignees object="task" recordId="9" members={members} onChanged={() => undefined} />);
    expect(await screen.findByText('Everyone is assigned.')).toBeTruthy();
    expect(screen.queryByLabelText('Assign a member')).toBeNull();
  });
});

describe('AssigneesCell', () => {
  const cell = (assignments: { user_id: string; name: string; role: 'ASSIGNEE' | 'COLLABORATOR' }[]) => (
    <AssigneesCell
      rowLabel="Brief"
      object="task"
      recordId="9"
      members={members}
      onChanged={() => undefined}
      assignments={assignments}
    />
  );

  it('shows names with the role as a tooltip and a + like other many-valued cells', () => {
    render(
      cell([
        { user_id: '1', name: 'Maya', role: 'ASSIGNEE' },
        { user_id: '2', name: 'Priya', role: 'COLLABORATOR' },
      ]),
    );
    expect(screen.getByText('Maya')).toBeTruthy();
    expect(screen.getByTitle('Collaborator').textContent).toBe('Priya');
    expect(document.querySelector('[data-slot="link-add"]')).toBeTruthy();
  });

  it('edits the assignees in a popover, without opening the drawer', async () => {
    listing([assignment('1', 'Maya', 'ASSIGNEE')]);
    render(cell([{ user_id: '1', name: 'Maya', role: 'ASSIGNEE' }]));
    fireEvent.click(screen.getByRole('button', { name: 'Assigned to Brief' }));
    expect(await screen.findByRole('list', { name: 'Assigned members' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Assign a member' })).toBeTruthy();
  });
});
