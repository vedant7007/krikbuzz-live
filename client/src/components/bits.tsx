'use client';
import type { Kind } from '@/lib/derive';

/** A figure whose digits roll like a mechanical scoreboard. */
export function Roll({ value }: { value: number | string }) {
  const text = String(value);
  return (
    <span className="roll" role="text" aria-label={text}>
      {[...text].map((c, i) =>
        /\d/.test(c) ? (
          <span key={text.length - i} aria-hidden="true"><span className="digits" style={{ transform: `translateY(-${Number(c) * 10}%)` }}>{'0123456789'.split('').map(n => <i key={n}>{n}</i>)}</span></span>
        ) : <span key={`s${text.length - i}`} aria-hidden="true">{c}</span>,
      )}
    </span>
  );
}

const WORD: Record<Kind, string> = { dot: 'dot ball', run: 'runs', four: 'four', six: 'six', wicket: 'wicket', extra: 'extra' };
export const Token = ({ label, kind, small, fresh }: { label: string; kind: Kind; small?: boolean; fresh?: boolean }) => (
  <span className={`tok fig ${kind}${small ? ' s' : ''}${fresh ? ' new' : ''}`} title={WORD[kind]}>{label}</span>
);
