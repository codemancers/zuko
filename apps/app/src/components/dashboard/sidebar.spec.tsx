import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/test/render';
import { auth, resetAuth } from '@/test/auth-mock';
import { Sidebar } from './sidebar';
import { Shell } from './shell';

const nav = vi.hoisted(() => ({ pathname: '/dashboard' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: () => undefined }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const api = vi.hoisted(() => vi.fn<(path: string) => Promise<unknown>>());
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth-client', async () => (await import('@/test/auth-mock')).authClientModule);

beforeEach(() => {
  resetAuth();
  api.mockReset();
  api.mockResolvedValue({ results: [] });
  nav.pathname = '/dashboard';
});

describe('Sidebar', () => {
  it('shows only the four sections', () => {
    render(<Sidebar />);
    const main = within(screen.getByRole('navigation', { name: 'Main' }));
    const hrefs = main.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')]);
    expect(hrefs).toEqual([
      ['AI', '/chat/new'],
      ['Prospect', '/prospect/prospect'],
      ['Reach', '/reach/campaign'],
      ['CRM', '/records/contact'],
      ['Tasks', '/tasks/yours'],
      ['Profile', '/account/profile'],
    ]);
    expect(main.queryByText('Soon')).toBeNull();
  });

  it('marks the section you are in, whichever of its pages is open', () => {
    nav.pathname = '/records/deal';
    render(<Sidebar />);
    const main = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(main.getByRole('link', { name: 'CRM' }).getAttribute('aria-current')).toBe('page');
    expect(main.getByRole('link', { name: 'AI' }).getAttribute('aria-current')).toBeNull();
  });
});

describe('section tabs', () => {
  it('shows the AI tabs on chat pages', () => {
    nav.pathname = '/chat/history';
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'AI sections' }));
    expect(tabs.getByRole('link', { name: 'Your chats' }).getAttribute('aria-current')).toBe('page');
    expect(tabs.getByRole('link', { name: 'New chat' }).getAttribute('href')).toBe('/chat/new');
    expect(tabs.getByText('Skills')).toBeTruthy();
  });

  it('shows Contacts, Companies and Deals under CRM', () => {
    nav.pathname = '/records/deal';
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'CRM sections' }));
    expect(tabs.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Contacts', '/records/contact'],
      ['Companies', '/records/company'],
      ['Deals', '/records/deal'],
    ]);
    expect(tabs.getByRole('link', { name: 'Deals' }).getAttribute('aria-current')).toBe('page');
  });

  it('shows Prospects, Companies, Campaigns and Leads under Prospect', async () => {
    nav.pathname = '/prospect/company';
    api.mockResolvedValue({
      results: ['contact', 'company', 'prospect', 'lead', 'campaign'].map((name) => ({
        name,
        label: name,
        plural_label: `${name}s`,
        object_kind: 'STANDARD',
      })),
    });
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'Prospect sections' }));
    expect(tabs.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Prospects', '/prospect/prospect'],
      ['Companies', '/prospect/company'],
      ['Campaigns', '/prospect/campaign'],
      ['Leads', '/prospect/lead'],
    ]);
    expect(tabs.getByRole('link', { name: 'Companies' }).getAttribute('aria-current')).toBe('page');
  });

  it('shows Campaigns as a page under Reach, with Sequences, Channels and Meetings coming soon', () => {
    nav.pathname = '/reach/campaign';
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'Reach sections' }));
    expect(tabs.getByRole('link', { name: 'Campaigns' }).getAttribute('href')).toBe(
      '/reach/campaign',
    );
    expect(tabs.getByRole('link', { name: 'Campaigns' }).getAttribute('aria-current')).toBe('page');
    expect(tabs.getAllByText('Soon')).toHaveLength(3);
    for (const name of ['Sequences', 'Channels', 'Meetings']) expect(tabs.getByText(name)).toBeTruthy();
  });

  it('makes Tasks its own section, not CRM', () => {
    nav.pathname = '/records/task';
    render(
      <>
        <Sidebar />
        <Shell>x</Shell>
      </>,
    );
    const main = within(screen.getAllByRole('navigation', { name: 'Main' })[0]);
    expect(main.getByRole('link', { name: 'Tasks' }).getAttribute('aria-current')).toBe('page');
    expect(main.getByRole('link', { name: 'CRM' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Tasks sections' })).toBeTruthy();
  });

  it('shows Profile and Connections under Profile', () => {
    nav.pathname = '/account/connections';
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'Profile sections' }));
    expect(tabs.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Profile', '/account/profile'],
      ['Connections', '/account/connections'],
    ]);
    expect(tabs.getByRole('link', { name: 'Connections' }).getAttribute('aria-current')).toBe(
      'page',
    );
    // The title follows the open tab.
    expect(screen.getAllByText('Connections')).toHaveLength(2);
  });

  it('shows Yours, Collaborating and All under Tasks', () => {
    nav.pathname = '/tasks/collaborating';
    render(<Shell>x</Shell>);
    const tabs = within(screen.getByRole('navigation', { name: 'Tasks sections' }));
    expect(tabs.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Yours', '/tasks/yours'],
      ['Collaborating', '/tasks/collaborating'],
      ['All', '/tasks/all'],
    ]);
    expect(tabs.getByRole('link', { name: 'Collaborating' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('has no tabs outside a section', () => {
    nav.pathname = '/dashboard';
    render(<Shell>x</Shell>);
    expect(screen.queryByRole('navigation', { name: /sections$/ })).toBeNull();
  });
});

describe('mobile navigation', () => {
  it('opens the full navigation and closes after following a section link', async () => {
    render(
      <Shell>
        <p>Workspace</p>
      </Shell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Navigation' });
    expect(within(dialog).getByRole('button', { name: /Organization:/ })).toBeTruthy();
    expect(within(dialog).queryByRole('link', { name: 'Org settings' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('link', { name: 'Profile' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull());
  });

  it('returns focus to the navigation button after closing', async () => {
    render(
      <Shell>
        <p>Workspace</p>
      </Shell>,
    );
    const trigger = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Navigation' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
