'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { NAV } from '@/lib/nav';
import { useLive } from '@/lib/store';
import { Icon, Mark } from './Icon';

export function SiteHeader() {
  const path = usePathname().replace(/\/$/, '') || '/';
  const user = useLive(l => l.user);
  const link = useLive(l => l.link);
  const viewers = useLive(l => l.state?.viewers ?? 0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('keydown', esc);
    return () => { document.body.style.overflow = ''; removeEventListener('keydown', esc); };
  }, [open]);

  const label = { live: `${Math.max(1, viewers)} watching`, connecting: 'Connecting', 'catching-up': 'Catching up', reconnecting: 'Reconnecting', offline: 'Offline' }[link];
  return (
    <>
      <header className="header">
        <div className="wrap">
          <Link href="/" className="brand"><Mark /> Krikbuzz Live</Link>
          <nav className="nav" aria-label="Main">
            {NAV.map(([href, text]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{text}</Link>)}
          </nav>
          <div className="right">
            <span className="link-state" data-link={link}><i /><span>{label}</span></span>
            {user ? (
              <Link href="/account" className="avatar" aria-label={`Your account, ${user.name}`}>{user.name[0].toUpperCase()}</Link>
            ) : (
              <span className="hide-m" style={{ display: 'contents' }}>
                <Link href="/login" className="textbtn hide-m">Log in</Link>
                <Link href="/signup" className="btn small hide-m">Create account</Link>
              </span>
            )}
            <button className="menu-btn" aria-expanded={open} aria-controls="sheet" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(o => !o)}><Icon name={open ? 'close' : 'menu'} size={24} /></button>
          </div>
        </div>
      </header>
      <nav id="sheet" className="sheet" data-open={open} aria-label="Menu" onClick={() => setOpen(false)}>
        {NAV.map(([href, text]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{text}</Link>)}
        {user ? <Link href="/account">Your account</Link> : <div className="acts"><Link href="/login" className="btn line">Log in</Link><Link href="/signup" className="btn">Create account</Link></div>}
      </nav>
    </>
  );
}
