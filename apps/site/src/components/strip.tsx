const LIVE = ['Claude', 'Any MCP client'];
const PLANNED = ['Outreach · planned', 'Twilio · planned', 'More soon'];

export function Strip() {
  return (
    <div className="strip">
      <span className="t">Works with</span>
      {LIVE.map((name) => (
        <span key={name} className="chip">
          <i />
          {name}
        </span>
      ))}
      {PLANNED.map((name) => (
        <span key={name} className="chip plan">
          <i />
          {name}
        </span>
      ))}
    </div>
  );
}
