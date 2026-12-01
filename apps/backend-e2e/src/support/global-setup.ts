import { waitForPortOpen } from '@nx/node/utils';
import { Client } from 'pg';

const host = process.env.HOST ?? 'localhost';
const port = process.env.PORT ? Number(process.env.PORT) : 3000;

/**
 * Fail the run if the server connects to Postgres as a role that skips row-level security. Production's
 * role does not, so a query outside `withTenant` is refused there but would pass here. Start the server
 * with the URL printed by `scripts/restricted-role.mjs`. `E2E_ALLOW_SUPERUSER=1` skips the check.
 */
export async function assertServerIsRestricted(connectionString = process.env.DATABASE_URL) {
  if (process.env.E2E_ALLOW_SUPERUSER === '1') return;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const { rows } = await db.query<{ usename: string; rolsuper: boolean; rolbypassrls: boolean }>(
      `SELECT DISTINCT a.usename, r.rolsuper, r.rolbypassrls
         FROM pg_stat_activity a JOIN pg_roles r ON r.rolname = a.usename
        WHERE a.datname = current_database() AND a.backend_type = 'client backend' AND a.pid <> pg_backend_pid()`,
    );
    const hint = 'Start the server with DATABASE_URL from `node apps/backend-e2e/scripts/restricted-role.mjs` (or set E2E_ALLOW_SUPERUSER=1).';
    if (rows.length === 0) throw new Error(`Could not see the server's database connections, so its role is unchecked. ${hint}`);
    const bypass = rows.filter((r) => r.rolsuper || r.rolbypassrls);
    if (bypass.length > 0) {
      throw new Error(`The server connects as ${bypass.map((r) => r.usename).join(', ')}, which skips row-level security. ${hint}`);
    }
  } finally {
    await db.end();
  }
}

export async function setup() {
  // Start services that the app needs to run (e.g. database, docker-compose, etc.).
  console.log('\nSetting up...\n');
  await waitForPortOpen(port, { host });
  try {
    await assertServerIsRestricted();
  } catch (error) {
    // Vitest mangles an error thrown from global setup; say it plainly first.
    console.error(`\n${error instanceof Error ? error.message : error}\n`);
    throw error;
  }
}

export async function teardown() {
  // Put clean up logic here (e.g. stopping services, docker-compose, etc.).
  console.log('\nTearing down...\n');
}
