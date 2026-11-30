import { UnifiedRecord } from './unified-record';

export function Integrations() {
  return (
    <section id="unified">
      <div className="head c">
        <span className="eyebrow">Integrations</span>
        <h2>Every tool, one record.</h2>
        <p className="lead">
          Calls, emails, tasks and changes land in one timeline on the person or deal. Your assistant
          works across all of it under one set of permissions.
        </p>
      </div>
      <UnifiedRecord />
    </section>
  );
}
