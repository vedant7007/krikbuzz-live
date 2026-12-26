import Link from 'next/link';
import { Mark } from './Icon';
import { NAV } from '@/lib/nav';

export const SiteFooter = () => (
  <footer className="footer on-dark">
    <div className="wrap">
      <Link href="/" className="brand"><Mark size={26} /> Krikbuzz Live</Link>
      <nav aria-label="Footer">{NAV.map(([href, text]) => <Link key={href} href={href}>{text}</Link>)}<a href="https://github.com/vedant7007/krikbuzz-live">Source code</a></nav>
      <p>The match is a simulation that never stops: two invented teams, one new T20 after another. Built by Vedant Idlgave for India AI Open 2026.</p>
    </div>
  </footer>
);
