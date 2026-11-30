import { CLONE_COMMAND, GITHUB_URL } from '@/lib/links';
import { AppMockup } from './app-mockup';
import { CopyButton } from './copy-button';

export function Hero() {
  return (
    <header className="hero">
      <span className="badge">
        <b>●</b> Open source · MIT licensed
      </span>
      <h1>
        The <span className="grad">AI Native</span> Sales Buddy.
      </h1>
      <p className="sub">
        An open-source sales workspace that connects your tools. Prospect, reach and win from one
        interface, with an assistant that works under your permissions.
      </p>
      <div className="cta">
        <a className="btn primary" href="#start">
          Get started
        </a>
        <a className="btn" href={GITHUB_URL}>
          View on GitHub
        </a>
      </div>
      <div className="install">
        <span>
          <em>$</em> {CLONE_COMMAND}
        </span>
        <CopyButton text={CLONE_COMMAND} />
      </div>
      <AppMockup />
    </header>
  );
}
