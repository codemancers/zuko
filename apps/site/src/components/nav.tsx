import Link from 'next/link';
import { GITHUB_URL } from '@/lib/links';

export function Nav() {
  return (
    <nav>
      <Link className="logo" href="/">
        <i />
        Zuko
      </Link>
      <div className="links">
        <a className="hide" href="#loop">
          Product
        </a>
        <a className="hide" href="#unified">
          Integrations
        </a>
        <a className="hide" href="#trust">
          Security
        </a>
        <a className="hide" href="#roadmap">
          Roadmap
        </a>
        <a className="btn sm" href={GITHUB_URL}>
          GitHub
        </a>
      </div>
    </nav>
  );
}
