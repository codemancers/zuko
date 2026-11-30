import Link from 'next/link';
import { GITHUB_URL } from '@/lib/links';

export function Footer() {
  return (
    <footer>
      <div>
        <Link className="logo" href="/" style={{ marginBottom: 12 }}>
          <i />
          Zuko
        </Link>
        An open-source sales workspace. MIT licensed.
      </div>
      <div>
        <h4>Product</h4>
        <a href="#loop">How it works</a>
        <a href="#unified">Integrations</a>
        <a href="#roadmap">Roadmap</a>
      </div>
      <div>
        <h4>Build</h4>
        <a href="#connect">MCP</a>
        <a href="#start">Self-host</a>
        <a href={GITHUB_URL}>GitHub</a>
      </div>
      <div>
        <h4>Trust</h4>
        <a href="#trust">Permissions</a>
        <a href="#trust">Audit trail</a>
      </div>
    </footer>
  );
}
