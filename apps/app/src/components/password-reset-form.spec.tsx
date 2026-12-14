import { fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/test/render';
import { PasswordResetForm } from './password-reset-form';

const mocks = vi.hoisted(() => ({
  requestPasswordReset:
    vi.fn<(...args: unknown[]) => Promise<{ error: null | { message: string } }>>(),
  resetPassword: vi.fn<(...args: unknown[]) => Promise<{ error: null | { message: string } }>>(),
}));
vi.mock('@/lib/auth-client', () => ({ authClient: mocks }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requestPasswordReset.mockResolvedValue({ error: null });
  mocks.resetPassword.mockResolvedValue({ error: null });
});

it('requests an absolute callback URL and explains administrator delivery', async () => {
  render(<PasswordResetForm mode="request" />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'person@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Request reset link' }));
  expect((await screen.findByRole('status')).textContent).toContain('Contact your administrator');
  expect(mocks.requestPasswordReset).toHaveBeenCalledWith({
    email: 'person@example.com',
    redirectTo: new URL('/reset-password', window.location.origin).href,
  });
});

it('rejects mismatched passwords without calling the server', async () => {
  render(<PasswordResetForm mode="reset" token="secret" />);
  fillPasswords('password-123', 'different-123');
  expect((await screen.findByRole('alert')).textContent).toContain('Passwords do not match');
  expect(mocks.resetPassword).not.toHaveBeenCalled();
});

it('submits the token and shows a login link after success', async () => {
  render(<PasswordResetForm mode="reset" token="secret" />);
  fillPasswords();
  expect((await screen.findByRole('status')).textContent).toContain('Your password has been reset');
  expect(mocks.resetPassword).toHaveBeenCalledWith({
    token: 'secret',
    newPassword: 'password-123',
  });
  expect(screen.getByRole('link', { name: 'Back to log in' }).getAttribute('href')).toBe('/login');
});

it('shows invalid token errors and offers a new link', async () => {
  mocks.resetPassword.mockResolvedValue({ error: { message: 'Invalid token' } });
  render(<PasswordResetForm mode="reset" token="expired" />);
  fillPasswords();
  expect((await screen.findByRole('alert')).textContent).toContain('Invalid token');
  expect(screen.getByRole('link', { name: 'Request a new link' })).toBeTruthy();
});

it('explains a missing token instead of showing a password form', () => {
  render(<PasswordResetForm mode="reset" />);
  expect(screen.getByRole('alert').textContent).toContain('invalid or has expired');
  expect(screen.queryByLabelText('New password')).toBeNull();
});

it('keeps the email and allows retry after a network failure', async () => {
  mocks.requestPasswordReset.mockRejectedValue(new Error('Network error'));
  render(<PasswordResetForm mode="request" />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'person@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Request reset link' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Could not reach the server');
  await waitFor(() =>
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('person@example.com'),
  );
});

function fillPasswords(password = 'password-123', confirmation = password) {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: confirmation } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
}
