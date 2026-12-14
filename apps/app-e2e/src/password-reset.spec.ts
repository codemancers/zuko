import { expect, test } from '@playwright/test';
import { Client } from 'pg';
import { APP_URL, BACKEND_URL, testDatabaseUrl } from './support/env';

// The database URL belongs to this suite, never the development database.
test('request a reset, follow the administrator link, and set a new password', async ({
  page,
  request,
}) => {
  const email = `reset-browser-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const oldPassword = 'before-reset-123';
  const newPassword = 'after-reset-456';
  const db = new Client({ connectionString: testDatabaseUrl() });
  await db.connect();
  let userId: string | undefined;
  try {
    const signup = await request.post(`${BACKEND_URL}/auth/sign-up/email`, {
      headers: { origin: APP_URL },
      data: { email, password: oldPassword, name: 'Reset browser test' },
    });
    expect(signup.ok()).toBe(true);
    userId = (await signup.json()).user.id;
    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Request reset link' }).click();
    await expect(page.getByRole('status')).toContainText('Contact your administrator');

    const { rows } = await db.query(
      'SELECT identifier FROM verification WHERE value=$1 AND identifier LIKE $2 ORDER BY id DESC LIMIT 1',
      [userId, 'reset-password:%'],
    );
    expect(rows).toHaveLength(1);
    const token = rows[0].identifier.slice('reset-password:'.length);
    // The same URL printed by Better Auth's sendResetPassword callback.
    await page.goto(
      `${BACKEND_URL}/auth/reset-password/${token}?callbackURL=${encodeURIComponent(`${APP_URL}/reset-password`)}`,
    );
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm password').fill('does-not-match');
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Passwords do not match' }),
    ).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm password').fill(newPassword);
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Your password has been reset');
    await page.getByRole('link', { name: 'Back to log in' }).click();
    await expect(page).toHaveURL(/\/login$/);
    for (const [password, status] of [
      [oldPassword, 401],
      [newPassword, 200],
    ] as const) {
      expect(
        (
          await request.post(`${BACKEND_URL}/auth/sign-in/email`, {
            headers: { origin: APP_URL },
            data: { email, password },
          })
        ).status(),
      ).toBe(status);
    }
    await page.goto(`/reset-password?token=${token}`);
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm password').fill(newPassword);
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: /invalid token/i })).toBeVisible();
  } finally {
    if (userId) {
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.audit_purge', 'on', true)");
      await db.query("DELETE FROM audit_event WHERE actor_id=$1 OR metadata->>'email'=$2", [
        userId,
        email,
      ]);
      await db.query('DELETE FROM verification WHERE value=$1 AND identifier LIKE $2', [
        userId,
        'reset-password:%',
      ]);
      await db.query('DELETE FROM "user" WHERE id=$1 AND email=$2', [userId, email]);
      await db.query('COMMIT');
    }
    await db.end();
  }
});

test('a reset page without a token offers recovery without requiring login', async ({ page }) => {
  await page.goto('/reset-password');
  await expect(page.getByRole('alert').filter({ hasText: 'invalid or has expired' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
    'href',
    '/forgot-password',
  );
});
