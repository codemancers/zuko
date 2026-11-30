type Entry = { title: string; note?: string };

const COLUMNS: { label: string; cls: string; items: Entry[] }[] = [
  {
    label: 'Shipped',
    cls: 'col',
    items: [
      { title: 'MCP server with OAuth' },
      { title: 'Custom objects, fields, links' },
      { title: 'Tasks, assignments, comments' },
      { title: 'Campaigns' },
      { title: 'Role scopes and audit trail' },
    ],
  },
  {
    label: 'Planned',
    cls: 'col soon',
    items: [
      { title: 'Outreach', note: 'Sequences from your existing tool' },
      { title: 'Twilio', note: 'Calls and SMS' },
      { title: 'More connectors', note: 'Data providers, calendars' },
      { title: 'Comment notifications' },
    ],
  },
  {
    label: 'Exploring',
    cls: 'col idea',
    items: [
      { title: 'Agents that own tasks' },
      { title: 'Daily "who to reach" briefing' },
      { title: 'Undo for assistant changes' },
    ],
  },
];

export function Roadmap() {
  return (
    <section id="roadmap">
      <div className="head">
        <span className="eyebrow">Roadmap</span>
        <h2>What works today, and what&apos;s next.</h2>
      </div>
      <div className="road">
        {COLUMNS.map((c) => (
          <div key={c.label} className={c.cls}>
            <h3>
              <i />
              {c.label}
            </h3>
            <ul>
              {c.items.map((item) => (
                <li key={item.title}>
                  {item.title}
                  {item.note ? <small>{item.note}</small> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
