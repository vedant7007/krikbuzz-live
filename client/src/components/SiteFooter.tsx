import Link from 'next/link';
import { Mark } from './Icon';
import { NAV } from '@/lib/nav';

export const SiteFooter = () => (
  <footer className="footer on-dark">
    <div className="wrap">
      <Link href="/" className="brand"><Mark size={26} /> Krikbuzz Live</Link>
      <nav aria-label="Footer">{NAV.map(([href, text]) => <Link key={href} href={href}>{text}</Link>)}<Link href="/how-it-works">Under the hood</Link><a href="https://github.com/vedant7007/krikbuzz-live">Source code</a></nav>
      <p>The teams, the players and the matches are all made up. A computer plays them, one ball every three seconds. Built in Hyderabad by Vedant Idlgave for India AI Open 2026.</p>
    </div>
  </footer>
);
