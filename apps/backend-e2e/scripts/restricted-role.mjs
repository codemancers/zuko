// Creates (or refreshes) the login role the backend should connect as during e2e runs, and prints its URL.
//
//   DATABASE_URL=<owner/superuser url of the TEST database> node apps/backend-e2e/scripts/restricted-role.mjs
//   DATABASE_URL=$(...that output...) pnpm nx serve @zuko/backend      # then run the e2e specs
//
// Production's login role is not a superuser and does not bypass row-level security, so a query that skips
// `withTenant` is refused there. A superuser would let such a query through in tests and hide the bug.
import pg from 'pg';

const ROLE = 'zuko_e2e_login';
const PASSWORD = 'zuko_e2e_login';
const owner = process.env.DATABASE_URL;
if (!owner) throw new Error('Set DATABASE_URL to the owner or superuser URL of the test database.');

const db = new pg.Client({ connectionString: owner });
await db.connect();
try {
  const exists = (await db.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE])).rowCount > 0;
  await db.query(`${exists ? 'ALTER' : 'CREATE'} ROLE ${ROLE} LOGIN PASSWORD '${PASSWORD}' NOSUPERUSER NOBYPASSRLS`);
  await db.query(`GRANT zuko_app TO ${ROLE}`);
  const schemas = (await db.query("SELECT nspname FROM pg_namespace WHERE nspname IN ('public', 'graphile_worker', 'workflow')")).rows;
  for (const { nspname: s } of schemas) {
    await db.query(`GRANT ALL ON SCHEMA ${s} TO ${ROLE}`);
    await db.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${s} TO ${ROLE}`);
    await db.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${s} TO ${ROLE}`);
    await db.query(`GRANT ALL ON ALL FUNCTIONS IN SCHEMA ${s} TO ${ROLE}`);
  }
  // The job queue and workflow tables are the server's own; in production its login role owns them.
  const own = (await db.query("SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('graphile_worker', 'workflow')")).rows;
  for (const { schemaname, tablename } of own) await db.query(`ALTER TABLE ${schemaname}."${tablename}" OWNER TO ${ROLE}`);
} finally {
  await db.end();
}

const url = new URL(owner);
url.username = ROLE;
url.password = PASSWORD;
console.log(url.toString());
