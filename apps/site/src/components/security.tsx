import { ScopeDemo } from './scope-demo';

const EVENTS = [
  { time: '09:31', title: 'Dev added to Northwind', sub: 'role: collaborator', source: 'MCP' },
  { time: '09:14', title: 'Comment on Northwind', sub: '"Budget confirmed, send the deck."', source: 'USER' },
  { time: '09:02', title: 'Task created on Kestrel', sub: 'Follow up · assigned to Priya', source: 'MCP' },
  { time: '08:47', title: 'Field added to Deals', sub: 'Renewal date · date', source: 'USER' },
];

export function Security() {
  return (
    <section id="trust">
      <div className="head">
        <span className="eyebrow">Security</span>
        <h2>The assistant sees what you see. Nothing more.</h2>
        <p className="lead">
          Connected assistants act as the person who approved them, so role scopes apply automatically.
          Every change is tagged with where it came from.
        </p>
      </div>
      <div className="trust">
        <ScopeDemo />
        <div className="panel">
          <div className="ph">
            <span>AUDIT TRAIL</span>
            <span>today</span>
          </div>
          {EVENTS.map((e) => (
            <div key={e.time} className="ev">
              <time>{e.time}</time>
              <span>
                {e.title}
                <small>{e.sub}</small>
              </span>
              <span className={e.source === 'MCP' ? 'src m' : 'src'}>{e.source}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="facts">
        <span>Role scopes: own, reports, team, all</span>
        <span>Row-level security in Postgres</span>
        <span>Revoke any connection</span>
      </div>
    </section>
  );
}
