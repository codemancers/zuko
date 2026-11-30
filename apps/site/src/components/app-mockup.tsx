const SIDE_MAIN = ['Deals', 'Contacts', 'Companies', 'Tasks', 'Campaigns'];
const SIDE_SETTINGS = ['Objects', 'Team', 'Connections'];

type Deal = {
  name: string;
  owner: string;
  color: string;
  stage: 'Lead' | 'Qualified' | 'Proposal' | 'Negotiation';
  value: string;
  task?: string;
  isNew?: boolean;
};

const STAGE_CLASS = { Lead: 'l', Qualified: 'q', Proposal: 'p', Negotiation: 'n' } as const;

const DEALS: Deal[] = [
  { name: 'Brightpath Co', owner: 'Priya', color: '#ffb04a', stage: 'Proposal', value: '$48,000' },
  {
    name: 'Northwind',
    owner: 'Maya',
    color: '#7cc4ff',
    stage: 'Qualified',
    value: '$22,500',
    task: 'Follow up',
    isNew: true,
  },
  {
    name: 'Lumen Labs',
    owner: 'Dev',
    color: '#ff8fb1',
    stage: 'Proposal',
    value: '$61,200',
    task: 'Follow up',
    isNew: true,
  },
  {
    name: 'Kestrel',
    owner: 'Priya',
    color: '#ffb04a',
    stage: 'Lead',
    value: '$9,800',
    task: 'Follow up',
    isNew: true,
  },
  {
    name: 'Oakline',
    owner: 'Maya',
    color: '#7cc4ff',
    stage: 'Negotiation',
    value: '$85,000',
    task: 'Send contract',
  },
];

const STEPS = [
  ['list_records', 'deals · 3 found'],
  ['create_task', '× 3'],
  ['assign_member', '× 3'],
];

export function AppMockup() {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a div of markup (not one image) is described as a whole.
    <div className="shot" role="img" aria-label="Zuko app: a deals sheet with the assistant panel open">
      <div className="app" aria-hidden="true">
        <div className="chrome">
          <i />
          <i />
          <i />
          <span>app.zuko.dev / deals</span>
        </div>
        <aside className="side">
          <div className="ws">
            <i />
            Acme Capital
          </div>
          {SIDE_MAIN.map((label, i) => (
            <div key={label} className={i === 0 ? 'it on' : 'it'}>
              <i />
              {label}
            </div>
          ))}
          <small>SETTINGS</small>
          {SIDE_SETTINGS.map((label) => (
            <div key={label} className="it">
              <i />
              {label}
            </div>
          ))}
        </aside>
        <div className="main">
          <div className="tb">
            <b>Deals</b>
            <span className="pill">6 records</span>
            <span className="pill">Stage: any</span>
            <span className="s">Search deals…</span>
          </div>
          <div className="scrollx">
            <table className="shtable">
              <thead>
                <tr>
                  <th>Deal</th>
                  <th>Owner</th>
                  <th>Stage</th>
                  <th>Value</th>
                  <th>Next task</th>
                </tr>
              </thead>
              <tbody>
                {DEALS.map((d) => (
                  <tr key={d.name}>
                    <td>{d.name}</td>
                    <td>
                      <span className="av" style={{ background: d.color }}>
                        {d.owner[0]}
                      </span>
                      {d.owner}
                    </td>
                    <td>
                      <span className={`st ${STAGE_CLASS[d.stage]}`}>{d.stage}</span>
                    </td>
                    <td>{d.value}</td>
                    <td className={d.isNew ? 'new' : undefined}>
                      {d.task ? <span className="nt">✓ {d.task}</span> : 'None'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <aside className="ai">
          <h4>Assistant</h4>
          <div className="bub">Follow up on anything quiet for two weeks.</div>
          <div className="steps">
            {STEPS.map(([tool, detail]) => (
              <div key={tool}>
                <b>✓</b>
                <span>
                  <em>{tool}</em> {detail}
                </span>
              </div>
            ))}
          </div>
          <div className="reply">
            Done. I made a follow-up task on Northwind, Lumen Labs and Kestrel and assigned the owners.
          </div>
          <div className="inp">Ask anything…</div>
        </aside>
      </div>
    </div>
  );
}
