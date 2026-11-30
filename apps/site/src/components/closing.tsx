import { GITHUB_URL, QUICKSTART_URL } from '@/lib/links';

const STACK = ['NestJS', 'Next.js', 'Prisma', 'PostgreSQL', 'Better Auth', 'MCP'];

export function Closing() {
  return (
    <section id="start" style={{ paddingBlock: '40px 0' }}>
      <div className="cta2">
        <span className="eyebrow">Self-host</span>
        <h2>Run it yourself in minutes.</h2>
        <p className="lead" style={{ marginInline: 'auto' }}>
          Needs Node, pnpm and Postgres.
        </p>
        <div className="cta">
          <a className="btn primary" href={GITHUB_URL}>
            Get the code
          </a>
          <a className="btn" href={QUICKSTART_URL}>
            Read the quickstart
          </a>
        </div>
        <div className="stack">
          {STACK.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
