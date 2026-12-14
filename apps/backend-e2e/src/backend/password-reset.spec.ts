import { afterAll, beforeAll, expect, it } from 'vitest';
import { User, cleanup, withDb } from '../support/crm-client';

const suffix = `-reset-${Date.now()}@example.com`;
const user = new User('Password reset test', `user${suffix}`);
const callbackURL = `${process.env.FRONTEND_URL || 'http://localhost:4200'}/reset-password`;
const newPassword = 'new-password-reset-123';
let token = '';

beforeAll(async () => {
  const response = await user.signUp();
  if (response.status !== 200) throw new Error(`Signup failed: ${JSON.stringify(response.data)}`);
});

afterAll(async () => {
  await withDb((db) =>
    db.query('DELETE FROM verification WHERE value=$1 AND identifier LIKE $2', [
      user.id,
      'reset-password:%',
    ]),
  );
  await cleanup(suffix, []);
});

async function requestLink() {
  const response = await user.post('/auth/request-password-reset', {
    email: user.email,
    redirectTo: callbackURL,
  });
  expect(response.status).toBe(200);
  const verification = await withDb(
    async (db) =>
      (
        await db.query(
          `SELECT identifier, EXTRACT(EPOCH FROM (expires_at - timezone('utc', now())))::float AS seconds_left FROM verification WHERE value=$1 AND identifier LIKE $2 ORDER BY id DESC LIMIT 1`,
          [user.id, 'reset-password:%'],
        )
      ).rows[0],
  );
  expect(verification).toBeTruthy();
  token = verification.identifier.slice('reset-password:'.length);
  return { response, verification };
}

it('creates an expiring token without revealing whether an email exists or returning a token', async () => {
  const { response, verification } = await requestLink();
  const unknown = await user.post('/auth/request-password-reset', {
    email: `unknown${suffix}`,
    redirectTo: callbackURL,
  });
  expect(unknown.status).toBe(200);
  expect(unknown.data).toEqual(response.data);
  expect(JSON.stringify(response.data)).not.toContain(token);
  expect(verification.seconds_left).toBeGreaterThan(3500);
  expect(verification.seconds_left).toBeLessThanOrEqual(3600);
});

it('refuses an untrusted redirect', async () => {
  expect(
    (
      await user.post('/auth/request-password-reset', {
        email: user.email,
        redirectTo: 'https://attacker.example/reset-password',
      })
    ).status,
  ).toBe(403);
});

it('resets the password once, revokes existing sessions, and refuses the old password', async () => {
  const { verification } = await requestLink();
  expect(verification).toBeTruthy();
  const redirect = await fetch(
    `http://localhost:${process.env.PORT || '3000'}/auth/reset-password/${token}?callbackURL=${encodeURIComponent(callbackURL)}`,
    { redirect: 'manual' },
  );
  expect(redirect.status).toBe(302);
  expect(redirect.headers.get('location')).toBe(`${callbackURL}?token=${token}`);
  expect((await user.post('/auth/reset-password', { token, newPassword: 'short' })).status).toBe(
    400,
  );
  expect((await user.post('/auth/reset-password', { token, newPassword })).status).toBe(200);
  expect((await user.get('/auth/get-session')).data).toBeNull();
  expect((await user.signIn()).status).toBe(401);
  expect(
    (await user.post('/auth/sign-in/email', { email: user.email, password: newPassword })).status,
  ).toBe(200);
  expect(
    (await user.post('/auth/reset-password', { token, newPassword: 'another-password-123' }))
      .status,
  ).toBe(400);
});

it('refuses expired and invalid links', async () => {
  await requestLink();
  await withDb((db) =>
    db.query(
      "UPDATE verification SET expires_at=timezone('utc', now()) - interval '1 second' WHERE identifier=$1",
      [`reset-password:${token}`],
    ),
  );
  expect((await user.post('/auth/reset-password', { token, newPassword })).status).toBe(400);
  expect(
    (await user.post('/auth/reset-password', { token: 'invalid-token', newPassword })).status,
  ).toBe(400);
});
