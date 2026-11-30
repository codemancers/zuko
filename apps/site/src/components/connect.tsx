import { MCP_URL_PLACEHOLDER } from '@/lib/links';

const PROMPTS = [
  'Which deals have had no activity for 14 days?',
  'Create a follow-up task on each and assign the owner.',
  'Add everyone in Austin to the Q1 campaign.',
  'Who changed Northwind this week?',
];

export function Connect() {
  return (
    <section id="connect">
      <div className="head">
        <span className="eyebrow">Bring your own AI</span>
        <h2>Use the assistant you already have.</h2>
        <p className="lead">
          Zuko ships an MCP server with OAuth. It isn&apos;t tied to one model, so use Claude or any
          MCP client.
        </p>
      </div>
      <div className="two">
        <pre>
          <span className="c"># add to your MCP client</span>
          {`\n{\n  `}
          <span className="k">&quot;mcpServers&quot;</span>
          {`: {\n    `}
          <span className="k">&quot;zuko&quot;</span>
          {`: {\n      `}
          <span className="k">&quot;type&quot;</span>
          {`: `}
          <span className="k">&quot;http&quot;</span>
          {`,\n      `}
          <span className="k">&quot;url&quot;</span>
          {`: `}
          <span className="k">&quot;{MCP_URL_PLACEHOLDER}&quot;</span>
          {`\n    }\n  }\n}`}
        </pre>
        <div className="try">
          {PROMPTS.map((p) => (
            <div key={p}>{p}</div>
          ))}
        </div>
      </div>
    </section>
  );
}
